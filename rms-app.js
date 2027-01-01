// ================================================================
// DineFlow RMS — Complete Restaurant Management System Controller
// Modules: POS & Billing, KDS Orders, Inventory & Recipes, Expenses,
// Advanced Analytics (PDF/Excel), Customer CRM, Table & Reservations,
// Staff RBAC, Multilingual i18n, Admin UI Customizer, Security/Backups
// ================================================================

import {
  STAFF_ROLES,
  subscribeRmsCollection,
  logStaffActivity,
  createPosBillTransaction,
  refundOrCancelPosBill,
  saveInventoryItem,
  adjustStockTransaction,
  deleteRmsDoc,
  saveSupplierDoc,
  saveDishRecipe,
  saveExpenseDoc,
  saveCustomerProfile,
  saveTableDoc,
  saveReservationDoc,
  saveStaffMember,
  saveRestaurantUiConfig,
  exportRestaurantBackupPayload,
  recordBackupSnapshotMeta,
  restoreRestaurantBackupPayload
} from "./rms-data.js";
import {
  SUPPORTED_LANGUAGES,
  getLang,
  setLang,
  t,
  applyI18n
} from "./rms-i18n.js";

const UI_CFG_STORAGE_KEY = "dineflow_ui_config_v1";
const NOTIF_PREFS_KEY = "dineflow_rms_notif_prefs_v1";

const DEFAULT_UI_CONFIG = {
  accent: "#FFB547",
  themePreset: "obsidian",
  mode: "dark",
  fontFamily: "Plus Jakarta Sans",
  widgetsOrder: ["kpi_summary", "revenue_chart", "payment_breakdown", "best_sellers", "expense_pnl"],
  hiddenWidgets: [],
  navOrder: ["rate", "pos", "orders", "tables", "menu", "inventory", "expenses", "customers", "insights", "staff", "customize", "backups"]
};

const state = {
  restaurantId: "",
  restaurantOwnerId: "",
  restaurantName: "DineFlow",
  isOwner: false,
  dishes: [],
  orders: [],
  reviews: [],
  posBills: [],
  inventoryItems: [],
  suppliers: [],
  dishRecipes: [],
  stockMovements: [],
  expenses: [],
  customers: [],
  tables: [],
  reservations: [],
  staffMembers: [],
  activityLogs: [],
  backups: [],
  unsubs: [],
  posTicket: [], // [{ dishId, name, price, qty, diet }]
  posOrderType: "dine_in",
  posSelectedTableId: "",
  posLinkedOrderId: "",
  posCheckoutBusy: false,
  ordersDisplayMode: "list", // "list" | "kds"
  analyticsRange: "monthly", // "daily" | "weekly" | "monthly"
  lowStockNotified: new Set(),
  uiConfig: { ...DEFAULT_UI_CONFIG }
};

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function toast(msg, type = "info") {
  if (typeof window.__dineflowToast === "function") {
    window.__dineflowToast(msg, type);
  }
}

function getNotifPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(NOTIF_PREFS_KEY) || "{}");
    return {
      newOrder: raw.newOrder !== false,
      lowStock: raw.lowStock !== false,
      reservation: raw.reservation !== false,
      businessAlert: raw.businessAlert !== false
    };
  } catch (_) {
    return { newOrder: true, lowStock: true, reservation: true, businessAlert: true };
  }
}

function saveNotifPrefs(prefs) {
  try {
    localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(prefs));
  } catch (_) {}
}

function maskPhone(phone) {
  const s = String(phone || "").replace(/\D+/g, "");
  if (s.length < 4) return s || "—";
  return `${"•".repeat(Math.max(2, s.length - 4))}${s.slice(-4)}`;
}

function downloadFile(filename, content, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportRowsToCsv(filename, headers, rows) {
  const escapeCell = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [headers.map(escapeCell).join(",")];
  rows.forEach(r => lines.push(r.map(escapeCell).join(",")));
  downloadFile(filename, "\uFEFF" + lines.join("\n"), "text/csv;charset=utf-8");
}

function getFilteredSalesAndExpenses(range) {
  const now = Date.now();
  const cutoffMs = range === "daily"
    ? now - 24 * 60 * 60 * 1000
    : range === "weekly"
      ? now - 7 * 24 * 60 * 60 * 1000
      : now - 30 * 24 * 60 * 60 * 1000;

  const paidBills = state.posBills.filter(b => b.status === "paid" && (!b.createdAtMs || b.createdAtMs >= cutoffMs));
  const paidOrders = state.orders.filter(o => o.paymentStatus === "paid" && (!o.createdAtMs || o.createdAtMs >= cutoffMs));
  const exps = state.expenses.filter(e => {
    if (e.createdAtMs) return e.createdAtMs >= cutoffMs;
    if (e.expenseDate) return new Date(e.expenseDate).getTime() >= cutoffMs;
    return true;
  });

  // Avoid double-counting orders that were settled via POS (linked by orderId)
  const posLinkedOrderIds = new Set(paidBills.map(b => b.orderId).filter(Boolean));
  const standalonePaidOrders = paidOrders.filter(o => !posLinkedOrderIds.has(o.id));

  const billRevenue = paidBills.reduce((s, b) => s + (Number(b.grandTotal) || 0), 0);
  const orderRevenue = standalonePaidOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const totalSales = Math.round((billRevenue + orderRevenue) * 100) / 100;
  const totalExpenses = Math.round(exps.reduce((s, e) => s + (Number(e.amount) || 0), 0) * 100) / 100;
  const netProfit = Math.round((totalSales - totalExpenses) * 100) / 100;

  const payBreakdown = { upi: 0, cash: 0, card: 0, other: 0 };
  paidBills.forEach(b => {
    const m = payBreakdown[b.paymentMethod] !== undefined ? b.paymentMethod : "other";
    payBreakdown[m] += Number(b.grandTotal) || 0;
  });
  standalonePaidOrders.forEach(o => {
    const m = o.paymentMethod === "cash" ? "cash" : "upi";
    payBreakdown[m] += Number(o.total) || 0;
  });

  const dishSalesMap = new Map();
  [...paidBills, ...standalonePaidOrders].forEach(docItem => {
    (docItem.items || []).forEach(it => {
      const key = it.name || it.dishId || "Dish";
      const prev = dishSalesMap.get(key) || { name: key, qty: 0, revenue: 0 };
      const qty = Number(it.qty) || 1;
      prev.qty += qty;
      prev.revenue += (Number(it.price) || 0) * qty;
      dishSalesMap.set(key, prev);
    });
  });
  const bestSellers = Array.from(dishSalesMap.values()).sort((a, b) => b.qty - a.qty).slice(0, 6);

  return {
    totalSales,
    totalOrders: state.orders.length + state.posBills.length,
    totalExpenses,
    netProfit,
    payBreakdown,
    bestSellers,
    paidBills,
    exps
  };
}

// ==================== UI CUSTOMIZER APPLICATION ====================
export function applyUiConfig(cfg) {
  const merged = { ...DEFAULT_UI_CONFIG, ...(cfg || {}) };
  state.uiConfig = merged;
  const root = document.documentElement;
  if (merged.mode === "light") {
    root.setAttribute("data-theme", "light");
  } else {
    root.removeAttribute("data-theme");
  }
  if (merged.accent) {
    root.style.setProperty("--accent", merged.accent);
  }
  if (merged.fontFamily) {
    root.style.setProperty("--font-sans", `'${merged.fontFamily}', system-ui, -apple-system, sans-serif`);
    document.body.style.fontFamily = `'${merged.fontFamily}', system-ui, -apple-system, sans-serif`;
  }
  const presets = {
    obsidian: { bg: "#0B0D10", surface: "#14171C" },
    midnight: { bg: "#070B14", surface: "#101829" },
    slate: { bg: "#111418", surface: "#1B2028" },
    espresso: { bg: "#120E0C", surface: "#1D1714" }
  };
  if (merged.mode !== "light" && presets[merged.themePreset]) {
    root.style.setProperty("--bg", presets[merged.themePreset].bg);
    root.style.setProperty("--surface", presets[merged.themePreset].surface);
  }

  // Apply dashboard widget visibility & order
  const container = document.getElementById("rmsAnalyticsWidgets");
  if (container) {
    const hiddenSet = new Set(merged.hiddenWidgets || []);
    merged.widgetsOrder.forEach(wid => {
      const el = container.querySelector(`[data-widget-id="${wid}"]`);
      if (el) {
        el.hidden = hiddenSet.has(wid);
        container.appendChild(el);
      }
    });
  }

  // Apply Owner Suite drawer navigation order
  const ownerNavGroup = document.getElementById("rmsOwnerNavGroup");
  if (ownerNavGroup && Array.isArray(merged.navOrder)) {
    merged.navOrder.forEach(viewName => {
      const btn = ownerNavGroup.querySelector(`[data-view="${viewName}"]`);
      if (btn) ownerNavGroup.appendChild(btn);
    });
  }

  try {
    localStorage.setItem(UI_CFG_STORAGE_KEY, JSON.stringify(merged));
  } catch (_) {}
}

// ==================== POS & BILLING ====================
function renderPosView() {
  const menuBox = document.getElementById("rmsPosMenuGrid");
  const ticketBox = document.getElementById("rmsPosTicketList");
  const summaryBox = document.getElementById("rmsPosSummaryBox");
  const tableSelect = document.getElementById("rmsPosTableSelect");
  const historyBox = document.getElementById("rmsPosHistoryList");
  if (!menuBox || !ticketBox || !summaryBox) return;

  const search = (document.getElementById("rmsPosSearchInput")?.value || "").trim().toLowerCase();
  const filteredDishes = state.dishes.filter(d => !search || (d.name || "").toLowerCase().includes(search) || (d.category || "").toLowerCase().includes(search));

  if (!filteredDishes.length) {
    menuBox.innerHTML = `<div class="empty-state">No dishes found. Add dishes in Manage Menu.</div>`;
  } else {
    menuBox.innerHTML = filteredDishes.map(d => `
      <button type="button" class="rms-pos-dish-btn" data-pos-add="${esc(d.id)}">
        <span class="rms-pos-dish-name">${esc(d.name)}</span>
        <span class="rms-pos-dish-price">₹${Number(d.price) || 0}</span>
      </button>
    `).join("");
  }

  if (tableSelect) {
    const opts = [`<option value="">Walk-in / Custom Table</option>`];
    state.tables.forEach(tb => {
      opts.push(`<option value="${esc(tb.id)}" ${tb.id === state.posSelectedTableId ? "selected" : ""}>${esc(tb.name)} (${tb.capacity} seats · ${esc(tb.status)})</option>`);
    });
    tableSelect.innerHTML = opts.join("");
  }

  if (!state.posTicket.length) {
    ticketBox.innerHTML = `<div class="empty-state">Tap dishes on the left to build a POS bill.</div>`;
  } else {
    ticketBox.innerHTML = state.posTicket.map(it => `
      <div class="rms-ticket-row">
        <div class="rms-row-main">
          <strong>${esc(it.name)}</strong>
          <span class="rms-row-sub">₹${it.price} × ${it.qty} = ₹${Math.round(it.price * it.qty * 100) / 100}</span>
        </div>
        <div class="rms-qty-box">
          <button type="button" class="rms-qty-btn" data-pos-dec="${esc(it.dishId)}">-</button>
          <span>${it.qty}</span>
          <button type="button" class="rms-qty-btn" data-pos-inc="${esc(it.dishId)}">+</button>
        </div>
      </div>
    `).join("");
  }

  const subtotal = Math.round(state.posTicket.reduce((s, it) => s + it.price * it.qty, 0) * 100) / 100;
  const discType = document.getElementById("rmsPosDiscountType")?.value || "percent";
  const discVal = Number(document.getElementById("rmsPosDiscountValue")?.value) || 0;
  const gstPct = Math.max(0, Math.min(28, Number(document.getElementById("rmsPosGstInput")?.value ?? 5)));
  const redeemPts = Math.max(0, Number(document.getElementById("rmsPosRedeemPts")?.value) || 0);
  const rawDisc = discType === "flat" ? discVal : subtotal * (discVal / 100);
  const discAmt = Math.round(Math.min(subtotal, Math.max(0, rawDisc) + redeemPts) * 100) / 100;
  const taxable = Math.max(0, subtotal - discAmt);
  const taxAmt = Math.round(taxable * (gstPct / 100) * 100) / 100;
  const grandTotal = Math.round((taxable + taxAmt) * 100) / 100;

  summaryBox.innerHTML = `
    <div class="rms-summary-row"><span>${t("pos_subtotal")}</span><span>₹${subtotal}</span></div>
    <div class="rms-summary-row"><span>${t("pos_discount")}</span><span>-₹${discAmt}</span></div>
    <div class="rms-summary-row"><span>${t("pos_gst")} (${gstPct}%)</span><span>₹${taxAmt}</span></div>
    <div class="rms-summary-row is-total"><span>${t("pos_grand_total")}</span><span>₹${grandTotal}</span></div>
  `;

  if (historyBox) {
    if (!state.posBills.length) {
      historyBox.innerHTML = `<div class="empty-state">No POS bills generated yet.</div>`;
    } else {
      historyBox.innerHTML = state.posBills.slice(0, 30).map(b => {
        const pillCls = b.status === "paid" ? "is-ok" : b.status === "refunded" ? "is-warn" : "is-bad";
        return `
          <div class="rms-row-card">
            <div class="rms-row-main">
              <strong>${esc(b.invoiceNumber || b.id.slice(-6).toUpperCase())} · ₹${Number(b.grandTotal) || 0}</strong>
              <div class="rms-row-sub">${esc(b.orderType || "dine_in").toUpperCase()} · ${esc(b.table || "T1")} · ${esc(b.customerName || "Guest")} · ${esc((b.paymentMethod || "upi").toUpperCase())}</div>
            </div>
            <div class="rms-actions">
              <span class="rms-pill ${pillCls}">${esc(b.status)}</span>
              <button type="button" class="btn btn-sm btn-primary" data-pos-print="${esc(b.id)}">Bill &amp; QR</button>
              ${b.status === "paid" ? `<button type="button" class="btn btn-sm btn-ghost" data-pos-refund="${esc(b.id)}">Refund</button>` : ""}
            </div>
          </div>
        `;
      }).join("");
    }
  }
}

function buildPrintableInvoiceHtml(bill) {
  const rows = (bill.items || []).map(it => {
    const qty = Math.max(1, Number(it.qty) || 1);
    return `
    <tr>
      <td>${esc(it.name)}</td>
      <td style="text-align:right;">${qty}</td>
      <td style="text-align:right;">₹${Math.round((Number(it.price) || 0) * qty * 100) / 100}</td>
    </tr>`;
  }).join("");
  const invNo = String(bill.invoiceNumber || bill.id || "INV");
  const upi = window.__dineflowGetActiveUpi ? window.__dineflowGetActiveUpi(bill.restaurantId || state.restaurantId) : { upiId: "", payeeName: state.restaurantName };
  const ratingUrl = window.__dineflowBuildRatingLink
    ? window.__dineflowBuildRatingLink(bill.restaurantId || state.restaurantId, bill.table || "", bill.items || [], invNo)
    : window.location.origin;
  const upiUri = upi.upiId && window.__dineflowBuildUpiUri
    ? window.__dineflowBuildUpiUri({ upiId: upi.upiId, payeeName: state.restaurantName || "DineFlow", amount: Number(bill.grandTotal) || 0, note: `Bill ${invNo}` })
    : "";
  const maskedUpi = upi.upiId
    ? (window.__dineflowMaskUpiId
      ? window.__dineflowMaskUpiId(upi.upiId)
      : (upi.upiId.includes("@") ? `****@${upi.upiId.split("@")[1]}` : "****"))
    : "Ask staff";
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(invNo)}</title>
  <style>body{font-family:system-ui,sans-serif;max-width:420px;margin:20px auto;color:#111}table{width:100%;border-collapse:collapse;margin:12px 0}th,td{padding:6px 4px;border-bottom:1px solid #ddd;font-size:13px}.tot{font-weight:700;font-size:16px}.qrs{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:16px;text-align:center}.qrbox{border:1px solid #ddd;border-radius:10px;padding:10px}.qrbox small{display:block;margin-top:6px;font-size:11px;color:#555}</style>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"><\/script>
  </head><body>
  ${window.__dineflowGetActiveLogoUrl ? `<img src="${esc(window.__dineflowGetActiveLogoUrl())}" alt="" style="width:48px;height:48px;border-radius:12px;object-fit:cover;display:block;margin:0 auto 6px;">` : ""}
  <h2 style="text-align:center;margin-top:0;">${esc(state.restaurantName)}</h2>
  <p><strong>${esc(invNo)}</strong> · ${esc((bill.orderType || "dine_in").toUpperCase())} · Table: ${esc(bill.table || "-")}<br>
  Guest: ${esc(bill.customerName || "Walk-in")} · Payment: ${esc((bill.paymentMethod || "upi").toUpperCase())} (${esc(bill.status || "paid").toUpperCase()})</p>
  <table><thead><tr><th align="left">Item</th><th align="right">Qty</th><th align="right">Amount</th></tr></thead><tbody>${rows}</tbody></table>
  <p>Subtotal: ₹${bill.subtotal}<br>Discount: -₹${bill.discountAmount || 0}<br>CGST (${(bill.gstPercent || 0) / 2}%): ₹${bill.cgst || 0}<br>SGST (${(bill.gstPercent || 0) / 2}%): ₹${bill.sgst || 0}</p>
  <p class="tot">Grand Total: ₹${bill.grandTotal}</p>
  <div class="qrs">
    <div class="qrbox"><strong>Rate Our Food</strong><div id="rqr" style="margin:6px auto;display:inline-block;"></div><small>Scan to rate dishes</small></div>
    <div class="qrbox"><strong>Pay via UPI</strong><div id="pqr" style="margin:6px auto;display:inline-block;"></div><small>${esc(maskedUpi)}</small></div>
  </div>
  <script>
    if (window.QRCode) {
      new QRCode(document.getElementById("rqr"), { text: ${JSON.stringify(ratingUrl)}, width: 112, height: 112 });
      ${upiUri ? `new QRCode(document.getElementById("pqr"), { text: ${JSON.stringify(upiUri)}, width: 112, height: 112 });` : ""}
    }
    setTimeout(function(){ window.print(); }, 250);
  <\/script></body></html>`;
}

// ==================== KDS & ORDERS ENHANCEMENT ====================
function renderKdsAndOrderTools() {
  const kdsWrap = document.getElementById("rmsKdsContainer");
  const ordersList = document.getElementById("ordersList");
  if (!kdsWrap || !ordersList) return;

  const isKds = state.ordersDisplayMode === "kds";
  kdsWrap.hidden = !isKds;
  ordersList.hidden = isKds;
  if (!isKds) return;

  const search = (document.getElementById("rmsOrderSearchInput")?.value || "").trim().toLowerCase();
  const typeFilter = document.getElementById("rmsOrderTypeFilter")?.value || "all";
  const statusFilter = document.getElementById("rmsOrderStatusFilter")?.value || "active";

  const filtered = state.orders.filter(o => {
    if (typeFilter !== "all" && (o.orderType || "dine_in") !== typeFilter) return false;
    if (statusFilter === "active" && !["pending", "preparing", "ready"].includes(o.status)) return false;
    if (statusFilter !== "all" && statusFilter !== "active" && o.status !== statusFilter) return false;
    if (search) {
      const hay = `${o.id} ${o.customerName} ${o.table} ${(o.items || []).map(i => i.name).join(" ")}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    kdsWrap.innerHTML = `<div class="empty-state">No kitchen tickets match this filter.</div>`;
    return;
  }

  kdsWrap.innerHTML = `<div class="rms-kds-grid">${filtered.map(o => {
    const mins = o.createdAtMs ? Math.max(0, Math.floor((Date.now() - o.createdAtMs) / 60000)) : 0;
    const nextStatus = o.status === "pending" ? "preparing" : o.status === "preparing" ? "ready" : "served";
    const nextLabel = o.status === "pending" ? "Start Preparing" : o.status === "preparing" ? "Mark Ready" : "Mark Served";
    return `
      <article class="rms-kds-card is-${esc(o.status || "pending")}">
        <div class="rms-summary-row">
          <strong>#${esc(String(o.id).slice(-5).toUpperCase())} · ${esc((o.orderType || "dine_in").replace("_", "-").toUpperCase())}</strong>
          <span class="rms-pill is-warn">${mins}m ago</span>
        </div>
        <div class="rms-row-sub">Table ${esc(o.table || "-")} · ${esc(o.customerName || "Guest")}</div>
        <ul style="margin:0;padding-left:18px;font-size:13px;">
          ${(o.items || []).map(it => `<li><strong>${it.qty}×</strong> ${esc(it.name)}</li>`).join("")}
        </ul>
        ${o.note ? `<div class="rms-row-sub" style="color:#FFB547;">Note: ${esc(o.note)}</div>` : ""}
        <div class="rms-actions">
          ${["pending", "preparing", "ready"].includes(o.status) ? `<button type="button" class="btn btn-sm btn-primary" data-kds-next="${esc(o.id)}" data-kds-status="${nextStatus}">${nextLabel}</button>` : ""}
          <button type="button" class="btn btn-sm btn-secondary" data-kds-pos="${esc(o.id)}">Open in POS</button>
        </div>
      </article>
    `;
  }).join("")}</div>`;
}

// ==================== INVENTORY & RECIPES ====================
function renderInventoryView() {
  const alertBox = document.getElementById("rmsLowStockAlertBanner");
  const stockList = document.getElementById("rmsInventoryList");
  const supList = document.getElementById("rmsSuppliersList");
  const movList = document.getElementById("rmsStockMovementsList");
  const recipeDishSel = document.getElementById("rmsRecipeDishSelect");
  const recipeStockSel = document.getElementById("rmsRecipeStockSelect");
  const recipeList = document.getElementById("rmsRecipesList");
  if (!stockList) return;

  const lowItems = state.inventoryItems.filter(it => (Number(it.currentStock) || 0) <= (Number(it.minStock) || 0));
  if (alertBox) {
    if (lowItems.length) {
      alertBox.hidden = false;
      alertBox.innerHTML = `<strong>Low Stock Alert (${lowItems.length}):</strong> ${lowItems.map(i => `${esc(i.name)} (${i.currentStock} ${esc(i.unit)})`).join(", ")}`;
      const prefs = getNotifPrefs();
      if (prefs.lowStock) {
        lowItems.forEach(i => {
          if (!state.lowStockNotified.has(i.id)) {
            state.lowStockNotified.add(i.id);
            toast(`Low stock: ${i.name} (${i.currentStock} ${i.unit} left)`, "error");
          }
        });
      }
    } else {
      alertBox.hidden = true;
    }
  }

  stockList.innerHTML = state.inventoryItems.length
    ? state.inventoryItems.map(it => {
        const isLow = (Number(it.currentStock) || 0) <= (Number(it.minStock) || 0);
        return `
          <div class="rms-row-card">
            <div class="rms-row-main">
              <strong>${esc(it.name)} <span class="rms-pill ${isLow ? "is-bad" : "is-ok"}">${it.currentStock} ${esc(it.unit)}</span></strong>
              <div class="rms-row-sub">${esc(it.category)} · Min: ${it.minStock} ${esc(it.unit)} · Cost: ₹${it.costPerUnit}/${esc(it.unit)}${it.supplierName ? ` · Supplier: ${esc(it.supplierName)}` : ""}</div>
            </div>
            <div class="rms-actions">
              <button type="button" class="btn btn-sm btn-primary" data-stk-purchase="${esc(it.id)}">+ Purchase</button>
              <button type="button" class="btn btn-sm btn-secondary" data-stk-waste="${esc(it.id)}">- Wastage</button>
              <button type="button" class="btn btn-sm btn-ghost" data-stk-del="${esc(it.id)}">Delete</button>
            </div>
          </div>
        `;
      }).join("")
    : `<div class="empty-state">No inventory items yet. Add ingredients or finished products above.</div>`;

  if (supList) {
    supList.innerHTML = state.suppliers.length
      ? state.suppliers.map(s => `
          <div class="rms-row-card">
            <div class="rms-row-main">
              <strong>${esc(s.name)}</strong>
              <div class="rms-row-sub">${esc(s.category)} · ${esc(s.phone || "No phone")}${s.email ? ` · ${esc(s.email)}` : ""}</div>
            </div>
            <button type="button" class="btn btn-sm btn-ghost" data-sup-del="${esc(s.id)}">Delete</button>
          </div>
        `).join("")
      : `<div class="empty-state">No suppliers added yet.</div>`;
  }

  if (movList) {
    movList.innerHTML = state.stockMovements.slice(0, 25).map(m => `
      <div class="rms-row-card">
        <div class="rms-row-main">
          <strong>${esc(m.itemName)} (${m.delta > 0 ? "+" : ""}${m.delta})</strong>
          <div class="rms-row-sub">${esc(m.type).toUpperCase()} · After: ${m.afterStock} · ${esc(m.reason || "")}</div>
        </div>
      </div>
    `).join("") || `<div class="empty-state">No stock movements recorded yet.</div>`;
  }

  if (recipeDishSel) {
    recipeDishSel.innerHTML = state.dishes.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("") || `<option value="">No dishes</option>`;
  }
  if (recipeStockSel) {
    recipeStockSel.innerHTML = state.inventoryItems.map(i => `<option value="${esc(i.id)}">${esc(i.name)} (${esc(i.unit)})</option>`).join("") || `<option value="">No stock items</option>`;
  }
  if (recipeList) {
    recipeList.innerHTML = state.dishRecipes.map(r => `
      <div class="rms-row-card">
        <div class="rms-row-main">
          <strong>${esc(r.dishName || r.dishId)}</strong>
          <div class="rms-row-sub">${(r.ingredients || []).map(i => `${esc(i.stockName)}: ${i.qty} ${esc(i.unit)}`).join(", ") || "No ingredients mapped"}</div>
        </div>
      </div>
    `).join("") || `<div class="empty-state">No dish recipes linked yet. Link a dish to automatically deduct stock on POS checkout.</div>`;
  }
}

// ==================== EXPENSES & P&L ====================
function renderExpensesView() {
  const list = document.getElementById("rmsExpensesList");
  const pnlBox = document.getElementById("rmsExpensePnlSummary");
  if (!list) return;

  const { totalSales, totalExpenses, netProfit } = getFilteredSalesAndExpenses("monthly");
  if (pnlBox) {
    pnlBox.innerHTML = `
      <div class="rms-row-card">
        <div class="rms-row-main"><strong>30-Day Sales</strong><div class="rms-row-sub">POS + Verified Orders</div></div>
        <strong style="color:#38C98A;">₹${totalSales}</strong>
      </div>
      <div class="rms-row-card">
        <div class="rms-row-main"><strong>30-Day Expenses</strong><div class="rms-row-sub">Rent, Electricity, Salaries, Purchases</div></div>
        <strong style="color:#FF5C5C;">₹${totalExpenses}</strong>
      </div>
      <div class="rms-row-card">
        <div class="rms-row-main"><strong>Estimated Net Profit / Loss</strong><div class="rms-row-sub">Sales minus Expenses</div></div>
        <strong style="color:${netProfit >= 0 ? "#38C98A" : "#FF5C5C"};">₹${netProfit}</strong>
      </div>
    `;
  }

  list.innerHTML = state.expenses.length
    ? state.expenses.map(e => `
        <div class="rms-row-card">
          <div class="rms-row-main">
            <strong>${esc(e.title)} · ₹${Number(e.amount) || 0}</strong>
            <div class="rms-row-sub">${esc(e.category)} · ${esc(e.expenseDate || "")} · ${esc((e.paymentMode || "cash").toUpperCase())}${e.notes ? ` · ${esc(e.notes)}` : ""}</div>
          </div>
          <button type="button" class="btn btn-sm btn-ghost" data-exp-del="${esc(e.id)}">Delete</button>
        </div>
      `).join("")
    : `<div class="empty-state">No expenses recorded yet.</div>`;
}

// ==================== ADVANCED ANALYTICS WIDGETS ====================
function renderAnalyticsWidgets() {
  const kpiBox = document.getElementById("rmsAdvKpiBox");
  const chartBox = document.getElementById("rmsAdvChartBox");
  const payBox = document.getElementById("rmsAdvPayBreakdown");
  const bestBox = document.getElementById("rmsAdvBestSellers");
  if (!kpiBox) return;

  const data = getFilteredSalesAndExpenses(state.analyticsRange);
  kpiBox.innerHTML = `
    <div class="rms-grid-3">
      <div class="rms-row-card"><div class="rms-row-main"><span>Total Sales</span><strong>₹${data.totalSales}</strong></div></div>
      <div class="rms-row-card"><div class="rms-row-main"><span>Total Orders & Bills</span><strong>${data.totalOrders}</strong></div></div>
      <div class="rms-row-card"><div class="rms-row-main"><span>Total Expenses</span><strong style="color:#FF5C5C;">₹${data.totalExpenses}</strong></div></div>
      <div class="rms-row-card"><div class="rms-row-main"><span>Est. Net Profit</span><strong style="color:${data.netProfit >= 0 ? "#38C98A" : "#FF5C5C"};">₹${data.netProfit}</strong></div></div>
    </div>
  `;

  if (chartBox) {
    const maxVal = Math.max(100, data.totalSales, data.totalExpenses);
    const salesH = Math.round((data.totalSales / maxVal) * 110);
    const expH = Math.round((data.totalExpenses / maxVal) * 110);
    const profitH = Math.round((Math.max(0, data.netProfit) / maxVal) * 110);
    chartBox.innerHTML = `
      <svg viewBox="0 0 360 150" style="width:100%;max-width:460px;height:auto;display:block;">
        <rect x="45" y="${125 - salesH}" width="54" height="${Math.max(4, salesH)}" rx="6" fill="#38C98A" />
        <text x="72" y="142" text-anchor="middle" fill="#A1A7B3" font-size="11">Sales</text>
        <rect x="150" y="${125 - expH}" width="54" height="${Math.max(4, expH)}" rx="6" fill="#FF5C5C" />
        <text x="177" y="142" text-anchor="middle" fill="#A1A7B3" font-size="11">Expenses</text>
        <rect x="255" y="${125 - profitH}" width="54" height="${Math.max(4, profitH)}" rx="6" fill="#FFB547" />
        <text x="282" y="142" text-anchor="middle" fill="#A1A7B3" font-size="11">Profit</text>
      </svg>
    `;
  }

  if (payBox) {
    payBox.innerHTML = Object.entries(data.payBreakdown).map(([k, v]) => `
      <div class="rms-row-card">
        <div class="rms-row-main"><strong>${k.toUpperCase()}</strong></div>
        <strong>₹${Math.round(v * 100) / 100}</strong>
      </div>
    `).join("");
  }

  if (bestBox) {
    bestBox.innerHTML = data.bestSellers.length
      ? data.bestSellers.map((b, idx) => `
          <div class="rms-row-card">
            <div class="rms-row-main"><strong>#${idx + 1} ${esc(b.name)}</strong><div class="rms-row-sub">${b.qty} sold</div></div>
            <strong>₹${Math.round(b.revenue * 100) / 100}</strong>
          </div>
        `).join("")
      : `<div class="empty-state">No paid orders yet in this period.</div>`;
  }
}

// ==================== CUSTOMERS CRM ====================
function renderCustomersView() {
  const list = document.getElementById("rmsCustomersList");
  if (!list) return;
  const search = (document.getElementById("rmsCustomerSearch")?.value || "").trim().toLowerCase();
  const filtered = state.customers.filter(c => !search || (c.name || "").toLowerCase().includes(search) || (c.phone || "").includes(search));
  list.innerHTML = filtered.length
    ? filtered.map(c => `
        <div class="rms-row-card">
          <div class="rms-row-main">
            <strong>${esc(c.name)} <span class="rms-pill is-info">${esc(c.tier || "Bronze")} · ${c.loyaltyPoints || 0} pts</span></strong>
            <div class="rms-row-sub">Phone: ${esc(maskPhone(c.phone))} · Orders: ${c.totalOrders || 0} · Spent: ₹${c.totalSpent || 0}</div>
            ${(c.favoriteDishes || []).length ? `<div class="rms-row-sub">Favs: ${c.favoriteDishes.map(esc).join(", ")}</div>` : ""}
          </div>
          <div class="rms-actions">
            <button type="button" class="btn btn-sm btn-primary" data-cust-pos="${esc(c.id)}">Use in POS</button>
            <button type="button" class="btn btn-sm btn-ghost" data-cust-del="${esc(c.id)}">Delete</button>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state">No customer profiles yet. Customers are auto-saved on POS checkout or added above.</div>`;
}

// ==================== TABLES & RESERVATIONS ====================
function renderTablesView() {
  const grid = document.getElementById("rmsTablesGrid");
  const resList = document.getElementById("rmsReservationsList");
  const resTableSel = document.getElementById("rmsResTableSelect");
  if (!grid) return;

  grid.innerHTML = state.tables.length
    ? state.tables.map(tb => {
        const cls = tb.status === "available" ? "is-ok" : tb.status === "occupied" ? "is-warn" : "is-info";
        return `
          <article class="rms-table-card is-${esc(tb.status)}">
            <div class="rms-summary-row">
              <strong>${esc(tb.name)}</strong>
              <span class="rms-pill ${cls}">${esc(tb.status)}</span>
            </div>
            <div class="rms-row-sub">${esc(tb.section)} · ${tb.capacity} seats</div>
            <div class="rms-actions">
              <button type="button" class="btn btn-sm btn-primary" data-tbl-pos="${esc(tb.id)}">Bill / Order</button>
              <button type="button" class="btn btn-sm btn-secondary" data-tbl-cycle="${esc(tb.id)}">Toggle Status</button>
              <button type="button" class="btn btn-sm btn-ghost" data-tbl-del="${esc(tb.id)}">×</button>
            </div>
          </article>
        `;
      }).join("")
    : `<div class="empty-state">No tables configured yet. Add tables above (e.g. T1, T2, VIP 1).</div>`;

  if (resTableSel) {
    resTableSel.innerHTML = `<option value="">Any Available Table</option>` +
      state.tables.map(tb => `<option value="${esc(tb.id)}">${esc(tb.name)} (${tb.capacity} seats)</option>`).join("");
  }

  if (resList) {
    resList.innerHTML = state.reservations.length
      ? state.reservations.map(r => `
          <div class="rms-row-card">
            <div class="rms-row-main">
              <strong>${esc(r.guestName)} (${r.partySize} guests) <span class="rms-pill is-info">${esc(r.status)}</span></strong>
              <div class="rms-row-sub">${esc(r.reservedFor || "Today")} · Table: ${esc(r.tableName || "Auto")} · ${esc(maskPhone(r.phone))}</div>
            </div>
            <div class="rms-actions">
              ${r.status === "confirmed" ? `<button type="button" class="btn btn-sm btn-primary" data-res-seat="${esc(r.id)}">Seat Guests</button>` : ""}
              <button type="button" class="btn btn-sm btn-ghost" data-res-del="${esc(r.id)}">Remove</button>
            </div>
          </div>
        `).join("")
      : `<div class="empty-state">No reservations yet.</div>`;
  }
}

// ==================== STAFF RBAC & LOGS ====================
function renderStaffView() {
  const list = document.getElementById("rmsStaffList");
  const logsBox = document.getElementById("rmsActivityLogsList");
  if (!list) return;

  list.innerHTML = state.staffMembers.length
    ? state.staffMembers.map(st => `
        <div class="rms-row-card">
          <div class="rms-row-main">
            <strong>${esc(st.name)} <span class="rms-pill ${st.active ? "is-ok" : "is-bad"}">${esc(STAFF_ROLES[st.role]?.label || st.role)}</span></strong>
            <div class="rms-row-sub">${esc(st.email)} · Perms: ${(st.permissions || []).join(", ")}</div>
          </div>
          <button type="button" class="btn btn-sm btn-ghost" data-staff-del="${esc(st.id)}">Remove</button>
        </div>
      `).join("")
    : `<div class="empty-state">No staff members added yet. Owners have full Restaurant Admin permissions by default.</div>`;

  if (logsBox) {
    logsBox.innerHTML = state.activityLogs.slice(0, 30).map(l => `
      <div class="rms-row-card">
        <div class="rms-row-main">
          <strong>${esc(l.action)} (${esc(l.module)})</strong>
          <div class="rms-row-sub">${esc(l.actorName || l.actorEmail)} · ${esc(l.details)}</div>
        </div>
      </div>
    `).join("") || `<div class="empty-state">No activity logs yet.</div>`;
  }
}

// ==================== ADMIN UI CUSTOMIZER ====================
function renderCustomizerView() {
  const widgetList = document.getElementById("rmsCustomizerWidgetsList");
  if (!widgetList) return;
  const labels = {
    kpi_summary: "KPI Summary (Sales, Orders, Expenses, Net Profit)",
    revenue_chart: "Sales vs Expenses Chart",
    payment_breakdown: "Payment Method Breakdown",
    best_sellers: "Best-Selling Dishes",
    expense_pnl: "30-Day P&L Overview"
  };
  const hiddenSet = new Set(state.uiConfig.hiddenWidgets || []);
  widgetList.innerHTML = state.uiConfig.widgetsOrder.map((wid, idx) => `
    <div class="rms-drag-item" draggable="true" data-drag-widget="${esc(wid)}">
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
        <input type="checkbox" data-toggle-widget="${esc(wid)}" ${hiddenSet.has(wid) ? "" : "checked"}>
        <span>☰ ${esc(labels[wid] || wid)}</span>
      </label>
      <div class="rms-actions">
        <button type="button" class="btn btn-sm btn-ghost" data-move-widget="${idx}:up">↑</button>
        <button type="button" class="btn btn-sm btn-ghost" data-move-widget="${idx}:down">↓</button>
      </div>
    </div>
  `).join("");

  const accentInp = document.getElementById("rmsCustAccentInput");
  const presetSel = document.getElementById("rmsCustThemePreset");
  const modeSel = document.getElementById("rmsCustModeSelect");
  const fontSel = document.getElementById("rmsCustFontSelect");
  if (accentInp) accentInp.value = state.uiConfig.accent || "#FFB547";
  if (presetSel) presetSel.value = state.uiConfig.themePreset || "obsidian";
  if (modeSel) modeSel.value = state.uiConfig.mode || "dark";
  if (fontSel) fontSel.value = state.uiConfig.fontFamily || "Plus Jakarta Sans";
}

// ==================== BACKUPS VIEW ====================
function renderBackupsView() {
  const list = document.getElementById("rmsBackupsList");
  if (!list) return;
  list.innerHTML = state.backups.slice(0, 15).map(b => `
    <div class="rms-row-card">
      <div class="rms-row-main">
        <strong>Backup ${esc(b.id.slice(-6).toUpperCase())} (${esc(b.mode || "manual")})</strong>
        <div class="rms-row-sub">${b.itemCount || 0} records backed up</div>
      </div>
    </div>
  `).join("") || `<div class="empty-state">No cloud backup snapshots logged yet. Click Export Backup JSON above.</div>`;
}

function renderAllRmsViews() {
  renderPosView();
  renderKdsAndOrderTools();
  renderInventoryView();
  renderExpensesView();
  renderAnalyticsWidgets();
  renderCustomersView();
  renderTablesView();
  renderStaffView();
  renderCustomizerView();
  renderBackupsView();
  renderOwnerSetupCard();
  renderMonthlyGstReport();
}

// ==================== SUBSCRIPTIONS ====================
function clearSubscriptions() {
  state.unsubs.forEach(fn => { try { fn(); } catch (_) {} });
  state.unsubs = [];
}

function attachSubscriptions() {
  clearSubscriptions();
  if (!state.restaurantId || !state.isOwner) return;

  const map = [
    ["posBills", list => { state.posBills = list; renderPosView(); renderAnalyticsWidgets(); }],
    ["inventoryItems", list => { state.inventoryItems = list; renderInventoryView(); }],
    ["suppliers", list => { state.suppliers = list; renderInventoryView(); }],
    ["dishRecipes", list => { state.dishRecipes = list; renderInventoryView(); }],
    ["stockMovements", list => { state.stockMovements = list; renderInventoryView(); }],
    ["expenses", list => { state.expenses = list; renderExpensesView(); renderAnalyticsWidgets(); }],
    ["restaurantCustomers", list => { state.customers = list; renderCustomersView(); }],
    ["restaurantTables", list => { state.tables = list; renderTablesView(); renderPosView(); }],
    ["reservations", list => { state.reservations = list; renderTablesView(); }],
    ["staffMembers", list => { state.staffMembers = list; renderStaffView(); }],
    ["activityLogs", list => { state.activityLogs = list; renderStaffView(); }],
    ["backups", list => { state.backups = list; renderBackupsView(); }]
  ];

  map.forEach(([col, cb]) => {
    state.unsubs.push(subscribeRmsCollection(col, state.restaurantId, state.restaurantOwnerId, cb));
  });
}

// ==================== EVENT WIRING ====================
function wireEvents() {
  // Share App button in Drawer
  document.getElementById("drawerShareAppBtn")?.addEventListener("click", async () => {
    const shareUrl = window.location.origin;
    if (navigator.share) {
      try {
        await navigator.share({ title: "DineFlow — Restaurant App", text: "Open & install DineFlow!", url: shareUrl });
        return;
      } catch (_) {}
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast("App link copied! Share it with anyone.", "success");
    } catch (_) {
      toast(shareUrl, "info");
    }
  });

  // Language selector (pure native names only — zero mixed English labels)
  const langSel = document.getElementById("rmsLangSelect");
  if (langSel) {
    langSel.setAttribute("data-no-i18n", "");
    langSel.innerHTML = SUPPORTED_LANGUAGES.map(l => `<option value="${l.code}" data-no-i18n>${l.native}</option>`).join("");
    langSel.value = getLang();
    langSel.addEventListener("change", async () => {
      const code = langSel.value;
      await setLang(code);
      renderAllRmsViews();
      const native = langSel.options[langSel.selectedIndex]?.text || code;
      toast(`${t("lang_updated", "Language updated!")} · ${native}`, "success");
    });
  }

  // Notification preference checkboxes
  const prefs = getNotifPrefs();
  ["newOrder", "lowStock", "reservation", "businessAlert"].forEach(key => {
    const el = document.getElementById(`rmsNotifPref_${key}`);
    if (el) {
      el.checked = prefs[key];
      el.addEventListener("change", () => {
        const next = getNotifPrefs();
        next[key] = el.checked;
        saveNotifPrefs(next);
        toast("Notification preference saved.", "success");
      });
    }
  });

  // POS Interactions
  document.getElementById("rmsPosSearchInput")?.addEventListener("input", renderPosView);
  document.getElementById("rmsPosDiscountType")?.addEventListener("change", renderPosView);
  document.getElementById("rmsPosDiscountValue")?.addEventListener("input", renderPosView);
  document.getElementById("rmsPosGstInput")?.addEventListener("input", renderPosView);
  document.getElementById("rmsPosRedeemPts")?.addEventListener("input", renderPosView);

  document.getElementById("view-pos")?.addEventListener("click", async e => {
    const addBtn = e.target.closest("[data-pos-add]");
    if (addBtn) {
      const dish = state.dishes.find(d => d.id === addBtn.dataset.posAdd);
      if (!dish) return;
      const existing = state.posTicket.find(it => it.dishId === dish.id);
      if (existing) existing.qty += 1;
      else state.posTicket.push({ dishId: dish.id, name: dish.name, price: Number(dish.price) || 0, qty: 1, diet: dish.diet || "veg" });
      renderPosView();
      return;
    }
    const inc = e.target.closest("[data-pos-inc]");
    if (inc) {
      const it = state.posTicket.find(x => x.dishId === inc.dataset.posInc);
      if (it) { it.qty = Math.min(99, it.qty + 1); renderPosView(); }
      return;
    }
    const dec = e.target.closest("[data-pos-dec]");
    if (dec) {
      const idx = state.posTicket.findIndex(x => x.dishId === dec.dataset.posDec);
      if (idx >= 0) {
        if (state.posTicket[idx].qty > 1) state.posTicket[idx].qty -= 1;
        else state.posTicket.splice(idx, 1);
        renderPosView();
      }
      return;
    }
    const printBtn = e.target.closest("[data-pos-print]");
    if (printBtn) {
      const bill = state.posBills.find(b => b.id === printBtn.dataset.posPrint);
      if (bill) {
        if (typeof window.__dineflowOpenPosBill === "function") {
          window.__dineflowOpenPosBill(bill);
        } else {
          const w = window.open("", "_blank", "width=460,height=720");
          if (w) { w.document.write(buildPrintableInvoiceHtml(bill)); w.document.close(); }
        }
      }
      return;
    }
    const refBtn = e.target.closest("[data-pos-refund]");
    if (refBtn) {
      const reason = prompt("Reason for refund / cancellation:", "Customer request");
      if (!reason) return;
      try {
        await refundOrCancelPosBill({ billId: refBtn.dataset.posRefund, restaurantId: state.restaurantId, restaurantOwnerId: state.restaurantOwnerId, mode: "refunded", reason });
        toast("Bill marked as Refunded.", "success");
      } catch (err) { toast(err.message, "error"); }
    }
  });

  document.getElementById("rmsPosClearBtn")?.addEventListener("click", () => {
    state.posTicket = [];
    state.posLinkedOrderId = "";
    renderPosView();
  });

  document.getElementById("rmsPosCheckoutBtn")?.addEventListener("click", async () => {
    if (state.posCheckoutBusy) return;
    if (!state.posTicket.length) { toast("Add dishes to the POS ticket first.", "info"); return; }
    state.posCheckoutBusy = true;
    const btn = document.getElementById("rmsPosCheckoutBtn");
    if (btn) btn.disabled = true;
    try {
      const recipesByDish = {};
      state.dishRecipes.forEach(r => { recipesByDish[r.dishId || r.id] = r; });
      const tableSel = document.getElementById("rmsPosTableSelect");
      const tableId = tableSel?.value || "";
      const tableObj = state.tables.find(tb => tb.id === tableId);
      const orderType = document.getElementById("rmsPosOrderType")?.value || "dine_in";
      const tableLabel = tableObj ? tableObj.name : (document.getElementById("rmsPosTableText")?.value || "T1");
      const customerName = document.getElementById("rmsPosGuestName")?.value || "Walk-in Guest";
      const discountType = document.getElementById("rmsPosDiscountType")?.value || "percent";
      const discountValue = Number(document.getElementById("rmsPosDiscountValue")?.value) || 0;
      const gstPercent = Number(document.getElementById("rmsPosGstInput")?.value ?? 5);
      const paymentMethod = document.getElementById("rmsPosPayMethod")?.value || "upi";
      const redeemPoints = Number(document.getElementById("rmsPosRedeemPts")?.value) || 0;
      const ticketCopy = state.posTicket.map(it => ({ ...it }));
      const subtotal = Math.round(ticketCopy.reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.qty) || 1), 0) * 100) / 100;
      const rawDisc = discountType === "flat" ? discountValue : subtotal * (discountValue / 100);
      const discountAmount = Math.round(Math.min(subtotal, Math.max(0, rawDisc) + redeemPoints) * 100) / 100;
      const taxable = Math.max(0, subtotal - discountAmount);
      const taxAmount = Math.round(taxable * (Math.max(0, Math.min(28, gstPercent)) / 100) * 100) / 100;
      const res = await createPosBillTransaction({
        restaurantId: state.restaurantId,
        restaurantOwnerId: state.restaurantOwnerId,
        orderType,
        tableId,
        tableLabel,
        customerName,
        customerPhone: document.getElementById("rmsPosGuestPhone")?.value || "",
        items: ticketCopy,
        discountType,
        discountValue,
        gstPercent,
        paymentMethod,
        redeemPoints,
        linkedOrderId: state.posLinkedOrderId,
        recipesByDish
      });
      state.posTicket = [];
      state.posLinkedOrderId = "";
      renderPosView();
      toast(`Bill ${res.invoiceNumber} generated with Rating & Payment QR!`, "success");
      if (typeof window.__dineflowOpenPosBill === "function") {
        window.__dineflowOpenPosBill({
          id: res.billId || res.invoiceNumber,
          invoiceNumber: res.invoiceNumber,
          restaurantId: state.restaurantId,
          orderType,
          table: tableLabel,
          customerName,
          items: ticketCopy,
          subtotal,
          discountAmount,
          gstPercent: Math.max(0, Math.min(28, gstPercent)),
          cgst: Math.round((taxAmount / 2) * 100) / 100,
          sgst: Math.round((taxAmount / 2) * 100) / 100,
          grandTotal: res.grandTotal,
          paymentMethod,
          status: "paid"
        });
      }
    } catch (err) {
      toast(err?.message || "POS checkout failed.", "error");
    } finally {
      state.posCheckoutBusy = false;
      if (btn) btn.disabled = false;
    }
  });

  // Orders KDS toggle & filters
  document.getElementById("rmsOrdersModeListBtn")?.addEventListener("click", () => { state.ordersDisplayMode = "list"; renderKdsAndOrderTools(); });
  document.getElementById("rmsOrdersModeKdsBtn")?.addEventListener("click", () => { state.ordersDisplayMode = "kds"; renderKdsAndOrderTools(); });
  document.getElementById("rmsOrderSearchInput")?.addEventListener("input", renderKdsAndOrderTools);
  document.getElementById("rmsOrderTypeFilter")?.addEventListener("change", renderKdsAndOrderTools);
  document.getElementById("rmsOrderStatusFilter")?.addEventListener("change", renderKdsAndOrderTools);

  document.getElementById("rmsKdsContainer")?.addEventListener("click", async e => {
    const nextBtn = e.target.closest("[data-kds-next]");
    if (nextBtn && typeof window.__dineflowUpdateOrderStatus === "function") {
      await window.__dineflowUpdateOrderStatus(nextBtn.dataset.kdsNext, nextBtn.dataset.kdsStatus);
      return;
    }
    const posBtn = e.target.closest("[data-kds-pos]");
    if (posBtn) {
      const ord = state.orders.find(o => o.id === posBtn.dataset.kdsPos);
      if (ord) {
        state.posTicket = (ord.items || []).map(it => ({ dishId: it.dishId, name: it.name, price: Number(it.price) || 0, qty: Number(it.qty) || 1, diet: it.diet || "veg" }));
        state.posLinkedOrderId = ord.id;
        if (document.getElementById("rmsPosGuestName")) document.getElementById("rmsPosGuestName").value = ord.customerName || "";
        if (document.getElementById("rmsPosTableText")) document.getElementById("rmsPosTableText").value = ord.table || "";
        if (typeof window.__dineflowSwitchView === "function") window.__dineflowSwitchView("pos");
        renderPosView();
      }
    }
  });

  // Inventory form & actions
  document.getElementById("rmsInventoryForm")?.addEventListener("submit", async e => {
    e.preventDefault();
    try {
      await saveInventoryItem({
        restaurantId: state.restaurantId,
        restaurantOwnerId: state.restaurantOwnerId,
        name: document.getElementById("rmsInvName").value,
        category: document.getElementById("rmsInvCategory").value,
        unit: document.getElementById("rmsInvUnit").value,
        currentStock: document.getElementById("rmsInvStock").value,
        minStock: document.getElementById("rmsInvMin").value,
        costPerUnit: document.getElementById("rmsInvCost").value,
        supplierName: document.getElementById("rmsInvSupplier").value
      });
      e.target.reset();
      toast("Stock item saved.", "success");
    } catch (err) { toast(err.message, "error"); }
  });

  document.getElementById("rmsSupplierForm")?.addEventListener("submit", async e => {
    e.preventDefault();
    try {
      await saveSupplierDoc({
        restaurantId: state.restaurantId,
        restaurantOwnerId: state.restaurantOwnerId,
        name: document.getElementById("rmsSupName").value,
        phone: document.getElementById("rmsSupPhone").value,
        email: document.getElementById("rmsSupEmail").value,
        category: document.getElementById("rmsSupCat").value
      });
      e.target.reset();
      toast("Supplier saved.", "success");
    } catch (err) { toast(err.message, "error"); }
  });

  document.getElementById("rmsRecipeForm")?.addEventListener("submit", async e => {
    e.preventDefault();
    const dishId = document.getElementById("rmsRecipeDishSelect")?.value;
    const stockItemId = document.getElementById("rmsRecipeStockSelect")?.value;
    const qty = Number(document.getElementById("rmsRecipeQtyInput")?.value) || 0;
    if (!dishId || !stockItemId || qty <= 0) { toast("Select dish, stock item & positive quantity.", "error"); return; }
    const dish = state.dishes.find(d => d.id === dishId);
    const stk = state.inventoryItems.find(s => s.id === stockItemId);
    const existing = state.dishRecipes.find(r => (r.dishId || r.id) === dishId);
    const ings = [...(existing?.ingredients || []).filter(i => i.stockItemId !== stockItemId), { stockItemId, stockName: stk?.name || stockItemId, qty, unit: stk?.unit || "" }];
    await saveDishRecipe({ dishId, dishName: dish?.name || dishId, restaurantId: state.restaurantId, restaurantOwnerId: state.restaurantOwnerId, ingredients: ings });
    toast("Recipe ingredient linked for auto-deduction.", "success");
  });

  document.getElementById("view-inventory")?.addEventListener("click", async e => {
    const pBtn = e.target.closest("[data-stk-purchase]");
    if (pBtn) {
      const qty = Number(prompt("Quantity purchased:", "5"));
      if (qty > 0) {
        const stk = state.inventoryItems.find(s => s.id === pBtn.dataset.stkPurchase);
        await adjustStockTransaction({ stockItemId: pBtn.dataset.stkPurchase, restaurantId: state.restaurantId, restaurantOwnerId: state.restaurantOwnerId, type: "purchase", qty, unitCost: stk?.costPerUnit || 0, alsoRecordExpense: true, reason: "Purchase restock" });
        toast("Stock increased & purchase expense logged.", "success");
      }
      return;
    }
    const wBtn = e.target.closest("[data-stk-waste]");
    if (wBtn) {
      const qty = Number(prompt("Wastage / spoilage quantity:", "1"));
      if (qty > 0) {
        await adjustStockTransaction({ stockItemId: wBtn.dataset.stkWaste, restaurantId: state.restaurantId, restaurantOwnerId: state.restaurantOwnerId, type: "wastage", qty, reason: "Wastage" });
        toast("Wastage deducted from stock.", "info");
      }
      return;
    }
    const dBtn = e.target.closest("[data-stk-del]");
    if (dBtn) { await deleteRmsDoc("inventoryItems", dBtn.dataset.stkDel, state.restaurantId, state.restaurantOwnerId, "inventory"); return; }
    const sDel = e.target.closest("[data-sup-del]");
    if (sDel) { await deleteRmsDoc("suppliers", sDel.dataset.supDel, state.restaurantId, state.restaurantOwnerId, "inventory"); }
  });

  document.getElementById("rmsExportInventoryBtn")?.addEventListener("click", () => {
    exportRowsToCsv("dineflow-inventory.csv", ["Name", "Category", "Stock", "Unit", "Min Stock", "Cost/Unit", "Supplier"], state.inventoryItems.map(i => [i.name, i.category, i.currentStock, i.unit, i.minStock, i.costPerUnit, i.supplierName]));
  });

  // Expenses
  document.getElementById("rmsExpenseForm")?.addEventListener("submit", async e => {
    e.preventDefault();
    try {
      await saveExpenseDoc({
        restaurantId: state.restaurantId,
        restaurantOwnerId: state.restaurantOwnerId,
        title: document.getElementById("rmsExpTitle").value,
        category: document.getElementById("rmsExpCategory").value,
        amount: document.getElementById("rmsExpAmount").value,
        paymentMode: document.getElementById("rmsExpMode").value,
        expenseDate: document.getElementById("rmsExpDate").value,
        notes: document.getElementById("rmsExpNotes").value
      });
      e.target.reset();
      toast("Expense recorded.", "success");
    } catch (err) { toast(err.message, "error"); }
  });
  document.getElementById("rmsExpensesList")?.addEventListener("click", async e => {
    const del = e.target.closest("[data-exp-del]");
    if (del) await deleteRmsDoc("expenses", del.dataset.expDel, state.restaurantId, state.restaurantOwnerId, "expenses");
  });
  document.getElementById("rmsExportExpensesBtn")?.addEventListener("click", () => {
    exportRowsToCsv("dineflow-expenses.csv", ["Title", "Category", "Amount", "Mode", "Date", "Notes"], state.expenses.map(e => [e.title, e.category, e.amount, e.paymentMode, e.expenseDate, e.notes]));
  });

  // Analytics Range & Exports
  document.getElementById("rmsAnalyticsRange")?.addEventListener("change", e => {
    state.analyticsRange = e.target.value;
    renderAnalyticsWidgets();
  });
  document.getElementById("rmsExportAnalyticsCsvBtn")?.addEventListener("click", () => {
    const d = getFilteredSalesAndExpenses(state.analyticsRange);
    exportRowsToCsv(`dineflow-analytics-${state.analyticsRange}.csv`, ["Metric", "Value"], [
      ["Total Sales (INR)", d.totalSales],
      ["Total Orders & Bills", d.totalOrders],
      ["Total Expenses (INR)", d.totalExpenses],
      ["Estimated Net Profit (INR)", d.netProfit],
      ...d.bestSellers.map((b, i) => [`Best Seller #${i + 1}: ${b.name}`, `${b.qty} sold (INR ${b.revenue})`])
    ]);
  });
  document.getElementById("rmsExportAnalyticsPdfBtn")?.addEventListener("click", () => window.print());

  // Customers
  document.getElementById("rmsCustomerForm")?.addEventListener("submit", async e => {
    e.preventDefault();
    try {
      await saveCustomerProfile({
        restaurantId: state.restaurantId,
        restaurantOwnerId: state.restaurantOwnerId,
        name: document.getElementById("rmsCustName").value,
        phone: document.getElementById("rmsCustPhone").value,
        email: document.getElementById("rmsCustEmail").value,
        loyaltyPoints: document.getElementById("rmsCustPoints").value
      });
      e.target.reset();
      toast("Customer profile saved.", "success");
    } catch (err) { toast(err.message, "error"); }
  });
  document.getElementById("rmsCustomerSearch")?.addEventListener("input", renderCustomersView);
  document.getElementById("rmsCustomersList")?.addEventListener("click", async e => {
    const posBtn = e.target.closest("[data-cust-pos]");
    if (posBtn) {
      const c = state.customers.find(x => x.id === posBtn.dataset.custPos);
      if (c) {
        if (document.getElementById("rmsPosGuestName")) document.getElementById("rmsPosGuestName").value = c.name || "";
        if (document.getElementById("rmsPosGuestPhone")) document.getElementById("rmsPosGuestPhone").value = c.phone || "";
        if (typeof window.__dineflowSwitchView === "function") window.__dineflowSwitchView("pos");
        toast(`Loaded ${c.name} (${c.loyaltyPoints || 0} loyalty pts) into POS.`, "info");
      }
      return;
    }
    const del = e.target.closest("[data-cust-del]");
    if (del) await deleteRmsDoc("restaurantCustomers", del.dataset.custDel, state.restaurantId, state.restaurantOwnerId, "customers");
  });

  // Tables & Reservations
  document.getElementById("rmsTableForm")?.addEventListener("submit", async e => {
    e.preventDefault();
    await saveTableDoc({
      restaurantId: state.restaurantId,
      restaurantOwnerId: state.restaurantOwnerId,
      name: document.getElementById("rmsTblName").value,
      capacity: document.getElementById("rmsTblCap").value,
      section: document.getElementById("rmsTblSection").value
    });
    e.target.reset();
    toast("Table added.", "success");
  });
  document.getElementById("rmsReservationForm")?.addEventListener("submit", async e => {
    e.preventDefault();
    const tid = document.getElementById("rmsResTableSelect")?.value || "";
    const tObj = state.tables.find(tb => tb.id === tid);
    await saveReservationDoc({
      restaurantId: state.restaurantId,
      restaurantOwnerId: state.restaurantOwnerId,
      guestName: document.getElementById("rmsResGuest").value,
      phone: document.getElementById("rmsResPhone").value,
      partySize: document.getElementById("rmsResParty").value,
      reservedFor: document.getElementById("rmsResTime").value,
      tableId: tid,
      tableName: tObj ? tObj.name : "Auto"
    });
    e.target.reset();
    if (getNotifPrefs().reservation) toast("Reservation confirmed!", "success");
  });
  document.getElementById("view-tables")?.addEventListener("click", async e => {
    const posBtn = e.target.closest("[data-tbl-pos]");
    if (posBtn) {
      state.posSelectedTableId = posBtn.dataset.tblPos;
      if (typeof window.__dineflowSwitchView === "function") window.__dineflowSwitchView("pos");
      renderPosView();
      return;
    }
    const cyc = e.target.closest("[data-tbl-cycle]");
    if (cyc) {
      const tb = state.tables.find(x => x.id === cyc.dataset.tblCycle);
      if (tb) {
        const next = tb.status === "available" ? "occupied" : tb.status === "occupied" ? "reserved" : "available";
        await saveTableDoc({ ...tb, status: next });
      }
      return;
    }
    const tDel = e.target.closest("[data-tbl-del]");
    if (tDel) { await deleteRmsDoc("restaurantTables", tDel.dataset.tblDel, state.restaurantId, state.restaurantOwnerId, "tables"); return; }
    const rSeat = e.target.closest("[data-res-seat]");
    if (rSeat) {
      const r = state.reservations.find(x => x.id === rSeat.dataset.resSeat);
      if (r) {
        await saveReservationDoc({ ...r, status: "seated" });
        if (r.tableId) {
          const tb = state.tables.find(x => x.id === r.tableId);
          if (tb) await saveTableDoc({ ...tb, status: "occupied" });
        }
        toast(`${r.guestName} seated!`, "success");
      }
      return;
    }
    const rDel = e.target.closest("[data-res-del]");
    if (rDel) await deleteRmsDoc("reservations", rDel.dataset.resDel, state.restaurantId, state.restaurantOwnerId, "tables");
  });

  // Staff RBAC
  document.getElementById("rmsStaffRoleSelect")?.addEventListener("change", e => {
    const perms = STAFF_ROLES[e.target.value]?.permissions || [];
    document.querySelectorAll("[data-staff-perm]").forEach(cb => {
      cb.checked = perms.includes(cb.dataset.staffPerm);
    });
  });
  document.getElementById("rmsStaffForm")?.addEventListener("submit", async e => {
    e.preventDefault();
    const perms = Array.from(document.querySelectorAll("[data-staff-perm]:checked")).map(cb => cb.dataset.staffPerm);
    await saveStaffMember({
      restaurantId: state.restaurantId,
      restaurantOwnerId: state.restaurantOwnerId,
      name: document.getElementById("rmsStaffName").value,
      email: document.getElementById("rmsStaffEmail").value,
      role: document.getElementById("rmsStaffRoleSelect").value,
      permissions: perms
    });
    e.target.reset();
    toast("Staff member & permissions saved.", "success");
  });
  document.getElementById("rmsStaffList")?.addEventListener("click", async e => {
    const del = e.target.closest("[data-staff-del]");
    if (del) await deleteRmsDoc("staffMembers", del.dataset.staffDel, state.restaurantId, state.restaurantOwnerId, "staff");
  });

  // Admin UI Customizer (Drag & Drop + Live Preview + Save + Reset)
  let dragWidgetId = "";
  const wList = document.getElementById("rmsCustomizerWidgetsList");
  if (wList) {
    wList.addEventListener("dragstart", e => {
      const item = e.target.closest("[data-drag-widget]");
      if (item) { dragWidgetId = item.dataset.dragWidget; item.classList.add("is-dragging"); }
    });
    wList.addEventListener("dragend", e => {
      const item = e.target.closest("[data-drag-widget]");
      if (item) item.classList.remove("is-dragging");
      dragWidgetId = "";
    });
    wList.addEventListener("dragover", e => e.preventDefault());
    wList.addEventListener("drop", e => {
      e.preventDefault();
      const target = e.target.closest("[data-drag-widget]");
      if (!target || !dragWidgetId || target.dataset.dragWidget === dragWidgetId) return;
      const arr = [...state.uiConfig.widgetsOrder];
      const from = arr.indexOf(dragWidgetId);
      const to = arr.indexOf(target.dataset.dragWidget);
      if (from >= 0 && to >= 0) {
        arr.splice(from, 1);
        arr.splice(to, 0, dragWidgetId);
        applyUiConfig({ ...state.uiConfig, widgetsOrder: arr });
        renderCustomizerView();
      }
    });
    wList.addEventListener("click", e => {
      const mv = e.target.closest("[data-move-widget]");
      if (mv) {
        const [idxStr, dir] = mv.dataset.moveWidget.split(":");
        const idx = Number(idxStr);
        const arr = [...state.uiConfig.widgetsOrder];
        const swapIdx = dir === "up" ? idx - 1 : idx + 1;
        if (swapIdx >= 0 && swapIdx < arr.length) {
          [arr[idx], arr[swapIdx]] = [arr[swapIdx], arr[idx]];
          applyUiConfig({ ...state.uiConfig, widgetsOrder: arr });
          renderCustomizerView();
        }
      }
    });
    wList.addEventListener("change", e => {
      const chk = e.target.closest("[data-toggle-widget]");
      if (chk) {
        const set = new Set(state.uiConfig.hiddenWidgets || []);
        if (chk.checked) set.delete(chk.dataset.toggleWidget);
        else set.add(chk.dataset.toggleWidget);
        applyUiConfig({ ...state.uiConfig, hiddenWidgets: Array.from(set) });
      }
    });
  }
  const livePreviewHandler = () => {
    applyUiConfig({
      ...state.uiConfig,
      accent: document.getElementById("rmsCustAccentInput")?.value || "#FFB547",
      themePreset: document.getElementById("rmsCustThemePreset")?.value || "obsidian",
      mode: document.getElementById("rmsCustModeSelect")?.value || "dark",
      fontFamily: document.getElementById("rmsCustFontSelect")?.value || "Plus Jakarta Sans"
    });
  };
  ["rmsCustAccentInput", "rmsCustThemePreset", "rmsCustModeSelect", "rmsCustFontSelect"].forEach(id => {
    document.getElementById(id)?.addEventListener("input", livePreviewHandler);
    document.getElementById(id)?.addEventListener("change", livePreviewHandler);
  });
  document.getElementById("rmsCustSaveBtn")?.addEventListener("click", async () => {
    try {
      await saveRestaurantUiConfig(state.restaurantId, state.uiConfig);
      toast("UI layout & theme saved to cloud!", "success");
    } catch (err) { toast(err?.message || "Saved locally.", "info"); }
  });
  document.getElementById("rmsCustResetBtn")?.addEventListener("click", async () => {
    applyUiConfig(DEFAULT_UI_CONFIG);
    renderCustomizerView();
    try { await saveRestaurantUiConfig(state.restaurantId, DEFAULT_UI_CONFIG); } catch (_) {}
    toast("Layout reset to DineFlow default.", "info");
  });

  // Backups Export & Restore
  document.getElementById("rmsBackupExportBtn")?.addEventListener("click", async () => {
    if (!state.restaurantId) return;
    try {
      const payload = await exportRestaurantBackupPayload(state.restaurantId, state.restaurantOwnerId);
      const count = Object.values(payload.collections).reduce((s, arr) => s + arr.length, 0);
      await recordBackupSnapshotMeta({ restaurantId: state.restaurantId, restaurantOwnerId: state.restaurantOwnerId, itemCount: count, mode: "manual" });
      downloadFile(`dineflow-backup-${state.restaurantId}-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(payload, null, 2), "application/json");
      toast(`Backup exported (${count} records)!`, "success");
    } catch (err) { toast(err.message, "error"); }
  });

  document.getElementById("rmsBackupRestoreInput")?.addEventListener("change", async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      if (!confirm(`Restore backup from ${json.exportedAt || "file"} into ${state.restaurantName}?`)) return;
      const count = await restoreRestaurantBackupPayload(json, state.restaurantId, state.restaurantOwnerId);
      toast(`Restored ${count} records successfully!`, "success");
    } catch (err) {
      toast(err?.message || "Invalid backup file.", "error");
    } finally {
      e.target.value = "";
    }
  });
}

// ==================== v64: SIMPLE/FULL MODE, 3-STEP SETUP & MONTHLY GST REPORT ====================
const SUITE_MODE_KEY = "dineflow_owner_suite_mode_v1";
const SETUP_DISMISS_KEY = "dineflow_setup_card_dismissed_v1";

function getOwnerSuiteMode() {
  try {
    return localStorage.getItem(SUITE_MODE_KEY) === "full" ? "full" : "simple";
  } catch (_) {
    return "simple";
  }
}

function applyOwnerSuiteMode(mode) {
  const safe = mode === "full" ? "full" : "simple";
  try { localStorage.setItem(SUITE_MODE_KEY, safe); } catch (_) {}
  if (document.body) document.body.setAttribute("data-owner-suite", safe);
  const btn = document.getElementById("ownerSuiteModeBtn");
  if (btn) {
    const isFull = safe === "full";
    btn.classList.toggle("is-full", isFull);
    btn.setAttribute("aria-pressed", isFull ? "true" : "false");
    btn.textContent = isFull ? "Full Suite" : "Simple Mode";
  }
}

function renderOwnerSetupCard() {
  const card = document.getElementById("ownerSetupCard");
  if (!card) return;
  if (!state.isOwner || !state.restaurantId) {
    card.hidden = true;
    return;
  }
  let dismissed = false;
  try { dismissed = localStorage.getItem(`${SETUP_DISMISS_KEY}_${state.restaurantId}`) === "1"; } catch (_) {}
  const upi = window.__dineflowGetActiveUpi ? window.__dineflowGetActiveUpi(state.restaurantId) : { upiId: "" };
  const step1Done = Boolean(state.restaurantName && upi && upi.upiId);
  const step2Done = (state.dishes || []).length > 0;
  let step3Done = false;
  try { step3Done = localStorage.getItem(`dineflow_qr_printed_${state.restaurantId}`) === "1"; } catch (_) {}
  const doneCount = [step1Done, step2Done, step3Done].filter(Boolean).length;
  if (dismissed || doneCount === 3) {
    card.hidden = true;
    return;
  }
  const pct = Math.round((doneCount / 3) * 100);
  card.hidden = false;
  card.innerHTML = `
    <div class="owner-setup-head">
      <div>
        <strong style="font-size:15px;">Quick Setup Checklist (${doneCount}/3)</strong>
        <div class="rms-row-sub">Finish these 3 steps to start taking orders &amp; UPI payments.</div>
      </div>
      <button type="button" class="btn btn-sm btn-ghost" id="ownerSetupDismissBtn">Hide</button>
    </div>
    <div class="owner-setup-progress"><span style="width:${pct}%;"></span></div>
    <div class="owner-setup-steps">
      <button type="button" class="owner-setup-step${step1Done ? " is-done" : ""}" data-jump-view="qr">
        <span><strong>1. Add Restaurant &amp; UPI ID</strong></span>
        <span>${step1Done ? "✓" : "→"}</span>
      </button>
      <button type="button" class="owner-setup-step${step2Done ? " is-done" : ""}" data-jump-view="menu">
        <span><strong>2. Add Menu Dishes</strong></span>
        <span>${step2Done ? "✓" : "→"}</span>
      </button>
      <button type="button" class="owner-setup-step${step3Done ? " is-done" : ""}" data-jump-view="qr" id="ownerSetupQrStepBtn">
        <span><strong>3. Print Table QR Code</strong></span>
        <span>${step3Done ? "✓" : "→"}</span>
      </button>
    </div>
  `;
}

function getDefaultMonthKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function parseBillDateMs(item) {
  if (!item) return 0;
  if (item.createdAtMs) return Number(item.createdAtMs) || 0;
  if (item.createdAt && typeof item.createdAt.toMillis === "function") return item.createdAt.toMillis();
  if (item.createdAt && item.createdAt.seconds) return item.createdAt.seconds * 1000;
  if (item.expenseDate) {
    const t = Date.parse(item.expenseDate);
    if (!Number.isNaN(t)) return t;
  }
  const t = Date.parse(item.createdAt || "");
  return Number.isNaN(t) ? 0 : t;
}

function computeMonthlyGstReport(monthKey) {
  const mk = /^\d{4}-\d{2}$/.test(monthKey || "") ? monthKey : getDefaultMonthKey();
  const [yr, mo] = mk.split("-").map(Number);
  const startMs = new Date(yr, mo - 1, 1).getTime();
  const endMs = new Date(yr, mo, 1).getTime();

  let billCount = 0;
  let grossSales = 0;
  let cgst = 0;
  let sgst = 0;
  const paySplit = { upi: 0, cash: 0, card: 0, other: 0 };
  const rows = [];

  (state.posBills || []).forEach(b => {
    const ms = parseBillDateMs(b);
    if (ms < startMs || ms >= endMs) return;
    if (b.status === "cancelled" || b.status === "refunded") return;
    const tot = Number(b.grandTotal) || 0;
    const bc = Number(b.cgst) || 0;
    const bs = Number(b.sgst) || 0;
    const pm = String(b.paymentMethod || "upi").toLowerCase();
    billCount++;
    grossSales += tot;
    cgst += bc;
    sgst += bs;
    if (pm.includes("upi") || pm.includes("qr")) paySplit.upi += tot;
    else if (pm.includes("cash")) paySplit.cash += tot;
    else if (pm.includes("card")) paySplit.card += tot;
    else paySplit.other += tot;
    rows.push({
      date: new Date(ms).toISOString().slice(0, 10),
      invoice: b.invoiceNumber || b.id || "",
      type: b.orderType || "dine_in",
      payment: pm.toUpperCase(),
      taxable: Math.round((tot - bc - bs) * 100) / 100,
      cgst: Math.round(bc * 100) / 100,
      sgst: Math.round(bs * 100) / 100,
      total: Math.round(tot * 100) / 100
    });
  });

  (state.orders || []).forEach(o => {
    const ms = parseBillDateMs(o);
    if (ms < startMs || ms >= endMs) return;
    if (o.paymentStatus !== "paid") return;
    const tot = Number(o.total) || 0;
    if (tot <= 0) return;
    const pm = String(o.paymentMethod || "upi").toLowerCase();
    billCount++;
    grossSales += tot;
    if (pm.includes("upi") || pm.includes("qr")) paySplit.upi += tot;
    else if (pm.includes("cash")) paySplit.cash += tot;
    else if (pm.includes("card")) paySplit.card += tot;
    else paySplit.other += tot;
    rows.push({
      date: new Date(ms).toISOString().slice(0, 10),
      invoice: `ORD-${String(o.id || "").slice(-6).toUpperCase()}`,
      type: "table_order",
      payment: pm.toUpperCase(),
      taxable: Math.round(tot * 100) / 100,
      cgst: 0,
      sgst: 0,
      total: Math.round(tot * 100) / 100
    });
  });

  let totalExpenses = 0;
  (state.expenses || []).forEach(e => {
    const ms = parseBillDateMs(e);
    if (ms < startMs || ms >= endMs) return;
    totalExpenses += Number(e.amount) || 0;
  });

  const round2 = v => Math.round((Number(v) || 0) * 100) / 100;
  const totalGst = round2(cgst + sgst);
  const taxable = round2(grossSales - totalGst);
  return {
    monthKey: mk,
    billCount,
    grossSales: round2(grossSales),
    taxable,
    cgst: round2(cgst),
    sgst: round2(sgst),
    totalGst,
    totalExpenses: round2(totalExpenses),
    netProfit: round2(grossSales - totalExpenses),
    paySplit: {
      upi: round2(paySplit.upi),
      cash: round2(paySplit.cash),
      card: round2(paySplit.card),
      other: round2(paySplit.other)
    },
    rows
  };
}

function renderMonthlyGstReport() {
  const body = document.getElementById("rmsGstReportBody");
  const inp = document.getElementById("rmsGstMonthInput");
  if (!body || !inp) return;
  if (!inp.value) inp.value = getDefaultMonthKey();
  const r = computeMonthlyGstReport(inp.value);
  body.innerHTML = `
    <div class="gst-kpi"><span>Total Bills</span><strong>${r.billCount}</strong></div>
    <div class="gst-kpi"><span>Gross Sales</span><strong style="color:#38C98A;">₹${r.grossSales}</strong></div>
    <div class="gst-kpi"><span>Taxable Sales</span><strong>₹${r.taxable}</strong></div>
    <div class="gst-kpi"><span>CGST + SGST</span><strong>₹${r.totalGst}</strong></div>
    <div class="gst-kpi"><span>Total Expenses</span><strong style="color:#FF5C5C;">₹${r.totalExpenses}</strong></div>
    <div class="gst-kpi"><span>Net Profit</span><strong style="color:${r.netProfit >= 0 ? "#38C98A" : "#FF5C5C"};">₹${r.netProfit}</strong></div>
    <div class="gst-kpi"><span>UPI / Cash / Card</span><strong style="font-size:13.5px;">₹${r.paySplit.upi} / ₹${r.paySplit.cash} / ₹${r.paySplit.card}</strong></div>
  `;
}

function csvCell(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadMonthlyGstCsv() {
  const inp = document.getElementById("rmsGstMonthInput");
  const r = computeMonthlyGstReport(inp?.value || getDefaultMonthKey());
  const lines = [
    ["Restaurant", state.restaurantName, "Month", r.monthKey].map(csvCell).join(","),
    ["Gross Sales", r.grossSales, "Taxable Sales", r.taxable, "CGST", r.cgst, "SGST", r.sgst, "Total GST", r.totalGst, "Total Expenses", r.totalExpenses, "Net Profit", r.netProfit].map(csvCell).join(","),
    "",
    ["Date", "Invoice", "Type", "Payment", "Taxable", "CGST", "SGST", "Total"].join(","),
    ...r.rows.map(row => [row.date, row.invoice, row.type, row.payment, row.taxable, row.cgst, row.sgst, row.total].map(csvCell).join(","))
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `DineFlow-GST-Report-${r.monthKey}.csv`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 300);
  toast("CA GST sheet downloaded!", "success");
}

function printMonthlyGstReport() {
  const inp = document.getElementById("rmsGstMonthInput");
  const r = computeMonthlyGstReport(inp?.value || getDefaultMonthKey());
  const win = window.open("", "_blank", "width=760,height=700");
  if (!win) {
    window.print();
    return;
  }
  const rowsHtml = r.rows.map(x => `<tr><td>${esc(x.date)}</td><td>${esc(x.invoice)}</td><td>${esc(x.payment)}</td><td align="right">₹${x.taxable}</td><td align="right">₹${x.cgst}</td><td align="right">₹${x.sgst}</td><td align="right"><strong>₹${x.total}</strong></td></tr>`).join("");
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>GST Report ${esc(r.monthKey)}</title>
  <style>body{font-family:system-ui,sans-serif;padding:24px;color:#111}table{width:100%;border-collapse:collapse;margin-top:14px}th,td{border:1px solid #ddd;padding:6px 8px;font-size:12px}.sum{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:14px 0}.box{border:1px solid #ddd;padding:10px;border-radius:8px}</style>
  </head><body>
  <h2>${esc(state.restaurantName)} — Monthly GST &amp; Profit Report (${esc(r.monthKey)})</h2>
  <div class="sum">
    <div class="box">Gross Sales<br><strong>₹${r.grossSales}</strong></div>
    <div class="box">Taxable Sales<br><strong>₹${r.taxable}</strong></div>
    <div class="box">CGST + SGST<br><strong>₹${r.cgst} + ₹${r.sgst} = ₹${r.totalGst}</strong></div>
    <div class="box">Total Expenses<br><strong>₹${r.totalExpenses}</strong></div>
    <div class="box">Net Profit<br><strong>₹${r.netProfit}</strong></div>
    <div class="box">UPI / Cash / Card<br><strong>₹${r.paySplit.upi} / ₹${r.paySplit.cash} / ₹${r.paySplit.card}</strong></div>
  </div>
  <table><thead><tr><th>Date</th><th>Invoice</th><th>Payment</th><th align="right">Taxable</th><th align="right">CGST</th><th align="right">SGST</th><th align="right">Total</th></tr></thead><tbody>${rowsHtml || '<tr><td colspan="7">No bills in this month.</td></tr>'}</tbody></table>
  <script>setTimeout(function(){window.print();},200);<\/script></body></html>`);
  win.document.close();
}

function wireV64Controls() {
  applyOwnerSuiteMode(getOwnerSuiteMode());
  document.addEventListener("click", e => {
    if (e.target.id === "ownerSuiteModeBtn") {
      const next = getOwnerSuiteMode() === "full" ? "simple" : "full";
      applyOwnerSuiteMode(next);
      toast(next === "full" ? "Full Suite enabled." : "Simple Mode enabled.", "info");
      return;
    }
    if (e.target.id === "ownerSetupDismissBtn") {
      try { localStorage.setItem(`${SETUP_DISMISS_KEY}_${state.restaurantId}`, "1"); } catch (_) {}
      renderOwnerSetupCard();
      return;
    }
    if (e.target.closest("#ownerSetupQrStepBtn") && state.restaurantId) {
      try { localStorage.setItem(`dineflow_qr_printed_${state.restaurantId}`, "1"); } catch (_) {}
    }
    if (e.target.id === "rmsGstCsvBtn") {
      downloadMonthlyGstCsv();
      return;
    }
    if (e.target.id === "rmsGstPrintBtn") {
      printMonthlyGstReport();
    }
  });
  document.getElementById("rmsGstMonthInput")?.addEventListener("change", renderMonthlyGstReport);
}

// ==================== INITIALIZATION & BRIDGE ====================
export function initRmsApp() {
  try {
    const savedUi = JSON.parse(localStorage.getItem(UI_CFG_STORAGE_KEY) || "null");
    if (savedUi) applyUiConfig(savedUi);
  } catch (_) {}

  setLang(getLang());
  wireEvents();
  wireV64Controls();

  window.__dineflowRMS = {
    syncContext(ctx) {
      const restChanged = ctx.restaurantId !== state.restaurantId || ctx.isOwner !== state.isOwner;
      state.restaurantId = ctx.restaurantId || "";
      state.restaurantOwnerId = ctx.restaurantOwnerId || "";
      state.restaurantName = ctx.restaurantName || "DineFlow";
      state.isOwner = Boolean(ctx.isOwner);
      state.dishes = Array.isArray(ctx.dishes) ? ctx.dishes : [];
      state.orders = Array.isArray(ctx.orders) ? ctx.orders : [];
      state.reviews = Array.isArray(ctx.reviews) ? ctx.reviews : [];
      if (ctx.uiConfig) applyUiConfig(ctx.uiConfig);
      if (window.__dineflowStudio && typeof window.__dineflowStudio.syncRestaurant === "function") {
        window.__dineflowStudio.syncRestaurant(state.restaurantId, state.isOwner, ctx.uiConfig || null);
      }
      if (window.__dineflowAnim && typeof window.__dineflowAnim.syncRestaurant === "function") {
        window.__dineflowAnim.syncRestaurant(state.restaurantId, state.isOwner, ctx.uiConfig || null);
      }
      if (restChanged) attachSubscriptions();
      renderAllRmsViews();
    }
  };
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initRmsApp);
} else {
  initRmsApp();
}
