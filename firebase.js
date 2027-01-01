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
  serverTimestamp,
  deleteField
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

export async function switchGoogleAccount(loginHint = "") {
  if (normalizeLocalhostForAuth()) return null;
  const provider = new GoogleAuthProvider();
  const params = { prompt: "select_account" };
  if (loginHint && String(loginHint).includes("@")) params.login_hint = String(loginHint).trim();
  provider.setCustomParameters(params);
  const result = await signInWithPopup(auth, provider);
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
  if (trimmed.length <= 200 && /^assets\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(trimmed)) return trimmed;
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

export async function updateRestaurantLocationDetails(id, knownExisting, { address, city, location, removeLocation = false, isPublic } = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  if (!id || !knownExisting) throw new Error("Restaurant not found.");
  const isOwner = knownExisting.ownerId === user.uid;
  const isAdminUser = isPrimaryAdminUser(user);
  if (!isOwner && !(isAdminUser && knownExisting.isPublic === true)) {
    throw new Error("Only the restaurant owner or verified platform admin can update this listing.");
  }

  const patch = { updatedAt: serverTimestamp() };
  const localUpdates = {};
  if (address !== undefined && isOwner) {
    const cleanAddr = String(address || "").trim().slice(0, 200);
    patch.address = cleanAddr;
    localUpdates.address = cleanAddr;
  }
  if (city !== undefined && isOwner) {
    const cleanCity = String(city || "").trim().slice(0, 60);
    patch.city = cleanCity;
    localUpdates.city = cleanCity;
  }
  if (removeLocation === true) {
    patch.location = deleteField();
    localUpdates.location = null;
  } else if (isOwner && location && typeof location === "object") {
    const lat = Number(location.lat);
    const lng = Number(location.lng);
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) {
      throw new Error("Latitude must be -90..90 and Longitude -180..180.");
    }
    const cleanLoc = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    patch.location = cleanLoc;
    localUpdates.location = cleanLoc;
  }
  if (isPublic === false || (isOwner && isPublic === true)) {
    patch.isPublic = Boolean(isPublic);
    localUpdates.isPublic = Boolean(isPublic);
  }

  const ref = doc(db, "restaurants", id);
  try {
    await updateDoc(ref, patch);
    return { ...knownExisting, ...localUpdates };
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, `restaurants/${id}`);
    throw err;
  }
}

export async function removeRestaurantMapPin(id, knownExisting) {
  return updateRestaurantLocationDetails(id, knownExisting, { removeLocation: true });
}

export async function adminHideRestaurantFromPublic(id, knownExisting) {
  const user = auth.currentUser;
  if (!user || !isPrimaryAdminUser(user)) {
    throw new Error("Only the verified platform admin can remove restaurants from Discover & Maps.");
  }
  if (!id || !knownExisting) {
    throw new Error("Restaurant not found.");
  }
  const restNeedsHide = knownExisting.isPublic === true;
  try {
    const [dishSnap, revSnap, nutSnap] = await Promise.all([
      getDocs(query(
        collection(db, "dishes"),
        where("restaurantId", "==", id),
        where("isPublic", "==", true)
      )),
      getDocs(query(
        collection(db, "reviews"),
        where("restaurantId", "==", id),
        where("isPublic", "==", true)
      )),
      getDocs(query(
        collection(db, "dishNutrition"),
        where("restaurantId", "==", id),
        where("isPublic", "==", true)
      ))
    ]);

    const coreOps = (restNeedsHide ? 1 : 0) + dishSnap.size + revSnap.size;
    if (coreOps > 500) {
      throw new Error("This restaurant has too many public records (>500) to unpublish in one atomic step.");
    }

    if (coreOps > 0) {
      const batch = writeBatch(db);
      if (restNeedsHide) {
        batch.update(doc(db, "restaurants", id), {
          isPublic: false,
          location: deleteField(),
          updatedAt: serverTimestamp()
        });
      }
      dishSnap.docs.forEach(d => {
        batch.update(d.ref, { isPublic: false, updatedAt: serverTimestamp() });
      });
      revSnap.docs.forEach(d => {
        batch.update(d.ref, { isPublic: false, isPublicGallery: false });
      });
      await batch.commit();
    }

    // Update dishNutrition in chunks <=4 per batch to stay well below Firestore's 20-document lookup limit per batch.
    const nutOps = nutSnap.docs.map(d => b => b.update(d.ref, {
      isPublic: false,
      updatedAt: serverTimestamp()
    }));
    if (nutOps.length) {
      try {
        await commitInChunks(nutOps, 4);
      } catch (chunkErr) {
        const msg = chunkErr?.message ? ` (${chunkErr.message})` : "";
        throw new Error(`Restaurant hidden, but some nutrition records remained public${msg}. Run this action again to finish cleanup.`);
      }
    }
    return { ...knownExisting, isPublic: false, location: null };
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, `restaurants/${id}`);
    throw err;
  }
}

export async function upsertRestaurant(id, name, isPublic = true, knownExisting = null, upiDetails = null) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  const cleanName = String(name || "").trim().slice(0, 80);
  if (!cleanName) throw new Error("Restaurant name is required.");
  const nextPublic = Boolean(isPublic);
  const ref = doc(db, "restaurants", id);

  const hasUpiUpdate = upiDetails && typeof upiDetails === "object";
  const nextUpiId = (hasUpiUpdate && upiDetails.upiId !== undefined)
    ? sanitizeUpiId(upiDetails.upiId)
    : sanitizeUpiId(knownExisting?.upiId || "");
  const nextUpiPayeeName = (hasUpiUpdate && upiDetails.upiPayeeName !== undefined)
    ? sanitizeUpiPayeeName(upiDetails.upiPayeeName)
    : sanitizeUpiPayeeName(knownExisting?.upiPayeeName || "");

  const allowedPrices = new Set(["", "₹", "₹₹", "₹₹₹", "₹₹₹₹"]);
  const extraMeta = {};
  if (hasUpiUpdate) {
    if (upiDetails.description !== undefined) {
      extraMeta.description = String(upiDetails.description || "").trim().slice(0, 400);
    }
    if (upiDetails.cuisine !== undefined) {
      extraMeta.cuisine = String(upiDetails.cuisine || "").trim().slice(0, 60);
    }
    if (upiDetails.priceRange !== undefined) {
      const pr = String(upiDetails.priceRange || "").trim();
      extraMeta.priceRange = allowedPrices.has(pr) ? pr : "";
    }
    if (upiDetails.address !== undefined) {
      extraMeta.address = String(upiDetails.address || "").trim().slice(0, 200);
    }
    if (upiDetails.city !== undefined) {
      extraMeta.city = String(upiDetails.city || "").trim().slice(0, 60);
    }
    if (upiDetails.phone !== undefined) {
      const ph = String(upiDetails.phone || "").replace(/[^0-9+() \t-]/g, "").trim().slice(0, 24);
      extraMeta.phone = ph.length >= 5 ? ph : "";
    }
    if (upiDetails.coverImage !== undefined) {
      extraMeta.coverImage = sanitizeImage(upiDetails.coverImage, true);
    }
    if (upiDetails.location && typeof upiDetails.location === "object") {
      const lat = Number(upiDetails.location.lat);
      const lng = Number(upiDetails.location.lng);
      if (Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180) {
        extraMeta.location = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
      }
    }
  }

  try {
    if (knownExisting) {
      if (knownExisting.ownerId !== user.uid) {
        throw new Error("Only the restaurant owner can update this restaurant.");
      }
      const updates = {
        name: cleanName,
        isPublic: nextPublic,
        ...(hasUpiUpdate ? { upiId: nextUpiId, upiPayeeName: nextUpiPayeeName } : {}),
        ...extraMeta
      };
      if (Boolean(knownExisting.isPublic) !== nextPublic) {
        await cascadeRestaurantVisibility(id, user.uid, nextPublic, updates);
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
      ...extraMeta,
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
    const [dishSnap, revSnap, nutSnap] = await Promise.all([
      getDocs(query(
        collection(db, "dishes"),
        where("restaurantId", "==", restaurantId),
        where("restaurantOwnerId", "==", ownerId)
      )),
      getDocs(query(
        collection(db, "reviews"),
        where("restaurantId", "==", restaurantId),
        where("restaurantOwnerId", "==", ownerId)
      )),
      getDocs(query(
        collection(db, "dishNutrition"),
        where("restaurantId", "==", restaurantId),
        where("restaurantOwnerId", "==", ownerId)
      ))
    ]);

    const coreOps = (restUpdates ? 1 : 0) + dishSnap.size + revSnap.size;
    if (coreOps > 500) {
      throw new Error("This restaurant has too many records (>500) to switch visibility atomically in one step.");
    }

    const batch = writeBatch(db);
    if (restUpdates) {
      const restPatch = {
        name: restUpdates.name,
        isPublic: Boolean(restUpdates.isPublic),
        updatedAt: serverTimestamp()
      };
      ["upiId", "upiPayeeName", "description", "cuisine", "priceRange", "address", "city", "phone", "coverImage", "location"].forEach(k => {
        if (restUpdates[k] !== undefined) restPatch[k] = restUpdates[k];
      });
      batch.update(doc(db, "restaurants", restaurantId), restPatch);
    }
    const nextPublicByDishId = new Map();
    if (!nextIsPublic) {
      dishSnap.docs.forEach(d => {
        batch.update(d.ref, { isPublic: false, updatedAt: serverTimestamp() });
        nextPublicByDishId.set(d.id, false);
      });
    } else {
      dishSnap.docs.forEach(d => {
        const data = d.data();
        if (data.createdBy === ownerId) {
          batch.update(d.ref, { isPublic: true, updatedAt: serverTimestamp() });
          nextPublicByDishId.set(d.id, true);
        } else {
          nextPublicByDishId.set(d.id, Boolean(data.isPublic));
        }
      });
    }
    revSnap.docs.forEach(r => {
      batch.update(r.ref, { isPublic: Boolean(nextIsPublic) });
    });
    await batch.commit();

    // Update dishNutrition in small chunks (<=4 per batch) for safe headroom below Firestore's 20 lookup limit per batch.
    const nutOps = nutSnap.docs
      .filter(n => nextPublicByDishId.has(n.id))
      .map(n => b => b.update(n.ref, {
        isPublic: nextPublicByDishId.get(n.id),
        updatedAt: serverTimestamp()
      }));
    if (nutOps.length) {
      await commitInChunks(nutOps, 4);
    }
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    const ops = localFoods.map(f => {
      const dishId = makeDocId("dish");
      const dishRef = doc(db, "dishes", dishId);
      const dishPayload = {
        id: dishId,
        restaurantId: id,
        restaurantOwnerId: user.uid,
        createdBy: user.uid,
        name: String(f.name || "Untitled Dish").trim().slice(0, 60) || "Untitled Dish",
        category: ALLOWED_CATEGORIES.includes(f.category) ? f.category : "Main Course",
        price: Math.max(0, Math.min(50000, Number(f.price) || 0)),
        diet: f.diet === "non-veg" ? "non-veg" : "veg",
        description: String(f.description || "").trim().slice(0, 200),
        image: sanitizeImage(f.image, true),
        status: "open",
        isPublic: Boolean(isPublic),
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
    let restSnap;
    try {
      restSnap = await getDoc(restRef);
    } catch (lookupErr) {
      if (lookupErr?.code === "permission-denied") {
        return { deletedDishes: 0, deletedReviews: 0, deletedOrders: 0 };
      }
      throw lookupErr;
    }
    if (!restSnap.exists()) return { deletedDishes: 0, deletedReviews: 0, deletedOrders: 0 };
    if (restSnap.data()?.ownerId !== user.uid) {
      throw new Error("Only the restaurant owner can delete this restaurant.");
    }

    const [dishSnap, nutSnap, revSnap, orderSnap] = await Promise.all([
      getDocs(query(
        collection(db, "dishes"),
        where("restaurantId", "==", restaurantId),
        where("restaurantOwnerId", "==", user.uid)
      )),
      getDocs(query(
        collection(db, "dishNutrition"),
        where("restaurantId", "==", restaurantId),
        where("restaurantOwnerId", "==", user.uid)
      )),
      getDocs(query(
        collection(db, "reviews"),
        where("restaurantId", "==", restaurantId),
        where("restaurantOwnerId", "==", user.uid)
      )),
      getDocs(query(
        collection(db, "orders"),
        where("restaurantId", "==", restaurantId),
        where("restaurantOwnerId", "==", user.uid)
      ))
    ]);

    if (!nutSnap.empty) {
      await commitInChunks(nutSnap.docs.map(n => batch => batch.delete(n.ref)), 450);
    }
    if (!dishSnap.empty) {
      await commitInChunks(dishSnap.docs.map(d => batch => batch.delete(d.ref)), 450);
    }
    if (!revSnap.empty) {
      const revDeleteOps = [];
      for (const r of revSnap.docs) {
        const rd = r.data() || {};
        let markerRef = null;
        if (rd.authorId && rd.dishId) {
          try {
            const mRef = doc(db, "users", rd.authorId, "reviewedDishes", rd.dishId);
            const mSnap = await getDoc(mRef);
            if (mSnap.exists() && mSnap.data()?.reviewId === r.id) {
              markerRef = mRef;
            }
          } catch (_) {
            // Skip marker lookup if already removed
          }
        }
        revDeleteOps.push(batch => {
          batch.delete(r.ref);
          if (markerRef) batch.delete(markerRef);
        });
      }
      // Keep each batch <= 3 review+marker pairs to stay comfortably under Firestore's 20 document-access-call limit
      await commitInChunks(revDeleteOps, 3);
    }
    if (!orderSnap.empty) {
      for (const orderDoc of orderSnap.docs) {
        if (orderDoc.data()?.hasSubItems) {
          const itemsSnap = await getDocs(query(
            collection(db, "orders", orderDoc.id, "items"),
            where("restaurantOwnerId", "==", user.uid)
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
  const isOwner = restaurant.ownerId === user.uid;
  const payload = {
    id: dishId,
    restaurantId: restaurant.id,
    restaurantOwnerId: restaurant.ownerId,
    createdBy: user.uid,
    name: String(dishInput.name || "").trim().slice(0, 60),
    category: ALLOWED_CATEGORIES.includes(dishInput.category) ? dishInput.category : "Main Course",
    price: Math.max(0, Math.min(50000, Number(dishInput.price) || 0)),
    diet: dishInput.diet === "non-veg" ? "non-veg" : "veg",
    description: String(dishInput.description || "").trim().slice(0, 200),
    image: isOwner ? sanitizeImage(dishInput.image, true) : "",
    status: "open",
    isPublic: isOwner ? Boolean(restaurant.isPublic) : false,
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
  const nextIsPublic = Boolean(updates.isPublic ?? dish.isPublic);
  const dishPatch = {
    name: String(updates.name ?? dish.name).trim().slice(0, 60),
    category: ALLOWED_CATEGORIES.includes(updates.category) ? updates.category : dish.category,
    price: Math.max(0, Math.min(50000, Number(updates.price ?? dish.price) || 0)),
    diet: (updates.diet ?? dish.diet) === "non-veg" ? "non-veg" : "veg",
    description: String(updates.description ?? dish.description ?? "").trim().slice(0, 200),
    image: updates.image !== undefined ? sanitizeImage(updates.image, true) : sanitizeImage(dish.image, true),
    status: ["open", "progress", "resolved"].includes(updates.status ?? dish.status) ? (updates.status ?? dish.status) : "open",
    isPublic: nextIsPublic,
    updatedAt: serverTimestamp()
  };
  try {
    if (nextIsPublic !== Boolean(dish.isPublic)) {
      const nutRef = doc(db, "dishNutrition", dish.id);
      let nutExists = false;
      try {
        const nutSnap = await getDoc(nutRef);
        nutExists = nutSnap.exists();
      } catch (lookupErr) {
        if (lookupErr?.code !== "not-found" && lookupErr?.code !== "permission-denied") {
          throw lookupErr;
        }
      }
      if (nutExists) {
        const batch = writeBatch(db);
        batch.update(ref, dishPatch);
        batch.update(nutRef, { isPublic: nextIsPublic, updatedAt: serverTimestamp() });
        await batch.commit();
        return;
      }
    }
    await updateDoc(ref, dishPatch);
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
    const dishRef = doc(db, "dishes", dishId);
    const nutRef = doc(db, "dishNutrition", dishId);
    let nutExists = false;
    try {
      const nutSnap = await getDoc(nutRef);
      nutExists = nutSnap.exists();
    } catch (lookupErr) {
      if (lookupErr?.code !== "not-found" && lookupErr?.code !== "permission-denied") {
        throw lookupErr;
      }
    }
    if (nutExists) {
      const batch = writeBatch(db);
      batch.delete(nutRef);
      batch.delete(dishRef);
      await batch.commit();
    } else {
      await deleteDoc(dishRef);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `dishes/${dishId}`);
  }
}

/* ==================== REVIEWS ==================== */

function sanitizeReviewPhotos(rawPhotos) {
  if (!Array.isArray(rawPhotos)) return [];
  const out = [];
  for (const item of rawPhotos) {
    if (out.length >= 3) break;
    const raw = String(item || "").trim();
    if (!raw || raw.length < 20) continue;
    const isHttps = raw.length <= 2048 && /^https:\/\/[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+(:[1-9][0-9]{0,4})?(\/[^ \t\r\n"'<>\\`]*)?$/.test(raw);
    const isData = raw.length >= 30 && raw.length <= 195000 && /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(raw);
    if (isHttps || isData) out.push(raw);
  }
  return out;
}

export async function makeDeterministicReviewId(dishId, userId) {
  const input = `${dishId}::${userId}`;
  try {
    if (typeof crypto !== "undefined" && crypto.subtle && typeof TextEncoder !== "undefined") {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
      const hex = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("");
      return `rv_${hex.slice(0, 36)}`;
    }
  } catch (_) {}
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const cleanDish = String(dishId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 16);
  return `rv_${cleanDish}_${(h >>> 0).toString(16)}`;
}

export async function saveReview(restaurantId, dishId, stars, text, extra = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  const starInt = Number(stars);
  if (!restaurantId || !dishId || !Number.isInteger(starInt) || starInt < 1 || starInt > 5) {
    throw new Error("Invalid review details");
  }

  const restRef = doc(db, "restaurants", restaurantId);
  const dishRef = doc(db, "dishes", dishId);
  const rateRef = doc(db, "users", user.uid, "meta", "reviewRate");
  const markerRef = doc(db, "users", user.uid, "reviewedDishes", dishId);

  const photos = sanitizeReviewPhotos(extra.photos);
  const verifiedOrderId = extra.verifiedOrderId && /^[a-zA-Z0-9_-]{1,60}$/.test(extra.verifiedOrderId)
    ? String(extra.verifiedOrderId)
    : "";

  // Check if the user already has a review for this dish via:
  // 1) direct marker doc users/{uid}/reviewedDishes/{dishId} (exact match to firestore.rules)
  // 2) fallback author-scoped query on reviews collection
  let existingReviewId = null;
  if (extra.existingReviewId && /^[a-zA-Z0-9_-]{1,60}$/.test(extra.existingReviewId)) {
    existingReviewId = extra.existingReviewId;
  } else {
    try {
      const markerSnap = await getDoc(markerRef);
      if (markerSnap.exists()) {
        const mId = markerSnap.data()?.reviewId;
        if (typeof mId === "string" && /^[a-zA-Z0-9_-]{1,60}$/.test(mId)) {
          existingReviewId = mId;
        }
      }
    } catch (mErr) {
      console.warn("Reviewed-dish marker lookup skipped:", mErr?.code || mErr);
    }
    if (!existingReviewId) {
      try {
        const existingSnap = await getDocs(query(
          collection(db, "reviews"),
          where("authorId", "==", user.uid),
          where("dishId", "==", dishId)
        ));
        if (!existingSnap.empty) existingReviewId = existingSnap.docs[0].id;
      } catch (qErr) {
        console.warn("Existing review lookup skipped:", qErr?.code || qErr);
      }
    }
  }

  // Ensure auth token claims (such as email_verified) are fresh before transaction
  if (!user.emailVerified) {
    try {
      await user.reload();
      await user.getIdToken(true);
    } catch (_) {}
  }
  if (!auth.currentUser?.emailVerified) {
    throw new Error("Please verify your email address with Google before submitting a review.");
  }

  const reviewId = existingReviewId || await makeDeterministicReviewId(dishId, user.uid);
  const revRef = doc(db, "reviews", reviewId);

  try {
    const safeDisplayName = user.displayName && !user.displayName.includes("@") ? user.displayName : "Anonymous";
    const rawReviewer = String(extra.reviewerName || safeDisplayName).replace(/[\r\n]+/g, " ").trim().slice(0, 40);
    const safeReviewer = rawReviewer.includes("@") ? "Anonymous" : rawReviewer;

    let savedPayload = null;
    let wasEdit = false;

    await runTransaction(db, async transaction => {
      // Edit path: read existing review first so edits still work even if restaurant/dish became private or deleted
      if (existingReviewId) {
        const existingRevSnap = await transaction.get(revRef);
        if (existingRevSnap.exists()) {
          const prev = existingRevSnap.data();
          if (prev.authorId !== user.uid) {
            throw new Error("You can only edit your own review.");
          }
          wasEdit = true;
          const prevStars = Number(prev.stars) || starInt;
          let dishSnap = null;
          if (prev.countedInDishAggregate !== false && prevStars !== starInt) {
            try {
              dishSnap = await transaction.get(dishRef);
            } catch (_) {
              dishSnap = null;
            }
          }
          const nextUpdates = {
            stars: starInt,
            aspects: sanitizeAspects(extra.aspects),
            tags: sanitizeTags(extra.tags),
            comment: String(text ?? extra.comment ?? "").trim().slice(0, 500),
            reviewerName: safeReviewer,
            table: String(extra.table || "").trim().slice(0, 12),
            photos,
            ...(prev.isPublicGallery === true ? { isPublicGallery: false } : {}),
            updatedAt: serverTimestamp()
          };
          transaction.update(revRef, nextUpdates);
          if (dishSnap && dishSnap.exists() && prev.countedInDishAggregate !== false && prevStars !== starInt) {
            const dish = dishSnap.data();
            const prevCount = Number.isInteger(dish.ratingCount) && dish.ratingCount >= 0 ? dish.ratingCount : 0;
            const prevSum = Number.isInteger(dish.ratingSum) && dish.ratingSum >= 0 ? dish.ratingSum : 0;
            const nextSum = prevSum - prevStars + starInt;
            if (prevCount >= 1 && nextSum >= prevCount && nextSum <= prevCount * 5) {
              transaction.update(dishRef, {
                ratingCount: prevCount,
                ratingSum: nextSum,
                lastReviewId: reviewId
              });
            }
          }
          savedPayload = { ...prev, ...nextUpdates, updatedAt: Date.now(), _edited: true };
          return;
        }
      }

      let restSnap;
      let dishSnap;
      let orderSnap = null;
      try {
        const reads = [
          transaction.get(restRef),
          transaction.get(dishRef)
        ];
        if (verifiedOrderId) reads.push(transaction.get(doc(db, "orders", verifiedOrderId)));
        const results = await Promise.all(reads);
        restSnap = results[0];
        dishSnap = results[1];
        if (verifiedOrderId) orderSnap = results[2];
      } catch (lookupErr) {
        if (lookupErr?.code === "permission-denied") {
          throw new Error("This restaurant or dish is currently private. Reviews are only enabled for public restaurants.");
        }
        throw lookupErr;
      }

      if (!restSnap || !restSnap.exists()) throw new Error("Restaurant not found in cloud database.");
      if (!dishSnap || !dishSnap.exists()) throw new Error("Dish not found in cloud database.");

      const rest = restSnap.data();
      const dish = dishSnap.data();

      const isOwnerSelf = rest.ownerId === user.uid;
      if (!isOwnerSelf && rest.isPublic !== true) {
        throw new Error("This restaurant is currently private. Customer reviews are only enabled for public restaurants.");
      }
      if (!isOwnerSelf && dish.isPublic !== true && dish.createdBy !== user.uid) {
        throw new Error("This dish is currently hidden from customer reviews.");
      }

      const orderData = orderSnap && orderSnap.exists() ? orderSnap.data() : null;
      const isVerified = Boolean(
        orderData
        && rest.ownerId !== user.uid
        && orderData.customerId === user.uid
        && orderData.restaurantId === restaurantId
        && orderData.status !== "cancelled"
        && Array.isArray(orderData.dishIds)
        && orderData.dishIds.includes(dishId)
        && (
          ["preparing", "ready", "served"].includes(orderData.status)
          || orderData.paymentStatus === "paid"
        )
      );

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
        photos,
        verifiedOrder: isVerified,
        verifiedOrderId: isVerified ? verifiedOrderId : "",
        isPublic: Boolean(rest.isPublic),
        isPublicGallery: false,
        countedInDishAggregate: dish.isPublic === true,
        helpfulBy: [],
        helpfulCount: 0,
        createdAt: serverTimestamp()
      };

      transaction.set(revRef, savedPayload);
      transaction.set(rateRef, { lastSubmittedAt: serverTimestamp(), lastReviewId: reviewId });
      transaction.set(markerRef, {
        reviewId,
        dishId,
        restaurantOwnerId: rest.ownerId,
        createdAt: serverTimestamp()
      });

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

    notifyServerPushEvent("review", restaurantId, reviewId).catch(() => {});
    return { ...savedPayload, createdAt: savedPayload.createdAt && typeof savedPayload.createdAt === "number" ? savedPayload.createdAt : Date.now(), _edited: wasEdit };
  } catch (err) {
    if (
      err?.message?.includes("not found in cloud") ||
      err?.message?.includes("currently private") ||
      err?.message?.includes("currently hidden") ||
      err?.message?.includes("verify your email") ||
      err?.message?.includes("only edit your own")
    ) {
      throw err;
    }
    if (err?.code === "permission-denied" || err?.code === "failed-precondition") {
      // Check if an existing review marker blocked create, or the 2s burst guard triggered
      try {
        const mSnap = await getDoc(markerRef);
        if (mSnap.exists() && mSnap.data()?.reviewId && !existingReviewId) {
          return saveReview(restaurantId, dishId, stars, text, { ...extra, existingReviewId: mSnap.data().reviewId });
        }
      } catch (_) {}
      throw new Error("Could not save your rating right now. Please wait 2 seconds and try again (make sure this restaurant is public and your Google account is verified).");
    }
    handleFirestoreError(err, OperationType.CREATE, `reviews/${reviewId}`);
  }
}

export async function getRestaurantReviews(restaurantId) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  const q = query(
    collection(db, "reviews"),
    where("restaurantId", "==", restaurantId),
    where("restaurantOwnerId", "==", user.uid)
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
    // Safe preflights: resource != null guards return permission-denied on missing docs for non-admins.
    let preRevSnap;
    try {
      preRevSnap = await getDoc(revRef);
    } catch (err) {
      if (err?.code === "permission-denied") return;
      throw err;
    }
    if (!preRevSnap.exists()) return;
    const preRev = preRevSnap.data() || {};
    const resolvedDishId = dishId || preRev.dishId || null;
    const wasCounted = preRev.countedInDishAggregate !== false;

    let checkDish = false;
    let checkMarker = false;
    const dishRef = wasCounted && resolvedDishId ? doc(db, "dishes", resolvedDishId) : null;
    const markerRef = preRev.authorId && resolvedDishId
      ? doc(db, "users", preRev.authorId, "reviewedDishes", resolvedDishId)
      : null;

    if (dishRef) {
      try {
        const ds = await getDoc(dishRef);
        checkDish = ds.exists();
      } catch (err) {
        if (err?.code !== "permission-denied") throw err;
      }
    }
    if (markerRef) {
      try {
        const ms = await getDoc(markerRef);
        checkMarker = ms.exists() && ms.data()?.reviewId === reviewId;
      } catch (err) {
        if (err?.code !== "permission-denied") throw err;
      }
    }

    await runTransaction(db, async transaction => {
      const revSnap = await transaction.get(revRef);
      if (!revSnap.exists()) return;
      const revData = revSnap.data() || {};
      const actualStars = Number(revData.stars ?? stars) || 0;
      let dishSnap = null;
      let markerSnap = null;
      const reads = [];
      if (checkDish && dishRef) {
        reads.push(transaction.get(dishRef).then(s => { dishSnap = s; }));
      }
      if (checkMarker && markerRef) {
        reads.push(transaction.get(markerRef).then(s => { markerSnap = s; }));
      }
      if (reads.length) await Promise.all(reads);

      transaction.delete(revRef);
      if (checkMarker && markerRef && markerSnap && markerSnap.exists() && markerSnap.data().reviewId === reviewId) {
        transaction.delete(markerRef);
      }
      if (checkDish && dishRef && dishSnap && dishSnap.exists()) {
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
  let revokedByAdmin = false;
  let suspendedReason = "";
  let forceLogoutAt = "";
  let forceLogoutReason = "";
  let reqLoaded = false;
  let appLoaded = isAdminUser;

  const emit = () => {
    onUpdate({
      isAdmin: isAdminUser,
      isApproved,
      isSuspended,
      revokedByAdmin,
      suspendedReason,
      forceLogoutAt,
      forceLogoutReason,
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
          const d = snap.data() || {};
          const status = d.status || "active";
          isSuspended = status === "suspended";
          revokedByAdmin = Boolean(d.revokedByAdmin);
          suspendedReason = String(d.suspendedReason || "");
          forceLogoutAt = String(d.forceLogoutAt || "");
          forceLogoutReason = String(d.forceLogoutReason || "");
          isApproved = !isSuspended;
        } else {
          isSuspended = false;
          revokedByAdmin = false;
          suspendedReason = "";
          forceLogoutAt = "";
          forceLogoutReason = "";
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
    notifyServerPushEvent("access", "", user.uid).catch(() => {});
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

async function notifyServerPushEvent(eventType, restaurantId = "", refId = "") {
  try {
    const token = await getCurrentUserIdToken();
    if (!token) return;
    await fetch("/api/push/notify-event", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ eventType, restaurantId, refId })
    }).catch(() => {});
  } catch (_) {}
}

async function syncAdminAccountStatus(targetUid, status, reason = "") {
  try {
    const token = await getCurrentUserIdToken();
    if (!token) return;
    await fetch("/api/admin/accounts/status", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ targetUid, status, reason })
    }).catch(() => {});
  } catch (_) {}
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
    syncAdminAccountStatus(reqDoc.userId, "active", "Approved by Admin").catch(() => {});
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
    await syncAdminAccountStatus(
      userId,
      newStatus,
      newStatus === "suspended"
        ? "Your access has been suspended by Admin."
        : "Your access has been reactivated by Admin."
    );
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
    await syncAdminAccountStatus(userId, "deactivated", "Your owner access has been revoked by Admin.");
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
  const filterField = isOwner ? "restaurantOwnerId" : "customerId";
  try {
    const q = query(
      collection(db, "orders", order.id, "items"),
      where(filterField, "==", user.uid)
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

  const token = await user.getIdToken();
  const payloadItems = items.map(it => ({
    dishId: String(it.dishId || "").trim().slice(0, 60),
    qty: Math.max(1, Math.min(99, Math.round(Number(it.qty) || 1)))
  }));

  const res = await fetch("/api/orders/create", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      restaurantId,
      table: cleanTable,
      customerName: String(customerName || "").slice(0, 40),
      note: String(note || "").slice(0, 250),
      items: payloadItems
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok || !data?.order) {
    throw new Error(data?.error || "Could not place order right now.");
  }
  return data.order;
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

export function isValidUtrFormat(val) {
  return /^[0-9]{12}$/.test(String(val || "").trim());
}

export async function claimOrderUpiPayment(orderId, upiRef) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  const cleanRef = String(upiRef || "").replace(/\s+/g, "").trim();
  if (!orderId) throw new Error("Please select an order.");
  if (!isValidUtrFormat(cleanRef)) {
    throw new Error("Please enter a valid 12-digit UPI UTR / Reference number.");
  }
  try {
    await updateDoc(doc(db, "orders", orderId), {
      paymentStatus: "claimed",
      paymentMethod: "upi",
      upiRef: cleanRef,
      updatedAt: serverTimestamp()
    });
    notifyServerPushEvent("payment", "", orderId).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function rejectOrderUpiClaim(orderId) {
  return markOrderPayment(orderId, "unpaid", null);
}

export async function markOrderPayment(orderId, paymentStatus, paymentMethod = null) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  if (paymentStatus !== "paid" && paymentStatus !== "unpaid") {
    throw new Error("Invalid payment status");
  }
  if (paymentStatus === "paid" && paymentMethod !== "upi" && paymentMethod !== "cash") {
    throw new Error("Payment method must be UPI or Cash");
  }
  try {
    if (paymentStatus === "paid") {
      const paidPayload = {
        paymentStatus: "paid",
        paymentMethod,
        paidAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      if (paymentMethod === "cash") paidPayload.upiRef = deleteField();
      await updateDoc(doc(db, "orders", orderId), paidPayload);
    } else {
      await updateDoc(doc(db, "orders", orderId), {
        paymentStatus: "unpaid",
        paymentMethod: deleteField(),
        upiRef: deleteField(),
        paidAt: deleteField(),
        updatedAt: serverTimestamp()
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function deleteOrderDoc(orderId) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  try {
    const itemsSnap = await getDocs(query(
      collection(db, "orders", orderId, "items"),
      where("restaurantOwnerId", "==", user.uid)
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

export function subscribeOwnerOrders(restaurantId, user, onUpdate, onError) {
  if (!restaurantId || !user) return () => {};
  const q = query(
    collection(db, "orders"),
    where("restaurantId", "==", restaurantId),
    where("restaurantOwnerId", "==", user.uid)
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
            paymentStatus: data.paymentStatus || "unpaid",
            paymentMethod: data.paymentMethod || "",
            upiRef: data.upiRef || "",
            paidAt: data.paidAt ? toMillis(data.paidAt) : 0,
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

export async function getCurrentUserIdToken() {
  const user = auth.currentUser;
  if (!user) return "";
  try {
    return await user.getIdToken();
  } catch (_) {
    return "";
  }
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
            paymentStatus: data.paymentStatus || "unpaid",
            paymentMethod: data.paymentMethod || "",
            upiRef: data.upiRef || "",
            paidAt: data.paidAt ? toMillis(data.paidAt) : 0,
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
 * Strict account isolation: ONLY lists restaurants owned by the signed-in user.
 * Users NEVER receive another owner's restaurant list.
 */
export function subscribeRestaurants(user, onUpdate, onError) {
  if (!user) return () => {};
  const qMine = query(collection(db, "restaurants"), where("ownerId", "==", user.uid));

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

export function subscribeRestaurantData(restaurantId, user, isOwner, onDishes, onReviews, onError) {
  if (!restaurantId) return () => {};

  const dishesQuery = isOwner && user
    ? query(
        collection(db, "dishes"),
        where("restaurantId", "==", restaurantId),
        where("restaurantOwnerId", "==", user.uid)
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
    where("restaurantOwnerId", "==", user.uid)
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

/* ==================== DISCOVERY, GALLERY, FAVORITES & MODERATION ==================== */

export function subscribePublicRestaurants(onUpdate, onError) {
  const q = query(collection(db, "restaurants"), where("isPublic", "==", true));
  return onSnapshot(
    q,
    snap => {
      const list = snap.docs
        .map(d => {
          const data = d.data();
          return {
            ...data,
            id: d.id,
            createdAt: toMillis(data.createdAt),
            updatedAt: toMillis(data.updatedAt)
          };
        })
        .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
      onUpdate(list);
    },
    err => {
      logFirestoreError(err, OperationType.LIST, "restaurants:public");
      if (onError) onError(err);
    }
  );
}

export function subscribeAllPublicDishes(onUpdate, onError) {
  const q = query(collection(db, "dishes"), where("isPublic", "==", true));
  return onSnapshot(
    q,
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
      onUpdate(list);
    },
    err => {
      logFirestoreError(err, OperationType.LIST, "dishes:public");
      if (onError) onError(err);
    }
  );
}

export function subscribeMyReviews(user, onUpdate, onError) {
  if (!user) {
    onUpdate([]);
    return () => {};
  }
  const q = query(collection(db, "reviews"), where("authorId", "==", user.uid));
  return onSnapshot(
    q,
    snap => {
      const list = snap.docs
        .map(d => ({
          ...d.data(),
          id: d.id,
          createdAt: toMillis(d.data().createdAt),
          updatedAt: toMillis(d.data().updatedAt),
          ownerReplyAt: toMillis(d.data().ownerReplyAt)
        }))
        .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
      onUpdate(list);
    },
    err => {
      logFirestoreError(err, OperationType.LIST, "reviews:mine");
      if (onError) onError(err);
    }
  );
}

export function subscribePublicGalleryReviews(restaurantId, onUpdate, onError) {
  const constraints = [
    where("isPublic", "==", true),
    where("isPublicGallery", "==", true)
  ];
  if (restaurantId) constraints.push(where("restaurantId", "==", restaurantId));
  const q = query(collection(db, "reviews"), ...constraints);
  return onSnapshot(
    q,
    snap => {
      const list = snap.docs
        .map(d => ({
          ...d.data(),
          id: d.id,
          createdAt: toMillis(d.data().createdAt),
          updatedAt: toMillis(d.data().updatedAt),
          ownerReplyAt: toMillis(d.data().ownerReplyAt)
        }))
        .sort((a, b) => b.createdAt - a.createdAt);
      onUpdate(list);
    },
    err => {
      if (err?.code === "permission-denied") {
        onUpdate([]);
        return;
      }
      logFirestoreError(err, OperationType.LIST, "reviews:gallery");
      if (onError) onError(err);
    }
  );
}

export async function replyToReview(reviewId, { ownerReply, isPublicGallery } = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  const updates = { updatedAt: serverTimestamp() };
  if (ownerReply !== undefined) {
    const clean = String(ownerReply || "").trim().slice(0, 500);
    updates.ownerReply = clean;
    updates.ownerReplyAt = serverTimestamp();
  }
  if (isPublicGallery !== undefined) {
    updates.isPublicGallery = Boolean(isPublicGallery);
  }
  try {
    await updateDoc(doc(db, "reviews", reviewId), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reviews/${reviewId}`);
  }
}

export async function toggleReviewHelpful(reviewId) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required to mark a review helpful.");
  const revRef = doc(db, "reviews", reviewId);
  try {
    let nextCount = 0;
    let voted = false;
    await runTransaction(db, async transaction => {
      const snap = await transaction.get(revRef);
      if (!snap.exists()) throw new Error("Review not found.");
      const data = snap.data();
      if (data.authorId === user.uid) {
        throw new Error("You cannot vote on your own review.");
      }
      const prevList = Array.isArray(data.helpfulBy) ? data.helpfulBy : [];
      const already = prevList.includes(user.uid);
      if (already) {
        const nextList = prevList.filter(uid => uid !== user.uid);
        nextCount = Math.max(0, (Number(data.helpfulCount) || prevList.length) - 1);
        voted = false;
        transaction.update(revRef, { helpfulBy: nextList, helpfulCount: nextCount });
      } else {
        if (prevList.length >= 500) throw new Error("Helpful vote limit reached for this review.");
        const nextList = [...prevList, user.uid];
        nextCount = (Number(data.helpfulCount) || prevList.length) + 1;
        voted = true;
        transaction.update(revRef, { helpfulBy: nextList, helpfulCount: nextCount });
      }
    });
    return { helpfulCount: nextCount, voted };
  } catch (err) {
    if (err?.message?.includes("own review") || err?.message?.includes("not found") || err?.message?.includes("limit")) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `reviews/${reviewId}`);
  }
}

export function makeFavoriteId(targetType, targetId, list = "favorites") {
  const cleanType = targetType === "restaurant" ? "rest" : "dish";
  const cleanList = ["favorites", "wishlist", "must-try"].includes(list) ? list : "favorites";
  const cleanTarget = String(targetId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40);
  return `${cleanType}_${cleanList}_${cleanTarget}`.slice(0, 60);
}

export function subscribeUserFavorites(user, onUpdate, onError) {
  if (!user) {
    onUpdate([]);
    return () => {};
  }
  const q = collection(db, "users", user.uid, "favorites");
  return onSnapshot(
    q,
    snap => {
      const list = snap.docs
        .map(d => ({ ...d.data(), id: d.id, createdAt: toMillis(d.data().createdAt) }))
        .sort((a, b) => b.createdAt - a.createdAt);
      onUpdate(list);
    },
    err => {
      logFirestoreError(err, OperationType.LIST, `users/${user.uid}/favorites`);
      if (onError) onError(err);
    }
  );
}

function sanitizeSafeFavoriteImage(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (s.length <= 200 && /^assets\/[a-zA-Z0-9_-]+(\/[a-zA-Z0-9_-]+)*\.(png|jpg|jpeg|webp)$/.test(s)) return s;
  if (s.length <= 2048 && /^https:\/\/[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+(:[1-9][0-9]{0,4})?(\/[^ \t\r\n"'<>\\`]*)?$/.test(s)) return s;
  return "";
}

export async function saveFavorite({ targetType, targetId, restaurantId, list = "favorites", title, subtitle = "", image = "", price = 0 }) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required to save favorites.");
  const safeType = targetType === "restaurant" ? "restaurant" : "dish";
  const safeList = ["favorites", "wishlist", "must-try"].includes(list) ? list : "favorites";
  const favId = makeFavoriteId(safeType, targetId, safeList);
  const favRef = doc(db, "users", user.uid, "favorites", favId);
  const mutableFields = {
    list: safeList,
    title: String(title || "Saved Item").replace(/[\r\n]+/g, " ").trim().slice(0, 80) || "Saved Item",
    subtitle: String(subtitle || "").replace(/[\r\n]+/g, " ").trim().slice(0, 100),
    image: sanitizeSafeFavoriteImage(image),
    price: Math.max(0, Math.min(50000, Number(price) || 0))
  };
  try {
    const existing = await getDoc(favRef);
    if (existing.exists()) {
      await updateDoc(favRef, mutableFields);
      return { ...existing.data(), ...mutableFields, id: favId, createdAt: toMillis(existing.data().createdAt) };
    }
    const payload = {
      id: favId,
      userId: user.uid,
      targetType: safeType,
      targetId: String(targetId || "").slice(0, 60),
      restaurantId: String(restaurantId || "").slice(0, 40),
      ...mutableFields,
      createdAt: serverTimestamp()
    };
    await setDoc(favRef, payload);
    return { ...payload, createdAt: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/favorites/${favId}`);
  }
}

export async function removeFavorite(favId) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required");
  try {
    await deleteDoc(doc(db, "users", user.uid, "favorites", favId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/favorites/${favId}`);
  }
}

export async function submitReviewReport({ reviewId, restaurantId, reason, detail = "" }) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required to report a review.");
  const allowedReasons = ["spam", "inappropriate_photo", "abusive_text", "fake_review", "other"];
  const safeReason = allowedReasons.includes(reason) ? reason : "other";
  const reportId = makeDocId("rpt");
  const payload = {
    id: reportId,
    reviewId: String(reviewId || "").slice(0, 60),
    restaurantId: String(restaurantId || "").slice(0, 40),
    reporterId: user.uid,
    reason: safeReason,
    detail: String(detail || "").replace(/[\r\n]+/g, " ").trim().slice(0, 300),
    status: "open",
    createdAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, "reports", reportId), payload);
    return { ...payload, createdAt: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${reportId}`);
  }
}

export function subscribeAdminReports(user, onUpdate, onError) {
  if (!isPrimaryAdminUser(user)) {
    onUpdate([]);
    return () => {};
  }
  return onSnapshot(
    collection(db, "reports"),
    snap => {
      const list = snap.docs
        .map(d => ({
          ...d.data(),
          id: d.id,
          createdAt: toMillis(d.data().createdAt),
          resolvedAt: toMillis(d.data().resolvedAt)
        }))
        .sort((a, b) => (a.status === "open" ? -1 : 1) - (b.status === "open" ? -1 : 1) || b.createdAt - a.createdAt);
      onUpdate(list);
    },
    err => {
      logFirestoreError(err, OperationType.LIST, "reports");
      if (onError) onError(err);
    }
  );
}

export async function resolveReportDoc(reportId, status = "resolved", detail = "", actionOverride = null) {
  const user = auth.currentUser;
  if (!isPrimaryAdminUser(user)) throw new Error("Only the verified platform admin can moderate reports.");
  const safeStatus = status === "dismissed" ? "dismissed" : "resolved";
  const logAction = actionOverride || (safeStatus === "dismissed" ? "dismiss_report" : "resolve_report");
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, "reports", reportId), {
      status: safeStatus,
      resolvedBy: user.uid,
      resolvedAt: serverTimestamp()
    });
    addSecurityLogToBatch(
      batch,
      user,
      logAction,
      reportId,
      String(detail || `Marked report ${reportId} as ${safeStatus}`).slice(0, 250)
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reports/${reportId}`);
  }
}

export async function adminDeleteReportedReview(report) {
  const user = auth.currentUser;
  if (!isPrimaryAdminUser(user)) throw new Error("Only the verified platform admin can remove reported reviews.");
  if (!report?.reviewId) throw new Error("Invalid report");
  try {
    await deleteReviewDoc(report.reviewId);
    await resolveReportDoc(
      report.id,
      "resolved",
      `Removed reported review ${report.reviewId} (report ${report.id})`,
      "delete_reported_review"
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `reviews/${report.reviewId}`);
  }
}

/* ==================== DISH NUTRITION ==================== */

const VALID_ALLERGENS = new Set(["Milk", "Eggs", "Peanuts", "Tree Nuts", "Soy", "Gluten", "Fish", "Shellfish", "Sesame"]);
const VALID_NUT_WARNINGS = new Set(["high-sugar", "high-sodium", "high-saturated-fat"]);
const VALID_NUT_SOURCES = new Set(["reference-db", "gemini+reference-db", "usda+reference-db", "owner-recipe", "owner-recipe+usda", "owner-override"]);
const VALID_NUT_STATUS = new Set(["estimated", "owner-edited", "verified"]);

function sanitizeMacroMap(raw, isPer100g = false) {
  const maxCal = isPer100g ? 1000 : 10000;
  const maxMacro = isPer100g ? 100 : 2000;
  const maxSodium = isPer100g ? 40000 : 50000;
  const num = (v, max) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(max, Math.round(n * 10) / 10);
  };
  const fat = num(raw?.fat, maxMacro);
  const carbs = num(raw?.carbs, maxMacro);
  const saturatedFat = Math.min(fat, num(raw?.saturatedFat, maxMacro));
  const sugar = Math.min(carbs, num(raw?.sugar, maxMacro));
  return {
    calories: Math.round(num(raw?.calories, maxCal)),
    sugar,
    protein: num(raw?.protein, maxMacro),
    fat,
    saturatedFat,
    carbs,
    fiber: num(raw?.fiber, maxMacro),
    sodium: Math.round(num(raw?.sodium, maxSodium))
  };
}

export function subscribeRestaurantNutrition(restaurantId, user, isOwner, onUpdate, onError) {
  if (!restaurantId) {
    if (onUpdate) onUpdate({});
    return () => {};
  }
  const q = isOwner && user
    ? query(
        collection(db, "dishNutrition"),
        where("restaurantId", "==", restaurantId),
        where("restaurantOwnerId", "==", user.uid)
      )
    : query(
        collection(db, "dishNutrition"),
        where("restaurantId", "==", restaurantId),
        where("isPublic", "==", true)
      );
  return onSnapshot(
    q,
    snap => {
      const map = {};
      snap.docs.forEach(d => {
        const data = d.data();
        map[d.id] = {
          ...data,
          dishId: data.dishId || d.id,
          updatedAt: toMillis(data.updatedAt),
          verifiedAt: data.verifiedAt ? toMillis(data.verifiedAt) : 0
        };
      });
      if (onUpdate) onUpdate(map);
    },
    err => {
      logFirestoreError(err, OperationType.LIST, `dishNutrition:${restaurantId}`);
      if (onError) onError(err);
    }
  );
}

export async function getDishNutritionDoc(dishId) {
  if (!dishId) return null;
  try {
    const snap = await getDoc(doc(db, "dishNutrition", dishId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      ...data,
      dishId: data.dishId || snap.id,
      updatedAt: toMillis(data.updatedAt),
      verifiedAt: data.verifiedAt ? toMillis(data.verifiedAt) : 0
    };
  } catch (err) {
    logFirestoreError(err, OperationType.GET, `dishNutrition/${dishId}`);
    return null;
  }
}

export async function saveDishNutrition(dish, restaurant, nutritionData) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required to save nutrition data.");
  if (!dish?.id || !restaurant?.id) throw new Error("Valid dish and restaurant required.");
  const ownerId = dish.restaurantOwnerId || restaurant.ownerId;
  if (ownerId !== user.uid) {
    throw new Error("Only the restaurant owner can update nutrition information.");
  }
  const safeStatus = VALID_NUT_STATUS.has(nutritionData?.verificationStatus)
    ? nutritionData.verificationStatus
    : "estimated";
  const safeSource = VALID_NUT_SOURCES.has(nutritionData?.source)
    ? nutritionData.source
    : "reference-db";
  const cleanIngredients = Array.isArray(nutritionData?.ingredients)
    ? nutritionData.ingredients.slice(0, 10)
        .filter(i => i && String(i.name || "").trim())
        .map(i => ({
          name: String(i.name).trim().replace(/[\r\n]+/g, " ").slice(0, 60),
          quantity: Math.max(0, Math.min(5000, Math.round((Number(i.quantity) || 0) * 10) / 10)),
          unit: String(i.unit || "g").trim().replace(/[\r\n]+/g, " ").slice(0, 12) || "g"
        }))
    : [];
  const cleanAllergens = Array.isArray(nutritionData?.allergens)
    ? Array.from(new Set(nutritionData.allergens.filter(a => VALID_ALLERGENS.has(a)))).slice(0, 9)
    : [];
  const cleanWarnings = Array.isArray(nutritionData?.warnings)
    ? Array.from(new Set(nutritionData.warnings.filter(w => VALID_NUT_WARNINGS.has(w)))).slice(0, 3)
    : [];

  const payload = {
    dishId: dish.id,
    restaurantId: restaurant.id,
    restaurantOwnerId: ownerId,
    isPublic: Boolean(dish.isPublic),
    servingSizeGrams: Math.max(10, Math.min(5000, Math.round(Number(nutritionData?.servingSizeGrams) || 100))),
    ingredients: cleanIngredients,
    per100g: sanitizeMacroMap(nutritionData?.per100g, true),
    perServing: sanitizeMacroMap(nutritionData?.perServing, false),
    allergens: cleanAllergens,
    warnings: cleanWarnings,
    source: safeSource,
    verificationStatus: safeStatus,
    recipeLabel: String(nutritionData?.recipeLabel || "").trim().slice(0, 140),
    sourceLabel: String(nutritionData?.sourceLabel || "").trim().slice(0, 140),
    disclaimer: String(nutritionData?.disclaimer || "Approximate estimate based on generic recipe data. Actual values depend on this restaurant's recipe and portion size.").trim().slice(0, 400),
    allergenVerified: Boolean(nutritionData?.allergenVerified),
    unmatchedIngredients: Math.max(0, Math.min(10, Math.round(Number(nutritionData?.unmatchedIngredients) || 0))),
    updatedAt: serverTimestamp()
  };

  if (safeStatus === "verified") {
    payload.verifiedBy = user.uid;
    payload.verifiedAt = serverTimestamp();
  }

  try {
    await setDoc(doc(db, "dishNutrition", dish.id), payload);
    return {
      ...payload,
      updatedAt: Date.now(),
      verifiedAt: safeStatus === "verified" ? Date.now() : 0
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `dishNutrition/${dish.id}`);
  }
}

export async function deleteDishNutritionDoc(dishId) {
  const user = auth.currentUser;
  if (!user || !dishId) return;
  try {
    await deleteDoc(doc(db, "dishNutrition", dishId));
  } catch (err) {
    logFirestoreError(err, OperationType.DELETE, `dishNutrition/${dishId}`);
  }
}

export {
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
  serverTimestamp,
  deleteField
};


