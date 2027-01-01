"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { createPushEngine } = require("./push-engine");

const ROOT = __dirname;
const PRIMARY_ADMIN_UID = "5xKyzjD1z5X5FXBpirKxnaYebNu1";
const PRIMARY_ADMIN_EMAIL = "srimanthojusaiteja34@gmail.com";
const EPHEMERAL_HMAC_SECRET = crypto.randomBytes(32).toString("hex");
const RATING_WINDOW_DAYS = Math.max(1, Math.min(90, Number(process.env.BILL_RATING_WINDOW_DAYS) || 14));

// In-memory single-use CAPTCHA nonce store (bounded to prevent memory growth)
const usedCaptchaNonces = new Map();
function pruneNonces() {
  const now = Date.now();
  if (usedCaptchaNonces.size < 2000) return;
  for (const [k, exp] of usedCaptchaNonces.entries()) {
    if (exp < now) usedCaptchaNonces.delete(k);
  }
}

let cachedFirebaseCfg = null;
function getFirebaseConfig() {
  if (cachedFirebaseCfg) return cachedFirebaseCfg;
  try {
    cachedFirebaseCfg = JSON.parse(fs.readFileSync(path.join(ROOT, "firebase-applet-config.json"), "utf8"));
  } catch (_) {
    cachedFirebaseCfg = { projectId: "majestic-text-p4flp", firestoreDatabaseId: "restaurantrate-db", apiKey: "" };
  }
  return cachedFirebaseCfg;
}

function getCaptchaSecret() {
  return String(process.env.CAPTCHA_HMAC_SECRET || "").trim() || EPHEMERAL_HMAC_SECRET;
}

function getCaptchaConfig() {
  if (process.env.TURNSTILE_SECRET_KEY) return { provider: "turnstile", configured: true };
  if (process.env.RECAPTCHA_SECRET_KEY) return { provider: "recaptcha", configured: true };
  return { provider: "hmac-challenge", configured: true };
}

function createCaptchaChallenge() {
  const a = crypto.randomInt(2, 16);
  const b = crypto.randomInt(2, 12);
  const op = crypto.randomInt(0, 2) === 0 ? "+" : "-";
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  const answer = op === "+" ? hi + lo : hi - lo;
  const nonce = crypto.randomBytes(10).toString("hex");
  const expiresAt = Date.now() + 5 * 60 * 1000;
  const payload = `${nonce}:${answer}:${expiresAt}`;
  const signature = crypto.createHmac("sha256", getCaptchaSecret()).update(payload).digest("hex");
  const token = Buffer.from(`${nonce}:${expiresAt}:${signature}`).toString("base64url");
  return {
    provider: getCaptchaConfig().provider,
    challengeId: token,
    prompt: `Security check: What is ${hi} ${op} ${lo}?`,
    accessibleHint: op === "+" ? `Add ${hi} and ${lo}` : `Subtract ${lo} from ${hi}`,
    expiresAt
  };
}

async function verifyCaptchaResponse({ challengeId = "", answer = "", externalToken = "", ip = "" }) {
  const cfg = getCaptchaConfig();
  if (cfg.provider === "turnstile" && externalToken) {
    try {
      const form = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY, response: String(externalToken), remoteip: String(ip || "") });
      const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
      const d = await r.json().catch(() => ({}));
      return { ok: Boolean(d.success), provider: "turnstile" };
    } catch (_) {
      return { ok: false, error: "CAPTCHA verification unavailable." };
    }
  }
  if (cfg.provider === "recaptcha" && externalToken) {
    try {
      const form = new URLSearchParams({ secret: process.env.RECAPTCHA_SECRET_KEY, response: String(externalToken), remoteip: String(ip || "") });
      const r = await fetch("https://www.google.com/recaptcha/api/siteverify", { method: "POST", body: form });
      const d = await r.json().catch(() => ({}));
      return { ok: Boolean(d.success), provider: "recaptcha" };
    } catch (_) {
      return { ok: false, error: "CAPTCHA verification unavailable." };
    }
  }

  // Fallback: server-signed HMAC single-use challenge
  if (!challengeId || answer === "" || answer === null || answer === undefined) {
    return { ok: false, error: "Please complete the CAPTCHA check." };
  }
  let decoded;
  try {
    decoded = Buffer.from(String(challengeId), "base64url").toString("utf8");
  } catch (_) {
    return { ok: false, error: "Invalid CAPTCHA challenge." };
  }
  const parts = decoded.split(":");
  if (parts.length !== 3) return { ok: false, error: "Malformed CAPTCHA token." };
  const [nonce, expStr, providedSig] = parts;
  const expiresAt = Number(expStr);
  if (!nonce || !Number.isFinite(expiresAt) || Date.now() > expiresAt) {
    return { ok: false, error: "CAPTCHA expired. Please try a new challenge." };
  }
  if (usedCaptchaNonces.has(nonce)) {
    return { ok: false, error: "CAPTCHA already used. Please refresh challenge." };
  }
  const ansNum = Number(String(answer).trim());
  if (!Number.isInteger(ansNum)) {
    return { ok: false, error: "Incorrect CAPTCHA answer." };
  }
  const expectedSig = crypto.createHmac("sha256", getCaptchaSecret()).update(`${nonce}:${ansNum}:${expiresAt}`).digest("hex");
  const aBuf = Buffer.from(expectedSig, "hex");
  const bBuf = Buffer.from(String(providedSig || ""), "hex");
  if (aBuf.length !== bBuf.length || !crypto.timingSafeEqual(aBuf, bBuf)) {
    return { ok: false, error: "Incorrect CAPTCHA answer. A new challenge is ready." };
  }
  pruneNonces();
  usedCaptchaNonces.set(nonce, expiresAt);
  return { ok: true, provider: "hmac-challenge" };
}

// Verify Firebase Auth ID Token via Google Identity Toolkit
async function verifyFirebaseCaller(idToken) {
  const token = String(idToken || "").trim();
  if (!token || token.length > 4096) return null;
  const apiKey = getFirebaseConfig().apiKey;
  if (!apiKey) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token }),
      signal: controller.signal
    });
    if (!res.ok) return null;
    const data = await res.json();
    const user = Array.isArray(data?.users) ? data.users[0] : null;
    if (!user || !user.localId) return null;
    const uid = String(user.localId);
    const email = String(user.email || "");
    const emailVerified = Boolean(user.emailVerified);
    const isPrimaryAdmin = uid === PRIMARY_ADMIN_UID && email.toLowerCase() === PRIMARY_ADMIN_EMAIL && emailVerified;
    let isDelegatedAdmin = false;
    if (!isPrimaryAdmin && emailVerified && email) {
      try {
        const extra = await getExtraAdminEmails();
        isDelegatedAdmin = extra.includes(email.toLowerCase());
      } catch (_) {}
    }
    const isSuperAdmin = isPrimaryAdmin || isDelegatedAdmin;
    return {
      uid,
      email,
      emailVerified,
      displayName: String(user.displayName || email.split("@")[0] || "User").slice(0, 60),
      isPrimaryAdmin,
      isDelegatedAdmin,
      isSuperAdmin
    };
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Cloud Run Metadata Server ADC Token (cached)
let cachedAdc = { token: "", expiresAt: 0 };
async function getMetadataAccessToken() {
  if (cachedAdc.token && Date.now() < cachedAdc.expiresAt - 60000) return cachedAdc.token;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", {
      headers: { "Metadata-Flavor": "Google" },
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`Metadata token unavailable (HTTP ${res.status})`);
    const data = await res.json();
    if (!data?.access_token) throw new Error("Missing access_token");
    cachedAdc = { token: data.access_token, expiresAt: Date.now() + (Number(data.expires_in) || 300) * 1000 };
    return cachedAdc.token;
  } finally {
    clearTimeout(timer);
  }
}

function getDbBaseUrl() {
  const { projectId, firestoreDatabaseId } = getFirebaseConfig();
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;
}

function fromFsValue(v) {
  if (!v || typeof v !== "object") return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return Boolean(v.booleanValue);
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (Array.isArray(v.arrayValue?.values) ? v.arrayValue.values : []).map(fromFsValue);
  if ("mapValue" in v) {
    const out = {};
    for (const [k, val] of Object.entries(v.mapValue?.fields || {})) out[k] = fromFsValue(val);
    return out;
  }
  return undefined;
}

function toFsValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFsValue) } };
  if (typeof v === "object") {
    const fields = {};
    for (const [k, val] of Object.entries(v)) {
      if (val !== undefined) fields[k] = toFsValue(val);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(v) };
}

function decodeDoc(doc) {
  if (!doc || !doc.name) return null;
  const id = doc.name.split("/").pop();
  const out = { id };
  for (const [k, v] of Object.entries(doc.fields || {})) out[k] = fromFsValue(v);
  return out;
}

async function fsGet(col, docId) {
  const token = await getMetadataAccessToken();
  const safeCol = String(col || "").split("/").filter(Boolean).map(encodeURIComponent).join("/");
  const res = await fetch(`${getDbBaseUrl()}/${safeCol}/${encodeURIComponent(docId)}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore GET ${col}/${docId} failed (${res.status})`);
  return decodeDoc(await res.json());
}

async function fsDelete(col, docId) {
  const token = await getMetadataAccessToken();
  const safeCol = String(col || "").split("/").filter(Boolean).map(encodeURIComponent).join("/");
  const res = await fetch(`${getDbBaseUrl()}/${safeCol}/${encodeURIComponent(docId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok && res.status !== 404) throw new Error(`Firestore DELETE ${col}/${docId} failed (${res.status})`);
}

async function fsList(col, pageSize = 200) {
  const token = await getMetadataAccessToken();
  const res = await fetch(`${getDbBaseUrl()}/${encodeURIComponent(col)}?pageSize=${Math.min(300, pageSize)}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Firestore LIST ${col} failed (${res.status})`);
  const data = await res.json().catch(() => ({}));
  return (Array.isArray(data?.documents) ? data.documents : []).map(decodeDoc).filter(Boolean);
}

async function fsPatch(col, docId, updates) {
  const token = await getMetadataAccessToken();
  const keys = Object.keys(updates || {});
  if (!keys.length) return;
  const mask = keys.map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join("&");
  const fields = {};
  for (const k of keys) fields[k] = toFsValue(updates[k]);
  const res = await fetch(`${getDbBaseUrl()}/${encodeURIComponent(col)}/${encodeURIComponent(docId)}?${mask}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ fields })
  });
  if (!res.ok) throw new Error(`Firestore PATCH ${col}/${docId} failed (${res.status})`);
}

const pushEngine = createPushEngine({ fsGet, fsList, fsPatch, fsDelete });

function parseUserAgent(uaRaw = "") {
  const ua = String(uaRaw || "");
  let deviceType = "Desktop";
  if (/iPad|Tablet/i.test(ua)) deviceType = "Tablet";
  else if (/Android/i.test(ua)) deviceType = "Android Phone";
  else if (/iPhone|iPod/i.test(ua)) deviceType = "iPhone";

  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Chrome\//i.test(ua)) browser = "Chrome";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/wv\)|DineFlow/i.test(ua)) browser = "DineFlow App";

  let os = "Unknown OS";
  if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad|iOS/i.test(ua)) os = "iOS";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac OS X/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  return { deviceType, browser, os };
}

function makeShortId(prefix) {
  return `${prefix}_${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
}

async function logAuthEvent({ uid, email, role, event, details = "", ip = "", actorUid = "" }) {
  try {
    const id = makeShortId("EVT");
    await fsPatch("authEvents", id, {
      id,
      uid: String(uid || ""),
      email: String(email || "").slice(0, 120),
      role: String(role || "customer"),
      event: String(event || "activity").slice(0, 60),
      details: String(details || "").slice(0, 260),
      ipHash: ip ? crypto.createHash("sha256").update(String(ip)).digest("hex").slice(0, 16) : "",
      actorUid: String(actorUid || uid || ""),
      createdAt: new Date().toISOString()
    });
  } catch (_) {}
}

async function resolveUserRole(caller) {
  if (caller.isSuperAdmin) return "super_admin";
  try {
    const approved = await fsGet("approvedOwners", caller.uid);
    if (approved && (approved.status || "active") === "active") return "owner";
  } catch (_) {}
  return "customer";
}

async function registerOrTouchSession(caller, { sessionId = "", userAgent = "", ip = "", captchaPassed = false }) {
  const existingAcc = await fsGet("accountDirectory", caller.uid).catch(() => null);
  if (existingAcc && (existingAcc.status === "suspended" || existingAcc.status === "deactivated")) {
    await logAuthEvent({ uid: caller.uid, email: caller.email, role: existingAcc.role, event: "blocked_login_suspended", ip });
    const isRevoked = existingAcc.status === "deactivated";
    const err = new Error(
      isRevoked
        ? "Your access has been revoked by Admin. Please contact the platform Admin to restore access."
        : "Your access has been suspended by Admin. Your restaurant and menu remain saved safely until Admin reactivates your account."
    );
    err.statusCode = 403;
    err.code = isRevoked ? "ACCOUNT_REVOKED" : "ACCOUNT_SUSPENDED";
    throw err;
  }

  // Cross-check approvedOwners so direct Owner Portal suspensions block login immediately
  if (!caller.isSuperAdmin) {
    const approvedDoc = await fsGet("approvedOwners", caller.uid).catch(() => null);
    if (approvedDoc && approvedDoc.status === "suspended") {
      await logAuthEvent({ uid: caller.uid, email: caller.email, role: "owner", event: "blocked_login_suspended", ip });
      const err = new Error("Your access has been suspended by Admin. Your restaurant and menu remain saved safely until Admin reactivates your account.");
      err.statusCode = 403;
      err.code = "ACCOUNT_SUSPENDED";
      throw err;
    }
  }

  const role = await resolveUserRole(caller);
  const nowIso = new Date().toISOString();
  const uniqueId = existingAcc?.uniqueId || (
    role === "super_admin" ? "DF-ADMIN-01"
      : role === "owner" ? `DF-OWN-${caller.uid.slice(0, 6).toUpperCase()}`
        : `DF-CUS-${caller.uid.slice(0, 6).toUpperCase()}`
  );

  await fsPatch("accountDirectory", caller.uid, {
    uid: caller.uid,
    uniqueId,
    email: caller.email,
    displayName: caller.displayName,
    role,
    status: existingAcc?.status || "active",
    lastLoginAt: nowIso,
    createdAt: existingAcc?.createdAt || nowIso,
    updatedAt: nowIso
  });

  const cleanSid = /^[a-zA-Z0-9_-]{8,80}$/.test(String(sessionId || "")) ? String(sessionId) : makeShortId("SES");
  const existingSes = await fsGet("authSessions", cleanSid).catch(() => null);
  if (existingSes && existingSes.uid === caller.uid && existingSes.status === "revoked") {
    const err = new Error("This device session was logged out remotely. Please sign in again.");
    err.statusCode = 401;
    err.code = "SESSION_REVOKED";
    throw err;
  }

  const { deviceType, browser, os } = parseUserAgent(userAgent);
  const isNew = !existingSes || existingSes.uid !== caller.uid;
  const sessionData = {
    id: cleanSid,
    uid: caller.uid,
    email: caller.email,
    displayName: caller.displayName,
    role,
    deviceType,
    browser,
    os,
    status: "active",
    captchaVerified: Boolean(captchaPassed || existingSes?.captchaVerified),
    createdAt: isNew ? nowIso : (existingSes.createdAt || nowIso),
    lastActiveAt: nowIso
  };
  await fsPatch("authSessions", cleanSid, sessionData);
  if (isNew) {
    await logAuthEvent({ uid: caller.uid, email: caller.email, role, event: "device_login", details: `${deviceType} · ${browser} (${os})`, ip });
  }
  return { session: sessionData, role, uniqueId, status: existingAcc?.status || "active" };
}

async function listUserSessions(uid) {
  const all = await fsList("authSessions", 250);
  return all
    .filter(s => s.uid === uid)
    .sort((a, b) => String(b.lastActiveAt || "").localeCompare(String(a.lastActiveAt || "")));
}

async function revokeSession(sessionId, actorCaller, reason = "Remote logout") {
  const ses = await fsGet("authSessions", sessionId);
  if (!ses) return { ok: false, notFound: true };
  if (!actorCaller.isSuperAdmin && ses.uid !== actorCaller.uid) {
    const err = new Error("Forbidden: cannot terminate another user's device.");
    err.statusCode = 403;
    throw err;
  }
  const nowIso = new Date().toISOString();
  await fsPatch("authSessions", sessionId, {
    status: "revoked",
    revokedAt: nowIso,
    revokedBy: actorCaller.uid,
    revokeReason: String(reason || "Remote logout").slice(0, 120)
  });
  await logAuthEvent({
    uid: ses.uid,
    email: ses.email,
    role: ses.role,
    event: "session_revoked",
    details: `${ses.deviceType} · ${ses.browser} (${reason})`,
    actorUid: actorCaller.uid
  });
  return { ok: true, sessionId, revokedAt: nowIso };
}

async function revokeAllSessionsForUser(targetUid, actorCaller, reason = "Logout all devices") {
  if (!actorCaller.isSuperAdmin && targetUid !== actorCaller.uid) {
    const err = new Error("Forbidden.");
    err.statusCode = 403;
    throw err;
  }
  const sessions = await listUserSessions(targetUid);
  const active = sessions.filter(s => s.status === "active");
  const nowIso = new Date().toISOString();
  for (const s of active) {
    await fsPatch("authSessions", s.id, {
      status: "revoked",
      revokedAt: nowIso,
      revokedBy: actorCaller.uid,
      revokeReason: String(reason).slice(0, 120)
    });
  }
  if (actorCaller.isSuperAdmin && targetUid !== actorCaller.uid) {
    try {
      const approvedDoc = await fsGet("approvedOwners", targetUid);
      if (approvedDoc) {
        await fsPatch("approvedOwners", targetUid, {
          forceLogoutAt: nowIso,
          forceLogoutReason: String(reason || "Logged out remotely by Admin.").slice(0, 140)
        });
      }
    } catch (_) {}
  }
  await logAuthEvent({
    uid: targetUid,
    email: active[0]?.email || "",
    role: active[0]?.role || "",
    event: "sessions_revoked_all",
    details: `Revoked ${active.length} device(s) — ${reason}`,
    actorUid: actorCaller.uid
  });
  return { ok: true, revokedCount: active.length };
}

async function getAdminOverview() {
  const [accounts, sessions, events, globalDesign, restaurants] = await Promise.all([
    fsList("accountDirectory", 300),
    fsList("authSessions", 300),
    fsList("authEvents", 150),
    fsGet("appSettings", "globalDesign").catch(() => null),
    fsList("restaurants", 300).catch(() => [])
  ]);
  const counts = {
    restaurants: restaurants.length,
    publicRestaurants: restaurants.filter(r => r.isPublic === true).length,
    admins: accounts.filter(a => a.role === "super_admin").length,
    owners: accounts.filter(a => a.role === "owner").length,
    customers: accounts.filter(a => a.role === "customer").length,
    activeAccounts: accounts.filter(a => (a.status || "active") === "active").length,
    suspendedAccounts: accounts.filter(a => a.status === "suspended" || a.status === "deactivated").length,
    activeSessions: sessions.filter(s => s.status === "active").length,
    revokedSessions: sessions.filter(s => s.status === "revoked").length
  };
  events.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  sessions.sort((a, b) => String(b.lastActiveAt || "").localeCompare(String(a.lastActiveAt || "")));
  const revokedList = sessions
    .filter(s => s.status === "revoked")
    .sort((a, b) => String(b.revokedAt || b.lastActiveAt || "").localeCompare(String(a.revokedAt || a.lastActiveAt || "")));
  return {
    counts,
    globalDesignVersion: globalDesign?.version || 1,
    globalDesignUpdatedAt: globalDesign?.updatedAt || "",
    recentEvents: events.slice(0, 35),
    activeDevices: sessions.filter(s => s.status === "active").slice(0, 60),
    revokedDevices: revokedList.slice(0, 40)
  };
}

// Confidential contact update (stored strictly in server-only accountDirectory; hidden from customers & other owners)
async function saveConfidentialContact(caller, { phone = "" }) {
  const cleanPhone = String(phone || "").trim().replace(/[^0-9+\-\s()]/g, "").slice(0, 24);
  if (cleanPhone && cleanPhone.replace(/\D/g, "").length < 7) {
    const err = new Error("Enter a valid phone number (at least 7 digits).");
    err.statusCode = 400;
    throw err;
  }
  const existing = await fsGet("accountDirectory", caller.uid).catch(() => null);
  const nowIso = new Date().toISOString();
  await fsPatch("accountDirectory", caller.uid, {
    uid: caller.uid,
    email: caller.email,
    phone: cleanPhone,
    updatedAt: nowIso,
    createdAt: existing?.createdAt || nowIso
  });
  await logAuthEvent({
    uid: caller.uid,
    email: caller.email,
    role: existing?.role || (caller.isSuperAdmin ? "super_admin" : "owner"),
    event: "contact_updated",
    details: cleanPhone ? "Updated confidential phone number (Admin-only visibility)" : "Cleared confidential phone number",
    actorUid: caller.uid
  });
  return { ok: true, phone: cleanPhone };
}

// Read-only platform registration directory for Super Admin.
// Includes confidential owner email/phone (visible ONLY to Super Admin).
// Intentionally excludes UPI/bank details, bills, orders, menus, prices, inventory, expenses, and customer PII.
async function listAdminRestaurants({ q = "", visibility = "", sort = "newest" } = {}) {
  const [restaurants, accounts, approvedList] = await Promise.all([
    fsList("restaurants", 300).catch(() => []),
    fsList("accountDirectory", 300).catch(() => []),
    fsList("approvedOwners", 300).catch(() => [])
  ]);
  const ownerMap = new Map(accounts.map(a => [a.uid || a.id, a]));
  const approvedMap = new Map(approvedList.map(a => [a.userId || a.id, a]));
  const needle = String(q || "").trim().toLowerCase();

  let list = restaurants.map(r => {
    const owner = ownerMap.get(r.ownerId) || null;
    const approved = approvedMap.get(r.ownerId) || null;
    const effectiveStatus = owner?.status === "deactivated" || owner?.status === "suspended"
      ? owner.status
      : (approved?.status === "suspended" ? "suspended" : (owner?.status || "active"));
    const loc = r.city || (r.address ? String(r.address).slice(0, 80) : "");
    return {
      id: r.id,
      name: String(r.name || "Untitled Restaurant").slice(0, 80),
      ownerId: String(r.ownerId || ""),
      ownerUniqueId: owner?.uniqueId || (r.ownerId ? `DF-OWN-${String(r.ownerId).slice(0, 6).toUpperCase()}` : "—"),
      ownerDisplayName: owner?.displayName || approved?.displayName || "",
      ownerEmail: owner?.email || approved?.email || "",
      ownerPhone: owner?.phone || "",
      ownerStatus: effectiveStatus,
      logo: String(r.logo || r.coverImage || ""),
      city: String(r.city || "").slice(0, 60),
      locationLabel: String(loc || "").slice(0, 80),
      isPublic: Boolean(r.isPublic),
      createdAt: r.createdAt || r.updatedAt || "",
      updatedAt: r.updatedAt || ""
    };
  });

  if (visibility === "public") list = list.filter(r => r.isPublic);
  else if (visibility === "private") list = list.filter(r => !r.isPublic);

  if (needle) {
    list = list.filter(r =>
      `${r.name} ${r.id} ${r.ownerId} ${r.ownerUniqueId} ${r.ownerEmail} ${r.ownerPhone} ${r.city} ${r.locationLabel}`.toLowerCase().includes(needle)
    );
  }

  if (sort === "name") {
    list.sort((a, b) => a.name.localeCompare(b.name));
  } else if (sort === "oldest") {
    list.sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
  } else {
    list.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  }
  return list;
}

async function listAdminAccounts({ role = "", status = "", q = "" }) {
  const accounts = await fsList("accountDirectory", 300);
  const needle = String(q || "").trim().toLowerCase();
  return accounts
    .filter(a => (!role || a.role === role))
    .filter(a => (!status || (a.status || "active") === status))
    .filter(a => !needle || `${a.uniqueId || ""} ${a.displayName || ""} ${a.email || ""}`.toLowerCase().includes(needle))
    .sort((a, b) => String(b.lastLoginAt || "").localeCompare(String(a.lastLoginAt || "")));
}

async function setAccountStatus({ targetUid, newStatus, adminCaller, reason = "" }) {
  if (!adminCaller.isSuperAdmin) {
    const err = new Error("Super Admin access required.");
    err.statusCode = 403;
    throw err;
  }
  if (!["active", "suspended", "deactivated"].includes(newStatus)) {
    const err = new Error("Invalid status.");
    err.statusCode = 400;
    throw err;
  }
  if (targetUid === PRIMARY_ADMIN_UID && newStatus !== "active") {
    const err = new Error("Primary Super Admin cannot be suspended.");
    err.statusCode = 400;
    throw err;
  }
  const nowIso = new Date().toISOString();
  let existing = await fsGet("accountDirectory", targetUid).catch(() => null);
  const existingApproved = await fsGet("approvedOwners", targetUid).catch(() => null);

  if (!existing && !existingApproved) {
    const err = new Error("Account not found.");
    err.statusCode = 404;
    throw err;
  }

  const accRole = existing?.role || (existingApproved ? "owner" : "customer");
  const accEmail = existing?.email || existingApproved?.email || "";
  const accName = existing?.displayName || existingApproved?.displayName || "User";

  if (existing) {
    await fsPatch("accountDirectory", targetUid, {
      status: newStatus,
      updatedAt: nowIso
    });
  } else {
    existing = {
      uid: targetUid,
      uniqueId: accRole === "owner" ? `DF-OWN-${String(targetUid).slice(0, 6).toUpperCase()}` : `DF-CUS-${String(targetUid).slice(0, 6).toUpperCase()}`,
      email: accEmail,
      displayName: accName,
      role: accRole,
      status: newStatus,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    await fsPatch("accountDirectory", targetUid, existing);
  }

  // Sync approvedOwners so owner devices sign out in <1s via live onSnapshot while keeping restaurants/menus intact
  if (newStatus === "suspended" || newStatus === "deactivated") {
    if (existingApproved) {
      const actionMsg = reason || (newStatus === "deactivated"
        ? "Your owner access has been revoked by Admin."
        : "Your access has been suspended by Admin.");
      await fsPatch("approvedOwners", targetUid, {
        status: "suspended",
        suspendedReason: String(actionMsg).slice(0, 160),
        suspendedAt: nowIso,
        revokedByAdmin: newStatus === "deactivated"
      }).catch(() => {});
    }
  } else if (newStatus === "active") {
    if (existingApproved) {
      await fsPatch("approvedOwners", targetUid, {
        status: "active",
        suspendedReason: "",
        revokedByAdmin: false,
        reactivatedAt: nowIso
      }).catch(() => {});
    } else if (accRole === "owner") {
      await fsPatch("approvedOwners", targetUid, {
        userId: targetUid,
        displayName: String(accName).slice(0, 60) || "Owner",
        email: String(accEmail).slice(0, 120),
        restaurantName: "",
        status: "active",
        approvedBy: adminCaller.uid,
        approvedAt: new Date(),
        revokedByAdmin: false
      }).catch(() => {});
    }
  }

  let revokedCount = 0;
  if (newStatus !== "active") {
    const res = await revokeAllSessionsForUser(
      targetUid,
      adminCaller,
      reason || (newStatus === "deactivated" ? "Access revoked by Admin" : "Access suspended by Admin")
    );
    revokedCount = res.revokedCount;
  }
  await logAuthEvent({
    uid: targetUid,
    email: accEmail,
    role: accRole,
    event: `account_${newStatus}`,
    details: `Force-logged out ${revokedCount} device(s). ${reason}`,
    actorUid: adminCaller.uid
  });
  return { ok: true, targetUid, status: newStatus, revokedCount };
}

// Verified Bill ID lookup (checks posBills and orders safely without exposing PII)
async function verifyBillForRating(billInput, caller) {
  const clean = String(billInput || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (clean.length < 4 || clean.length > 64) {
    return { ok: false, error: "Enter a valid Bill ID (e.g. INV-A1B2C3)." };
  }

  let matched = null;
  let sourceCol = "";

  const directPos = await fsGet("posBills", String(billInput || "").trim()).catch(() => null);
  if (directPos) { matched = directPos; sourceCol = "posBills"; }
  if (!matched) {
    const directOrd = await fsGet("orders", String(billInput || "").trim()).catch(() => null);
    if (directOrd) { matched = directOrd; sourceCol = "orders"; }
  }
  if (!matched) {
    const bills = await fsList("posBills", 200).catch(() => []);
    matched = bills.find(b =>
      String(b.invoiceNumber || "").toUpperCase() === clean ||
      String(b.id || "").toUpperCase().endsWith(clean.replace(/^INV-/, ""))
    ) || null;
    if (matched) sourceCol = "posBills";
  }
  if (!matched) {
    const orders = await fsList("orders", 200).catch(() => []);
    matched = orders.find(o =>
      String(o.id || "").toUpperCase() === clean ||
      String(o.id || "").toUpperCase().endsWith(clean.replace(/^(BILL-|INV-)/, ""))
    ) || null;
    if (matched) sourceCol = "orders";
  }
  if (!matched) {
    return { ok: false, error: "Bill ID not found. Check the invoice or scan the bill QR code." };
  }

  if (matched.status === "cancelled" || matched.status === "refunded") {
    return { ok: false, error: `This bill is ${matched.status} and cannot be rated.` };
  }

  const createdMs = matched.createdAt ? Date.parse(String(matched.createdAt)) : Date.now();
  const ageDays = Number.isFinite(createdMs) ? (Date.now() - createdMs) / 86400000 : 0;
  if (ageDays > RATING_WINDOW_DAYS) {
    return { ok: false, error: `Rating window expired (${RATING_WINDOW_DAYS} days max).` };
  }

  const reviewLockId = `${matched.id}_${caller.uid}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  const existingLock = await fsGet("billReviews", reviewLockId).catch(() => null);

  return {
    ok: true,
    verified: true,
    billId: matched.id,
    invoiceNumber: matched.invoiceNumber || `BILL-${String(matched.id).slice(-6).toUpperCase()}`,
    source: sourceCol,
    restaurantId: matched.restaurantId || "",
    items: (Array.isArray(matched.items) ? matched.items : []).map(it => ({
      dishId: String(it.dishId || ""),
      name: String(it.name || "Dish")
    })),
    alreadyReviewed: Boolean(existingLock),
    ratingWindowDays: RATING_WINDOW_DAYS
  };
}

async function markBillReviewed(billId, caller) {
  const cleanId = String(billId || "").trim();
  const reviewLockId = `${cleanId}_${caller.uid}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  await fsPatch("billReviews", reviewLockId, {
    id: reviewLockId,
    billId: cleanId,
    uid: caller.uid,
    reviewedAt: new Date().toISOString()
  });
  return { ok: true };
}

module.exports = {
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
};

// ==================== MULTI-ADMIN EMAIL TEAM (PRIMARY ADMIN ONLY) ====================
const ADMIN_TEAM_DOC = "adminTeam";
let cachedExtraAdmins = { emails: [], expiresAt: 0 };

function normalizeEmail(raw) {
  const e = String(raw || "").trim().toLowerCase();
  if (!e || e.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return "";
  return e;
}

async function getExtraAdminEmails(forceFresh = false) {
  const now = Date.now();
  if (!forceFresh && cachedExtraAdmins.expiresAt > now) {
    return cachedExtraAdmins.emails;
  }
  const doc = await fsGet("appSettings", ADMIN_TEAM_DOC).catch(() => null);
  const rawList = Array.isArray(doc?.adminEmails) ? doc.adminEmails : [];
  const cleaned = [...new Set(rawList.map(normalizeEmail).filter(e => e && e !== PRIMARY_ADMIN_EMAIL))].slice(0, 10);
  cachedExtraAdmins = { emails: cleaned, expiresAt: now + 15000 };
  return cleaned;
}

async function getAdminTeamInfo(caller) {
  if (!caller?.isSuperAdmin) {
    return { ok: false, status: 403, error: "Admin access required." };
  }
  const extraEmails = await getExtraAdminEmails(true);
  return {
    ok: true,
    primaryEmail: PRIMARY_ADMIN_EMAIL,
    extraEmails,
    canManage: Boolean(caller.isPrimaryAdmin)
  };
}

async function manageAdminTeam({ action, email, oldEmail }, caller, ip = "") {
  if (!caller?.isPrimaryAdmin) {
    return { ok: false, status: 403, error: "Only the Primary Admin can add, edit, or remove Admin emails." };
  }
  const current = await getExtraAdminEmails(true);
  const act = String(action || "").toLowerCase();
  let next = [...current];
  let detail = "";

  if (act === "add") {
    const clean = normalizeEmail(email);
    if (!clean) return { ok: false, status: 400, error: "Please enter a valid email address." };
    if (clean === PRIMARY_ADMIN_EMAIL) return { ok: false, status: 400, error: "Primary Admin is already active." };
    if (next.includes(clean)) return { ok: false, status: 400, error: "This email is already an Admin." };
    if (next.length >= 10) return { ok: false, status: 400, error: "Maximum 10 extra Admin emails allowed." };
    next.push(clean);
    detail = `Added Admin email: ${clean}`;
  } else if (act === "remove") {
    const clean = normalizeEmail(email);
    if (!clean) return { ok: false, status: 400, error: "Invalid email address." };
    if (clean === PRIMARY_ADMIN_EMAIL) return { ok: false, status: 400, error: "Primary Admin cannot be removed." };
    next = next.filter(e => e !== clean);
    detail = `Removed Admin email: ${clean}`;
  } else if (act === "edit") {
    const oldClean = normalizeEmail(oldEmail);
    const newClean = normalizeEmail(email);
    if (!oldClean || !newClean) return { ok: false, status: 400, error: "Please enter valid email addresses." };
    if (oldClean === PRIMARY_ADMIN_EMAIL) return { ok: false, status: 400, error: "Primary Admin email cannot be edited here." };
    if (newClean === PRIMARY_ADMIN_EMAIL) return { ok: false, status: 400, error: "Primary Admin is already active." };
    if (!next.includes(oldClean)) return { ok: false, status: 404, error: "Original Admin email not found." };
    if (oldClean !== newClean && next.includes(newClean)) return { ok: false, status: 400, error: "New email is already in the Admin list." };
    next = next.map(e => (e === oldClean ? newClean : e));
    detail = `Edited Admin email: ${oldClean} -> ${newClean}`;
  } else {
    return { ok: false, status: 400, error: "Invalid action." };
  }

  await fsPatch("appSettings", ADMIN_TEAM_DOC, {
    adminEmails: next,
    updatedAt: new Date().toISOString(),
    updatedBy: caller.uid
  });
  cachedExtraAdmins = { emails: next, expiresAt: Date.now() + 15000 };
  await logAuthEvent({ uid: caller.uid, email: caller.email, role: "super_admin", event: "admin_team_updated", details: detail, ip, actorUid: caller.uid });
  return { ok: true, primaryEmail: PRIMARY_ADMIN_EMAIL, extraEmails: next, canManage: true };
}

async function getCallerModeInfo(caller) {
  if (!caller) return { ok: false, status: 401, error: "Sign in required." };
  const role = await resolveUserRole(caller);
  return {
    ok: true,
    uid: caller.uid,
    email: caller.email,
    displayName: caller.displayName,
    role,
    isPrimaryAdmin: Boolean(caller.isPrimaryAdmin),
    isDelegatedAdmin: Boolean(caller.isDelegatedAdmin),
    isAdmin: Boolean(caller.isSuperAdmin),
    canManageAdmins: Boolean(caller.isPrimaryAdmin)
  };
}

// ==================== TABLE SERVICE REQUESTS (CALL WAITER / REQUEST BILL) ====================
const tableReqCooldown = new Map(); // key -> timestampMs

function cleanRestSlug(v) {
  return String(v || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
}

async function createTableRequest({ restaurantId, table = "", customerName = "", type = "waiter", note = "", ip = "" }) {
  const rid = cleanRestSlug(restaurantId);
  if (!rid) return { ok: false, status: 400, error: "Restaurant ID is required." };
  const reqType = type === "bill" ? "bill" : "waiter";
  const cleanTable = String(table || "Walk-in").replace(/[\r\n]+/g, " ").trim().slice(0, 24) || "Walk-in";
  const cleanCustomerName = String(customerName || "").replace(/[\r\n@]+/g, " ").trim().slice(0, 60) || "Guest";
  const cleanNote = String(note || "").replace(/[\r\n]+/g, " ").trim().slice(0, 120);

  const cdKey = `${rid}|${cleanTable.toLowerCase()}|${reqType}`;
  const now = Date.now();
  const prev = tableReqCooldown.get(cdKey) || 0;
  if (now - prev < 30000) {
    return { ok: false, status: 429, error: "Request already sent. Staff is on the way!" };
  }

  const rest = await fsGet("restaurants", rid);
  if (!rest) return { ok: false, status: 404, error: "Restaurant not found." };

  const id = `tr_${now}_${crypto.randomBytes(3).toString("hex")}`;
  await fsPatch("tableRequests", id, {
    id,
    restaurantId: rid,
    table: cleanTable,
    customerName: cleanCustomerName,
    type: reqType,
    note: cleanNote,
    status: "pending",
    createdAt: new Date(now).toISOString(),
    createdAtMs: now,
    ipHash: crypto.createHash("sha256").update(String(ip || "")).digest("hex").slice(0, 12)
  });

  if (tableReqCooldown.size > 500) {
    for (const [k, ts] of tableReqCooldown.entries()) {
      if (now - ts > 60000) tableReqCooldown.delete(k);
    }
  }
  tableReqCooldown.set(cdKey, now);
  const ownerId = rest.ownerId || rest.ownerUid;
  if (ownerId) {
    const tLabel = /^walk[\s-]?in$/i.test(cleanTable) ? "Walk-in" : (/^table\b/i.test(cleanTable) ? cleanTable : `Table ${cleanTable}`);
    pushEngine.sendPushToUsers([ownerId], {
      type: "table",
      title: reqType === "bill" ? `Bill Requested · ${tLabel}` : `Waiter Called · ${tLabel}`,
      body: `Customer: ${cleanCustomerName}${cleanNote ? ` · ${cleanNote}` : ""}`,
      view: "orders",
      tag: `dineflow-table-${id}`
    }).catch(() => {});
  }
  return { ok: true, id, restaurantId: rid, table: cleanTable, customerName: cleanCustomerName, type: reqType, createdAtMs: now };
}

async function listTableRequests(restaurantId, caller) {
  const rid = cleanRestSlug(restaurantId);
  if (!rid || !caller?.uid) return { ok: false, status: 400, error: "Invalid request." };
  const rest = await fsGet("restaurants", rid);
  if (!rest) return { ok: false, status: 404, error: "Restaurant not found." };
  if ((rest.ownerId || rest.ownerUid) !== caller.uid) {
    return { ok: false, status: 403, error: "Only this restaurant owner can view table requests." };
  }
  const all = await fsList("tableRequests", 150);
  const items = all
    .filter(d => d && d.restaurantId === rid && d.status === "pending")
    .sort((a, b) => (Number(b.createdAtMs) || 0) - (Number(a.createdAtMs) || 0))
    .slice(0, 40)
    .map(d => ({
      id: d.id,
      restaurantId: d.restaurantId,
      table: d.table || "Walk-in",
      customerName: d.customerName || "Guest",
      type: d.type === "bill" ? "bill" : "waiter",
      note: d.note || "",
      createdAtMs: Number(d.createdAtMs) || 0
    }));
  return { ok: true, requests: items };
}

async function resolveTableRequest(requestId, caller) {
  const id = String(requestId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  if (!id || !caller?.uid) return { ok: false, status: 400, error: "Invalid request ID." };
  const doc = await fsGet("tableRequests", id);
  if (!doc) return { ok: false, status: 404, error: "Request not found." };
  const rest = await fsGet("restaurants", doc.restaurantId);
  if (!rest || (rest.ownerId || rest.ownerUid) !== caller.uid) {
    return { ok: false, status: 403, error: "Only this restaurant owner can resolve table requests." };
  }
  await fsPatch("tableRequests", id, {
    status: "resolved",
    resolvedAt: new Date().toISOString(),
    resolvedBy: caller.uid
  });
  return { ok: true, id };
}

// ==================== AUTHORITATIVE SERVER-SIDE ORDER CREATION ====================
async function fsCommitWrites(writes) {
  const { projectId, firestoreDatabaseId } = getFirebaseConfig();
  const token = await getMetadataAccessToken();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents:commit`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ writes })
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Firestore commit failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  return res.json();
}

async function createServerOrder({ restaurantId, table, customerName = "", note = "", items = [] }, caller) {
  if (!caller?.uid) return { ok: false, status: 401, error: "Sign in required." };
  if (!caller.emailVerified) return { ok: false, status: 403, error: "Please verify your Google email address before ordering." };
  const rid = cleanRestSlug(restaurantId);
  const cleanTable = String(table || "").replace(/[\r\n]+/g, " ").trim().slice(0, 12);
  if (!rid || !cleanTable) return { ok: false, status: 400, error: "Please enter your table number." };
  if (!Array.isArray(items) || items.length < 1 || items.length > 100) {
    return { ok: false, status: 400, error: "Order must contain between 1 and 100 different dishes (up to 99 qty each)." };
  }

  const rest = await fsGet("restaurants", rid);
  if (!rest) return { ok: false, status: 404, error: "Restaurant not found in cloud database." };
  const ownerId = String(rest.ownerId || rest.ownerUid || "");
  const isOwner = ownerId === caller.uid;
  if (!isOwner && rest.isPublic !== true) {
    return { ok: false, status: 403, error: "This restaurant is currently private and not accepting public orders." };
  }

  // Merge duplicate dish IDs and validate quantities
  const qtyByDish = new Map();
  for (const raw of items) {
    const dishId = String(raw?.dishId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 60);
    if (!dishId) return { ok: false, status: 400, error: "Each ordered item must include a valid dish ID." };
    const qty = Math.max(1, Math.min(99, Math.round(Number(raw?.qty) || 1)));
    qtyByDish.set(dishId, Math.min(99, (qtyByDish.get(dishId) || 0) + qty));
  }
  const uniqueDishIds = Array.from(qtyByDish.keys()).slice(0, 100);
  if (uniqueDishIds.length < 1) return { ok: false, status: 400, error: "No valid dishes in order." };

  // Fetch authoritative dish docs in small concurrent chunks
  const dishDocs = [];
  for (let i = 0; i < uniqueDishIds.length; i += 10) {
    const batchIds = uniqueDishIds.slice(i, i + 10);
    const fetched = await Promise.all(batchIds.map(id => fsGet("dishes", id)));
    dishDocs.push(...fetched);
  }

  const cleanItems = [];
  for (let i = 0; i < uniqueDishIds.length; i++) {
    const dishId = uniqueDishIds[i];
    const dish = dishDocs[i];
    if (!dish || dish.restaurantId !== rid) {
      return { ok: false, status: 400, error: "One or more dishes could not be found in this restaurant's menu." };
    }
    if (!isOwner && dish.isPublic !== true) {
      return { ok: false, status: 403, error: `"${String(dish.name || "Dish").slice(0, 40)}" is currently unavailable.` };
    }
    const qty = qtyByDish.get(dishId);
    const price = Math.max(0, Math.min(50000, Number(dish.price) || 0));
    const name = String(dish.name || "Dish").replace(/[\r\n]+/g, " ").trim().slice(0, 60) || "Dish";
    const diet = dish.diet === "non-veg" ? "non-veg" : "veg";
    cleanItems.push({
      itemId: `item-${String(i).padStart(3, "0")}-${crypto.randomBytes(2).toString("hex")}`.slice(0, 60),
      dishId,
      name,
      price,
      qty,
      diet
    });
  }

  const totalQty = cleanItems.reduce((sum, it) => sum + it.qty, 0);
  const total = Math.round(cleanItems.reduce((sum, it) => sum + it.price * it.qty, 0) * 100) / 100;
  const orderId = `ord_${Date.now().toString(36)}_${crypto.randomBytes(5).toString("hex")}`.slice(0, 60);
  const now = new Date();

  const rawCustomer = String(customerName || (caller.displayName && !caller.displayName.includes("@") ? caller.displayName : "")).replace(/[\r\n]+/g, " ").trim().slice(0, 40);
  const safeCustomer = rawCustomer.includes("@") ? "" : rawCustomer;
  const safeNote = String(note || "").replace(/[\r\n]+/g, " ").trim().slice(0, 250);

  const { projectId, firestoreDatabaseId } = getFirebaseConfig();
  const rootPrefix = `projects/${projectId}/databases/${firestoreDatabaseId}/documents`;

  const orderDoc = {
    id: orderId,
    restaurantId: rid,
    restaurantOwnerId: ownerId,
    customerId: caller.uid,
    customerName: safeCustomer,
    table: cleanTable,
    note: safeNote,
    dishIds: uniqueDishIds,
    hasSubItems: true,
    itemCount: cleanItems.length,
    totalQty,
    total,
    status: "pending",
    paymentStatus: "unpaid",
    createdAt: now,
    updatedAt: now
  };

  const toFields = obj => {
    const f = {};
    for (const [k, v] of Object.entries(obj)) f[k] = toFsValue(v);
    return f;
  };

  const writes = [
    {
      update: {
        name: `${rootPrefix}/orders/${orderId}`,
        fields: toFields(orderDoc)
      }
    }
  ];
  for (const it of cleanItems) {
    writes.push({
      update: {
        name: `${rootPrefix}/orders/${orderId}/items/${it.itemId}`,
        fields: toFields({
          id: it.itemId,
          orderId,
          restaurantId: rid,
          restaurantOwnerId: ownerId,
          customerId: caller.uid,
          dishId: it.dishId,
          name: it.name,
          price: it.price,
          qty: it.qty,
          diet: it.diet
        })
      }
    });
  }

  await fsCommitWrites(writes);
  if (ownerId) {
    const tLabel = /^walk[\s-]?in$/i.test(String(orderDoc.table || "")) ? "Walk-in" : (/^table\b/i.test(String(orderDoc.table || "")) ? String(orderDoc.table) : `Table ${orderDoc.table}`);
    const itemCount = cleanItems.reduce((sum, it) => sum + (Number(it.qty) || 1), 0);
    const who = orderDoc.customerName ? ` (${orderDoc.customerName})` : "";
    pushEngine.sendPushToUsers([ownerId], {
      type: "order",
      title: `New Order · ${tLabel}`,
      body: `${itemCount} item${itemCount === 1 ? "" : "s"} · ₹${Math.round(orderDoc.totalAmount || 0)}${who}`,
      view: "orders",
      tag: `dineflow-order-${orderId}`
    }).catch(() => {});
  }
  return {
    ok: true,
    order: {
      ...orderDoc,
      items: cleanItems.map(({ itemId, ...r }) => ({ id: itemId, ...r })),
      createdAt: now.getTime(),
      updatedAt: now.getTime()
    }
  };
}

// ==================== DYNAMIC BRAND MANIFEST & ICON CONFIG (PUBLIC-SAFE ONLY) ====================
const brandLogoCache = new Map(); // key -> { data, expiresAt }

async function getBrandLogoConfig(restaurantId = "") {
  const rid = cleanRestSlug(restaurantId);
  const cacheKey = rid || "__global__";
  const now = Date.now();
  const hit = brandLogoCache.get(cacheKey);
  if (hit && hit.expiresAt > now) return hit.data;

  const fallback = {
    brandName: "DineFlow",
    logoId: "cloche_gold",
    customLogoUrl: "",
    restaurantId: rid,
    versionHash: "cloche_gold"
  };

  try {
    let picked = null;
    let displayName = "DineFlow";

    if (rid) {
      const rest = await fsGet("restaurants", rid).catch(() => null);
      if (rest) {
        if (rest.isPublic === true && rest.name) displayName = String(rest.name).slice(0, 40);
        const studioRaw = rest?.uiConfig?.studioJson;
        if (rest.isPublic === true && typeof studioRaw === "string" && studioRaw.length > 2) {
          try {
            const parsed = JSON.parse(studioRaw);
            if (parsed && (parsed.logoId || parsed.customLogoUrl)) {
              picked = parsed;
            }
          } catch (_) {}
        }
      }
    }

    if (!picked) {
      const gd = await fsGet("appSettings", "globalDesign").catch(() => null);
      if (gd?.config && typeof gd.config === "object") {
        picked = gd.config;
        if (!rid && gd.config.brandName) displayName = String(gd.config.brandName).slice(0, 40);
      }
    }

    const logoId = String(picked?.logoId || "cloche_gold").slice(0, 48);
    const rawCustom = String(picked?.customLogoUrl || "");
    const safeCustom = (logoId === "custom" && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(rawCustom) && rawCustom.length <= 95000)
      ? rawCustom
      : "";
    const hashInput = `${displayName}|${logoId}|${safeCustom.slice(0, 128)}|${safeCustom.length}`;
    const versionHash = crypto.createHash("sha256").update(hashInput).digest("hex").slice(0, 10);

    const out = {
      brandName: displayName || "DineFlow",
      logoId: logoId === "custom" && !safeCustom ? "cloche_gold" : logoId,
      customLogoUrl: safeCustom,
      restaurantId: rid,
      versionHash
    };
    if (brandLogoCache.size > 300) brandLogoCache.clear();
    brandLogoCache.set(cacheKey, { data: out, expiresAt: now + 20000 });
    return out;
  } catch (_) {
    return fallback;
  }
}

