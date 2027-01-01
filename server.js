"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { analyzeDishNutrition, getNutritionProviderStatus } = require("./nutrition-engine");
const {
  getRazorpayConfigStatus,
  verifyFirebaseIdToken,
  isValidOrderId,
  firestoreGetOrder,
  createRazorpayUpiQrForOrder,
  verifyRazorpayWebhookSignature,
  processRazorpayWebhookEvent,
  syncRazorpayQrPaymentStatus
} = require("./razorpay-engine");
const {
  getCaptchaConfig,
  createCaptchaChallenge,
  verifyCaptchaResponse,
  verifyFirebaseCaller,
  registerOrTouchSession,
  listUserSessions,
  revokeSession,
  revokeAllSessionsForUser,
  getAdminOverview,
  listAdminRestaurants,
  listAdminAccounts,
  saveConfidentialContact,
  setAccountStatus,
  verifyBillForRating,
  markBillReviewed,
  createTableRequest,
  listTableRequests,
  resolveTableRequest,
  getAdminTeamInfo,
  manageAdminTeam,
  getCallerModeInfo,
  createServerOrder,
  getBrandLogoConfig,
  pushEngine
} = require("./account-engine");

// Load local .env safely if present (excluded from git & Cloud Run uploads)
try {
  if (typeof process.loadEnvFile === "function") {
    process.loadEnvFile(path.join(__dirname, ".env"));
  }
} catch (err) {
  if (!err || err.code !== "ENOENT") {
    console.warn("Note: could not load .env:", err.message || err);
  }
}

const PORT = Number(process.env.PORT) || 8080;
const ROOT = __dirname;

const PUBLIC_FILES = new Set([
  "/index.html",
  "/style.css",
  "/rms-ui.css",
  "/rms-studio.css",
  "/rms-anim.css",
  "/rms-accounts.css",
  "/script.js",
  "/rms-app.js",
  "/rms-studio.js",
  "/rms-studio-themes.js",
  "/rms-logos.js",
  "/rms-anim.js",
  "/rms-accounts.js",
  "/rms-data.js",
  "/rms-i18n.js",
  "/firebase.js",
  "/maps-shim.js",
  "/manifest.json",
  "/sw.js",
  "/offline.html"
]);

const VENDOR_FILES = new Map([
  ["/vendor/js-api-loader/index.js", path.join(ROOT, "node_modules", "@googlemaps", "js-api-loader", "dist", "index.js")]
]);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".apk": "application/vnd.android.package-archive"
};

const ASSET_LINKS_JSON = JSON.stringify([
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: "app.dineflow.restaurant",
      sha256_cert_fingerprints: [
        "97:4A:C0:95:18:89:95:2A:B1:93:A8:58:01:CA:2A:6F:AA:99:DC:29:15:E2:B1:9F:02:3E:6C:83:94:22:6F:9F"
      ]
    }
  }
], null, 2);

const COMPRESSIBLE_EXTS = new Set([".html", ".css", ".js", ".mjs", ".json", ".svg"]);
const fileCache = new Map();

// Sliding-window in-memory rate limiter for /api/* routes
const rateBuckets = new Map();
function checkRateLimit(key, maxRequests = 30, windowMs = 60000) {
  const now = Date.now();
  const bucket = rateBuckets.get(key) || [];
  const fresh = bucket.filter(ts => now - ts < windowMs);
  if (fresh.length >= maxRequests) {
    rateBuckets.set(key, fresh);
    return false;
  }
  fresh.push(now);
  rateBuckets.set(key, fresh);
  if (rateBuckets.size > 5000) {
    for (const [k, vals] of rateBuckets) {
      if (!vals.length || now - vals[vals.length - 1] > windowMs) rateBuckets.delete(k);
    }
  }
  return true;
}

function getClientIp(req) {
  const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return fwd || req.socket?.remoteAddress || "unknown";
}

function loadCachedAsset(filePath, callback) {
  const cached = fileCache.get(filePath);
  if (cached) {
    callback(null, cached);
    return;
  }
  fs.readFile(filePath, (err, raw) => {
    if (err) {
      callback(err);
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const shouldGzip = COMPRESSIBLE_EXTS.has(ext) && raw.length >= 1024;
    if (!shouldGzip) {
      const entry = { raw, gzip: null };
      fileCache.set(filePath, entry);
      callback(null, entry);
      return;
    }
    zlib.gzip(raw, { level: 6 }, (gzErr, gzBuf) => {
      const entry = {
        raw,
        gzip: !gzErr && gzBuf && gzBuf.length < raw.length ? gzBuf : null
      };
      fileCache.set(filePath, entry);
      callback(null, entry);
    });
  });
}

const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self' https://www.gstatic.com https://unpkg.com https://cdnjs.cloudflare.com https://apis.google.com https://maps.googleapis.com https://maps.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://*.gstatic.com wss://*.firebaseio.com",
  "frame-src 'self' https://majestic-text-p4flp.firebaseapp.com https://accounts.google.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests"
].join("; ");

const BASE_SECURITY_HEADERS = {
  "Content-Security-Policy": CSP_POLICY,
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(self), geolocation=(self), microphone=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()",
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Permitted-Cross-Domain-Policies": "none"
};

function send(res, status, contentType, body, extraHeaders = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), "utf8");
  res.writeHead(status, {
    ...BASE_SECURITY_HEADERS,
    "Content-Type": contentType,
    "Content-Length": String(buf.length),
    "Cache-Control": "no-cache",
    ...extraHeaders
  });
  res.end(buf);
}

function sendJson(res, status, payload, extraHeaders = {}) {
  send(res, status, "application/json; charset=utf-8", JSON.stringify(payload), {
    "Cache-Control": "no-store",
    ...extraHeaders
  });
}

function readJsonBody(req, maxBytes = 24576) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error("Payload too large"), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (_) {
        reject(Object.assign(new Error("Invalid JSON body"), { statusCode: 400 }));
      }
    });
    req.on("error", reject);
  });
}

async function handleApiGeocode(req, res, parsedUrl) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`geo:${ip}`, 20, 60000)) {
    sendJson(res, 429, { error: "Too many geocoding requests. Please wait a minute." });
    return;
  }
  const address = String(parsedUrl.searchParams.get("address") || "").trim();
  if (!address || address.length > 300) {
    sendJson(res, 400, { error: "Valid address (1-300 chars) required." });
    return;
  }
  const apiKey = process.env.GOOGLE_MAPS_API_KEY || "";
  if (!apiKey) {
    sendJson(res, 503, { error: "Geocoding proxy not configured (missing GOOGLE_MAPS_API_KEY). Use manual coordinates or city preset." });
    return;
  }
  try {
    const upstream = new URL("https://geocode.googleapis.com/v4/geocode/address");
    upstream.searchParams.set("address.addressLines", address);
    const resp = await fetch(upstream, {
      method: "GET",
      headers: {
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "results.placeId,results.formattedAddress,results.location,results.viewport"
      }
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      sendJson(res, resp.status, { error: data?.error?.message || "Geocoding request rejected." });
      return;
    }
    const first = Array.isArray(data?.results) ? data.results[0] : null;
    const lat = first?.location?.latitude;
    const lng = first?.location?.longitude;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      sendJson(res, 404, { error: "No coordinates found for that address." });
      return;
    }
    sendJson(res, 200, {
      placeId: first.placeId || "",
      formattedAddress: first.formattedAddress || address,
      location: { lat, lng }
    });
  } catch (_) {
    sendJson(res, 502, { error: "Failed to reach Google Geocoding service." });
  }
}

function buildRuleRecommendations({ dishes, mood, budget, diet, cuisine, favNames, ratedHigh }) {
  const moodKeywords = {
    comfort: ["biryani", "butter", "makhani", "dal", "curry", "khichdi", "soup", "noodle", "rice", "paratha", "naan", "main course"],
    spicy: ["spicy", "chili", "chilli", "65", "tikka", "pepper", "masala", "schezwan", "tandoori", "biryani", "starter", "andhra"],
    sweet: ["dessert", "gulab", "jamun", "brownie", "cake", "ice", "kulfi", "halwa", "shake", "sweet", "lassi", "chocolate"],
    healthy: ["salad", "grilled", "veg", "soup", "juice", "fresh", "tikka", "clear", "lemon", "steamed"],
    quick: ["starter", "snack", "roll", "fries", "corn", "sandwich", "juice", "drink", "coffee", "tea", "chai", "bite"]
  };
  const normMood = String(mood || "comfort").toLowerCase();
  const keys = moodKeywords[normMood] || moodKeywords.comfort;
  const cuisineNeedle = String(cuisine || "").trim().toLowerCase();
  const favSet = new Set((favNames || []).map(s => String(s).toLowerCase()));
  const ratedHighSet = new Set((ratedHigh || []).map(s => String(s)));

  const scored = dishes
    .filter(d => {
      if (budget > 0 && d.price > budget) return false;
      if (diet === "veg" && d.diet !== "veg") return false;
      if (diet === "non-veg" && d.diet !== "non-veg") return false;
      return true;
    })
    .map(d => {
      const hay = `${d.name} ${d.category} ${d.cuisine || ""} ${d.restaurant}`.toLowerCase();
      let score = (d.rating || 0) * 1.4 + Math.min(d.reviews || 0, 20) * 0.12;
      const reasons = [];
      const moodMatch = keys.some(k => hay.includes(k));
      if (moodMatch) {
        score += 3.0;
        reasons.push(`Matches ${normMood} mood`);
      }
      if (cuisineNeedle && cuisineNeedle !== "all" && hay.includes(cuisineNeedle)) {
        score += 2.5;
        reasons.push(`Matches "${cuisine}" preference`);
      }
      if (budget > 0 && d.price <= budget) {
        score += 0.8;
        reasons.push(`Within ₹${budget} budget`);
      }
      if (d.reviews > 0 && d.rating >= 4.0) {
        reasons.push(`Highly rated (${d.rating.toFixed(1)}★ from ${d.reviews})`);
      }
      if (favSet.has(d.name.toLowerCase())) {
        score += 1.5;
        reasons.push("Saved in your Favorites");
      }
      if (ratedHighSet.has(d.id)) {
        score += 1.0;
        reasons.push("You rated this dish highly");
      }
      if (!reasons.length) {
        reasons.push(d.reviews > 0 ? `Rated ${d.rating.toFixed(1)}★ on live menu` : "Popular pick from live menu");
      }
      return {
        id: d.id,
        restaurantId: d.restaurantId,
        restaurantName: d.restaurant,
        name: d.name,
        category: d.category,
        price: d.price,
        diet: d.diet,
        avgRating: d.rating,
        reviewCount: d.reviews,
        reason: reasons.slice(0, 2).join(" · ") + ".",
        _score: score
      };
    })
    .sort((a, b) => b._score - a._score)
    .slice(0, 6)
    .map(({ _score, ...rest }) => rest);

  return scored;
}

async function handleApiRecommendations(req, res) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`rec:${ip}`, 15, 60000)) {
    sendJson(res, 429, { error: "Too many recommendation requests. Please wait a minute." });
    return;
  }
  let body;
  try {
    body = await readJsonBody(req, 65536);
  } catch (err) {
    sendJson(res, err.statusCode || 400, { error: err.message || "Bad request." });
    return;
  }
  const rawDishes = Array.isArray(body?.candidates)
    ? body.candidates
    : (Array.isArray(body?.dishes) ? body.dishes : []);
  const dishes = rawDishes.slice(0, 60);
  if (!dishes.length) {
    sendJson(res, 200, { engine: "fallback", configured: Boolean(process.env.GEMINI_API_KEY), recommendations: [] });
    return;
  }
  const compactDishes = dishes.map(d => ({
    id: String(d.id || "").slice(0, 60),
    restaurantId: String(d.restaurantId || "").slice(0, 40),
    name: String(d.name || "").slice(0, 60),
    restaurant: String(d.restaurantName || "").slice(0, 60),
    cuisine: String(d.cuisine || "").slice(0, 40),
    category: String(d.category || "").slice(0, 30),
    diet: d.diet === "non-veg" ? "non-veg" : "veg",
    price: Number(d.price) || 0,
    rating: Number(d.avgRating) || 0,
    reviews: Number(d.reviewCount ?? d.ratingCount) || 0
  }));
  const mood = String(body?.mood || "comfort").slice(0, 40);
  const budget = Math.max(0, Math.min(50000, Number(body?.budget) || 0));
  const diet = String(body?.diet || "all").slice(0, 12);
  const cuisine = String(body?.cuisine || "all").slice(0, 40);
  const rawFavs = Array.isArray(body?.favNames) ? body.favNames : (Array.isArray(body?.favorites) ? body.favorites : []);
  const favNames = rawFavs.slice(0, 10).map(s => String(s).slice(0, 60));
  const ratedHigh = Array.isArray(body?.ratedHigh) ? body.ratedHigh.slice(0, 10).map(s => String(s).slice(0, 60)) : [];

  const fallbackRecs = () => buildRuleRecommendations({ dishes: compactDishes, mood, budget, diet, cuisine, favNames, ratedHigh });

  const geminiKey = process.env.GEMINI_API_KEY || "";
  if (!geminiKey) {
    sendJson(res, 200, {
      engine: "fallback",
      configured: false,
      recommendations: fallbackRecs(),
      note: "GEMINI_API_KEY is not configured; using DineFlow Smart Rule Engine."
    });
    return;
  }

  const dishById = new Map(compactDishes.map(d => [d.id, d]));
  const model = /^[a-zA-Z0-9.-]{3,60}$/.test(process.env.GEMINI_MODEL || "") ? process.env.GEMINI_MODEL : "gemini-2.0-flash";
  const prompt = [
    "You are a restaurant dish recommendation assistant. Pick up to 5 best dish IDs strictly from the provided JSON catalog (never invent dishes or ratings).",
    `User preferences: mood="${mood}", maxBudgetINR=${budget || "none"}, diet="${diet}", cuisine="${cuisine}", liked="${favNames.join(", ")}".`,
    'Respond ONLY with strict JSON array: [{"id":"<dishId>","reason":"<short honest 1-sentence reason>"}]',
    `Catalog: ${JSON.stringify(compactDishes.slice(0, 40))}`
  ].join("\n");

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const resp = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, responseMimeType: "application/json" }
      })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      sendJson(res, 200, {
        engine: "fallback",
        configured: true,
        recommendations: fallbackRecs(),
        note: "External AI unavailable right now; using Smart Rule Engine."
      });
      return;
    }
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "[]";
    const parsed = JSON.parse(rawText);
    const recs = (Array.isArray(parsed) ? parsed : [])
      .filter(r => r && dishById.has(String(r.id)))
      .slice(0, 6)
      .map(r => {
        const d = dishById.get(String(r.id));
        return {
          id: d.id,
          restaurantId: d.restaurantId,
          restaurantName: d.restaurant,
          name: d.name,
          category: d.category,
          price: d.price,
          diet: d.diet,
          avgRating: d.rating,
          reviewCount: d.reviews,
          reason: String(r.reason || "").trim().slice(0, 180)
        };
      });
    sendJson(res, 200, {
      engine: recs.length ? "gemini" : "fallback",
      configured: true,
      recommendations: recs.length ? recs : fallbackRecs()
    });
  } catch (_) {
    sendJson(res, 200, {
      engine: "fallback",
      configured: true,
      recommendations: fallbackRecs(),
      note: "Could not reach AI service; using Smart Rule Engine."
    });
  }
}

async function handleApiNutritionAnalyze(req, res) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`nut:${ip}`, 60, 60000)) {
    sendJson(res, 429, { error: "Too many nutrition analysis requests. Please wait a minute." });
    return;
  }
  let body;
  try {
    body = await readJsonBody(req, 65536);
  } catch (err) {
    sendJson(res, err.statusCode || 400, { error: err.message || "Bad request." });
    return;
  }
  try {
    const result = await analyzeDishNutrition({
      name: body?.name,
      description: body?.description,
      category: body?.category,
      diet: body?.diet,
      servingSizeGrams: body?.servingSizeGrams,
      ingredients: body?.ingredients
    });
    sendJson(res, 200, result);
  } catch (err) {
    sendJson(res, err.statusCode || 500, { error: err.message || "Nutrition analysis failed." });
  }
}

const ALLOWED_MAP_LINK_HOSTS = new Set([
  "maps.app.goo.gl",
  "goo.gl",
  "www.google.com",
  "google.com",
  "maps.google.com",
  "www.google.co.in",
  "google.co.in",
  "maps.google.co.in"
]);

function isValidLatLngPair(lat, lng) {
  return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180;
}

function parseCoordsFromGoogleMapsUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;

  // Prefer exact place pin coordinates (!3dLAT!4dLNG) when present.
  const pinMatch = s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (pinMatch) {
    const lat = Number(pinMatch[1]);
    const lng = Number(pinMatch[2]);
    if (isValidLatLngPair(lat, lng)) return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
  }

  // Standard query params (?q=lat,lng, ?ll=lat,lng, ?center=lat,lng, ?destination=lat,lng, ?query=lat,lng)
  const qMatch = s.match(/[?&](?:q|query|ll|center|destination|daddr)=(-?\d+(?:\.\d+)?)(?:%2C|,)\s*(-?\d+(?:\.\d+)?)/i);
  if (qMatch) {
    const lat = Number(qMatch[1]);
    const lng = Number(qMatch[2]);
    if (isValidLatLngPair(lat, lng)) return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
  }

  // Viewport coordinates (/@lat,lng,zoom)
  const atMatch = s.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidLatLngPair(lat, lng)) return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
  }

  return null;
}

async function handleApiExpandMapLink(req, res, parsedUrl) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`expand-map:${ip}`, 20, 60000)) {
    sendJson(res, 429, { error: "Too many link lookups. Please wait a minute and try again." });
    return;
  }

  const rawLink = String(parsedUrl.searchParams.get("url") || "").trim();
  if (!rawLink || rawLink.length > 1000) {
    sendJson(res, 400, { error: "Please paste a valid Google Maps link." });
    return;
  }

  let currentUrl;
  try {
    currentUrl = new URL(rawLink);
  } catch (_) {
    sendJson(res, 400, { error: "Invalid URL format." });
    return;
  }

  const isAllowedTarget = u => {
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (!ALLOWED_MAP_LINK_HOSTS.has(host)) return false;
    if (host === "goo.gl" && !u.pathname.startsWith("/maps/")) return false;
    return true;
  };

  if (!isAllowedTarget(currentUrl)) {
    sendJson(res, 400, { error: "Only Google Maps links (maps.app.goo.gl, goo.gl/maps, google.com/maps) are supported." });
    return;
  }

  const immediate = parseCoordsFromGoogleMapsUrl(currentUrl.toString());
  if (immediate) {
    sendJson(res, 200, { ok: true, lat: immediate.lat, lng: immediate.lng, url: currentUrl.toString() });
    return;
  }

  // Follow up to 5 Google-hosted redirects manually (strict SSRF allowlist).
  let urlStr = currentUrl.toString();
  for (let hop = 0; hop < 5; hop++) {
    let nextRes;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      nextRes = await fetch(urlStr, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: { "User-Agent": "DineFlowLinkParser/1.0" }
      });
    } catch (_) {
      clearTimeout(timer);
      sendJson(res, 502, { error: "Could not expand that Google Maps short link right now. Try pasting the full link or lat, lng." });
      return;
    } finally {
      clearTimeout(timer);
    }

    const loc = nextRes.headers.get("location");
    if (!loc) break;
    let nextUrl;
    try {
      nextUrl = new URL(loc, urlStr);
    } catch (_) {
      break;
    }
    const found = parseCoordsFromGoogleMapsUrl(nextUrl.toString());
    if (found) {
      sendJson(res, 200, { ok: true, lat: found.lat, lng: found.lng, url: nextUrl.toString() });
      return;
    }
    if (!isAllowedTarget(nextUrl)) break;
    urlStr = nextUrl.toString();
  }

  const finalFound = parseCoordsFromGoogleMapsUrl(urlStr);
  if (finalFound) {
    sendJson(res, 200, { ok: true, lat: finalFound.lat, lng: finalFound.lng, url: urlStr });
    return;
  }
  sendJson(res, 422, { error: "No coordinates found inside that link. Open the pin in Google Maps → Share → Copy link, or tap Pick on Map." });
}

function readRawBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Payload too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function extractBearerToken(req) {
  const h = String(req.headers["authorization"] || "");
  if (!h.toLowerCase().startsWith("bearer ")) return "";
  return h.slice(7).trim();
}

async function handleRazorpayCreateQr(req, res) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`rzp-qr:${ip}`, 20, 60000)) {
    sendJson(res, 429, { error: "Too many QR requests. Please wait a minute." });
    return;
  }
  const cfg = getRazorpayConfigStatus();
  if (!cfg.configured) {
    sendJson(res, 503, { error: "Razorpay keys are not configured yet.", configured: false });
    return;
  }
  const idToken = extractBearerToken(req);
  const caller = await verifyFirebaseIdToken(idToken);
  if (!caller || !caller.emailVerified) {
    sendJson(res, 401, { error: "Verified Google Sign-In required to generate a payment QR." });
    return;
  }
  let body;
  try {
    const raw = await readRawBody(req, 16 * 1024);
    body = JSON.parse(raw.toString("utf8") || "{}");
  } catch (_) {
    sendJson(res, 400, { error: "Invalid JSON body." });
    return;
  }
  const orderId = String(body?.orderId || "").trim();
  if (!isValidOrderId(orderId)) {
    sendJson(res, 400, { error: "Invalid orderId." });
    return;
  }
  try {
    const orderData = await firestoreGetOrder(orderId);
    if (!orderData) {
      sendJson(res, 404, { error: "Order not found." });
      return;
    }
    if (caller.uid !== orderData.customerId && caller.uid !== orderData.restaurantOwnerId) {
      sendJson(res, 403, { error: "You are not authorized for this order." });
      return;
    }
    const result = await createRazorpayUpiQrForOrder(orderId, orderData);
    sendJson(res, 200, { ok: true, ...result });
  } catch (err) {
    sendJson(res, 500, { error: err?.message || "Could not create Razorpay QR." });
  }
}

async function handleRazorpayQrStatus(req, res, parsedUrl) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`rzp-status:${ip}`, 40, 60000)) {
    sendJson(res, 429, { error: "Too many status checks." });
    return;
  }
  const cfg = getRazorpayConfigStatus();
  if (!cfg.configured) {
    sendJson(res, 503, { error: "Razorpay keys are not configured yet.", configured: false });
    return;
  }
  const idToken = extractBearerToken(req);
  const caller = await verifyFirebaseIdToken(idToken);
  if (!caller || !caller.emailVerified) {
    sendJson(res, 401, { error: "Verified Google Sign-In required." });
    return;
  }
  const orderId = String(parsedUrl.searchParams.get("orderId") || "").trim();
  if (!isValidOrderId(orderId)) {
    sendJson(res, 400, { error: "Invalid orderId." });
    return;
  }
  try {
    const orderData = await firestoreGetOrder(orderId);
    if (!orderData) {
      sendJson(res, 404, { error: "Order not found." });
      return;
    }
    if (caller.uid !== orderData.customerId && caller.uid !== orderData.restaurantOwnerId) {
      sendJson(res, 403, { error: "Forbidden." });
      return;
    }
    const status = await syncRazorpayQrPaymentStatus(orderId, orderData);
    sendJson(res, 200, { ok: true, ...status });
  } catch (err) {
    sendJson(res, 500, { error: err?.message || "Could not check payment status." });
  }
}

async function handleRazorpayWebhook(req, res) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`rzp-webhook:${ip}`, 120, 60000)) {
    sendJson(res, 429, { error: "Too many webhook requests." });
    return;
  }
  const cfg = getRazorpayConfigStatus();
  if (!cfg.webhookConfigured) {
    sendJson(res, 503, { error: "Webhook secret is not configured." });
    return;
  }
  let raw;
  try {
    raw = await readRawBody(req, 512 * 1024);
  } catch (_) {
    sendJson(res, 400, { error: "Invalid webhook body." });
    return;
  }
  const sig = req.headers["x-razorpay-signature"];
  if (!verifyRazorpayWebhookSignature(raw, sig)) {
    sendJson(res, 401, { error: "Invalid webhook signature." });
    return;
  }
  let event;
  try {
    event = JSON.parse(raw.toString("utf8"));
  } catch (_) {
    sendJson(res, 400, { error: "Malformed JSON." });
    return;
  }
  try {
    const result = await processRazorpayWebhookEvent(event);
    sendJson(res, 200, { ok: true, ...result });
  } catch (err) {
    console.error("Razorpay webhook processing error:", err?.message || err);
    sendJson(res, 500, { error: "Webhook processing failed." });
  }
}


async function readJsonSmall(req, maxBytes = 32 * 1024) {
  const raw = await readRawBody(req, maxBytes);
  return JSON.parse(raw.toString("utf8") || "{}");
}

async function requireAuthCaller(req, res) {
  const token = extractBearerToken(req);
  const caller = await verifyFirebaseCaller(token);
  if (!caller || !caller.emailVerified) {
    sendJson(res, 401, { error: "Verified Google Sign-In required." });
    return null;
  }
  return caller;
}

async function handleApiCaptchaVerify(req, res) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`cap-ver:${ip}`, 20, 60000)) {
    sendJson(res, 429, { error: "Too many CAPTCHA attempts. Please wait a minute." });
    return;
  }
  let body;
  try { body = await readJsonSmall(req, 8 * 1024); } catch (_) { sendJson(res, 400, { error: "Invalid JSON." }); return; }
  const result = await verifyCaptchaResponse({
    challengeId: body.challengeId,
    answer: body.answer,
    externalToken: body.externalToken,
    ip
  });
  sendJson(res, result.ok ? 200 : 400, result);
}

async function handleSessionRegister(req, res) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`ses-reg:${ip}`, 30, 60000)) {
    sendJson(res, 429, { error: "Too many session requests." });
    return;
  }
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  let body = {};
  try { body = await readJsonSmall(req, 8 * 1024); } catch (_) {}
  try {
    const out = await registerOrTouchSession(caller, {
      sessionId: body.sessionId || "",
      userAgent: req.headers["user-agent"] || "",
      ip,
      captchaPassed: Boolean(body.captchaPassed)
    });
    sendJson(res, 200, { ok: true, ...out });
  } catch (err) {
    sendJson(res, err.statusCode || 500, { error: err.message, code: err.code || "SESSION_ERROR" });
  }
}

async function handleSessionsMine(req, res) {
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  try {
    const sessions = await listUserSessions(caller.uid);
    sendJson(res, 200, { ok: true, sessions });
  } catch (err) {
    sendJson(res, 500, { error: err.message });
  }
}

async function handleSessionRevoke(req, res) {
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  let body;
  try { body = await readJsonSmall(req, 4 * 1024); } catch (_) { sendJson(res, 400, { error: "Invalid JSON." }); return; }
  try {
    const out = await revokeSession(String(body.sessionId || ""), caller, body.reason || "Device logged out by user");
    sendJson(res, out.notFound ? 404 : 200, out);
  } catch (err) {
    sendJson(res, err.statusCode || 500, { error: err.message });
  }
}

async function handleSessionRevokeAll(req, res) {
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  try {
    const out = await revokeAllSessionsForUser(caller.uid, caller, "User logged out all devices");
    sendJson(res, 200, out);
  } catch (err) {
    sendJson(res, err.statusCode || 500, { error: err.message });
  }
}

async function handleAdminOverview(req, res) {
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  if (!caller.isSuperAdmin) { sendJson(res, 403, { error: "Super Admin access required." }); return; }
  try { sendJson(res, 200, { ok: true, ...(await getAdminOverview()) }); }
  catch (err) { sendJson(res, 500, { error: err.message }); }
}

async function handleAccountContact(req, res) {
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  let body;
  try { body = await readJsonSmall(req, 4 * 1024); } catch (_) { sendJson(res, 400, { error: "Invalid JSON." }); return; }
  try {
    const out = await saveConfidentialContact(caller, { phone: body.phone });
    sendJson(res, 200, out);
  } catch (err) { sendJson(res, err.statusCode || 500, { error: err.message }); }
}

async function handleAdminRestaurants(req, res, parsedUrl) {
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  if (!caller.isSuperAdmin) { sendJson(res, 403, { error: "Super Admin access required." }); return; }
  try {
    const restaurants = await listAdminRestaurants({
      q: parsedUrl.searchParams.get("q") || "",
      visibility: parsedUrl.searchParams.get("visibility") || "",
      sort: parsedUrl.searchParams.get("sort") || "newest"
    });
    sendJson(res, 200, { ok: true, total: restaurants.length, restaurants });
  } catch (err) { sendJson(res, 500, { error: err.message }); }
}

async function handleAdminAccounts(req, res, parsedUrl) {
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  if (!caller.isSuperAdmin) { sendJson(res, 403, { error: "Super Admin access required." }); return; }
  try {
    const accounts = await listAdminAccounts({
      role: parsedUrl.searchParams.get("role") || "",
      status: parsedUrl.searchParams.get("status") || "",
      q: parsedUrl.searchParams.get("q") || ""
    });
    sendJson(res, 200, { ok: true, accounts });
  } catch (err) { sendJson(res, 500, { error: err.message }); }
}

async function handleAdminAccountStatus(req, res) {
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  if (!caller.isSuperAdmin) { sendJson(res, 403, { error: "Super Admin access required." }); return; }
  let body;
  try { body = await readJsonSmall(req, 4 * 1024); } catch (_) { sendJson(res, 400, { error: "Invalid JSON." }); return; }
  try {
    const out = await setAccountStatus({
      targetUid: String(body.targetUid || ""),
      newStatus: String(body.status || ""),
      adminCaller: caller,
      reason: String(body.reason || "")
    });
    sendJson(res, 200, out);
  } catch (err) { sendJson(res, err.statusCode || 500, { error: err.message }); }
}

async function handleAdminSessionRevoke(req, res) {
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  if (!caller.isSuperAdmin) { sendJson(res, 403, { error: "Super Admin access required." }); return; }
  let body;
  try { body = await readJsonSmall(req, 4 * 1024); } catch (_) { sendJson(res, 400, { error: "Invalid JSON." }); return; }
  try {
    if (body.targetUid && body.all) {
      sendJson(res, 200, await revokeAllSessionsForUser(String(body.targetUid), caller, body.reason || "Force logout by Super Admin"));
    } else {
      const out = await revokeSession(String(body.sessionId || ""), caller, body.reason || "Remote logout by Super Admin");
      sendJson(res, out.notFound ? 404 : 200, out);
    }
  } catch (err) { sendJson(res, err.statusCode || 500, { error: err.message }); }
}

async function handleBillVerify(req, res) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`bill-ver:${ip}`, 20, 60000)) {
    sendJson(res, 429, { error: "Too many Bill ID checks. Wait a minute." });
    return;
  }
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  let body;
  try { body = await readJsonSmall(req, 4 * 1024); } catch (_) { sendJson(res, 400, { error: "Invalid JSON." }); return; }
  try {
    const out = await verifyBillForRating(body.billId, caller);
    sendJson(res, out.ok ? 200 : 400, out);
  } catch (err) { sendJson(res, 500, { error: err.message }); }
}

async function handleBillMarkReviewed(req, res) {
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  let body;
  try { body = await readJsonSmall(req, 4 * 1024); } catch (_) { sendJson(res, 400, { error: "Invalid JSON." }); return; }
  try { sendJson(res, 200, await markBillReviewed(body.billId, caller)); }
  catch (err) { sendJson(res, 500, { error: err.message }); }
}

async function handleTableRequestCreate(req, res) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`treq:${ip}`, 12, 60000)) {
    sendJson(res, 429, { error: "Please wait a moment before sending another request." });
    return;
  }
  let body;
  try { body = await readJsonSmall(req, 4 * 1024); } catch (_) { sendJson(res, 400, { error: "Invalid JSON." }); return; }
  try {
    const out = await createTableRequest({
      restaurantId: body.restaurantId,
      table: body.table,
      customerName: body.customerName,
      type: body.type,
      note: body.note,
      ip
    });
    sendJson(res, out.ok ? 200 : (out.status || 400), out);
  } catch (err) {
    sendJson(res, 500, { error: "Could not send table request." });
  }
}

async function handleTableRequestsList(req, res, parsedUrl) {
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  const rid = parsedUrl.searchParams.get("restaurantId") || "";
  try {
    const out = await listTableRequests(rid, caller);
    sendJson(res, out.ok ? 200 : (out.status || 400), out);
  } catch (err) {
    sendJson(res, 500, { error: "Could not load table requests." });
  }
}

async function handleTableRequestResolve(req, res) {
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  let body;
  try { body = await readJsonSmall(req, 4 * 1024); } catch (_) { sendJson(res, 400, { error: "Invalid JSON." }); return; }
  try {
    const out = await resolveTableRequest(body.id, caller);
    sendJson(res, out.ok ? 200 : (out.status || 400), out);
  } catch (err) {
    sendJson(res, 500, { error: "Could not resolve request." });
  }
}

async function handleAccountsMe(req, res) {
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  try {
    const out = await getCallerModeInfo(caller);
    sendJson(res, out.ok ? 200 : (out.status || 400), out);
  } catch (_) {
    sendJson(res, 500, { error: "Could not load account role." });
  }
}

async function handleAdminTeamGet(req, res) {
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  try {
    const out = await getAdminTeamInfo(caller);
    sendJson(res, out.ok ? 200 : (out.status || 403), out);
  } catch (_) {
    sendJson(res, 500, { error: "Could not load Admin team." });
  }
}

async function handleAdminTeamPost(req, res) {
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  let body;
  try { body = await readJsonSmall(req, 4 * 1024); } catch (_) { sendJson(res, 400, { error: "Invalid JSON." }); return; }
  try {
    const out = await manageAdminTeam(
      { action: body.action, email: body.email, oldEmail: body.oldEmail },
      caller,
      getClientIp(req)
    );
    sendJson(res, out.ok ? 200 : (out.status || 400), out);
  } catch (_) {
    sendJson(res, 500, { error: "Could not update Admin team." });
  }
}

async function handleOrderCreate(req, res) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`ord-ip:${ip}`, 15, 60000)) {
    sendJson(res, 429, { error: "Too many orders right now. Please wait a minute." });
    return;
  }
  const caller = await requireAuthCaller(req, res);
  if (!caller) return;
  if (!checkRateLimit(`ord-uid:${caller.uid}`, 15, 60000)) {
    sendJson(res, 429, { error: "Too many orders from this account. Please wait a minute." });
    return;
  }
  let body;
  try { body = await readJsonSmall(req, 64 * 1024); } catch (_) { sendJson(res, 400, { error: "Invalid JSON." }); return; }
  try {
    const out = await createServerOrder(
      {
        restaurantId: body.restaurantId,
        table: body.table,
        customerName: body.customerName,
        note: body.note,
        items: body.items
      },
      caller
    );
    sendJson(res, out.ok ? 200 : (out.status || 400), out);
  } catch (err) {
    console.error("Order creation error:", err?.message || err);
    sendJson(res, 500, { error: "Could not place order right now." });
  }
}

let cachedLogosModule = null;
async function getLogosModule() {
  if (!cachedLogosModule) cachedLogosModule = await import("./rms-logos.js");
  return cachedLogosModule;
}

async function handleBrandIcon(req, res, parsedUrl) {
  try {
    const rid = String(parsedUrl.searchParams.get("restaurant") || "").trim();
    const cfg = await getBrandLogoConfig(rid);
    if (cfg.logoId === "custom" && cfg.customLogoUrl) {
      const m = cfg.customLogoUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
      if (m) {
        const buf = Buffer.from(m[2], "base64");
        send(res, 200, m[1], buf, { "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" });
        return;
      }
    }
    const logosMod = await getLogosModule();
    const found = (logosMod.STUDIO_LOGOS || []).find(l => l.id === cfg.logoId) || logosMod.STUDIO_LOGOS[0];
    if (found?.url?.startsWith("data:image/svg+xml;utf8,")) {
      const svgStr = decodeURIComponent(found.url.slice("data:image/svg+xml;utf8,".length));
      send(res, 200, "image/svg+xml; charset=utf-8", svgStr, { "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" });
      return;
    }
    const assetRel = found?.url?.startsWith("/assets/") ? found.url.slice(1) : "assets/dineflow-cloche-192.png";
    const safeAsset = path.resolve(ROOT, assetRel);
    if (safeAsset.startsWith(path.join(ROOT, "assets") + path.sep) && fs.existsSync(safeAsset)) {
      const buf = fs.readFileSync(safeAsset);
      send(res, 200, "image/png", buf, { "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" });
      return;
    }
  } catch (_) {}
  try {
    const fallbackBuf = fs.readFileSync(path.join(ROOT, "assets", "dineflow-cloche-192.png"));
    send(res, 200, "image/png", fallbackBuf, { "Cache-Control": "public, max-age=300" });
  } catch (_) {
    send(res, 404, "text/plain; charset=utf-8", "Icon not found", { "Cache-Control": "no-store" });
  }
}

async function handleDynamicManifest(req, res, parsedUrl) {
  try {
    const rid = String(parsedUrl.searchParams.get("restaurant") || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
    const baseRaw = fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8");
    const manifest = JSON.parse(baseRaw);
    const cfg = await getBrandLogoConfig(rid);
    const q = new URLSearchParams({ v: cfg.versionHash || "1" });
    if (rid) q.set("restaurant", rid);
    const iconUrl = `/api/brand/icon?${q.toString()}`;
    const isCustomBinary = cfg.logoId === "custom" && cfg.customLogoUrl;
    const isClassicPng = ["cloche_gold", "dineflow_classic", "food_rate_badge"].includes(cfg.logoId);
    const iconType = isCustomBinary
      ? (cfg.customLogoUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,/)?.[1] || "image/png")
      : (isClassicPng ? "image/png" : "image/svg+xml");

    manifest.name = cfg.brandName || "DineFlow";
    manifest.short_name = String(cfg.brandName || "DineFlow").slice(0, 20);
    manifest.id = rid ? `/?restaurant=${rid}` : "/";
    manifest.start_url = rid ? `/?restaurant=${rid}` : "/";
    manifest.icons = iconType === "image/svg+xml"
      ? [
          { src: iconUrl, sizes: "any", type: "image/svg+xml", purpose: "any" },
          { src: iconUrl, sizes: "192x192 512x512", type: "image/svg+xml", purpose: "maskable" }
        ]
      : [
          { src: iconUrl, sizes: "192x192", type: iconType, purpose: "any" },
          { src: iconUrl, sizes: "512x512", type: iconType, purpose: "any" },
          { src: iconUrl, sizes: "192x192", type: iconType, purpose: "maskable" }
        ];
    if (Array.isArray(manifest.shortcuts)) {
      manifest.shortcuts = manifest.shortcuts.map(sc => ({ ...sc, icons: [{ src: iconUrl, sizes: isClassicPng ? "192x192" : "any" }] }));
    }
    send(res, 200, "application/manifest+json; charset=utf-8", JSON.stringify(manifest), { "Cache-Control": "no-cache, must-revalidate" });
  } catch (_) {
    try {
      const baseRaw = fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8");
      send(res, 200, "application/manifest+json; charset=utf-8", baseRaw, { "Cache-Control": "no-cache, must-revalidate" });
    } catch (__) {
      send(res, 500, "text/plain; charset=utf-8", "Manifest unavailable", { "Cache-Control": "no-store" });
    }
  }
}

const server = http.createServer((req, res) => {
  const reqMethod = req.method || "GET";
  const rawUrl = req.url || "/";
  if (rawUrl.length > 4096) {
    send(res, 414, "text/plain; charset=utf-8", "URI Too Long", { "Cache-Control": "no-store" });
    return;
  }

  let parsedUrl;
  let pathname = "/";
  try {
    parsedUrl = new URL(rawUrl, "http://localhost");
    pathname = decodeURIComponent(parsedUrl.pathname);
  } catch (_) {
    send(res, 400, "text/plain; charset=utf-8", "Bad Request", { "Cache-Control": "no-store" });
    return;
  }

  if (pathname.includes("\0") || pathname.includes("..")) {
    send(res, 400, "text/plain; charset=utf-8", "Bad Request", { "Cache-Control": "no-store" });
    return;
  }

  // API Routes
  if (pathname === "/api/maps-config" && reqMethod === "GET") {
    sendJson(res, 200, {
      apiKey: process.env.GOOGLE_MAPS_CLIENT_KEY || "",
      mapId: process.env.GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID",
      geocodeAvailable: Boolean(process.env.GOOGLE_MAPS_API_KEY)
    });
    return;
  }

  if (pathname === "/api/ai-status" && reqMethod === "GET") {
    sendJson(res, 200, {
      aiConfigured: Boolean(process.env.GEMINI_API_KEY),
      engine: process.env.GEMINI_API_KEY ? "gemini" : "rules"
    });
    return;
  }

  if (pathname === "/api/app-version" && reqMethod === "GET") {
    const versionFile = path.join(ROOT, "app-version.json");
    fs.readFile(versionFile, "utf8", (err, raw) => {
      if (err) {
        sendJson(res, 500, { error: "Version info unavailable." });
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        sendJson(res, 200, parsed);
      } catch (_) {
        sendJson(res, 500, { error: "Invalid version metadata." });
      }
    });
    return;
  }

  if (pathname === "/api/nutrition/status" && reqMethod === "GET") {
    sendJson(res, 200, getNutritionProviderStatus());
    return;
  }

  if (pathname === "/api/nutrition/analyze" && reqMethod === "POST") {
    handleApiNutritionAnalyze(req, res);
    return;
  }

  if (pathname === "/api/geocode" && reqMethod === "GET") {
    handleApiGeocode(req, res, parsedUrl);
    return;
  }

  if (pathname === "/api/recommendations" && reqMethod === "POST") {
    handleApiRecommendations(req, res);
    return;
  }

  if (pathname === "/api/expand-map-link" && reqMethod === "GET") {
    handleApiExpandMapLink(req, res, parsedUrl);
    return;
  }

  if (pathname === "/api/payments/razorpay/status" && reqMethod === "GET") {
    const rid = String(parsedUrl.searchParams.get("restaurantId") || "").trim();
    sendJson(res, 200, getRazorpayConfigStatus(rid));
    return;
  }

  if (pathname === "/api/payments/razorpay/create-qr" && reqMethod === "POST") {
    handleRazorpayCreateQr(req, res);
    return;
  }

  if (pathname === "/api/payments/razorpay/qr-status" && reqMethod === "GET") {
    handleRazorpayQrStatus(req, res, parsedUrl);
    return;
  }

  if (pathname === "/api/payments/razorpay/webhook" && reqMethod === "POST") {
    handleRazorpayWebhook(req, res);
    return;
  }

  if (pathname === "/api/captcha/config" && reqMethod === "GET") { sendJson(res, 200, getCaptchaConfig()); return; }
  if (pathname === "/api/captcha/challenge" && reqMethod === "GET") {
    if (!checkRateLimit(`cap-ch:${getClientIp(req)}`, 30, 60000)) { sendJson(res, 429, { error: "Too many CAPTCHA requests." }); return; }
    sendJson(res, 200, createCaptchaChallenge());
    return;
  }
  if (pathname === "/api/captcha/verify" && reqMethod === "POST") { handleApiCaptchaVerify(req, res); return; }
  if (pathname === "/api/sessions/register" && reqMethod === "POST") { handleSessionRegister(req, res); return; }
  if (pathname === "/api/sessions/mine" && reqMethod === "GET") { handleSessionsMine(req, res); return; }
  if (pathname === "/api/sessions/revoke" && reqMethod === "POST") { handleSessionRevoke(req, res); return; }
  if (pathname === "/api/sessions/revoke-all" && reqMethod === "POST") { handleSessionRevokeAll(req, res); return; }
  if (pathname === "/api/accounts/contact" && reqMethod === "POST") { handleAccountContact(req, res); return; }
  if (pathname === "/api/admin/overview" && reqMethod === "GET") { handleAdminOverview(req, res); return; }
  if (pathname === "/api/admin/restaurants" && reqMethod === "GET") { handleAdminRestaurants(req, res, parsedUrl); return; }
  if (pathname === "/api/admin/accounts" && reqMethod === "GET") { handleAdminAccounts(req, res, parsedUrl); return; }
  if (pathname === "/api/admin/accounts/status" && reqMethod === "POST") { handleAdminAccountStatus(req, res); return; }
  if (pathname === "/api/admin/sessions/revoke" && reqMethod === "POST") { handleAdminSessionRevoke(req, res); return; }
  if (pathname === "/api/bills/verify" && reqMethod === "POST") { handleBillVerify(req, res); return; }
  if (pathname === "/api/bills/mark-reviewed" && reqMethod === "POST") { handleBillMarkReviewed(req, res); return; }
  if (pathname === "/api/table/request" && reqMethod === "POST") { handleTableRequestCreate(req, res); return; }
  if (pathname === "/api/table/requests" && reqMethod === "GET") { handleTableRequestsList(req, res, parsedUrl); return; }
  if (pathname === "/api/table/requests/resolve" && reqMethod === "POST") { handleTableRequestResolve(req, res); return; }
  if (pathname === "/api/accounts/me" && reqMethod === "GET") { handleAccountsMe(req, res); return; }
  if (pathname === "/api/admin/team" && reqMethod === "GET") { handleAdminTeamGet(req, res); return; }
  if (pathname === "/api/admin/team" && reqMethod === "POST") { handleAdminTeamPost(req, res); return; }
  if (pathname === "/api/orders/create" && reqMethod === "POST") { handleOrderCreate(req, res); return; }
  if (pathname === "/api/push/public-key" && reqMethod === "GET") {
    pushEngine.getPublicKey()
      .then(publicKey => sendJson(res, 200, { ok: true, publicKey }))
      .catch(() => sendJson(res, 500, { error: "Could not load push public key." }));
    return;
  }
  if (pathname === "/api/push/subscribe" && reqMethod === "POST") {
    (async () => {
      const caller = await requireAuthCaller(req, res);
      if (!caller) return;
      if (!checkRateLimit(`push-sub:${caller.uid}`, 20, 60000)) { sendJson(res, 429, { error: "Too many push updates." }); return; }
      let body;
      try { body = await readJsonSmall(req, 8 * 1024); } catch (_) { sendJson(res, 400, { error: "Invalid JSON." }); return; }
      try {
        const out = await pushEngine.saveSubscription(caller, {
          subscription: body.subscription,
          prefs: body.prefs,
          userAgent: req.headers["user-agent"] || ""
        });
        sendJson(res, 200, out);
      } catch (err) {
        sendJson(res, err.statusCode || 500, { error: err.message || "Could not save push subscription." });
      }
    })();
    return;
  }
  if (pathname === "/api/push/prefs" && reqMethod === "POST") {
    (async () => {
      const caller = await requireAuthCaller(req, res);
      if (!caller) return;
      if (!checkRateLimit(`push-prefs:${caller.uid}`, 30, 60000)) { sendJson(res, 429, { error: "Too many preference updates." }); return; }
      let body;
      try { body = await readJsonSmall(req, 4 * 1024); } catch (_) { sendJson(res, 400, { error: "Invalid JSON." }); return; }
      try {
        const out = await pushEngine.updateSubscriptionPrefs(caller, { endpoint: body.endpoint, prefs: body.prefs });
        sendJson(res, 200, out);
      } catch (err) {
        sendJson(res, err.statusCode || 500, { error: err.message || "Could not update push preferences." });
      }
    })();
    return;
  }
  if (pathname === "/api/push/unsubscribe" && reqMethod === "POST") {
    (async () => {
      const caller = await requireAuthCaller(req, res);
      if (!caller) return;
      let body = {};
      try { body = await readJsonSmall(req, 4 * 1024); } catch (_) {}
      try {
        sendJson(res, 200, await pushEngine.removeSubscription(caller, { endpoint: body.endpoint }));
      } catch (err) {
        sendJson(res, 500, { error: "Could not remove subscription." });
      }
    })();
    return;
  }
  if (pathname === "/api/push/test" && reqMethod === "POST") {
    (async () => {
      const caller = await requireAuthCaller(req, res);
      if (!caller) return;
      if (!checkRateLimit(`push-test:${caller.uid}`, 8, 60000)) { sendJson(res, 429, { error: "Please wait a moment before sending another test push." }); return; }
      try {
        const out = await pushEngine.sendPushToUsers([caller.uid], {
          type: "order",
          title: "Test Closed-App Alert · Table 5",
          body: "Your closed-app pop-up notification with custom vibration is working!",
          view: "orders",
          tag: `dineflow-test-push-${Date.now()}`
        });
        sendJson(res, 200, out);
      } catch (err) {
        sendJson(res, 500, { error: "Could not send test push notification." });
      }
    })();
    return;
  }
  if (pathname === "/api/push/notify-event" && reqMethod === "POST") {
    (async () => {
      const caller = await requireAuthCaller(req, res);
      if (!caller) return;
      if (!checkRateLimit(`push-ev:${caller.uid}`, 20, 60000)) { sendJson(res, 429, { error: "Too many notifications." }); return; }
      let body;
      try { body = await readJsonSmall(req, 4 * 1024); } catch (_) { sendJson(res, 400, { error: "Invalid JSON." }); return; }
      try {
        const out = await pushEngine.notifyVerifiedEvent(caller, {
          eventType: body.eventType,
          restaurantId: body.restaurantId,
          refId: body.refId
        });
        sendJson(res, out.ok ? 200 : (out.status || 400), out);
      } catch (_) {
        sendJson(res, 500, { error: "Could not send push notification." });
      }
    })();
    return;
  }
  if (pathname === "/api/brand/icon" && (reqMethod === "GET" || reqMethod === "HEAD")) { handleBrandIcon(req, res, parsedUrl); return; }
  if (pathname === "/manifest.json" && (reqMethod === "GET" || reqMethod === "HEAD")) { handleDynamicManifest(req, res, parsedUrl); return; }

  if (pathname.startsWith("/api/")) {
    sendJson(res, 404, { error: "API endpoint not found." });
    return;
  }

  if (reqMethod !== "GET" && reqMethod !== "HEAD") {
    send(res, 405, "text/plain; charset=utf-8", "Method Not Allowed", { "Cache-Control": "no-store" });
    return;
  }

  if (pathname === "/.well-known/assetlinks.json") {
    const buf = Buffer.from(ASSET_LINKS_JSON, "utf8");
    const extra = {
      "Cross-Origin-Resource-Policy": "cross-origin",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=3600"
    };
    if (reqMethod === "HEAD") {
      res.writeHead(200, {
        ...BASE_SECURITY_HEADERS,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": String(buf.length),
        ...extra
      });
      res.end();
      return;
    }
    send(res, 200, "application/json; charset=utf-8", buf, extra);
    return;
  }

  if (VENDOR_FILES.has(pathname)) {
    const vendorPath = VENDOR_FILES.get(pathname);
    loadCachedAsset(vendorPath, (err, entry) => {
      if (err) {
        send(res, 404, "text/plain; charset=utf-8", "Not Found", { "Cache-Control": "no-store" });
        return;
      }
      const acceptEncoding = String(req.headers["accept-encoding"] || "");
      const useGzip = Boolean(entry.gzip && /\bgzip\b/i.test(acceptEncoding));
      const payload = useGzip ? entry.gzip : entry.raw;
      const extraHeaders = { "Cache-Control": "public, max-age=86400" };
      if (entry.gzip) extraHeaders["Vary"] = "Accept-Encoding";
      if (useGzip) extraHeaders["Content-Encoding"] = "gzip";
      if (reqMethod === "HEAD") {
        res.writeHead(200, {
          ...BASE_SECURITY_HEADERS,
          "Content-Type": "text/javascript; charset=utf-8",
          "Content-Length": String(payload.length),
          ...extraHeaders
        });
        res.end();
        return;
      }
      send(res, 200, "text/javascript; charset=utf-8", payload, extraHeaders);
    });
    return;
  }

  if (pathname === "/favicon.ico") {
    pathname = "/assets/dineflow-cloche-192.png";
  }

  if (pathname === "/") pathname = "/index.html";

  const isAllowedAsset =
    pathname.startsWith("/assets/") &&
    /^\/assets\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|svg)$/i.test(pathname);
  const isAllowedI18n =
    pathname.startsWith("/i18n/") &&
    /^\/i18n\/(en|te|hi|ta|kn|ml|mr|bn|gu|pa)\.json$/i.test(pathname);
  const isApkDownload = pathname === "/download/DineFlow.apk";

  if (!PUBLIC_FILES.has(pathname) && !isAllowedAsset && !isAllowedI18n && !isApkDownload) {
    send(res, 404, "text/plain; charset=utf-8", "Not Found", { "Cache-Control": "no-store" });
    return;
  }

  const filePath = path.resolve(ROOT, "." + pathname);
  if (!filePath.startsWith(ROOT + path.sep)) {
    send(res, 403, "text/plain; charset=utf-8", "Forbidden", { "Cache-Control": "no-store" });
    return;
  }

  loadCachedAsset(filePath, (err, entry) => {
    if (err) {
      send(
        res,
        err.code === "ENOENT" ? 404 : 500,
        "text/plain; charset=utf-8",
        err.code === "ENOENT" ? "Not Found" : "Internal Error",
        { "Cache-Control": "no-store" }
      );
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    let mime = MIME_TYPES[ext] || "application/octet-stream";
    const extraHeaders = {};

    if (pathname === "/manifest.json") {
      mime = "application/manifest+json; charset=utf-8";
      extraHeaders["Cache-Control"] = "no-cache, must-revalidate";
    } else if (pathname === "/sw.js") {
      extraHeaders["Service-Worker-Allowed"] = "/";
      extraHeaders["Cache-Control"] = "no-cache, no-store, must-revalidate";
    } else if (isApkDownload) {
      mime = "application/vnd.android.package-archive";
      extraHeaders["Content-Disposition"] = 'attachment; filename="DineFlow.apk"';
      extraHeaders["Cache-Control"] = "no-cache, must-revalidate";
    } else if (isAllowedAsset || isAllowedI18n) {
      extraHeaders["Cache-Control"] = rawUrl.includes("?v=") ? "public, max-age=86400" : "no-cache, must-revalidate";
    } else if (pathname === "/style.css" || pathname === "/rms-ui.css" || pathname === "/rms-studio.css" || pathname === "/rms-studio.js" || pathname === "/rms-studio-themes.js" || pathname === "/rms-logos.js" || pathname === "/rms-anim.css" || pathname === "/rms-anim.js" || pathname === "/rms-accounts.css" || pathname === "/rms-accounts.js" || pathname === "/script.js" || pathname === "/rms-app.js" || pathname === "/rms-data.js" || pathname === "/rms-i18n.js" || pathname === "/firebase.js" || pathname === "/maps-shim.js") {
      extraHeaders["Cache-Control"] = rawUrl.includes("?v=") ? "public, max-age=86400" : "no-cache, must-revalidate";
    } else {
      extraHeaders["Cache-Control"] = "no-cache, must-revalidate";
    }

    const acceptEncoding = String(req.headers["accept-encoding"] || "");
    const useGzip = Boolean(entry.gzip && /\bgzip\b/i.test(acceptEncoding));
    const payload = useGzip ? entry.gzip : entry.raw;
    if (entry.gzip) {
      extraHeaders["Vary"] = "Accept-Encoding";
    }
    if (useGzip) {
      extraHeaders["Content-Encoding"] = "gzip";
    }

    if (reqMethod === "HEAD") {
      res.writeHead(200, {
        ...BASE_SECURITY_HEADERS,
        "Content-Type": mime,
        "Content-Length": String(payload.length),
        ...extraHeaders
      });
      res.end();
      return;
    }
    send(res, 200, mime, payload, extraHeaders);
  });
});

server.headersTimeout = 15000;
server.requestTimeout = 30000;
server.keepAliveTimeout = 5000;

server.listen(PORT, "0.0.0.0", () => {
  console.log(`DineFlow serving on port ${PORT}`);
});
