"use strict";

const crypto = require("crypto");
const webpush = require("web-push");

const PRIMARY_ADMIN_UID = "5xKyzjD1z5X5FXBpirKxnaYebNu1";
const VALID_VIBRATE_LEVELS = new Set(["off", "light", "strong", "alarm"]);
const VALID_ALERT_STYLES = new Set(["fullscreen", "popup", "banner", "off"]);
const DEFAULT_ALERT_STYLES = {
  order: "fullscreen",
  table: "fullscreen",
  payment: "popup",
  review: "banner",
  access: "popup"
};

let cachedVapid = null;
let vapidInitPromise = null;
const sentEventDedup = new Map(); // key -> expiresAtMs

function vibratePatternForLevel(level) {
  if (level === "off") return [];
  if (level === "light") return [120, 60, 120];
  if (level === "alarm") return [500, 120, 500, 120, 500, 150, 700];
  return [300, 100, 300, 100, 300];
}

function normalizePrefs(raw) {
  const rawVib = String(raw?.vibrateLevel || (raw?.vibrate === false ? "off" : "strong"));
  const vibrateLevel = VALID_VIBRATE_LEVELS.has(rawVib) ? rawVib : "strong";
  const styles = {};
  for (const [k, def] of Object.entries(DEFAULT_ALERT_STYLES)) {
    const sv = String(raw?.styles?.[k] || def);
    styles[k] = VALID_ALERT_STYLES.has(sv) ? sv : def;
  }
  return {
    sound: raw?.sound !== false,
    loud: Boolean(raw?.loud),
    repeatAlert: Boolean(raw?.repeatAlert),
    vibrateLevel,
    styles
  };
}

function subDocId(uid, endpoint) {
  return crypto.createHash("sha256").update(`${uid}|${endpoint}`).digest("hex").slice(0, 32);
}

function pruneDedup() {
  const now = Date.now();
  if (sentEventDedup.size < 1000) return;
  for (const [k, exp] of sentEventDedup.entries()) {
    if (exp < now) sentEventDedup.delete(k);
  }
}

function isSafeEndpoint(urlRaw) {
  try {
    const u = new URL(String(urlRaw || ""));
    return u.protocol === "https:" && u.hostname.includes(".");
  } catch (_) {
    return false;
  }
}

function createPushEngine({ fsGet, fsList, fsPatch, fsDelete }) {
  async function ensureVapidKeys() {
    if (cachedVapid) return cachedVapid;
    if (vapidInitPromise) return vapidInitPromise;
    vapidInitPromise = (async () => {
      const envPub = String(process.env.VAPID_PUBLIC_KEY || "").trim();
      const envPriv = String(process.env.VAPID_PRIVATE_KEY || "").trim();
      const envSub = String(process.env.VAPID_SUBJECT || "mailto:srimanthojusaiteja34@gmail.com").trim();
      if (envPub && envPriv) {
        webpush.setVapidDetails(envSub, envPub, envPriv);
        cachedVapid = { publicKey: envPub, privateKey: envPriv, subject: envSub };
        return cachedVapid;
      }
      const doc = await fsGet("appSettings", "webPushKeys").catch(() => null);
      if (doc && doc.publicKey && doc.privateKey) {
        const subject = String(doc.subject || envSub);
        webpush.setVapidDetails(subject, doc.publicKey, doc.privateKey);
        cachedVapid = { publicKey: doc.publicKey, privateKey: doc.privateKey, subject };
        return cachedVapid;
      }
      const keys = webpush.generateVAPIDKeys();
      await fsPatch("appSettings", "webPushKeys", {
        publicKey: keys.publicKey,
        privateKey: keys.privateKey,
        subject: envSub,
        createdAt: new Date().toISOString()
      });
      webpush.setVapidDetails(envSub, keys.publicKey, keys.privateKey);
      cachedVapid = { publicKey: keys.publicKey, privateKey: keys.privateKey, subject: envSub };
      return cachedVapid;
    })();
    try {
      return await vapidInitPromise;
    } finally {
      vapidInitPromise = null;
    }
  }

  async function getPublicKey() {
    const keys = await ensureVapidKeys();
    return keys.publicKey;
  }

  async function saveSubscription(caller, { subscription, prefs, userAgent = "" }) {
    if (!caller?.uid) throw new Error("Sign in required.");
    const endpoint = String(subscription?.endpoint || "").trim();
    const p256dh = String(subscription?.keys?.p256dh || "").trim();
    const authKey = String(subscription?.keys?.auth || "").trim();
    if (!isSafeEndpoint(endpoint) || !p256dh || !authKey || endpoint.length > 1500) {
      const err = new Error("Invalid push subscription.");
      err.statusCode = 400;
      throw err;
    }
    const id = subDocId(caller.uid, endpoint);
    const nowIso = new Date().toISOString();
    await fsPatch("pushSubscriptions", id, {
      id,
      uid: caller.uid,
      endpoint,
      p256dh,
      auth: authKey,
      prefs: normalizePrefs(prefs),
      userAgent: String(userAgent || "").slice(0, 180),
      updatedAt: nowIso
    });
    return { ok: true, id };
  }

  async function updateSubscriptionPrefs(caller, { endpoint, prefs }) {
    if (!caller?.uid) throw new Error("Sign in required.");
    const cleanEp = String(endpoint || "").trim();
    if (!isSafeEndpoint(cleanEp)) {
      const err = new Error("Invalid push endpoint.");
      err.statusCode = 400;
      throw err;
    }
    const id = subDocId(caller.uid, cleanEp);
    const existing = await fsGet("pushSubscriptions", id).catch(() => null);
    if (!existing || existing.uid !== caller.uid) return { ok: false, notFound: true };
    await fsPatch("pushSubscriptions", id, {
      prefs: normalizePrefs(prefs),
      updatedAt: new Date().toISOString()
    });
    return { ok: true, id };
  }

  async function removeSubscription(caller, { endpoint }) {
    if (!caller?.uid) throw new Error("Sign in required.");
    const cleanEp = String(endpoint || "").trim();
    if (!cleanEp) return { ok: true };
    const id = subDocId(caller.uid, cleanEp);
    const existing = await fsGet("pushSubscriptions", id).catch(() => null);
    if (existing && existing.uid === caller.uid) {
      await fsDelete("pushSubscriptions", id).catch(() => {});
    }
    return { ok: true };
  }

  async function sendPushToUsers(targetUids, { type = "order", title = "DineFlow Alert", body = "", view = "orders", tag = "" }) {
    const uidSet = new Set((Array.isArray(targetUids) ? targetUids : [targetUids]).filter(Boolean));
    if (!uidSet.size) return { ok: true, sent: 0, failed: 0 };

    await ensureVapidKeys();
    const allSubs = await fsList("pushSubscriptions", 300).catch(() => []);
    const matched = allSubs.filter(s => s && uidSet.has(s.uid) && isSafeEndpoint(s.endpoint) && s.p256dh && s.auth);
    if (!matched.length) return { ok: true, sent: 0, failed: 0 };

    const safeType = ["order", "table", "payment", "review", "access"].includes(type) ? type : "order";
    const safeView = ["orders", "insights", "owner-auth", "rate"].includes(view) ? view : "orders";
    const safeTag = String(tag || `dineflow-${safeType}-${Date.now()}`).slice(0, 120);

    let sent = 0;
    let failed = 0;

    await Promise.allSettled(matched.map(async sub => {
      const prefs = normalizePrefs(sub.prefs);
      const style = prefs.styles[safeType] || DEFAULT_ALERT_STYLES[safeType] || "popup";
      if (style === "off") return;

      const payload = JSON.stringify({
        type: safeType,
        title: String(title || "DineFlow Alert").slice(0, 90),
        body: String(body || "").slice(0, 200),
        view: safeView,
        tag: safeTag,
        style,
        vibrate: vibratePatternForLevel(prefs.vibrateLevel),
        requireInteraction: style === "fullscreen" || style === "popup",
        silent: !prefs.sound && prefs.vibrateLevel === "off",
        ts: Date.now()
      });

      const pushSub = {
        endpoint: sub.endpoint,
        keys: { p256dh: sub.p256dh, auth: sub.auth }
      };

      try {
        await webpush.sendNotification(pushSub, payload, { TTL: 600, urgency: "high" });
        sent += 1;
      } catch (err) {
        failed += 1;
        const status = Number(err?.statusCode || 0);
        if (status === 404 || status === 410) {
          await fsDelete("pushSubscriptions", sub.id).catch(() => {});
        }
      }
    }));

    return { ok: true, sent, failed };
  }

  async function notifyVerifiedEvent(caller, { eventType = "", restaurantId = "", refId = "" }) {
    if (!caller?.uid) return { ok: false, status: 401, error: "Sign in required." };
    const eType = String(eventType || "").trim();
    const rid = String(restaurantId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
    const cleanRef = String(refId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);

    pruneDedup();
    const dedupKey = `${eType}|${rid}|${cleanRef || caller.uid}`;
    if (sentEventDedup.has(dedupKey) && sentEventDedup.get(dedupKey) > Date.now()) {
      return { ok: true, sent: 0, deduped: true };
    }

    if (eType === "access") {
      const reqDoc = await fsGet("ownerRequests", caller.uid).catch(() => null);
      if (!reqDoc || reqDoc.status !== "pending") {
        return { ok: false, status: 404, error: "No pending owner request found." };
      }
      sentEventDedup.set(dedupKey, Date.now() + 60 * 1000);
      const who = reqDoc.displayName || caller.displayName || "User";
      const restLabel = reqDoc.restaurantName ? ` · ${reqDoc.restaurantName}` : "";
      const out = await sendPushToUsers([PRIMARY_ADMIN_UID], {
        type: "access",
        title: "New Owner Access Request",
        body: `${who}${restLabel} requested owner access.`,
        view: "owner-auth",
        tag: `dineflow-access-${caller.uid}`
      });
      return out;
    }

    if (eType === "payment") {
      if (!cleanRef) return { ok: false, status: 400, error: "Order ID required." };
      const order = await fsGet("orders", cleanRef).catch(() => null);
      if (!order || (order.customerId !== caller.uid && order.restaurantOwnerId !== caller.uid)) {
        return { ok: false, status: 403, error: "Order not accessible." };
      }
      if (order.paymentStatus !== "claimed" && order.paymentStatus !== "paid") {
        return { ok: false, status: 400, error: "Order payment is not claimed yet." };
      }
      const ownerId = order.restaurantOwnerId;
      if (!ownerId) return { ok: true, sent: 0 };
      sentEventDedup.set(dedupKey, Date.now() + 45 * 1000);
      const isPaid = order.paymentStatus === "paid";
      const utrTail = order.upiRef ? String(order.upiRef).slice(-4) : "";
      return sendPushToUsers([ownerId], {
        type: "payment",
        title: isPaid
          ? `Payment Done · Table ${order.table || "Walk-in"}`
          : `UPI Payment Claimed · Table ${order.table || "Walk-in"}`,
        body: isPaid
          ? `₹${order.totalAmount || 0} confirmed paid.`
          : `UTR ••••${utrTail || "----"} · ₹${order.totalAmount || 0} — tap to verify.`,
        view: "orders",
        tag: `dineflow-pay-${cleanRef}-${order.paymentStatus}`
      });
    }

    if (eType === "review") {
      if (!rid || !cleanRef) return { ok: false, status: 400, error: "Restaurant and review ID required." };
      const rest = await fsGet("restaurants", rid).catch(() => null);
      if (!rest) return { ok: false, status: 404, error: "Restaurant not found." };
      const ownerId = rest.ownerId || rest.ownerUid;
      if (!ownerId) return { ok: true, sent: 0 };
      const rev = await fsGet("reviews", cleanRef).catch(() => null);
      if (!rev || rev.authorId !== caller.uid || rev.restaurantId !== rid) {
        return { ok: false, status: 403, error: "Review not accessible." };
      }
      const dishDoc = rev.dishId ? await fsGet("dishes", rev.dishId).catch(() => null) : null;
      sentEventDedup.set(dedupKey, Date.now() + 60 * 1000);
      const stars = Math.min(5, Math.max(1, Number(rev.stars) || 5));
      const who = String(rev.reviewerName || "Diner").slice(0, 40);
      const dish = dishDoc?.name ? ` · ${String(dishDoc.name).slice(0, 40)}` : "";
      const note = rev.comment ? ` — "${String(rev.comment).slice(0, 70)}"` : "";
      return sendPushToUsers([ownerId], {
        type: "review",
        title: `New ${stars}★ Rating${dish}`,
        body: `${who}${note}`,
        view: "insights",
        tag: `dineflow-rev-${cleanRef}`
      });
    }

    return { ok: false, status: 400, error: "Unsupported event type." };
  }

  return {
    getPublicKey,
    saveSubscription,
    updateSubscriptionPrefs,
    removeSubscription,
    sendPushToUsers,
    notifyVerifiedEvent
  };
}

module.exports = { createPushEngine };
