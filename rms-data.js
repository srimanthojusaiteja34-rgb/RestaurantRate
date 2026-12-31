// ================================================================
// DineFlow RMS — Firestore Data Layer & Atomic Transactions
// Collections: posBills, inventoryItems, suppliers, dishRecipes,
// stockMovements, expenses, restaurantCustomers, restaurantTables,
// reservations, staffMembers, activityLogs, backups
// ================================================================

import {
  db,
  auth,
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
} from "./firebase.js";

function toMillis(v) {
  if (!v) return 0;
  if (typeof v === "number") return v;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  return 0;
}

function makeId(prefix) {
  const rnd = Math.random().toString(36).slice(2, 7).toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `${prefix}_${ts}${rnd}`;
}

export const STAFF_ROLES = {
  super_admin: {
    label: "Super Admin",
    permissions: ["pos", "orders", "kds", "menu", "inventory", "expenses", "customers", "tables", "analytics", "staff", "backups", "ui_customizer"]
  },
  restaurant_admin: {
    label: "Restaurant Admin",
    permissions: ["pos", "orders", "kds", "menu", "inventory", "expenses", "customers", "tables", "analytics", "staff", "backups", "ui_customizer"]
  },
  manager: {
    label: "Manager",
    permissions: ["pos", "orders", "kds", "menu", "inventory", "expenses", "customers", "tables", "analytics"]
  },
  cashier: {
    label: "Cashier",
    permissions: ["pos", "orders", "tables", "customers"]
  },
  kitchen_staff: {
    label: "Kitchen Staff",
    permissions: ["orders", "kds", "inventory"]
  }
};

export function subscribeRmsCollection(colName, restaurantId, restaurantOwnerId, onUpdate, onError) {
  if (!restaurantId || !auth.currentUser) {
    onUpdate([]);
    return () => {};
  }
  const ownerUid = restaurantOwnerId || auth.currentUser.uid;
  const q = query(
    collection(db, colName),
    where("restaurantId", "==", restaurantId),
    where("restaurantOwnerId", "==", ownerUid)
  );
  return onSnapshot(
    q,
    snap => {
      const list = snap.docs.map(d => {
        const data = d.data() || {};
        return {
          id: d.id,
          ...data,
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt)
        };
      });
      list.sort((a, b) => (b.createdAtMs || b.updatedAtMs || 0) - (a.createdAtMs || a.updatedAtMs || 0));
      onUpdate(list);
    },
    err => {
      console.warn(`RMS subscription warning [${colName}]:`, err?.code || err?.message || err);
      if (onError) onError(err);
    }
  );
}

export async function logStaffActivity({
  restaurantId,
  restaurantOwnerId,
  action,
  module,
  details = ""
}) {
  const user = auth.currentUser;
  if (!user || !restaurantId || !restaurantOwnerId) return;
  const id = makeId("LOG");
  try {
    await setDoc(doc(db, "activityLogs", id), {
      id,
      restaurantId,
      restaurantOwnerId,
      actorId: user.uid,
      actorEmail: String(user.email || "").slice(0, 120),
      actorName: String(user.displayName || user.email || "Staff").slice(0, 60),
      module: String(module || "general").slice(0, 40),
      action: String(action || "update").slice(0, 80),
      details: String(details || "").slice(0, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    console.warn("Activity log skipped:", err?.code || err);
  }
}

/**
 * Atomic POS Bill & Order Transaction:
 * 1. Prevents duplicate bill creation via idempotency key / deterministic billId
 * 2. Creates or updates linked order & POS bill
 * 3. Deducts stock from inventoryItems using configured dishRecipes
 * 4. Updates or creates customer profile & awards/redeems loyalty points
 */
export async function createPosBillTransaction({
  restaurantId,
  restaurantOwnerId,
  orderType = "dine_in",
  tableLabel = "",
  tableId = "",
  customerName = "Walk-in Guest",
  customerPhone = "",
  customerIdKey = "",
  items = [],
  discountType = "percent", // "percent" | "flat"
  discountValue = 0,
  gstPercent = 5,
  paymentMethod = "upi", // "upi" | "cash" | "card" | "other"
  redeemPoints = 0,
  linkedOrderId = "",
  recipesByDish = {},
  idempotencyId = ""
}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required to create a POS bill.");
  if (!restaurantId || !restaurantOwnerId) throw new Error("Select a restaurant first.");
  if (!Array.isArray(items) || items.length === 0) throw new Error("Add at least one dish to the bill.");

  const cleanItems = items.map(it => ({
    dishId: String(it.dishId || ""),
    name: String(it.name || "Dish").slice(0, 60),
    price: Math.max(0, Number(it.price) || 0),
    qty: Math.max(1, Math.min(99, Math.round(Number(it.qty) || 1))),
    diet: it.diet === "non-veg" ? "non-veg" : "veg"
  }));

  const subtotal = Math.round(cleanItems.reduce((s, it) => s + it.price * it.qty, 0) * 100) / 100;
  const rawDiscount = discountType === "flat"
    ? Math.max(0, Number(discountValue) || 0)
    : Math.max(0, subtotal * ((Number(discountValue) || 0) / 100));
  const pointsDiscount = Math.max(0, Math.min(subtotal, Math.round(Number(redeemPoints) || 0)));
  const discountAmount = Math.round(Math.min(subtotal, rawDiscount + pointsDiscount) * 100) / 100;
  const taxableAmount = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100);
  const safeGstPct = Math.max(0, Math.min(28, Number(gstPercent) || 0));
  const taxAmount = Math.round((taxableAmount * (safeGstPct / 100)) * 100) / 100;
  const cgst = Math.round((taxAmount / 2) * 100) / 100;
  const sgst = Math.round((taxAmount - cgst) * 100) / 100;
  const grandTotal = Math.round((taxableAmount + taxAmount) * 100) / 100;

  const billId = idempotencyId || makeId("INV");
  const orderId = linkedOrderId || makeId("ORD");
  const invoiceNumber = `INV-${billId.slice(-6).toUpperCase()}`;

  // Aggregate required stock deductions across all items in the bill
  const stockNeedMap = new Map();
  cleanItems.forEach(it => {
    const recipe = recipesByDish[it.dishId];
    if (recipe && Array.isArray(recipe.ingredients)) {
      recipe.ingredients.forEach(ing => {
        if (!ing.stockItemId || !(Number(ing.qty) > 0)) return;
        const prev = stockNeedMap.get(ing.stockItemId) || 0;
        stockNeedMap.set(ing.stockItemId, prev + Number(ing.qty) * it.qty);
      });
    }
  });

  const cleanPhone = String(customerPhone || "").replace(/\D+/g, "").slice(0, 15);
  const custDocId = customerIdKey || (cleanPhone.length >= 6 ? `${restaurantId}_${cleanPhone}` : "");

  await runTransaction(db, async tx => {
    const billRef = doc(db, "posBills", billId);
    const existingBill = await tx.get(billRef);
    if (existingBill.exists()) {
      throw new Error("Duplicate bill prevented — this invoice already exists.");
    }

    // Read all inventory docs first (Firestore transactions require all reads before writes)
    const stockReads = [];
    for (const [stockItemId, neededQty] of stockNeedMap.entries()) {
      const sRef = doc(db, "inventoryItems", stockItemId);
      const sSnap = await tx.get(sRef);
      if (sSnap.exists()) {
        stockReads.push({ ref: sRef, data: sSnap.data(), neededQty });
      }
    }

    let custRef = null;
    let custSnap = null;
    if (custDocId) {
      custRef = doc(db, "restaurantCustomers", custDocId);
      custSnap = await tx.get(custRef);
    }

    let tableRef = null;
    let tableSnap = null;
    if (tableId) {
      tableRef = doc(db, "restaurantTables", tableId);
      tableSnap = await tx.get(tableRef);
    }

    // 1. Write POS Bill
    tx.set(billRef, {
      id: billId,
      invoiceNumber,
      orderId,
      restaurantId,
      restaurantOwnerId,
      cashierId: user.uid,
      cashierName: String(user.displayName || user.email || "Staff").slice(0, 60),
      orderType,
      table: String(tableLabel || (orderType === "dine_in" ? "T1" : orderType.toUpperCase())).slice(0, 20),
      customerName: String(customerName || "Walk-in Guest").slice(0, 60),
      customerPhone: cleanPhone,
      items: cleanItems,
      subtotal,
      discountType,
      discountValue: Number(discountValue) || 0,
      discountAmount,
      pointsRedeemed: Math.max(0, Math.round(Number(redeemPoints) || 0)),
      gstPercent: safeGstPct,
      cgst,
      sgst,
      taxAmount,
      grandTotal,
      paymentMethod,
      status: "paid",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    // 2. Sync or create order in orders collection if linkedOrderId wasn't already created
    if (linkedOrderId) {
      const ordRef = doc(db, "orders", linkedOrderId);
      tx.update(ordRef, {
        paymentStatus: "paid",
        paymentMethod: paymentMethod === "cash" ? "cash" : "upi",
        paidAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }

    // 3. Deduct inventory & log stock movements
    for (const entry of stockReads) {
      const curStock = Number(entry.data.currentStock) || 0;
      const nextStock = Math.max(0, Math.round((curStock - entry.neededQty) * 1000) / 1000);
      tx.update(entry.ref, {
        currentStock: nextStock,
        updatedAt: serverTimestamp()
      });
      const movId = makeId("MOV");
      tx.set(doc(db, "stockMovements", movId), {
        id: movId,
        restaurantId,
        restaurantOwnerId,
        stockItemId: entry.ref.id,
        itemName: String(entry.data.name || "Item").slice(0, 80),
        type: "order_deduction",
        delta: -entry.neededQty,
        afterStock: nextStock,
        reason: `POS ${invoiceNumber}`,
        actorId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }

    // 4. Update customer profile & loyalty points (1 pt per ₹50 spent)
    if (custRef) {
      const earnedPts = Math.floor(grandTotal / 50);
      const prev = custSnap && custSnap.exists() ? custSnap.data() : {};
      const prevPts = Number(prev.loyaltyPoints) || 0;
      const nextPts = Math.max(0, prevPts - Math.max(0, Math.round(Number(redeemPoints) || 0)) + earnedPts);
      const totalOrders = (Number(prev.totalOrders) || 0) + 1;
      const totalSpent = Math.round(((Number(prev.totalSpent) || 0) + grandTotal) * 100) / 100;
      tx.set(custRef, {
        id: custRef.id,
        restaurantId,
        restaurantOwnerId,
        name: String(customerName || prev.name || "Guest").slice(0, 60),
        phone: cleanPhone || String(prev.phone || ""),
        email: String(prev.email || ""),
        totalOrders,
        totalSpent,
        loyaltyPoints: nextPts,
        tier: totalSpent >= 10000 ? "Gold" : totalSpent >= 3000 ? "Silver" : "Bronze",
        favoriteDishes: Array.isArray(prev.favoriteDishes) ? prev.favoriteDishes.slice(0, 8) : cleanItems.slice(0, 3).map(i => i.name),
        lastOrderAt: serverTimestamp(),
        createdAt: prev.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp()
      }, { merge: true });
    }

    // 5. Release occupied table if paid via POS
    if (tableRef && tableSnap && tableSnap.exists()) {
      tx.update(tableRef, {
        status: "available",
        activeOrderId: "",
        updatedAt: serverTimestamp()
      });
    }
  });

  await logStaffActivity({
    restaurantId,
    restaurantOwnerId,
    module: "pos",
    action: "POS Bill Generated",
    details: `${invoiceNumber} · ₹${grandTotal} (${paymentMethod.toUpperCase()})`
  });

  return {
    billId,
    invoiceNumber,
    orderId,
    subtotal,
    discountAmount,
    cgst,
    sgst,
    taxAmount,
    grandTotal,
    paymentMethod,
    items: cleanItems,
    customerName,
    orderType,
    table: tableLabel
  };
}

export async function refundOrCancelPosBill({
  billId,
  restaurantId,
  restaurantOwnerId,
  mode = "refunded", // "refunded" | "cancelled"
  reason = "Customer request"
}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required.");
  const billRef = doc(db, "posBills", billId);
  await runTransaction(db, async tx => {
    const snap = await tx.get(billRef);
    if (!snap.exists()) throw new Error("Bill not found.");
    const data = snap.data();
    if (data.status !== "paid") throw new Error("Only paid bills can be refunded or cancelled.");
    tx.update(billRef, {
      status: mode,
      refundAmount: data.grandTotal || 0,
      refundReason: String(reason || "Staff cancellation").slice(0, 200),
      refundedBy: user.uid,
      refundedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  });
  await logStaffActivity({
    restaurantId,
    restaurantOwnerId,
    module: "pos",
    action: `Bill ${mode === "refunded" ? "Refunded" : "Cancelled"}`,
    details: `Bill ${billId.slice(-6).toUpperCase()} · ${reason}`
  });
}

// ---------- Inventory, Suppliers, Recipes, Stock Movements ----------
export async function saveInventoryItem({ id, restaurantId, restaurantOwnerId, name, category, unit, currentStock, minStock, costPerUnit, supplierName }) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required.");
  const docId = id || makeId("STK");
  const payload = {
    id: docId,
    restaurantId,
    restaurantOwnerId,
    name: String(name || "").trim().slice(0, 80),
    category: String(category || "Ingredient").slice(0, 40),
    unit: String(unit || "kg").slice(0, 16),
    currentStock: Math.max(0, Number(currentStock) || 0),
    minStock: Math.max(0, Number(minStock) || 0),
    costPerUnit: Math.max(0, Number(costPerUnit) || 0),
    supplierName: String(supplierName || "").trim().slice(0, 80),
    updatedAt: serverTimestamp()
  };
  if (!id) payload.createdAt = serverTimestamp();
  await setDoc(doc(db, "inventoryItems", docId), payload, { merge: true });
  await logStaffActivity({ restaurantId, restaurantOwnerId, module: "inventory", action: id ? "Updated Stock Item" : "Added Stock Item", details: `${payload.name} (${payload.currentStock} ${payload.unit})` });
  return docId;
}

export async function adjustStockTransaction({
  stockItemId,
  restaurantId,
  restaurantOwnerId,
  type, // "purchase" | "wastage" | "adjustment"
  qty,
  unitCost = 0,
  reason = "",
  alsoRecordExpense = false
}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required.");
  const delta = type === "purchase" ? Math.abs(Number(qty) || 0) : -Math.abs(Number(qty) || 0);
  if (delta === 0) throw new Error("Quantity must be greater than 0.");

  const stockRef = doc(db, "inventoryItems", stockItemId);
  let itemName = "";
  let afterStock = 0;

  await runTransaction(db, async tx => {
    const snap = await tx.get(stockRef);
    if (!snap.exists()) throw new Error("Stock item not found.");
    const data = snap.data();
    itemName = data.name || "Item";
    const cur = Number(data.currentStock) || 0;
    afterStock = Math.max(0, Math.round((cur + delta) * 1000) / 1000);
    tx.update(stockRef, {
      currentStock: afterStock,
      updatedAt: serverTimestamp()
    });
    const movId = makeId("MOV");
    tx.set(doc(db, "stockMovements", movId), {
      id: movId,
      restaurantId,
      restaurantOwnerId,
      stockItemId,
      itemName: String(itemName).slice(0, 80),
      type,
      delta,
      afterStock,
      reason: String(reason || type).slice(0, 200),
      actorId: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    if (alsoRecordExpense && type === "purchase" && unitCost > 0) {
      const expId = makeId("EXP");
      const amount = Math.round(Math.abs(delta) * Number(unitCost) * 100) / 100;
      tx.set(doc(db, "expenses", expId), {
        id: expId,
        restaurantId,
        restaurantOwnerId,
        title: `Stock Purchase: ${itemName}`,
        category: "Purchases",
        amount,
        paymentMode: "cash",
        expenseDate: new Date().toISOString().slice(0, 10),
        notes: `${Math.abs(delta)} ${data.unit || "units"} @ ₹${unitCost}`,
        actorId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
  });

  await logStaffActivity({ restaurantId, restaurantOwnerId, module: "inventory", action: `Stock ${type}`, details: `${itemName}: ${delta > 0 ? "+" : ""}${delta} → ${afterStock}` });
}

export async function deleteRmsDoc(colName, docId, restaurantId, restaurantOwnerId, moduleName) {
  await deleteDoc(doc(db, colName, docId));
  await logStaffActivity({ restaurantId, restaurantOwnerId, module: moduleName, action: `Deleted ${colName}`, details: docId });
}

export async function saveSupplierDoc({ id, restaurantId, restaurantOwnerId, name, phone, email, category, notes }) {
  const docId = id || makeId("SUP");
  const payload = {
    id: docId,
    restaurantId,
    restaurantOwnerId,
    name: String(name || "").trim().slice(0, 80),
    phone: String(phone || "").trim().slice(0, 25),
    email: String(email || "").trim().slice(0, 100),
    category: String(category || "General").slice(0, 40),
    notes: String(notes || "").trim().slice(0, 200),
    updatedAt: serverTimestamp()
  };
  if (!id) payload.createdAt = serverTimestamp();
  await setDoc(doc(db, "suppliers", docId), payload, { merge: true });
  return docId;
}

export async function saveDishRecipe({ dishId, dishName, restaurantId, restaurantOwnerId, ingredients = [] }) {
  const clean = (ingredients || [])
    .filter(i => i.stockItemId && Number(i.qty) > 0)
    .slice(0, 20)
    .map(i => ({
      stockItemId: String(i.stockItemId),
      stockName: String(i.stockName || "").slice(0, 80),
      qty: Number(i.qty),
      unit: String(i.unit || "").slice(0, 16)
    }));
  await setDoc(doc(db, "dishRecipes", dishId), {
    id: dishId,
    dishId,
    dishName: String(dishName || "").slice(0, 80),
    restaurantId,
    restaurantOwnerId,
    ingredients: clean,
    updatedAt: serverTimestamp()
  }, { merge: true });
}

// ---------- Expenses ----------
export async function saveExpenseDoc({ id, restaurantId, restaurantOwnerId, title, category, amount, paymentMode, expenseDate, notes }) {
  const user = auth.currentUser;
  const docId = id || makeId("EXP");
  const payload = {
    id: docId,
    restaurantId,
    restaurantOwnerId,
    title: String(title || "").trim().slice(0, 100),
    category: String(category || "Other").slice(0, 40),
    amount: Math.max(0, Number(amount) || 0),
    paymentMode: String(paymentMode || "cash").slice(0, 20),
    expenseDate: String(expenseDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
    notes: String(notes || "").trim().slice(0, 250),
    actorId: user?.uid || "",
    updatedAt: serverTimestamp()
  };
  if (!id) payload.createdAt = serverTimestamp();
  await setDoc(doc(db, "expenses", docId), payload, { merge: true });
  await logStaffActivity({ restaurantId, restaurantOwnerId, module: "expenses", action: "Recorded Expense", details: `${payload.title} · ₹${payload.amount} (${payload.category})` });
  return docId;
}

// ---------- Customers ----------
export async function saveCustomerProfile({ id, restaurantId, restaurantOwnerId, name, phone, email, loyaltyPoints, favoriteDishes, notes }) {
  const cleanPhone = String(phone || "").replace(/\D+/g, "").slice(0, 15);
  const docId = id || (cleanPhone.length >= 6 ? `${restaurantId}_${cleanPhone}` : makeId("CUS"));
  const pts = Math.max(0, Math.round(Number(loyaltyPoints) || 0));
  const payload = {
    id: docId,
    restaurantId,
    restaurantOwnerId,
    name: String(name || "Guest").trim().slice(0, 60),
    phone: cleanPhone,
    email: String(email || "").trim().slice(0, 100),
    loyaltyPoints: pts,
    favoriteDishes: Array.isArray(favoriteDishes) ? favoriteDishes.slice(0, 8) : [],
    notes: String(notes || "").trim().slice(0, 200),
    tier: pts >= 200 ? "Gold" : pts >= 60 ? "Silver" : "Bronze",
    updatedAt: serverTimestamp()
  };
  if (!id) {
    payload.totalOrders = 0;
    payload.totalSpent = 0;
    payload.createdAt = serverTimestamp();
  }
  await setDoc(doc(db, "restaurantCustomers", docId), payload, { merge: true });
  return docId;
}

// ---------- Tables & Reservations ----------
export async function saveTableDoc({ id, restaurantId, restaurantOwnerId, name, capacity, section, status = "available", activeOrderId = "" }) {
  const docId = id || makeId("TBL");
  const payload = {
    id: docId,
    restaurantId,
    restaurantOwnerId,
    name: String(name || "T1").trim().slice(0, 20),
    capacity: Math.max(1, Math.min(30, Math.round(Number(capacity) || 4))),
    section: String(section || "Main Hall").trim().slice(0, 40),
    status: ["available", "occupied", "reserved"].includes(status) ? status : "available",
    activeOrderId: String(activeOrderId || "").slice(0, 100),
    updatedAt: serverTimestamp()
  };
  if (!id) payload.createdAt = serverTimestamp();
  await setDoc(doc(db, "restaurantTables", docId), payload, { merge: true });
  return docId;
}

export async function saveReservationDoc({ id, restaurantId, restaurantOwnerId, guestName, phone, partySize, reservedFor, tableId, tableName, status = "confirmed", notes = "" }) {
  const docId = id || makeId("RES");
  const payload = {
    id: docId,
    restaurantId,
    restaurantOwnerId,
    guestName: String(guestName || "Guest").trim().slice(0, 60),
    phone: String(phone || "").replace(/\D+/g, "").slice(0, 15),
    partySize: Math.max(1, Math.min(40, Math.round(Number(partySize) || 2))),
    reservedFor: String(reservedFor || "").slice(0, 40),
    tableId: String(tableId || "").slice(0, 100),
    tableName: String(tableName || "").slice(0, 20),
    status: ["confirmed", "seated", "completed", "cancelled"].includes(status) ? status : "confirmed",
    notes: String(notes || "").trim().slice(0, 200),
    updatedAt: serverTimestamp()
  };
  if (!id) payload.createdAt = serverTimestamp();
  await setDoc(doc(db, "reservations", docId), payload, { merge: true });
  if (tableId && status === "confirmed") {
    await updateDoc(doc(db, "restaurantTables", tableId), { status: "reserved", updatedAt: serverTimestamp() }).catch(() => {});
  }
  await logStaffActivity({ restaurantId, restaurantOwnerId, module: "tables", action: "Reservation Saved", details: `${payload.guestName} (${payload.partySize} guests)` });
  return docId;
}

// ---------- Staff & RBAC ----------
export async function saveStaffMember({ id, restaurantId, restaurantOwnerId, name, email, role, active = true, permissions }) {
  const docId = id || makeId("STF");
  const safeRole = STAFF_ROLES[role] ? role : "cashier";
  const perms = Array.isArray(permissions) && permissions.length
    ? permissions
    : STAFF_ROLES[safeRole].permissions;
  const payload = {
    id: docId,
    restaurantId,
    restaurantOwnerId,
    name: String(name || "").trim().slice(0, 60),
    email: String(email || "").trim().toLowerCase().slice(0, 120),
    role: safeRole,
    permissions: perms,
    active: Boolean(active),
    updatedAt: serverTimestamp()
  };
  if (!id) payload.createdAt = serverTimestamp();
  await setDoc(doc(db, "staffMembers", docId), payload, { merge: true });
  await logStaffActivity({ restaurantId, restaurantOwnerId, module: "staff", action: "Staff Role Updated", details: `${payload.name} → ${STAFF_ROLES[safeRole].label}` });
  return docId;
}

// ---------- Admin UI Config ----------
export async function saveRestaurantUiConfig(restaurantId, uiConfig) {
  if (!restaurantId) return;
  const ref = doc(db, "restaurants", restaurantId);
  const snap = await getDoc(ref);
  const prev = (snap.exists() && snap.data()?.uiConfig) ? snap.data().uiConfig : {};
  await updateDoc(ref, {
    uiConfig: { ...prev, ...(uiConfig || {}) },
    updatedAt: serverTimestamp()
  });
}

// ---------- Backups & Restore ----------
export async function exportRestaurantBackupPayload(restaurantId, restaurantOwnerId = "") {
  const cols = [
    "dishes",
    "posBills",
    "inventoryItems",
    "suppliers",
    "dishRecipes",
    "expenses",
    "restaurantCustomers",
    "restaurantTables",
    "reservations",
    "staffMembers"
  ];
  const restSnap = await getDoc(doc(db, "restaurants", restaurantId));
  const restData = restSnap.exists() ? restSnap.data() : null;
  const ownerUid = restaurantOwnerId || restData?.ownerId || auth.currentUser?.uid || "";
  const data = {
    version: "dineflow-rms-backup-v1",
    exportedAt: new Date().toISOString(),
    restaurantId,
    restaurant: restData,
    collections: {}
  };
  for (const col of cols) {
    const q = !ownerUid
      ? query(collection(db, col), where("restaurantId", "==", restaurantId))
      : query(collection(db, col), where("restaurantId", "==", restaurantId), where("restaurantOwnerId", "==", ownerUid));
    const snap = await getDocs(q);
    data.collections[col] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  }
  return data;
}

export async function recordBackupSnapshotMeta({ restaurantId, restaurantOwnerId, itemCount, mode = "manual" }) {
  const id = makeId("BKP");
  await setDoc(doc(db, "backups", id), {
    id,
    restaurantId,
    restaurantOwnerId,
    mode,
    itemCount: Number(itemCount) || 0,
    actorId: auth.currentUser?.uid || "",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return id;
}

export async function restoreRestaurantBackupPayload(payload, restaurantId, restaurantOwnerId) {
  if (!payload || payload.version !== "dineflow-rms-backup-v1" || !payload.collections) {
    throw new Error("Invalid DineFlow backup JSON file.");
  }
  const restorableCols = [
    "inventoryItems",
    "suppliers",
    "dishRecipes",
    "expenses",
    "restaurantCustomers",
    "restaurantTables",
    "reservations",
    "staffMembers"
  ];
  let restoredCount = 0;
  for (const col of restorableCols) {
    const rows = Array.isArray(payload.collections[col]) ? payload.collections[col] : [];
    for (let i = 0; i < rows.length; i += 400) {
      const batch = writeBatch(db);
      rows.slice(i, i + 400).forEach(row => {
        if (!row || !row.id) return;
        const clean = { ...row, restaurantId, restaurantOwnerId, updatedAt: serverTimestamp() };
        delete clean.createdAtMs;
        delete clean.updatedAtMs;
        if (col === "dishRecipes") {
          delete clean.createdAt;
        } else if (!clean.createdAt || typeof clean.createdAt === "object") {
          clean.createdAt = serverTimestamp();
        }
        batch.set(doc(db, col, String(row.id)), clean, { merge: true });
        restoredCount++;
      });
      await batch.commit();
    }
  }
  await logStaffActivity({
    restaurantId,
    restaurantOwnerId,
    module: "backups",
    action: "Restored Backup",
    details: `Restored ${restoredCount} records`
  });
  return restoredCount;
}
