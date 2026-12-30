"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";

// Read public Firebase Web App config (projectId, firestoreDatabaseId, apiKey)
let cachedFirebaseCfg = null;
function getFirebaseConfig() {
  if (cachedFirebaseCfg) return cachedFirebaseCfg;
  try {
    const raw = fs.readFileSync(path.join(ROOT, "firebase-applet-config.json"), "utf8");
    cachedFirebaseCfg = JSON.parse(raw);
  } catch (_) {
    cachedFirebaseCfg = {
      projectId: "majestic-text-p4flp",
      firestoreDatabaseId: "restaurantrate-db",
      apiKey: ""
    };
  }
  return cachedFirebaseCfg;
}

function getAllowedRestaurantIds() {
  const raw = String(process.env.RAZORPAY_ALLOWED_RESTAURANT_IDS || "").trim();
  if (!raw) return null; // null = unrestricted (single-tenant or platform-wide)
  const list = raw
    .split(",")
    .map(s => s.trim())
    .filter(Boolean);
  return list.length ? new Set(list) : null;
}

function isRestaurantAllowedForRazorpay(restaurantId) {
  const allowSet = getAllowedRestaurantIds();
  if (!allowSet) return true;
  const rid = String(restaurantId || "").trim();
  return Boolean(rid && allowSet.has(rid));
}

function getRazorpayConfigStatus(restaurantId = "") {
  const keyId = String(process.env.RAZORPAY_KEY_ID || "").trim();
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET || "").trim();
  const webhookSecret = String(process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
  const configured = Boolean(keyId && keySecret);
  let mode = "unconfigured";
  if (configured) {
    mode = keyId.startsWith("rzp_live_") ? "live" : "test";
  }
  const hasAllowlist = getAllowedRestaurantIds() !== null;
  const restaurantAllowed = restaurantId
    ? isRestaurantAllowedForRazorpay(restaurantId)
    : !hasAllowlist;
  return {
    configured,
    webhookConfigured: Boolean(webhookSecret),
    mode,
    restrictedByAllowlist: hasAllowlist,
    restaurantAllowed
  };
}

function getRazorpayAuthHeader() {
  const keyId = String(process.env.RAZORPAY_KEY_ID || "").trim();
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET || "").trim();
  if (!keyId || !keySecret) {
    throw new Error("Razorpay is not configured (missing RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET).");
  }
  return "Basic " + Buffer.from(`${keyId}:${keySecret}`, "utf8").toString("base64");
}

function isValidOrderId(orderId) {
  return typeof orderId === "string" && /^[a-zA-Z0-9_-]{6,120}$/.test(orderId);
}

function isValidDocId(id) {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

// Verify a Firebase Auth ID token via Google Identity Toolkit (zero dependencies)
async function verifyFirebaseIdToken(idToken) {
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
    return {
      uid: String(user.localId),
      emailVerified: Boolean(user.emailVerified)
    };
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Cached Cloud Run metadata server OAuth token for Firestore REST v1 writes/reads
let cachedAdc = { token: "", expiresAt: 0 };
async function getMetadataAccessToken() {
  if (cachedAdc.token && Date.now() < cachedAdc.expiresAt - 60000) {
    return cachedAdc.token;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
      {
        headers: { "Metadata-Flavor": "Google" },
        signal: controller.signal
      }
    );
    if (!res.ok) {
      throw new Error(`Metadata token unavailable (HTTP ${res.status})`);
    }
    const data = await res.json();
    if (!data?.access_token) throw new Error("Missing access_token in metadata response.");
    const expiresInSec = Number(data.expires_in) || 300;
    cachedAdc = {
      token: data.access_token,
      expiresAt: Date.now() + expiresInSec * 1000
    };
    return cachedAdc.token;
  } finally {
    clearTimeout(timer);
  }
}

function getFirestoreDbBaseUrl() {
  const { projectId, firestoreDatabaseId } = getFirebaseConfig();
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;
}

function getOrderDocUrl(orderId) {
  return `${getFirestoreDbBaseUrl()}/orders/${encodeURIComponent(orderId)}`;
}

function fromFirestoreValue(val) {
  if (!val || typeof val !== "object") return undefined;
  if ("stringValue" in val) return val.stringValue;
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("timestampValue" in val) return val.timestampValue;
  if ("nullValue" in val) return null;
  if ("arrayValue" in val) {
    const vals = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return vals.map(fromFirestoreValue);
  }
  if ("mapValue" in val) {
    const fields = val.mapValue?.fields || {};
    const obj = {};
    for (const [k, v] of Object.entries(fields)) {
      obj[k] = fromFirestoreValue(v);
    }
    return obj;
  }
  return undefined;
}

function decodeFirestoreDoc(doc, idFallback = "") {
  const fields = doc?.fields || {};
  const out = idFallback ? { id: idFallback } : {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  return { stringValue: String(val) };
}

async function firestoreGetDoc(url, idFallback = "") {
  const token = await getMetadataAccessToken();
  const res = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` }
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore read failed (HTTP ${res.status}).`);
  }
  const doc = await res.json();
  return decodeFirestoreDoc(doc, idFallback);
}

async function firestoreGetOrder(orderId) {
  if (!isValidOrderId(orderId)) return null;
  return firestoreGetDoc(getOrderDocUrl(orderId), orderId);
}

async function firestoreGetDish(dishId) {
  if (!isValidDocId(dishId)) return null;
  return firestoreGetDoc(`${getFirestoreDbBaseUrl()}/dishes/${encodeURIComponent(dishId)}`, dishId);
}

async function firestoreListOrderSubItems(orderId) {
  if (!isValidOrderId(orderId)) return [];
  const token = await getMetadataAccessToken();
  const baseUrl = `${getOrderDocUrl(orderId)}/items`;
  const all = [];
  let pageToken = "";
  for (let page = 0; page < 4; page++) {
    const url = pageToken
      ? `${baseUrl}?pageSize=100&pageToken=${encodeURIComponent(pageToken)}`
      : `${baseUrl}?pageSize=100`;
    const res = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.status === 404) return [];
    if (!res.ok) {
      throw new Error(`Firestore sub-items read failed (HTTP ${res.status}).`);
    }
    const data = await res.json().catch(() => ({}));
    const docs = Array.isArray(data?.documents) ? data.documents : [];
    for (const d of docs) {
      all.push(decodeFirestoreDoc(d));
    }
    pageToken = data?.nextPageToken || "";
    if (!pageToken) break;
  }
  return all;
}

async function firestorePatchOrder(orderId, updates) {
  if (!isValidOrderId(orderId)) throw new Error("Invalid orderId.");
  const token = await getMetadataAccessToken();
  const keys = Object.keys(updates || {});
  if (!keys.length) return;
  const maskQuery = keys.map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join("&");
  const bodyFields = {};
  for (const k of keys) {
    bodyFields[k] = toFirestoreValue(updates[k]);
  }
  const res = await fetch(`${getOrderDocUrl(orderId)}?${maskQuery}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ fields: bodyFields })
  });
  if (!res.ok) {
    console.error(`Firestore order PATCH failed for ${orderId}: HTTP ${res.status}`);
    throw new Error(`Could not update order in Firestore (HTTP ${res.status}).`);
  }
}

/**
 * Recompute the authoritative bill total in paise strictly from Firestore dishes/{dishId}.
 * Never trusts client-supplied orderData.total or item prices.
 */
async function computeAuthoritativeOrderTotalPaise(orderId, orderData, deps = {}) {
  const getDish = deps.getDish || firestoreGetDish;
  const listSubItems = deps.listSubItems || firestoreListOrderSubItems;

  const items = orderData?.hasSubItems
    ? await listSubItems(orderId)
    : (Array.isArray(orderData?.items) ? orderData.items : []);

  if (!items.length) {
    throw new Error("Order has no items to calculate a verified bill total.");
  }
  if (items.length > 100) {
    throw new Error("Order has too many items to verify automatically.");
  }

  let totalPaise = 0;
  const seenDishDocs = new Map();
  for (const item of items) {
    const dishId = String(item?.dishId || "").trim();
    const qty = Number(item?.qty);
    if (!isValidDocId(dishId) || !Number.isInteger(qty) || qty < 1 || qty > 99) {
      throw new Error("Order contains invalid dish entries — ask staff to verify the bill.");
    }
    let dish = seenDishDocs.get(dishId);
    if (dish === undefined) {
      dish = await getDish(dishId);
      seenDishDocs.set(dishId, dish || null);
    }
    if (!dish) {
      throw new Error("One or more ordered dishes are no longer on the menu — confirm total with staff.");
    }
    if (String(dish.restaurantId || "") !== String(orderData.restaurantId || "")) {
      throw new Error("Dish does not belong to this restaurant.");
    }
    const unitPrice = Number(dish.price);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      throw new Error("A dish on this order is missing a valid price — confirm total with staff.");
    }
    totalPaise += Math.round(unitPrice * 100) * qty;
  }

  if (!Number.isFinite(totalPaise) || totalPaise <= 0) {
    throw new Error("Order total must be greater than ₹0 to generate a payment QR.");
  }
  return totalPaise;
}

function getExpectedOrderPaise(orderData) {
  const storedAmt = Number(orderData?.razorpayQrAmountPaise || 0);
  if (Number.isInteger(storedAmt) && storedAmt > 0) return storedAmt;
  return 0;
}

async function createRazorpayUpiQrForOrder(orderId, orderData, deps = {}) {
  const computeTotal = deps.computeTotal || computeAuthoritativeOrderTotalPaise;
  const patchOrder = deps.patchOrder || firestorePatchOrder;
  const fetchFn = deps.fetch || fetch;
  const nowSec = deps.nowSec ? deps.nowSec() : Math.floor(Date.now() / 1000);

  if (!isRestaurantAllowedForRazorpay(orderData?.restaurantId)) {
    throw new Error("Razorpay auto-QR is not enabled for this restaurant.");
  }
  if (orderData.status === "cancelled") {
    throw new Error("Cancelled orders cannot be paid.");
  }
  if (orderData.paymentStatus === "paid") {
    return {
      alreadyPaid: true,
      paymentStatus: "paid",
      paymentMethod: orderData.paymentMethod || "upi",
      razorpayPaymentId: orderData.razorpayPaymentId || ""
    };
  }

  const amountPaise = await computeTotal(orderId, orderData);
  const amountInr = Number((amountPaise / 100).toFixed(2));

  // Reuse an existing active QR only if not expired (>120s left) and exact amount matches
  const existingExp = Number(orderData.razorpayQrExpiresAt || 0);
  const existingAmt = Number(orderData.razorpayQrAmountPaise || 0);
  if (
    orderData.razorpayQrId &&
    orderData.razorpayQrUrl &&
    existingExp > nowSec + 120 &&
    existingAmt === amountPaise
  ) {
    return {
      reused: true,
      qrId: String(orderData.razorpayQrId),
      imageUrl: String(orderData.razorpayQrUrl),
      amountInr,
      expiresAt: existingExp
    };
  }

  // Best-effort close of superseded/expired QR so old QRs aren't paid accidentally
  if (orderData.razorpayQrId) {
    try {
      await fetchFn(`${RAZORPAY_API_BASE}/payments/qr_codes/${encodeURIComponent(orderData.razorpayQrId)}/close`, {
        method: "POST",
        headers: { Authorization: getRazorpayAuthHeader() }
      });
    } catch (_) {}
  }

  const closeBy = nowSec + 3600; // 1 hour validity
  const tableLabel = String(orderData.table || "").slice(0, 12);
  const payload = {
    type: "upi_qr",
    name: `DineFlow Bill ${orderId.slice(-6).toUpperCase()}`,
    usage: "single_use",
    fixed_amount: true,
    payment_amount: amountPaise,
    description: tableLabel ? `Table ${tableLabel} Bill` : "Restaurant Order Bill",
    close_by: closeBy,
    notes: {
      orderId: String(orderId),
      restaurantId: String(orderData.restaurantId || ""),
      table: tableLabel
    }
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  let data;
  try {
    const res = await fetchFn(`${RAZORPAY_API_BASE}/payments/qr_codes`, {
      method: "POST",
      headers: {
        Authorization: getRazorpayAuthHeader(),
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.description || `Razorpay error (HTTP ${res.status})`;
      throw new Error(msg);
    }
  } finally {
    clearTimeout(timer);
  }

  const qrId = String(data.id || "");
  const imageUrl = String(data.image_url || "");
  if (!qrId || !imageUrl) {
    throw new Error("Razorpay returned an incomplete QR response.");
  }

  await patchOrder(orderId, {
    razorpayQrId: qrId,
    razorpayQrUrl: imageUrl,
    razorpayQrExpiresAt: closeBy,
    razorpayQrAmountPaise: amountPaise,
    updatedAt: new Date()
  });

  return {
    qrId,
    imageUrl,
    amountInr,
    expiresAt: closeBy
  };
}

function verifyRazorpayWebhookSignature(rawBodyBuffer, signatureHeader) {
  const secret = String(process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
  const provided = String(signatureHeader || "").trim().toLowerCase();
  if (!secret || !provided || !/^[0-9a-f]{64}$/.test(provided)) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBodyBuffer)
    .digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(provided, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function markOrderPaidVerified(
  orderId,
  orderData,
  { paymentId, qrId, amountPaise, currency, paymentStatus = "captured" },
  deps = {}
) {
  const patchOrder = deps.patchOrder || firestorePatchOrder;
  if (orderData.paymentStatus === "paid") {
    return { updated: false, reason: "already_paid" };
  }
  if (orderData.status === "cancelled") {
    return { updated: false, reason: "order_cancelled" };
  }
  if (String(paymentStatus || "").toLowerCase() !== "captured") {
    return { updated: false, reason: "not_captured" };
  }
  if (!isRestaurantAllowedForRazorpay(orderData.restaurantId)) {
    return { updated: false, reason: "restaurant_not_allowed" };
  }
  // If this order already has a bound Razorpay QR ID, reject mismatched QR events
  if (orderData.razorpayQrId && qrId && String(qrId) !== String(orderData.razorpayQrId)) {
    return { updated: false, reason: "qr_mismatch" };
  }
  const expectedPaise = getExpectedOrderPaise(orderData);
  if (expectedPaise <= 0) {
    return { updated: false, reason: "invalid_expected_amount" };
  }
  if (!currency || String(currency).toUpperCase() !== "INR") {
    return { updated: false, reason: "currency_mismatch" };
  }
  if (!Number.isFinite(Number(amountPaise)) || Number(amountPaise) < expectedPaise) {
    return { updated: false, reason: "amount_too_low" };
  }

  const now = new Date();
  const patch = {
    paymentStatus: "paid",
    paymentMethod: "upi",
    paidAt: now,
    updatedAt: now
  };
  if (paymentId) patch.razorpayPaymentId = String(paymentId).slice(0, 100);
  if (qrId) patch.razorpayQrId = String(qrId).slice(0, 100);

  await patchOrder(orderId, patch);
  return { updated: true, paymentId: patch.razorpayPaymentId || "" };
}

async function processRazorpayWebhookEvent(event, deps = {}) {
  const getOrder = deps.getOrder || firestoreGetOrder;
  const eventName = String(event?.event || "");
  if (eventName !== "qr_code.credited" && eventName !== "payment.captured") {
    return { handled: false, event: eventName, reason: "ignored_event" };
  }

  const paymentEntity = event?.payload?.payment?.entity || {};
  const qrEntity = event?.payload?.qr_code?.entity || {};
  const orderId = String(
    qrEntity?.notes?.orderId || paymentEntity?.notes?.orderId || ""
  ).trim();

  if (!isValidOrderId(orderId)) {
    return { handled: false, event: eventName, reason: "missing_order_id" };
  }

  const orderData = await getOrder(orderId);
  if (!orderData) {
    return { handled: false, event: eventName, reason: "order_not_found" };
  }

  // Require captured status for payment.captured events; qr_code.credited carries settled amount
  const pStatus = eventName === "payment.captured"
    ? String(paymentEntity.status || "")
    : String(paymentEntity.status || "captured");

  const res = await markOrderPaidVerified(
    orderId,
    orderData,
    {
      paymentId: paymentEntity.id || "",
      qrId: qrEntity.id || paymentEntity.notes?.qrCodeId || orderData.razorpayQrId || "",
      amountPaise: Number(paymentEntity.amount || qrEntity.payments_amount_received || 0),
      currency: paymentEntity.currency || "INR",
      paymentStatus: pStatus
    },
    deps
  );
  return { handled: true, event: eventName, orderId, ...res };
}

async function syncRazorpayQrPaymentStatus(orderId, orderData, deps = {}) {
  const fetchFn = deps.fetch || fetch;
  if (orderData.paymentStatus === "paid") {
    return {
      paid: true,
      paymentStatus: "paid",
      paymentMethod: orderData.paymentMethod || "upi",
      razorpayPaymentId: orderData.razorpayPaymentId || ""
    };
  }
  const qrId = String(orderData.razorpayQrId || "").trim();
  if (!qrId) {
    return { paid: false, paymentStatus: "unpaid" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  let data;
  try {
    const res = await fetchFn(`${RAZORPAY_API_BASE}/payments/qr_codes/${encodeURIComponent(qrId)}/payments`, {
      method: "GET",
      headers: { Authorization: getRazorpayAuthHeader() },
      signal: controller.signal
    });
    if (!res.ok) {
      return { paid: false, paymentStatus: "unpaid" };
    }
    data = await res.json().catch(() => ({}));
  } finally {
    clearTimeout(timer);
  }

  const items = Array.isArray(data?.items) ? data.items : [];
  const expectedPaise = getExpectedOrderPaise(orderData);
  if (expectedPaise <= 0) {
    return { paid: false, paymentStatus: "unpaid" };
  }
  const match = items.find(p =>
    p &&
    p.status === "captured" &&
    String(p.currency || "").toUpperCase() === "INR" &&
    Number(p.amount || 0) >= expectedPaise
  );

  if (!match) {
    return { paid: false, paymentStatus: "unpaid" };
  }

  const marked = await markOrderPaidVerified(
    orderId,
    orderData,
    {
      paymentId: match.id || "",
      qrId,
      amountPaise: Number(match.amount || 0),
      currency: match.currency || "INR",
      paymentStatus: match.status
    },
    deps
  );
  return {
    paid: Boolean(marked.updated || orderData.paymentStatus === "paid"),
    paymentStatus: marked.updated ? "paid" : (orderData.paymentStatus || "unpaid"),
    paymentMethod: "upi",
    razorpayPaymentId: String(match.id || "")
  };
}

module.exports = {
  getRazorpayConfigStatus,
  isRestaurantAllowedForRazorpay,
  verifyFirebaseIdToken,
  isValidOrderId,
  fromFirestoreValue,
  firestoreGetOrder,
  computeAuthoritativeOrderTotalPaise,
  createRazorpayUpiQrForOrder,
  verifyRazorpayWebhookSignature,
  markOrderPaidVerified,
  processRazorpayWebhookEvent,
  syncRazorpayQrPaymentStatus
};
