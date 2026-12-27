// ================================================================
// DineFlow — Firebase Auth (Google Sign-In) & Firestore Sync
// Uses named Enterprise database: restaurantrate-db (Starter Tier)
// ================================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  runTransaction,
  query,
  where,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

// Mirrors ./firebase-applet-config.json
export const firebaseConfig = {
  apiKey: "AIzaSyAEsf8HfuV3S5I9DnqLXYcyQ_YLDyP3nZU",
  appId: "1:513495301489:web:27131ac8f1c6de119d4ad0",
  authDomain: "majestic-text-p4flp.firebaseapp.com",
  messagingSenderId: "513495301489",
  projectId: "majestic-text-p4flp",
  projectNumber: "513495301489",
  storageBucket: "majestic-text-p4flp.firebasestorage.app",
  version: "2",
  firestoreDatabaseId: "restaurantrate-db"
};

export const ADMIN_UID = "5xKyzjD1z5X5FXBpirKxnaYebNu1";
export const ADMIN_EMAIL = "srimanthojusaiteja34@gmail.com";

export function isPrimaryAdminUser(user) {
  return Boolean(
    user
    && user.uid === ADMIN_UID
    && user.email === ADMIN_EMAIL
    && user.emailVerified === true
  );
}

export const ALLOWED_TAGS = [
  "Too salty",
  "Too spicy",
  "Bland / underseasoned",
  "Too oily",
  "Served cold",
  "Small portion",
  "Overcooked",
  "Undercooked",
  "Slow serving",
  "Overpriced",
  "Not fresh",
  "Texture off",
  "Great flavor",
  "Perfect spice",
  "Served hot",
  "Generous portion",
  "Fresh ingredients",
  "Great value",
  "Nice plating"
];

export const ALLOWED_CATEGORIES = [
  "Starters",
  "Biryani",
  "Main Course",
  "Desserts",
  "Drinks"
];

// Default per-restaurant category list (restaurants may customise their own `categories` array).
export const DEFAULT_CATEGORIES = [...ALLOWED_CATEGORIES];
export const MAX_CATEGORIES = 30;
export const MAX_CATEGORY_LEN = 40;

/** Platform admin (full access to every restaurant). Only the primary verified admin exists today. */
export function isAdminUser(user) {
  return isPrimaryAdminUser(user);
}

/** True when `user` may manage (edit/delete) the restaurant document `rest` (owner or admin). */
export function canManageRestaurant(user, rest) {
  if (!user || !rest) return false;
  return isAdminUser(user) || rest.ownerId === user.uid;
}

export function sanitizeCategoryName(raw) {
  return String(raw ?? "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_CATEGORY_LEN);
}

export function sanitizeCategoryList(list) {
  const out = [];
  const seen = new Set();
  (Array.isArray(list) ? list : []).forEach(c => {
    const clean = sanitizeCategoryName(c);
    const key = clean.toLowerCase();
    if (!clean || seen.has(key) || out.length >= MAX_CATEGORIES) return;
    seen.add(key);
    out.push(clean);
  });
  return out;
}

function sanitizeDishCategory(raw, fallback = "Main Course") {
  const clean = sanitizeCategoryName(raw);
  return clean || sanitizeCategoryName(fallback) || "Main Course";
}

function sanitizeSortOrder(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(1000000, Math.round(n)));
}

export const ALLOWED_ASPECT_KEYS = [
  "taste",
  "temperature",
  "portion",
  "value",
  "presentation"
];

export const OperationType = Object.freeze({
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write"
});

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

const googleProvider = new GoogleAuthProvider();

export function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path: path ?? null,
    authInfo: {
      userId: u?.uid ?? null,
      email: u?.email ?? null,
      emailVerified: u?.emailVerified ?? null,
      isAnonymous: u?.isAnonymous ?? null,
      tenantId: u?.tenantId ?? null,
      providerInfo: (u?.providerData || []).map(p => ({
        providerId: p.providerId,
        email: p.email
      }))
    }
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function normalizeLocalhostForAuth() {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === "127.0.0.1") {
    standaloneUrl.hostname = "localhost";
    window.location.replace(standaloneUrl.toString());
    return true;
  }
  return false;
}

export function getStandaloneUrl() {
  const u = new URL(window.location.href);
  if (u.hostname === "127.0.0.1") u.hostname = "localhost";
  return u.toString();
}

export async function signInWithGoogle() {
  if (normalizeLocalhostForAuth()) return null;
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser() {
  await signOut(auth);
}

export function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

function sanitizeImage(url, allowExternal = true) {
  if (!url) return "";
  const trimmed = String(url).trim();
  if (trimmed.length <= 200 && /^assets\/[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(trimmed)) return trimmed;
  if (!allowExternal) return "";
  if (
    trimmed.length <= 2048 &&
    /^https:\/\/[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+(:[1-9][0-9]{0,4})?(\/[^ \t\r\n"'<>\\`]*)?$/.test(trimmed)
  ) {
    return trimmed;
  }
  if (
    trimmed.length >= 30 &&
    trimmed.length <= 220000 &&
    /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  ) {
    return trimmed;
  }
  return "";
}

function sanitizeAspects(rawAspects) {
  const clean = {};
  if (!rawAspects || typeof rawAspects !== "object") return clean;
  for (const key of ALLOWED_ASPECT_KEYS) {
    const val = Number(rawAspects[key]);
    if (Number.isInteger(val) && val >= 1 && val <= 5) {
      clean[key] = val;
    }
  }
  return clean;
}

function sanitizeTags(rawTags) {
  if (!Array.isArray(rawTags)) return [];
  const seen = new Set();
  for (const tag of rawTags) {
    if (typeof tag === "string" && ALLOWED_TAGS.includes(tag)) {
      seen.add(tag);
    }
  }
  return Array.from(seen).slice(0, 19);
}

function toMillis(ts) {
  if (!ts) return Date.now();
  if (typeof ts === "number") return ts;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  return Date.now();
}

function makeDocId(prefix) {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`.slice(0, 60);
}

/* ==================== RESTAURANTS ==================== */

async function commitInChunks(operations, chunkSize = 450) {
  for (let i = 0; i < operations.length; i += chunkSize) {
    const batch = writeBatch(db);
    operations.slice(i, i + chunkSize).forEach(op => op(batch));
    await batch.commit();
  }
}

function sanitizeUpiId(raw) {
  const clean = String(raw || "").trim().slice(0, 80);
  if (!clean) return "";
  if (!/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/.test(clean)) {
    throw new Error("Please enter a valid UPI ID (e.g. yourname@okaxis or 9876543210@ybl).");
  }
  return clean;
}

function sanitizeUpiPayeeName(raw) {
  return String(raw || "").replace(/[\r\n@]+/g, " ").trim().slice(0, 60);
}

export async function upsertRestaurant(id, name, isPublic = true, knownExisting = null, upiDetails = null) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  const cleanName = String(name || "").trim().slice(0, 80);
  if (!cleanName) throw new Error("Restaurant name is required.");
  const nextPublic = Boolean(isPublic);
  const ref = doc(db, "restaurants", id);

  const hasUpiUpdate = upiDetails && typeof upiDetails === "object";
  const nextUpiId = hasUpiUpdate
    ? sanitizeUpiId(upiDetails.upiId)
    : sanitizeUpiId(knownExisting?.upiId || "");
  const nextUpiPayeeName = hasUpiUpdate
    ? sanitizeUpiPayeeName(upiDetails.upiPayeeName)
    : sanitizeUpiPayeeName(knownExisting?.upiPayeeName || "");

  try {
    if (knownExisting) {
      if (!canManageRestaurant(user, knownExisting)) {
        throw new Error("Only the restaurant owner can update this restaurant.");
      }
      const updates = {
        name: cleanName,
        isPublic: nextPublic,
        ...(hasUpiUpdate ? { upiId: nextUpiId, upiPayeeName: nextUpiPayeeName } : {})
      };
      if (Boolean(knownExisting.isPublic) !== nextPublic) {
        await cascadeRestaurantVisibility(id, knownExisting.ownerId || user.uid, nextPublic, updates);
      } else {
        await updateDoc(ref, {
          ...updates,
          updatedAt: serverTimestamp()
        });
      }
      return {
        ...knownExisting,
        ...updates
      };
    }

    const payload = {
      id,
      name: cleanName,
      ownerId: user.uid,
      isPublic: nextPublic,
      upiId: nextUpiId,
      upiPayeeName: nextUpiPayeeName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    await setDoc(ref, payload);
    return { ...payload, createdAt: Date.now(), updatedAt: Date.now() };
  } catch (err) {
    if (
      err?.message?.includes("Only the restaurant owner") ||
      err?.message?.includes("required") ||
      err?.message?.includes("valid UPI ID") ||
      err?.message?.includes("too many records")
    ) {
      throw err;
    }
    if (err?.code === "permission-denied") {
      throw new Error("Permission denied — confirm your owner account is approved by the admin and this Restaurant ID is unique.");
    }
    handleFirestoreError(err, OperationType.WRITE, `restaurants/${id}`);
  }
}

export async function cascadeRestaurantVisibility(restaurantId, ownerId, nextIsPublic, restUpdates = null) {
  const path = `restaurants/${restaurantId}`;
  try {
    const [dishSnap, revSnap] = await Promise.all([
      getDocs(query(
        collection(db, "dishes"),
        where("restaurantId", "==", restaurantId),
        where("restaurantOwnerId", "==", ownerId)
      )),
      getDocs(query(
        collection(db, "reviews"),
        where("restaurantId", "==", restaurantId),
        where("restaurantOwnerId", "==", ownerId)
      ))
    ]);

    const totalOps = (restUpdates ? 1 : 0) + dishSnap.size + revSnap.size;
    if (totalOps > 500) {
      throw new Error("This restaurant has too many records (>500) to switch visibility atomically in one step.");
    }

    const batch = writeBatch(db);
    if (restUpdates) {
      const restPatch = {
        name: restUpdates.name,
        isPublic: Boolean(restUpdates.isPublic),
        updatedAt: serverTimestamp()
      };
      if (restUpdates.upiId !== undefined) restPatch.upiId = restUpdates.upiId;
      if (restUpdates.upiPayeeName !== undefined) restPatch.upiPayeeName = restUpdates.upiPayeeName;
      batch.update(doc(db, "restaurants", restaurantId), restPatch);
    }
    if (!nextIsPublic) {
      dishSnap.docs.forEach(d => {
        batch.update(d.ref, { isPublic: false, updatedAt: serverTimestamp() });
      });
    } else {
      dishSnap.docs.forEach(d => {
        const data = d.data();
        // Owner- or admin-authored menu dishes follow the restaurant; diner-submitted unlisted dishes stay private.
        if (data.createdBy === ownerId || data.createdBy === ADMIN_UID) {
          batch.update(d.ref, { isPublic: true, updatedAt: serverTimestamp() });
        }
      });
    }
    revSnap.docs.forEach(r => {
      batch.update(r.ref, { isPublic: Boolean(nextIsPublic) });
    });
    await batch.commit();
  } catch (err) {
    if (err?.message?.includes("too many records")) throw err;
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function publishStarterRestaurant(id, name, localFoods, isPublic = true) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  const cleanName = String(name || "").trim().slice(0, 80);
  if (!cleanName) throw new Error("Restaurant name is required.");
  const restRef = doc(db, "restaurants", id);

  try {
    await setDoc(restRef, {
      id,
      name: cleanName,
      ownerId: user.uid,
      isPublic: Boolean(isPublic),
      categories: (() => {
        const fromFoods = sanitizeCategoryList((localFoods || []).map(f => f.category));
        return sanitizeCategoryList([...DEFAULT_CATEGORIES, ...fromFoods]);
      })(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    const ops = localFoods.map((f, idx) => {
      const dishId = makeDocId("dish");
      const dishRef = doc(db, "dishes", dishId);
      const dishPayload = {
        id: dishId,
        restaurantId: id,
        restaurantOwnerId: user.uid,
        createdBy: user.uid,
        name: String(f.name || "Untitled Dish").trim().slice(0, 60) || "Untitled Dish",
        category: sanitizeDishCategory(f.category),
        price: Math.max(0, Math.min(50000, Number(f.price) || 0)),
        diet: f.diet === "non-veg" ? "non-veg" : "veg",
        description: String(f.description || "").trim().slice(0, 200),
        image: sanitizeImage(f.image, true),
        status: "open",
        isPublic: Boolean(isPublic),
        sortOrder: sanitizeSortOrder(f.sortOrder) ?? (idx + 1) * 10,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      return batch => batch.set(dishRef, dishPayload);
    });
    await commitInChunks(ops, 450);
    return { id, name: cleanName, ownerId: user.uid, isPublic: Boolean(isPublic) };
  } catch (err) {
    if (err?.code === "permission-denied") {
      throw new Error("Permission denied — confirm your owner account is approved by the admin and pick a unique Restaurant ID.");
    }
    handleFirestoreError(err, OperationType.WRITE, `restaurants/${id}`);
  }
}

/**
 * Owner-only cascading delete:
 * 1) Delete dishes while parent restaurant still exists (satisfies isParentOwnedBy).
 * 2) Delete reviews once dishes are gone (satisfies !exists(dish)).
 * 3) Delete the restaurant document last.
 */
export async function deleteRestaurantCascade(restaurantId) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  if (!restaurantId) throw new Error("Restaurant ID is required");

  try {
    const restRef = doc(db, "restaurants", restaurantId);
    const restSnap = await getDoc(restRef);
    if (!restSnap.exists()) return { deletedDishes: 0, deletedReviews: 0, deletedOrders: 0 };
    if (!canManageRestaurant(user, restSnap.data())) {
      throw new Error("Only the restaurant owner can delete this restaurant.");
    }
    const ownerUid = restSnap.data()?.ownerId || user.uid;

    const [dishSnap, revSnap, orderSnap] = await Promise.all([
      getDocs(query(
        collection(db, "dishes"),
        where("restaurantId", "==", restaurantId),
        where("restaurantOwnerId", "==", ownerUid)
      )),
      getDocs(query(
        collection(db, "reviews"),
        where("restaurantId", "==", restaurantId),
        where("restaurantOwnerId", "==", ownerUid)
      )),
      getDocs(query(
        collection(db, "orders"),
        where("restaurantId", "==", restaurantId),
        where("restaurantOwnerId", "==", ownerUid)
      ))
    ]);

    if (!dishSnap.empty) {
      await commitInChunks(dishSnap.docs.map(d => batch => batch.delete(d.ref)), 450);
    }
    if (!revSnap.empty) {
      await commitInChunks(revSnap.docs.map(r => batch => batch.delete(r.ref)), 450);
    }
    if (!orderSnap.empty) {
      for (const orderDoc of orderSnap.docs) {
        if (orderDoc.data()?.hasSubItems) {
          const itemsSnap = await getDocs(query(
            collection(db, "orders", orderDoc.id, "items"),
            where("restaurantOwnerId", "==", ownerUid)
          ));
          if (!itemsSnap.empty) {
            await commitInChunks(itemsSnap.docs.map(d => batch => batch.delete(d.ref)), 450);
          }
          subItemsCache.delete(`${user.uid}:${orderDoc.id}`);
        }
      }
      await commitInChunks(orderSnap.docs.map(o => batch => batch.delete(o.ref)), 450);
    }
    await deleteDoc(restRef);

    return {
      deletedDishes: dishSnap.size,
      deletedReviews: revSnap.size,
      deletedOrders: orderSnap.size
    };
  } catch (err) {
    if (err?.message?.includes("Only the restaurant owner")) throw err;
    handleFirestoreError(err, OperationType.DELETE, `restaurants/${restaurantId}`);
  }
}

/* ==================== DISHES ==================== */

export async function createDish(restaurant, dishInput) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  const dishId = makeDocId("dish");
  const isOwner = canManageRestaurant(user, restaurant);
  const payload = {
    id: dishId,
    restaurantId: restaurant.id,
    restaurantOwnerId: restaurant.ownerId,
    createdBy: user.uid,
    name: String(dishInput.name || "").trim().slice(0, 60),
    category: sanitizeDishCategory(dishInput.category),
    price: Math.max(0, Math.min(50000, Number(dishInput.price) || 0)),
    diet: dishInput.diet === "non-veg" ? "non-veg" : "veg",
    description: String(dishInput.description || "").trim().slice(0, 200),
    image: isOwner ? sanitizeImage(dishInput.image, true) : "",
    status: "open",
    isPublic: isOwner ? Boolean(restaurant.isPublic) : false,
    ...(isOwner && sanitizeSortOrder(dishInput.sortOrder) !== null ? { sortOrder: sanitizeSortOrder(dishInput.sortOrder) } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, "dishes", dishId), payload);
    return { ...payload, createdAt: Date.now(), updatedAt: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `dishes/${dishId}`);
  }
}

export async function updateDish(dish, updates) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  const ref = doc(db, "dishes", dish.id);
  try {
    await updateDoc(ref, {
      name: String(updates.name ?? dish.name).trim().slice(0, 60),
      category: sanitizeDishCategory(updates.category, dish.category),
      price: Math.max(0, Math.min(50000, Number(updates.price ?? dish.price) || 0)),
      diet: (updates.diet ?? dish.diet) === "non-veg" ? "non-veg" : "veg",
      description: String(updates.description ?? dish.description ?? "").trim().slice(0, 200),
      image: updates.image !== undefined ? sanitizeImage(updates.image, true) : sanitizeImage(dish.image, true),
      status: ["open", "progress", "resolved"].includes(updates.status ?? dish.status) ? (updates.status ?? dish.status) : "open",
      isPublic: Boolean(updates.isPublic ?? dish.isPublic),
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `dishes/${dish.id}`);
  }
}

export async function updateDishStatus(dishId, status) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  const safeStatus = ["open", "progress", "resolved"].includes(status) ? status : "open";
  try {
    await updateDoc(doc(db, "dishes", dishId), {
      status: safeStatus,
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `dishes/${dishId}`);
  }
}

export async function deleteDishDoc(dishId) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  try {
    await deleteDoc(doc(db, "dishes", dishId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `dishes/${dishId}`);
  }
}

/**
 * Persist dish ordering (and optionally category moves) for a restaurant in one or more batches.
 * `entries`: [{ id, sortOrder, category? }]. Only fields that changed should be passed.
 */
export async function saveDishArrangement(entries) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  const ops = (Array.isArray(entries) ? entries : [])
    .filter(e => e && e.id)
    .map(e => {
      const patch = { updatedAt: serverTimestamp() };
      const so = sanitizeSortOrder(e.sortOrder);
      if (so !== null) patch.sortOrder = so;
      if (e.category !== undefined) patch.category = sanitizeDishCategory(e.category);
      const ref = doc(db, "dishes", String(e.id));
      return batch => batch.update(ref, patch);
    });
  if (!ops.length) return 0;
  try {
    await commitInChunks(ops, 450);
    return ops.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, "dishes:arrangement");
  }
}

/** Save a restaurant's ordered category list (owner or admin). */
export async function saveRestaurantCategories(restaurantId, categories) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  const clean = sanitizeCategoryList(categories);
  if (!clean.length) throw new Error("Keep at least one category.");
  try {
    await updateDoc(doc(db, "restaurants", restaurantId), {
      categories: clean,
      updatedAt: serverTimestamp()
    });
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `restaurants/${restaurantId}`);
  }
}

/* ==================== REVIEWS ==================== */

export async function saveReview(restaurantId, dishId, stars, text, extra = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  const starInt = Number(stars);
  if (!restaurantId || !dishId || !Number.isInteger(starInt) || starInt < 1 || starInt > 5) {
    throw new Error("Invalid review details");
  }

  const revRef = doc(collection(db, "reviews"));
  const reviewId = revRef.id;
  const restRef = doc(db, "restaurants", restaurantId);
  const dishRef = doc(db, "dishes", dishId);

  try {
    const safeDisplayName = user.displayName && !user.displayName.includes("@") ? user.displayName : "Anonymous";
    const rawReviewer = String(extra.reviewerName || safeDisplayName).replace(/[\r\n]+/g, " ").trim().slice(0, 40);
    const safeReviewer = rawReviewer.includes("@") ? "Anonymous" : rawReviewer;

    let savedPayload = null;

    await runTransaction(db, async transaction => {
      let restSnap;
      let dishSnap;
      try {
        [restSnap, dishSnap] = await Promise.all([
          transaction.get(restRef),
          transaction.get(dishRef)
        ]);
      } catch (lookupErr) {
        if (lookupErr?.code === "permission-denied") {
          throw new Error("Restaurant or dish is not available in the cloud database.");
        }
        throw lookupErr;
      }
      if (!restSnap.exists()) throw new Error("Restaurant not found in cloud database.");
      if (!dishSnap.exists()) throw new Error("Dish not found in cloud database.");

      const rest = restSnap.data();
      const dish = dishSnap.data();

      savedPayload = {
        id: reviewId,
        restaurantId,
        restaurantOwnerId: rest.ownerId,
        dishId,
        authorId: user.uid,
        stars: starInt,
        aspects: sanitizeAspects(extra.aspects),
        tags: sanitizeTags(extra.tags),
        comment: String(text ?? extra.comment ?? "").trim().slice(0, 500),
        reviewerName: safeReviewer,
        table: String(extra.table || "").trim().slice(0, 12),
        isPublic: Boolean(rest.isPublic),
        countedInDishAggregate: dish.isPublic === true,
        createdAt: serverTimestamp()
      };

      transaction.set(revRef, savedPayload);

      // Update public numeric aggregate on public dishes so customers see live average ratings
      // without ever gaining read access to /reviews.
      if (dish.isPublic === true) {
        const prevCount = Number.isInteger(dish.ratingCount) && dish.ratingCount >= 0 ? dish.ratingCount : 0;
        const prevSum = Number.isInteger(dish.ratingSum) && dish.ratingSum >= 0 ? dish.ratingSum : 0;
        transaction.update(dishRef, {
          ratingCount: prevCount + 1,
          ratingSum: prevSum + starInt,
          lastReviewId: reviewId
        });
      }
    });

    return { ...savedPayload, createdAt: Date.now() };
  } catch (err) {
    if (err?.message?.includes("not found in cloud") || err?.message?.includes("not available in the cloud")) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `reviews/${reviewId}`);
  }
}

export async function getRestaurantReviews(restaurantId, ownerUid = null) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  const filterOwner = (isAdminUser(user) && ownerUid) ? ownerUid : user.uid;
  const q = query(
    collection(db, "reviews"),
    where("restaurantId", "==", restaurantId),
    where("restaurantOwnerId", "==", filterOwner)
  );
  try {
    const snap = await getDocs(q);
    return snap.docs.map(d => {
      const data = d.data();
      return { ...data, id: d.id, createdAt: toMillis(data.createdAt) };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "reviews");
  }
}

export async function deleteReviewDoc(reviewId, dishId = null, stars = 0) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  try {
    const revRef = doc(db, "reviews", reviewId);
    await runTransaction(db, async transaction => {
      const revSnap = await transaction.get(revRef);
      if (!revSnap.exists()) return;
      const revData = revSnap.data() || {};
      const resolvedDishId = dishId || revData.dishId || null;
      const actualStars = Number(revData.stars ?? stars) || 0;
      const wasCounted = revData.countedInDishAggregate !== false;
      let dishRef = null;
      let dishSnap = null;
      if (wasCounted && resolvedDishId) {
        dishRef = doc(db, "dishes", resolvedDishId);
        dishSnap = await transaction.get(dishRef);
      }
      transaction.delete(revRef);
      if (wasCounted && dishRef && dishSnap && dishSnap.exists()) {
        const dish = dishSnap.data();
        const prevCount = Number.isInteger(dish.ratingCount) ? dish.ratingCount : 0;
        const prevSum = Number.isInteger(dish.ratingSum) ? dish.ratingSum : 0;
        if (prevCount > 0) {
          const nextCount = prevCount - 1;
          const nextSum = nextCount === 0
            ? 0
            : Math.min(nextCount * 5, Math.max(nextCount, prevSum - actualStars));
          transaction.update(dishRef, {
            ratingCount: nextCount,
            ratingSum: nextSum,
            lastReviewId: reviewId
          });
        }
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `reviews/${reviewId}`);
  }
}

/* ==================== OWNER ACCESS, SECURITY CONTROLS & AUDIT LOGS ==================== */

function makeSecurityLogId() {
  const rand = Math.random().toString(36).slice(2, 10);
  return `log_${Date.now()}_${rand}`.slice(0, 60);
}

function addSecurityLogToBatch(batch, user, action, targetUid, detail) {
  const logId = makeSecurityLogId();
  const cleanDetail = String(detail || "").replace(/[\r\n]+/g, " ").trim().slice(0, 250);
  batch.set(doc(db, "securityLogs", logId), {
    id: logId,
    action,
    targetUid: String(targetUid || "").slice(0, 128),
    detail: cleanDetail,
    actorId: user.uid,
    createdAt: serverTimestamp()
  });
}

export function subscribeAppPublicSettings(user, onUpdate, onError) {
  if (!user) return () => {};
  return onSnapshot(
    doc(db, "appSettings", "public"),
    snap => {
      if (!snap.exists()) {
        onUpdate({ allowOwnerRequests: true, updatedAt: 0 });
        return;
      }
      const d = snap.data();
      onUpdate({
        allowOwnerRequests: d.allowOwnerRequests !== false,
        updatedAt: toMillis(d.updatedAt)
      });
    },
    err => {
      logFirestoreError(err, OperationType.GET, "appSettings/public");
      if (onError) onError(err);
    }
  );
}

export function subscribeAdminSecurityControls(user, onUpdate, onError) {
  if (!isPrimaryAdminUser(user)) return () => {};
  let maxApprovedOwners = 25;
  let logs = [];
  const emit = () => onUpdate({ maxApprovedOwners, logs });

  const unsubSettings = onSnapshot(
    doc(db, "appSettings", "admin"),
    snap => {
      if (snap.exists() && Number.isInteger(snap.data().maxApprovedOwners)) {
        maxApprovedOwners = Math.min(500, Math.max(1, snap.data().maxApprovedOwners));
      } else {
        maxApprovedOwners = 25;
      }
      emit();
    },
    err => {
      logFirestoreError(err, OperationType.GET, "appSettings/admin");
      if (onError) onError(err);
    }
  );

  const unsubLogs = onSnapshot(
    collection(db, "securityLogs"),
    snap => {
      logs = snap.docs
        .map(d => ({ ...d.data(), id: d.id, createdAt: toMillis(d.data().createdAt) }))
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 15);
      emit();
    },
    err => {
      logFirestoreError(err, OperationType.LIST, "securityLogs");
      if (onError) onError(err);
    }
  );

  return () => {
    unsubSettings();
    unsubLogs();
  };
}

export async function updateMaxApprovedOwners(newLimit) {
  const user = auth.currentUser;
  if (!isPrimaryAdminUser(user)) throw new Error("Only the verified platform admin can change the owner seat limit.");
  const parsed = Math.floor(Number(newLimit));
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 500) {
    throw new Error("Owner seat limit must be a whole number between 1 and 500.");
  }
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "appSettings", "admin"), {
      maxApprovedOwners: parsed,
      updatedBy: user.uid,
      updatedAt: serverTimestamp()
    });
    addSecurityLogToBatch(batch, user, "update_owner_limit", "", `Set max approved owner seats to ${parsed}`);
    await batch.commit();
    return parsed;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, "appSettings/admin");
  }
}

export async function setOwnerRequestsOpen(isOpen) {
  const user = auth.currentUser;
  if (!isPrimaryAdminUser(user)) throw new Error("Only the verified platform admin can open or pause owner requests.");
  const flag = Boolean(isOpen);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "appSettings", "public"), {
      allowOwnerRequests: flag,
      updatedBy: user.uid,
      updatedAt: serverTimestamp()
    });
    addSecurityLogToBatch(
      batch,
      user,
      flag ? "resume_requests" : "pause_requests",
      "",
      flag ? "Opened new owner access requests" : "Paused new owner access requests"
    );
    await batch.commit();
    return flag;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, "appSettings/public");
  }
}

export function subscribeMyOwnerAccess(user, onUpdate, onError) {
  if (!user) return () => {};
  const isAdminUser = isPrimaryAdminUser(user);
  let currentRequest = null;
  let isApproved = isAdminUser;
  let isSuspended = false;
  let reqLoaded = false;
  let appLoaded = isAdminUser;

  const emit = () => {
    onUpdate({
      isAdmin: isAdminUser,
      isApproved,
      isSuspended,
      request: currentRequest,
      loaded: reqLoaded && appLoaded
    });
  };

  if (isAdminUser) {
    emit();
  }

  const unsubReq = onSnapshot(
    doc(db, "ownerRequests", user.uid),
    snap => {
      reqLoaded = true;
      currentRequest = snap.exists()
        ? { ...snap.data(), userId: snap.id, createdAt: toMillis(snap.data().createdAt), updatedAt: toMillis(snap.data().updatedAt) }
        : null;
      emit();
    },
    err => {
      reqLoaded = true;
      logFirestoreError(err, OperationType.GET, `ownerRequests/${user.uid}`);
      if (onError) onError(err);
      emit();
    }
  );

  let unsubApp = () => {};
  if (!isAdminUser) {
    unsubApp = onSnapshot(
      doc(db, "approvedOwners", user.uid),
      snap => {
        appLoaded = true;
        if (snap.exists()) {
          const status = snap.data().status || "active";
          isSuspended = status === "suspended";
          isApproved = !isSuspended;
        } else {
          isSuspended = false;
          isApproved = false;
        }
        emit();
      },
      err => {
        appLoaded = true;
        logFirestoreError(err, OperationType.GET, `approvedOwners/${user.uid}`);
        if (onError) onError(err);
        emit();
      }
    );
  }

  return () => {
    unsubReq();
    unsubApp();
  };
}

export async function submitOwnerRequest({ restaurantName, note = "" }, knownExisting = null) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  if (!user.email || !user.emailVerified) {
    throw new Error("A verified Google email is required to request owner access.");
  }
  const cleanRestName = String(restaurantName || "").replace(/[\r\n]+/g, " ").trim().slice(0, 80);
  if (!cleanRestName) throw new Error("Please enter your restaurant name.");
  const rawDisplay = String(user.displayName || user.email.split("@")[0] || "Owner")
    .replace(/[\r\n@]+/g, " ")
    .trim()
    .slice(0, 60);
  const safeDisplay = rawDisplay || "Owner";
  const cleanNote = String(note || "").replace(/[\r\n]+/g, " ").trim().slice(0, 250);
  const ref = doc(db, "ownerRequests", user.uid);

  try {
    if (knownExisting) {
      await updateDoc(ref, {
        displayName: safeDisplay,
        restaurantName: cleanRestName,
        note: cleanNote,
        status: "pending",
        updatedAt: serverTimestamp()
      });
    } else {
      await setDoc(ref, {
        userId: user.uid,
        displayName: safeDisplay,
        email: user.email,
        restaurantName: cleanRestName,
        note: cleanNote,
        status: "pending",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
    return { userId: user.uid, status: "pending", restaurantName: cleanRestName };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `ownerRequests/${user.uid}`);
  }
}

export function subscribeAdminOwnerRequests(user, onUpdate, onError) {
  if (!isPrimaryAdminUser(user)) return () => {};
  let requests = [];
  let approved = [];
  const emit = () => onUpdate({ requests, approved });

  const unsubReqs = onSnapshot(
    collection(db, "ownerRequests"),
    snap => {
      requests = snap.docs
        .map(d => ({ ...d.data(), userId: d.id, createdAt: toMillis(d.data().createdAt), updatedAt: toMillis(d.data().updatedAt) }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      emit();
    },
    err => {
      logFirestoreError(err, OperationType.LIST, "ownerRequests");
      if (onError) onError(err);
    }
  );

  const unsubApproved = onSnapshot(
    collection(db, "approvedOwners"),
    snap => {
      approved = snap.docs
        .map(d => ({ ...d.data(), userId: d.id, status: d.data().status || "active", approvedAt: toMillis(d.data().approvedAt) }))
        .sort((a, b) => b.approvedAt - a.approvedAt);
      emit();
    },
    err => {
      logFirestoreError(err, OperationType.LIST, "approvedOwners");
      if (onError) onError(err);
    }
  );

  return () => {
    unsubReqs();
    unsubApproved();
  };
}

export async function approveOwnerRequest(reqDoc, { activeCount = 0, maxAllowed = 25 } = {}) {
  const user = auth.currentUser;
  if (!isPrimaryAdminUser(user)) throw new Error("Only the verified platform admin can approve owners.");
  if (!reqDoc?.userId) throw new Error("Invalid request");
  if (activeCount >= maxAllowed) {
    throw new Error(`Owner seat limit reached (${activeCount}/${maxAllowed}). Raise the limit in Admin Security Controls first.`);
  }
  const safeDisplay = String(reqDoc.displayName || "Owner").replace(/[\r\n@]+/g, " ").trim().slice(0, 60) || "Owner";
  const safeRest = String(reqDoc.restaurantName || "").replace(/[\r\n]+/g, " ").trim().slice(0, 80);

  try {
    const approvedRef = doc(db, "approvedOwners", reqDoc.userId);
    const existingApproved = await getDoc(approvedRef);
    const batch = writeBatch(db);
    if (existingApproved.exists()) {
      batch.update(approvedRef, {
        displayName: safeDisplay,
        restaurantName: safeRest,
        status: "active"
      });
    } else {
      batch.set(approvedRef, {
        userId: reqDoc.userId,
        displayName: safeDisplay,
        email: String(reqDoc.email || "").trim().slice(0, 120),
        restaurantName: safeRest,
        status: "active",
        approvedBy: user.uid,
        approvedAt: serverTimestamp()
      });
    }
    batch.update(doc(db, "ownerRequests", reqDoc.userId), {
      status: "approved",
      updatedAt: serverTimestamp()
    });
    addSecurityLogToBatch(batch, user, "approve_owner", reqDoc.userId, `Approved ${safeDisplay}${safeRest ? ` (${safeRest})` : ""}`);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `approvedOwners/${reqDoc.userId}`);
  }
}

export async function setApprovedOwnerStatus(userId, newStatus, displayName = "") {
  const user = auth.currentUser;
  if (!isPrimaryAdminUser(user)) throw new Error("Only the verified platform admin can suspend or restore owners.");
  if (newStatus !== "active" && newStatus !== "suspended") throw new Error("Invalid owner status");
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, "approvedOwners", userId), { status: newStatus });
    addSecurityLogToBatch(
      batch,
      user,
      newStatus === "suspended" ? "suspend_owner" : "restore_owner",
      userId,
      `${newStatus === "suspended" ? "Suspended" : "Restored"} owner ${displayName || userId}`
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `approvedOwners/${userId}`);
  }
}

export async function rejectOwnerRequest(userId, displayName = "") {
  const user = auth.currentUser;
  if (!isPrimaryAdminUser(user)) throw new Error("Only the verified platform admin can reject requests.");
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, "ownerRequests", userId), {
      status: "rejected",
      updatedAt: serverTimestamp()
    });
    addSecurityLogToBatch(batch, user, "reject_owner", userId, `Rejected owner request for ${displayName || userId}`);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `ownerRequests/${userId}`);
  }
}

export async function revokeApprovedOwner(userId, hasRequestDoc = false, displayName = "") {
  const user = auth.currentUser;
  if (!isPrimaryAdminUser(user)) throw new Error("Only the verified platform admin can revoke owners.");
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, "approvedOwners", userId));
    if (hasRequestDoc) {
      batch.update(doc(db, "ownerRequests", userId), {
        status: "rejected",
        updatedAt: serverTimestamp()
      });
    }
    addSecurityLogToBatch(batch, user, "revoke_owner", userId, `Revoked owner access for ${displayName || userId}`);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `approvedOwners/${userId}`);
  }
}

/* ==================== TABLE ORDERS ==================== */

export const ALLOWED_ORDER_STATUSES = [
  "pending",
  "preparing",
  "ready",
  "served",
  "cancelled"
];

export async function fetchOrderItems(order, user) {
  if (!order || !order.id || !user) return [];
  if (!order.hasSubItems && Array.isArray(order.items)) return order.items;
  const isOwner = order.restaurantOwnerId === user.uid;
  const isAdmin = isAdminUser(user) && order.customerId !== user.uid;
  const filterField = (isOwner || isAdmin) ? "restaurantOwnerId" : "customerId";
  const filterValue = isAdmin ? order.restaurantOwnerId : user.uid;
  try {
    const q = query(
      collection(db, "orders", order.id, "items"),
      where(filterField, "==", filterValue)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map(d => d.data())
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  } catch (err) {
    console.warn("Could not load order items:", order.id, err?.code || err);
    return Array.isArray(order.items) ? order.items : [];
  }
}

export async function createOrder({ restaurantId, table, customerName = "", note = "", items = [] }) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  const cleanTable = String(table || "").replace(/[\r\n]+/g, " ").trim().slice(0, 12);
  if (!restaurantId || !cleanTable) throw new Error("Please enter your table number.");
  if (!Array.isArray(items) || items.length < 1 || items.length > 100) {
    throw new Error("Order must contain between 1 and 100 different dishes (up to 99 qty each).");
  }

  const cleanItems = items.map((it, idx) => {
    const qty = Math.max(1, Math.min(99, Math.round(Number(it.qty) || 1)));
    const price = Math.max(0, Math.min(50000, Number(it.price) || 0));
    const name = String(it.name || "Dish").replace(/[\r\n]+/g, " ").trim().slice(0, 60) || "Dish";
    const dishId = String(it.dishId || "").trim().slice(0, 60);
    return {
      itemId: `item-${String(idx).padStart(3, "0")}-${Math.random().toString(36).slice(2, 6)}`.slice(0, 60),
      dishId,
      name,
      price,
      qty,
      diet: it.diet === "non-veg" ? "non-veg" : "veg"
    };
  });
  const totalQty = cleanItems.reduce((sum, it) => sum + it.qty, 0);
  const total = Math.round(cleanItems.reduce((sum, it) => sum + it.price * it.qty, 0) * 100) / 100;

  const orderRef = doc(collection(db, "orders"));
  const orderId = orderRef.id;

  try {
    const restSnap = await getDoc(doc(db, "restaurants", restaurantId));
    if (!restSnap.exists()) throw new Error("Restaurant not found in cloud database.");
    const rest = restSnap.data();

    const safeDisplay = user.displayName && !user.displayName.includes("@") ? user.displayName : "";
    const rawCustomer = String(customerName || safeDisplay).replace(/[\r\n]+/g, " ").trim().slice(0, 40);
    const safeCustomer = rawCustomer.includes("@") ? "" : rawCustomer;

    const payload = {
      id: orderId,
      restaurantId,
      restaurantOwnerId: rest.ownerId,
      customerId: user.uid,
      customerName: safeCustomer,
      table: cleanTable,
      note: String(note || "").replace(/[\r\n]+/g, " ").trim().slice(0, 250),
      hasSubItems: true,
      itemCount: cleanItems.length,
      totalQty,
      total,
      status: "pending",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    const batch = writeBatch(db);
    batch.set(orderRef, payload);
    cleanItems.forEach(it => {
      const itemRef = doc(db, "orders", orderId, "items", it.itemId);
      batch.set(itemRef, {
        id: it.itemId,
        orderId,
        restaurantId,
        restaurantOwnerId: rest.ownerId,
        customerId: user.uid,
        dishId: it.dishId,
        name: it.name,
        price: it.price,
        qty: it.qty,
        diet: it.diet
      });
    });
    await batch.commit();
    return {
      ...payload,
      items: cleanItems.map(({ itemId, ...restItem }) => ({ id: itemId, ...restItem })),
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  } catch (err) {
    if (
      err?.message?.includes("not found") ||
      err?.message?.includes("table number") ||
      err?.message?.includes("between 1 and 100")
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
  }
}

export async function updateOrderStatus(orderId, status) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  if (!ALLOWED_ORDER_STATUSES.includes(status)) throw new Error("Invalid order status");
  try {
    await updateDoc(doc(db, "orders", orderId), {
      status,
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function deleteOrderDoc(orderId) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  try {
    let ownerUid = user.uid;
    if (isAdminUser(user)) {
      try {
        const oSnap = await getDoc(doc(db, "orders", orderId));
        if (oSnap.exists() && oSnap.data()?.restaurantOwnerId) ownerUid = oSnap.data().restaurantOwnerId;
      } catch (_) { /* fall back to own uid */ }
    }
    const itemsSnap = await getDocs(query(
      collection(db, "orders", orderId, "items"),
      where("restaurantOwnerId", "==", ownerUid)
    ));
    if (!itemsSnap.empty) {
      await commitInChunks(itemsSnap.docs.map(d => batch => batch.delete(d.ref)), 450);
    }
    await deleteDoc(doc(db, "orders", orderId));
    subItemsCache.delete(`${user.uid}:${orderId}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `orders/${orderId}`);
  }
}

const subItemsCache = new Map();

async function hydrateOrdersWithSubItems(rawOrders, user) {
  return Promise.all(
    rawOrders.map(async o => {
      if (!o.hasSubItems) return o;
      const cacheKey = `${user.uid}:${o.id}`;
      if (subItemsCache.has(cacheKey)) {
        return { ...o, items: subItemsCache.get(cacheKey) };
      }
      const items = await fetchOrderItems(o, user);
      if (items.length > 0) subItemsCache.set(cacheKey, items);
      return { ...o, items };
    })
  );
}

export function subscribeOwnerOrders(restaurantId, user, onUpdate, onError, ownerUid = null) {
  if (!restaurantId || !user) return () => {};
  const filterOwner = (isAdminUser(user) && ownerUid) ? ownerUid : user.uid;
  const q = query(
    collection(db, "orders"),
    where("restaurantId", "==", restaurantId),
    where("restaurantOwnerId", "==", filterOwner)
  );
  return onSnapshot(
    q,
    async snap => {
      const raw = snap.docs
        .map(d => {
          const data = d.data();
          return {
            ...data,
            id: d.id,
            createdAt: toMillis(data.createdAt),
            updatedAt: toMillis(data.updatedAt)
          };
        })
        .sort((a, b) => b.createdAt - a.createdAt);
      const enriched = await hydrateOrdersWithSubItems(raw, user);
      onUpdate(enriched);
    },
    err => {
      logFirestoreError(err, OperationType.LIST, `orders:${restaurantId}`);
      if (onError) onError(err);
    }
  );
}

export function subscribeCustomerOrders(restaurantId, user, onUpdate, onError) {
  if (!restaurantId || !user) return () => {};
  const q = query(
    collection(db, "orders"),
    where("restaurantId", "==", restaurantId),
    where("customerId", "==", user.uid)
  );
  return onSnapshot(
    q,
    async snap => {
      const raw = snap.docs
        .map(d => {
          const data = d.data();
          return {
            ...data,
            id: d.id,
            createdAt: toMillis(data.createdAt),
            updatedAt: toMillis(data.updatedAt)
          };
        })
        .sort((a, b) => b.createdAt - a.createdAt);
      const enriched = await hydrateOrdersWithSubItems(raw, user);
      onUpdate(enriched);
    },
    err => {
      logFirestoreError(err, OperationType.LIST, `orders:customer:${restaurantId}`);
      if (onError) onError(err);
    }
  );
}

/* ==================== REALTIME LISTENERS ==================== */

/**
 * Strict account isolation: owners ONLY list restaurants where ownerId == their uid.
 * The verified platform admin lists every restaurant (full-access management).
 */
export function subscribeRestaurants(user, onUpdate, onError) {
  if (!user) return () => {};
  const qMine = isAdminUser(user)
    ? query(collection(db, "restaurants"))
    : query(collection(db, "restaurants"), where("ownerId", "==", user.uid));

  return onSnapshot(
    qMine,
    snap => {
      const list = snap.docs
        .map(d => {
          const data = d.data();
          return { ...data, id: d.id, createdAt: toMillis(data.createdAt), updatedAt: toMillis(data.updatedAt) };
        })
        .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
      onUpdate(list);
    },
    err => {
      if (onError) onError(err);
      handleFirestoreError(err, OperationType.LIST, "restaurants");
    }
  );
}

function logFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    code: error?.code ?? null,
    operationType,
    path: path ?? null,
    authInfo: {
      userId: u?.uid ?? null,
      email: u?.email ?? null
    }
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
  return errInfo;
}

/**
 * Subscribe to ONE specific public restaurant via single-doc `get` (never lists all restaurants).
 * Only reads public restaurant metadata and that restaurant's public dishes — NEVER reads reviews.
 */
export function subscribePublicMenu(restaurantId, onRestaurant, onDishes, onError) {
  if (!restaurantId) return () => {};

  const restRef = doc(db, "restaurants", restaurantId);
  const dishesQuery = query(
    collection(db, "dishes"),
    where("restaurantId", "==", restaurantId),
    where("isPublic", "==", true)
  );

  const unsubRest = onSnapshot(
    restRef,
    snap => {
      if (!snap.exists()) {
        onRestaurant(null);
        return;
      }
      const data = snap.data();
      if (data.isPublic !== true) {
        onRestaurant(null);
        return;
      }
      onRestaurant({
        ...data,
        id: snap.id,
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt)
      });
    },
    err => {
      if (err?.code === "permission-denied") {
        onRestaurant(null);
        onDishes([]);
        return;
      }
      logFirestoreError(err, OperationType.GET, `restaurants/${restaurantId}`);
      if (onError) onError(err);
    }
  );

  const unsubDishes = onSnapshot(
    dishesQuery,
    snap => {
      const list = snap.docs.map(d => {
        const { lastReviewId: _omitLastReviewId, ...data } = d.data();
        return {
          ...data,
          id: d.id,
          createdAt: toMillis(data.createdAt),
          updatedAt: toMillis(data.updatedAt)
        };
      });
      onDishes(list);
    },
    err => {
      if (err?.code === "permission-denied") {
        onDishes([]);
        return;
      }
      logFirestoreError(err, OperationType.LIST, `dishes:${restaurantId}`);
      if (onError) onError(err);
    }
  );

  return () => {
    unsubRest();
    unsubDishes();
  };
}

export function subscribeRestaurantData(restaurantId, user, isOwner, onDishes, onReviews, onError, ownerUid = null) {
  if (!restaurantId) return () => {};
  // Owners filter on their own uid; the admin filters on the restaurant's real owner uid.
  const managerFilterUid = user ? ((isAdminUser(user) && ownerUid) ? ownerUid : user.uid) : null;

  const dishesQuery = isOwner && user
    ? query(
        collection(db, "dishes"),
        where("restaurantId", "==", restaurantId),
        where("restaurantOwnerId", "==", managerFilterUid)
      )
    : query(
        collection(db, "dishes"),
        where("restaurantId", "==", restaurantId),
        where("isPublic", "==", true)
      );

  const unsubDishes = onSnapshot(
    dishesQuery,
    snap => {
      const list = snap.docs.map(d => {
        const { lastReviewId: _omitLastReviewId, ...data } = d.data();
        return {
          ...data,
          id: d.id,
          createdAt: toMillis(data.createdAt),
          updatedAt: toMillis(data.updatedAt)
        };
      });
      onDishes(list);
    },
    err => {
      logFirestoreError(err, OperationType.LIST, `dishes:${restaurantId}`);
      if (onError) onError(err);
    }
  );

  // Customers MUST NOT subscribe to or read reviews — owner only.
  if (!isOwner || !user) {
    onReviews([]);
    return () => {
      unsubDishes();
    };
  }

  const reviewsQuery = query(
    collection(db, "reviews"),
    where("restaurantId", "==", restaurantId),
    where("restaurantOwnerId", "==", managerFilterUid)
  );

  const unsubReviews = onSnapshot(
    reviewsQuery,
    snap => {
      const list = snap.docs.map(d => {
        const data = d.data();
        return {
          ...data,
          id: d.id,
          createdAt: toMillis(data.createdAt)
        };
      });
      onReviews(list);
    },
    err => {
      logFirestoreError(err, OperationType.LIST, `reviews:${restaurantId}`);
      if (onError) onError(err);
    }
  );

  return () => {
    unsubDishes();
    unsubReviews();
  };
}
