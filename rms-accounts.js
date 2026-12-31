// ================================================================
// DineFlow Three-Role Account Hub, Global Design Sync, Server-Side
// CAPTCHA, Verified Bill ID Rating & Multi-Device Session Manager
// ================================================================

import {
  auth,
  db,
  isPrimaryAdminUser,
  getCurrentUserIdToken,
  doc,
  setDoc,
  getDocs,
  collection,
  onSnapshot,
  serverTimestamp,
  signOutUser,
  switchGoogleAccount
} from "./firebase.js";

const SESSION_ID_KEY = "dineflow_device_session_id_v1";
const GLOBAL_DESIGN_CACHE_KEY = "dineflow_global_design_cache_v1";
const REMEMBERED_ACCOUNTS_KEY = "dineflow_remembered_accounts_v1";
const GLOBAL_LOGOUT_EPOCH = "2026-12-31T16:35:47.078Z";
const LAST_LOGOUT_EPOCH_KEY = "dineflow_logout_epoch_ack_v1";

const state = {
  sessionId: "",
  role: "customer",
  uniqueId: "",
  captcha: null,
  captchaVerified: false,
  mySessions: [],
  adminOverview: null,
  adminAccounts: [],
  adminRestaurants: [],
  adminRestSearch: "",
  adminRestVis: "",
  adminRestSort: "newest",
  adminActiveTab: "overview",
  adminRoleFilter: "",
  adminStatusFilter: "",
  adminSearch: "",
  globalDesign: { version: 1, config: null, mandatoryLocks: [], publishMode: "immediate", scheduledAt: "", updatedAt: "" },
  globalDesignHistory: [],
  lastSeenDesignVer: 0,
  heartbeatTimer: null,
  lastVerifiedUid: ""
};

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function toast(msg, type = "info") {
  if (typeof window.__dineflowToast === "function") window.__dineflowToast(msg, type);
}

function getOrCreateSessionId() {
  try {
    let sid = localStorage.getItem(SESSION_ID_KEY);
    if (!sid || sid.length < 10) {
      const rnd = Array.from(crypto.getRandomValues(new Uint8Array(8)))
        .map(b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
      sid = `SES_${rnd}`;
      localStorage.setItem(SESSION_ID_KEY, sid);
    }
    state.sessionId = sid;
    return sid;
  } catch (_) {
    state.sessionId = `SES_${Date.now().toString(36).toUpperCase()}`;
    return state.sessionId;
  }
}

function clearSessionId() {
  try { localStorage.removeItem(SESSION_ID_KEY); } catch (_) {}
  state.sessionId = "";
}

async function apiFetch(url, opts = {}) {
  const token = await getCurrentUserIdToken();
  const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function fmtDate(iso) {
  if (!iso) return "—";
  try { return new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }); }
  catch (_) { return String(iso); }
}

// ==================== GLOBAL DESIGN REAL-TIME SYNC ====================
function subscribeGlobalDesign() {
  try {
    const cached = JSON.parse(localStorage.getItem(GLOBAL_DESIGN_CACHE_KEY) || "null");
    if (cached) state.globalDesign = cached;
  } catch (_) {}

  onSnapshot(
    doc(db, "appSettings", "globalDesign"),
    snap => {
      if (!snap.exists()) return;
      const data = snap.data() || {};
      const isFuture = data.publishMode === "scheduled" && data.scheduledAt && new Date(data.scheduledAt).getTime() > Date.now();
      if (isFuture) return;

      const prevVer = state.lastSeenDesignVer;
      const newVer = Number(data.version) || 1;
      state.globalDesign = {
        version: newVer,
        config: data.config || null,
        mandatoryLocks: Array.isArray(data.mandatoryLocks) ? data.mandatoryLocks : [],
        publishMode: data.publishMode || "immediate",
        scheduledAt: data.scheduledAt || "",
        updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : ""
      };
      try { localStorage.setItem(GLOBAL_DESIGN_CACHE_KEY, JSON.stringify(state.globalDesign)); } catch (_) {}

      if (state.globalDesign.config && window.__dineflowStudio?.applyGlobalDesign) {
        window.__dineflowStudio.applyGlobalDesign(state.globalDesign.config, state.globalDesign.mandatoryLocks);
      }
      if (prevVer > 0 && newVer > prevVer) {
        toast(`Global Design updated to v${newVer}.0 by Super Admin!`, "info");
      }
      state.lastSeenDesignVer = newVer;
      renderAdminHub();
    },
    err => console.warn("Global design sync warning:", err?.code || err)
  );
}

async function publishGlobalDesign({ immediate = true, scheduledAt = "" } = {}) {
  if (!isPrimaryAdminUser(auth.currentUser)) {
    throw new Error("Super Admin access required.");
  }
  const currentCfg = (() => {
    try {
      if (window.__dineflowStudio?.getCurrentConfig) return window.__dineflowStudio.getCurrentConfig();
      return JSON.parse(localStorage.getItem("dineflow_studio_config_v2") || "null");
    } catch (_) { return null; }
  })();
  if (!currentCfg) throw new Error("Open Design Studio and configure a theme first.");

  const safeGradient = (currentCfg.bgGradient && typeof currentCfg.bgGradient === "object")
    ? {
        dir: String(currentCfg.bgGradient.dir || "135deg").slice(0, 24),
        c1: String(currentCfg.bgGradient.c1 || "#0B0D10").slice(0, 48),
        c2: String(currentCfg.bgGradient.c2 || "#4A3508").slice(0, 48),
        c3: String(currentCfg.bgGradient.c3 || "#0B0D10").slice(0, 48),
        stops: Math.min(3, Math.max(2, Number(currentCfg.bgGradient.stops) || 2))
      }
    : String(currentCfg.bgGradient || "").slice(0, 220);

  const compact = {
    themeId: String(currentCfg.themeId || "obsidian_dark").slice(0, 48),
    mode: ["dark", "light", "auto"].includes(currentCfg.mode) ? currentCfg.mode : "dark",
    tokens: currentCfg.tokens || {},
    statusColors: currentCfg.statusColors || {},
    bgMode: String(currentCfg.bgMode || "solid").slice(0, 24),
    bgSolid: String(currentCfg.bgSolid || "#0B0D10").slice(0, 48),
    bgGradient: safeGradient,
    bgPattern: String(currentCfg.bgPattern || "none").slice(0, 32),
    visualEffect: String(currentCfg.visualEffect || "none").slice(0, 32),
    fontFamily: String(currentCfg.fontFamily || "Plus Jakarta Sans").slice(0, 64),
    headingFont: String(currentCfg.headingFont || "Plus Jakarta Sans").slice(0, 64),
    fontSizePx: Math.min(22, Math.max(11, Number(currentCfg.fontSizePx) || 15)),
    cardStyle: String(currentCfg.cardStyle || "modern").slice(0, 32),
    buttonStyle: String(currentCfg.buttonStyle || "rounded").slice(0, 32),
    inputStyle: String(currentCfg.inputStyle || "standard").slice(0, 32),
    borderRadiusPx: Math.min(40, Math.max(0, Number(currentCfg.borderRadiusPx) || 14)),
    layoutPreset: String(currentCfg.layoutPreset || "modern").slice(0, 40),
    brandName: String(currentCfg.brandName || "DineFlow").slice(0, 40)
  };

  const nextVer = (Number(state.globalDesign.version) || 1) + 1;
  await setDoc(doc(db, "appSettings", "globalDesign"), {
    version: nextVer,
    config: compact,
    mandatoryLocks: state.globalDesign.mandatoryLocks || [],
    publishMode: immediate ? "immediate" : "scheduled",
    scheduledAt: immediate ? "" : String(scheduledAt || ""),
    updatedAt: serverTimestamp()
  });
  await setDoc(doc(db, "appSettings", "globalDesign", "history", `v${nextVer}_${Date.now()}`), {
    version: nextVer,
    config: compact,
    mandatoryLocks: state.globalDesign.mandatoryLocks || [],
    publishedBy: auth.currentUser.uid,
    createdAt: serverTimestamp()
  });
  await loadGlobalDesignHistory();
  toast(`Design v${nextVer}.0 published to ALL Owner & Customer apps!`, "success");
}

async function loadGlobalDesignHistory() {
  if (!isPrimaryAdminUser(auth.currentUser)) return;
  try {
    const snap = await getDocs(collection(db, "appSettings", "globalDesign", "history"));
    state.globalDesignHistory = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.version || 0) - (a.version || 0));
  } catch (_) {}
}

// ==================== MULTI-DEVICE SESSION TRACKING ====================
async function registerThisDeviceSession() {
  if (!auth.currentUser) return;
  const sid = getOrCreateSessionId();
  const { ok, status, data } = await apiFetch("/api/sessions/register", {
    method: "POST",
    body: JSON.stringify({ sessionId: sid, captchaPassed: state.captchaVerified })
  });
  if (!ok) {
    if (status === 401 && data.code === "SESSION_REVOKED") {
      clearSessionId();
      toast("You were logged out remotely from this device.", "error");
      try { await signOutUser(); } catch (_) {}
      return;
    }
    if (status === 403 && data.code === "ACCOUNT_SUSPENDED") {
      toast(data.error || "Account suspended by Super Admin.", "error");
      try { await signOutUser(); } catch (_) {}
      return;
    }
    return;
  }
  state.role = data.role || "customer";
  state.uniqueId = data.uniqueId || "";
  state.lastVerifiedUid = auth.currentUser.uid;
  updateAdminNavVisibility();
  await loadMySessions();
}

async function loadMySessions() {
  if (!auth.currentUser) { state.mySessions = []; renderMyDevicesPanels(); return; }
  const { ok, data } = await apiFetch("/api/sessions/mine");
  if (ok && Array.isArray(data.sessions)) {
    state.mySessions = data.sessions;
    renderMyDevicesPanels();
  }
}

function startHeartbeat() {
  if (state.heartbeatTimer) clearInterval(state.heartbeatTimer);
  state.heartbeatTimer = setInterval(() => {
    if (auth.currentUser && document.visibilityState === "visible") {
      registerThisDeviceSession();
    }
  }, 60000);
}

// ==================== CAPTCHA WIDGET ====================
async function loadNewCaptcha() {
  const res = await fetch("/api/captcha/challenge", { cache: "no-store" }).catch(() => null);
  if (!res || !res.ok) return;
  state.captcha = await res.json();
  state.captchaVerified = false;
  renderCaptchaWidget();
}

function renderCaptchaWidget() {
  const box = document.getElementById("accCaptchaMount");
  if (!box) return;
  if (!state.captcha) {
    box.innerHTML = `<button type="button" class="btn btn-sm btn-secondary" id="accCapRefreshBtn">Load Security CAPTCHA</button>`;
    return;
  }
  box.innerHTML = `
    <div class="acc-captcha-box">
      <div class="rms-summary-row" style="align-items:center;">
        <strong style="font-size:13px;">${esc(state.captcha.prompt)}</strong>
        <button type="button" class="btn btn-sm btn-ghost" id="accCapRefreshBtn" title="New CAPTCHA">↻</button>
      </div>
      <div class="rms-row-sub">${esc(state.captcha.accessibleHint || "Accessible security check")}</div>
      <div class="rms-actions">
        <input id="accCapAnswerInput" type="number" inputmode="numeric" placeholder="Answer" style="max-width:110px;">
        <button type="button" class="btn btn-sm btn-primary" id="accCapVerifyBtn">${state.captchaVerified ? "✓ Verified" : "Verify CAPTCHA"}</button>
      </div>
    </div>
  `;
}

// ==================== VERIFIED BILL ID RATING ====================
function renderBillVerifyCard() {
  const mount = document.getElementById("accBillVerifyMount");
  if (!mount) return;
  mount.innerHTML = `
    <div class="panel stack-form" style="margin-top:14px;">
      <h3>Verified Bill ID Rating</h3>
      <p class="studio-tip">Enter your invoice Bill ID (e.g. <code>INV-A1B2C3</code>) to verify your visit and rate your ordered dishes.</p>
      <div class="rms-actions">
        <input id="accBillIdInput" type="text" placeholder="Enter Bill ID (e.g. INV-XXXXXX)" style="flex:1 1 180px;">
        <button type="button" class="btn btn-sm btn-primary" id="accVerifyBillBtn">Verify Bill</button>
      </div>
      <div id="accBillVerifyResult"></div>
    </div>
  `;
}

// ==================== MY ACTIVE DEVICES PANELS ====================
function renderMyDevicesPanels() {
  const targets = document.querySelectorAll("[data-acc-my-devices]");
  targets.forEach(mount => {
    if (!auth.currentUser) {
      mount.innerHTML = `<div class="empty-state">Sign in with Google to view and manage your active devices.</div>`;
      return;
    }
    const active = state.mySessions.filter(s => s.status === "active");
    mount.innerHTML = `
      <div class="rms-summary-row" style="margin-bottom:8px;">
        <strong>My Active Devices (${active.length})</strong>
        ${active.length > 0 ? `<button type="button" class="btn btn-sm btn-ghost" data-acc-logout-all="1">Log out ALL devices</button>` : ""}
      </div>
      <div class="rms-list">
        ${active.map(s => {
          const isCur = s.id === state.sessionId;
          return `
            <div class="acc-device-card ${isCur ? "is-current" : ""}">
              <div class="rms-row-main">
                <strong>${esc(s.deviceType)} · ${esc(s.browser)} ${isCur ? `<span class="acc-status-badge is-active">This Device</span>` : ""}</strong>
                <div class="rms-row-sub">${esc(s.os)} · Login: ${fmtDate(s.createdAt)} · Active: ${fmtDate(s.lastActiveAt)}</div>
              </div>
              <button type="button" class="btn btn-sm btn-secondary" data-acc-logout-sid="${esc(s.id)}">${isCur ? "Sign out" : "Remote Log out"}</button>
            </div>
          `;
        }).join("") || `<div class="rms-row-sub">Registering this device…</div>`}
      </div>
    `;
  });
}

// ==================== REMEMBERED ACCOUNTS (NO PASSWORDS / NO TOKENS) ====================
function getRememberedAccounts() {
  try {
    const arr = JSON.parse(localStorage.getItem(REMEMBERED_ACCOUNTS_KEY) || "[]");
    return Array.isArray(arr) ? arr.filter(a => a && a.email && a.uid).slice(0, 6) : [];
  } catch (_) { return []; }
}

function rememberCurrentAccount() {
  const u = auth.currentUser;
  if (!u || !u.email) return;
  const activeRestName = String(document.getElementById("restaurantNameInput")?.value || document.getElementById("activeRestaurantLabel")?.textContent || "").trim();
  const list = getRememberedAccounts().filter(a => a.uid !== u.uid);
  list.unshift({
    uid: u.uid,
    email: u.email,
    displayName: u.displayName || u.email.split("@")[0],
    role: state.role || (isPrimaryAdminUser(u) ? "super_admin" : "customer"),
    restaurantName: state.role === "owner" ? activeRestName.slice(0, 60) : "",
    lastUsedAt: new Date().toISOString()
  });
  try { localStorage.setItem(REMEMBERED_ACCOUNTS_KEY, JSON.stringify(list.slice(0, 6))); } catch (_) {}
}

function clearRememberedAccounts() {
  try { localStorage.removeItem(REMEMBERED_ACCOUNTS_KEY); } catch (_) {}
}

function closeAccountSwitcher() {
  const modal = document.getElementById("accSwitcherModal");
  if (modal) { modal.hidden = true; modal.setAttribute("aria-hidden", "true"); }
}

function renderAccountSwitcher() {
  const mount = document.getElementById("accSwitcherContent");
  if (!mount) return;
  const u = auth.currentUser;
  const activeRestName = String(document.getElementById("restaurantNameInput")?.value || "").trim();
  const curRole = u ? (isPrimaryAdminUser(u) ? "super_admin" : state.role || "customer") : "guest";
  const curRoleLabel = curRole === "super_admin" ? "Super Admin" : curRole === "owner" ? "Restaurant Owner" : curRole === "customer" ? "Customer" : "Guest";
  const initials = u ? String(u.displayName || u.email || "U").trim().charAt(0).toUpperCase() : "?";
  const remembered = getRememberedAccounts().filter(a => !u || a.uid !== u.uid);

  mount.innerHTML = `
    <div class="rms-summary-row" style="margin-bottom:10px;align-items:center;">
      <strong style="font-size:16px;color:#FFB547;">Switch Account</strong>
      <button type="button" class="btn btn-sm btn-ghost" id="accSwitcherCloseBtn" aria-label="Close">✕</button>
    </div>
    ${u ? `
      <div class="acc-switcher-current">
        <div class="acc-switcher-avatar">${esc(initials)}</div>
        <div class="rms-row-main">
          <strong>${esc(u.displayName || u.email)}</strong>
          <div class="rms-row-sub">${esc(u.email || "")}</div>
          <div style="margin-top:4px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <span class="acc-role-badge is-${esc(curRole)}">${esc(curRoleLabel)}</span>
            ${curRole === "owner" && activeRestName ? `<span class="rms-row-sub" style="color:#FFB547;">${esc(activeRestName)}</span>` : ""}
          </div>
        </div>
      </div>
    ` : `<div class="empty-state" style="margin-bottom:12px;">You are browsing as a Guest. Sign in or pick an account below.</div>`}
    ${remembered.length ? `
      <div class="rms-row-sub" style="margin-bottom:6px;">Other Authorized Accounts on This Device</div>
      <div class="acc-switcher-list">
        ${remembered.map(a => `
          <button type="button" class="acc-switcher-item" data-acc-switch-email="${esc(a.email)}">
            <div style="min-width:0;">
              <strong style="display:block;font-size:13px;">${esc(a.displayName)}</strong>
              <span class="rms-row-sub">${esc(a.email)}${a.restaurantName ? ` · ${esc(a.restaurantName)}` : ""}</span>
            </div>
            <span class="acc-role-badge is-${esc(a.role || "customer")}">${esc(a.role === "super_admin" ? "Admin" : a.role)}</span>
          </button>
        `).join("")}
      </div>
    ` : ""}
    <div class="acc-switcher-actions">
      <button type="button" class="btn btn-sm btn-primary" id="accSwitcherAddBtn">+ Add Account</button>
      <button type="button" class="btn btn-sm btn-secondary" id="accSwitcherDevicesBtn">Manage Devices</button>
      ${u ? `<button type="button" class="btn btn-sm btn-secondary" id="accSwitcherLogoutBtn">Logout</button>` : ""}
      ${u ? `<button type="button" class="btn btn-sm btn-ghost" id="accSwitcherLogoutAllBtn" style="color:#FF5C5C;">Logout All</button>` : ""}
    </div>
    <p class="rms-row-sub" style="margin:10px 0 0;font-size:11px;">Switching uses verified Google OAuth sessions — no passwords or tokens are stored on this device.</p>
  `;
}

function openAccountSwitcher() {
  if (auth.currentUser) rememberCurrentAccount();
  renderAccountSwitcher();
  const modal = document.getElementById("accSwitcherModal");
  if (modal) { modal.hidden = false; modal.setAttribute("aria-hidden", "false"); }
}

// ==================== SUPER ADMIN ACCOUNT, RESTAURANT & DEVICE HUB ====================
async function loadAdminData() {
  if (!isPrimaryAdminUser(auth.currentUser)) return;
  const [ov, acc, rests] = await Promise.all([
    apiFetch("/api/admin/overview"),
    apiFetch(`/api/admin/accounts?role=${encodeURIComponent(state.adminRoleFilter)}&status=${encodeURIComponent(state.adminStatusFilter)}&q=${encodeURIComponent(state.adminSearch)}`),
    apiFetch(`/api/admin/restaurants?q=${encodeURIComponent(state.adminRestSearch)}&visibility=${encodeURIComponent(state.adminRestVis)}&sort=${encodeURIComponent(state.adminRestSort)}`)
  ]);
  if (ov.ok) state.adminOverview = ov.data;
  if (acc.ok) state.adminAccounts = acc.data.accounts || [];
  if (rests.ok) state.adminRestaurants = rests.data.restaurants || [];
  await loadGlobalDesignHistory();
  renderAdminHub();
}

function updateAdminNavVisibility() {
  const isSuper = isPrimaryAdminUser(auth.currentUser);
  document.querySelectorAll("[data-super-admin-only]").forEach(el => {
    el.hidden = !isSuper;
  });
}

function renderAdminHub() {
  const mount = document.getElementById("accAdminHubMount");
  if (!mount) return;
  if (!isPrimaryAdminUser(auth.currentUser)) {
    mount.innerHTML = `<div class="empty-state"><strong>Super Admin Only</strong>This dashboard is strictly restricted to the authorized Super Admin account.</div>`;
    return;
  }

  const ov = state.adminOverview;
  const c = ov?.counts || { restaurants: 0, publicRestaurants: 0, admins: 0, owners: 0, customers: 0, activeAccounts: 0, suspendedAccounts: 0, activeSessions: 0, revokedSessions: 0 };
  const locks = new Set(state.globalDesign.mandatoryLocks || []);

  let tabHtml = "";
  if (state.adminActiveTab === "overview") {
    tabHtml = `
      <div class="acc-privacy-pill">🛡 Strict Privacy Enforced — Super Admin manages Global Design, Registrations &amp; Devices only. Private bills, orders, menus, prices, inventory, expenses &amp; customer records are blocked by database rules.</div>
      <div class="acc-kpi-grid">
        <div class="acc-kpi-card"><span class="acc-kpi-label">Registered Restaurants</span><strong class="acc-kpi-val">${c.restaurants}</strong></div>
        <div class="acc-kpi-card"><span class="acc-kpi-label">Restaurant Owners</span><strong class="acc-kpi-val">${c.owners}</strong></div>
        <div class="acc-kpi-card"><span class="acc-kpi-label">Customers</span><strong class="acc-kpi-val">${c.customers}</strong></div>
        <div class="acc-kpi-card"><span class="acc-kpi-label">Active Sessions</span><strong class="acc-kpi-val">${c.activeSessions}</strong></div>
        <div class="acc-kpi-card"><span class="acc-kpi-label">Super Admins</span><strong class="acc-kpi-val">${c.admins}</strong></div>
        <div class="acc-kpi-card"><span class="acc-kpi-label">Active Accounts</span><strong class="acc-kpi-val">${c.activeAccounts}</strong></div>
        <div class="acc-kpi-card"><span class="acc-kpi-label">Suspended</span><strong class="acc-kpi-val" style="color:#FF5C5C;">${c.suspendedAccounts}</strong></div>
        <div class="acc-kpi-card"><span class="acc-kpi-label">Global Design</span><strong class="acc-kpi-val">v${state.globalDesign.version || 1}.0</strong></div>
      </div>
      <div class="panel">
        <h4>Recent Security &amp; Login Activity</h4>
        <div class="rms-list" style="margin-top:8px;">
          ${(ov?.recentEvents || []).slice(0, 15).map(ev => `
            <div class="rms-row-card">
              <div class="rms-row-main">
                <strong>${esc(ev.event)} <span class="acc-role-badge is-${esc(ev.role || "customer")}">${esc(ev.role || "user")}</span></strong>
                <div class="rms-row-sub">${esc(ev.email || ev.uid)} · ${esc(ev.details || "")} · ${fmtDate(ev.createdAt)}</div>
              </div>
            </div>
          `).join("") || `<div class="rms-row-sub">No activity recorded yet.</div>`}
        </div>
      </div>
    `;
  } else if (state.adminActiveTab === "restaurants") {
    tabHtml = `
      <div class="panel">
        <div class="acc-privacy-pill">Read-Only Registration Directory (${state.adminRestaurants.length} shown · ${c.publicRestaurants} public) — Zero access to bills, menus, prices, orders, inventory, or expenses.</div>
        <div class="field-row" style="margin-bottom:10px;">
          <input id="accAdminRestSearchInp" type="search" value="${esc(state.adminRestSearch)}" placeholder="Search restaurant name, ID, Owner ID or city...">
          <select id="accAdminRestVisSel">
            <option value="">All Visibility</option>
            <option value="public" ${state.adminRestVis === "public" ? "selected" : ""}>Public Listed</option>
            <option value="private" ${state.adminRestVis === "private" ? "selected" : ""}>Private / Unlisted</option>
          </select>
          <select id="accAdminRestSortSel">
            <option value="newest" ${state.adminRestSort === "newest" ? "selected" : ""}>Newest First</option>
            <option value="oldest" ${state.adminRestSort === "oldest" ? "selected" : ""}>Oldest First</option>
            <option value="name" ${state.adminRestSort === "name" ? "selected" : ""}>Name A–Z</option>
          </select>
        </div>
        <div class="rms-list">
          ${state.adminRestaurants.map(r => `
            <div class="acc-rest-card">
              <div class="acc-rest-lead">
                ${r.logo
                  ? `<img src="${esc(r.logo)}" alt="" class="acc-rest-logo" loading="lazy">`
                  : `<div class="acc-rest-logo">${esc(String(r.name || "R").charAt(0).toUpperCase())}</div>`}
                <div class="rms-row-main">
                  <strong>${esc(r.name)} <span class="acc-status-badge ${r.isPublic ? "is-active" : "is-suspended"}">${r.isPublic ? "Public" : "Private"}</span></strong>
                  <div class="rms-row-sub">ID: <code>${esc(r.id)}</code> · Owner: <code>${esc(r.ownerUniqueId)}</code> (${esc(r.ownerStatus)})</div>
                  <div class="rms-row-sub">Confidential (Admin Only): ${esc(r.ownerEmail || "—")} · ${esc(r.ownerPhone || "No phone saved")}</div>
                  <div class="rms-row-sub">${r.locationLabel ? `${esc(r.locationLabel)} · ` : ""}Registered: ${fmtDate(r.createdAt)}</div>
                </div>
              </div>
              <span class="rms-row-sub" style="font-size:11px;">Registration Info Only</span>
            </div>
          `).join("") || `<div class="empty-state">No registered restaurants match this filter.</div>`}
        </div>
      </div>
    `;
  } else if (state.adminActiveTab === "accounts") {
    tabHtml = `
      <div class="panel">
        <div class="acc-privacy-pill">Confidential Contact Data — Emails &amp; phone numbers are strictly hidden from customers and other owners. Visible ONLY to Super Admin.</div>
        <div class="field-row" style="margin-bottom:10px;">
          <input id="accAdminSearchInp" type="search" value="${esc(state.adminSearch)}" placeholder="Search ID, name or email...">
          <select id="accAdminRoleSel">
            <option value="">All Roles</option>
            <option value="super_admin" ${state.adminRoleFilter === "super_admin" ? "selected" : ""}>Super Admin</option>
            <option value="owner" ${state.adminRoleFilter === "owner" ? "selected" : ""}>Owners</option>
            <option value="customer" ${state.adminRoleFilter === "customer" ? "selected" : ""}>Customers</option>
          </select>
        </div>
        <div class="rms-list">
          ${state.adminAccounts.map(a => `
            <div class="acc-device-card">
              <div class="rms-row-main">
                <strong>${esc(a.displayName)} <span class="acc-role-badge is-${esc(a.role)}">${esc(a.role)}</span> <span class="acc-status-badge is-${esc(a.status || "active")}">${esc(a.status || "active")}</span></strong>
                <div class="rms-row-sub">${esc(a.uniqueId || "")} · Email: ${esc(a.email)} · Phone: ${esc(a.phone || "Not set")}</div>
                <div class="rms-row-sub">Last Login: ${fmtDate(a.lastLoginAt)}</div>
              </div>
              <div class="rms-actions">
                ${a.role !== "super_admin" ? (
                  (a.status || "active") === "active"
                    ? `<button type="button" class="btn btn-sm btn-ghost" data-admin-acc-status="${esc(a.uid)}:suspended">Suspend</button>`
                    : `<button type="button" class="btn btn-sm btn-primary" data-admin-acc-status="${esc(a.uid)}:active">Activate</button>`
                ) : ""}
                <button type="button" class="btn btn-sm btn-secondary" data-admin-revoke-user="${esc(a.uid)}">Logout All Devices</button>
              </div>
            </div>
          `).join("") || `<div class="empty-state">No accounts found.</div>`}
        </div>
      </div>
    `;
  } else if (state.adminActiveTab === "devices") {
    const activeDevs = ov?.activeDevices || [];
    const revokedDevs = ov?.revokedDevices || [];
    tabHtml = `
      <div class="panel">
        <h4>Currently Connected Devices (${activeDevs.length})</h4>
        <div class="rms-list" style="margin-top:8px;">
          ${activeDevs.map(s => `
            <div class="acc-device-card ${s.id === state.sessionId ? "is-current" : ""}">
              <div class="rms-row-main">
                <strong>${esc(s.displayName)} (${esc(s.deviceType)} · ${esc(s.browser)}) <span class="acc-role-badge is-${esc(s.role)}">${esc(s.role)}</span> ${s.id === state.sessionId ? `<span class="acc-status-badge is-active">This Device</span>` : ""}</strong>
                <div class="rms-row-sub">${esc(s.email)} · ${esc(s.os)} · Login: ${fmtDate(s.createdAt)} · Active: ${fmtDate(s.lastActiveAt)}</div>
              </div>
              <button type="button" class="btn btn-sm btn-ghost" data-admin-revoke-sid="${esc(s.id)}">Terminate Session</button>
            </div>
          `).join("") || `<div class="empty-state">No active sessions found.</div>`}
        </div>
      </div>
      <div class="panel" style="margin-top:14px;">
        <h4>Session Termination History (${revokedDevs.length})</h4>
        <div class="rms-list" style="margin-top:8px;">
          ${revokedDevs.map(s => `
            <div class="acc-device-card is-revoked">
              <div class="rms-row-main">
                <strong>${esc(s.displayName || s.email)} (${esc(s.deviceType)} · ${esc(s.browser)}) <span class="acc-status-badge is-revoked">Revoked</span></strong>
                <div class="rms-row-sub">${esc(s.email)} · ${esc(s.revokeReason || "Remote logout")} · Revoked: ${fmtDate(s.revokedAt || s.lastActiveAt)}</div>
              </div>
            </div>
          `).join("") || `<div class="rms-row-sub">No terminated sessions yet.</div>`}
        </div>
      </div>
    `;
  } else if (state.adminActiveTab === "global-design") {
    tabHtml = `
      <div class="panel stack-form">
        <h4>Global Design Broadcast — Current: v${state.globalDesign.version || 1}.0</h4>
        <p class="studio-tip">Admin-only control: publishes your Design Studio theme, colours, fonts, cards &amp; layout to ALL restaurant owners and customer apps automatically in real time.</p>
        <div class="rms-actions" style="margin-bottom:8px;">
          <button type="button" class="btn btn-sm btn-secondary" data-jump-view="customize">Open Full Design Studio →</button>
        </div>
        <div class="rms-perm-grid">
          ${["theme", "colors", "typography", "components", "layout", "animations", "navigation", "background"].map(k => `
            <label class="rms-perm-check"><input type="checkbox" data-gd-lock="${k}" ${locks.has(k) ? "checked" : ""}> Lock ${k.toUpperCase()}</label>
          `).join("")}
        </div>
        <div class="rms-actions" style="margin-top:10px;">
          <button type="button" class="btn btn-sm btn-primary" id="gdPublishNowBtn">Publish Global Design Now (v${(state.globalDesign.version || 1) + 1}.0)</button>
          <input id="gdScheduleInput" type="datetime-local" style="max-width:210px;">
          <button type="button" class="btn btn-sm btn-secondary" id="gdScheduleBtn">Schedule</button>
        </div>
        <h4 style="margin-top:14px;">Version History &amp; Rollback</h4>
        <div class="rms-list">
          ${state.globalDesignHistory.slice(0, 10).map(h => `
            <div class="rms-row-card">
              <div class="rms-row-main"><strong>Global Design v${h.version}.0</strong><div class="rms-row-sub">Theme: ${esc(h.config?.themeId || "obsidian_dark")}</div></div>
              <button type="button" class="btn btn-sm btn-secondary" data-gd-rollback="${esc(h.id)}">Rollback</button>
            </div>
          `).join("") || `<div class="rms-row-sub">Publish once to save version history.</div>`}
        </div>
      </div>
    `;
  }

  mount.innerHTML = `
    <div class="acc-sync-banner">
      <span><strong>Signed in as Super Admin:</strong> ${esc(auth.currentUser?.email || "")}</span>
      <button type="button" class="btn btn-sm btn-secondary" id="accAdminRefreshBtn">↻ Refresh Live Data</button>
    </div>
    <div class="studio-tabs">
      ${[["overview", "Overview"], ["restaurants", "Restaurants"], ["accounts", "Accounts"], ["devices", "Active Devices"], ["global-design", "Global Design Sync"]].map(([tid, lbl]) =>
        `<button type="button" class="studio-tab ${state.adminActiveTab === tid ? "is-active" : ""}" data-admin-tab="${tid}">${lbl}</button>`
      ).join("")}
    </div>
    ${tabHtml}
  `;
}

function wireEvents() {
  document.addEventListener("click", async e => {
    if (e.target.closest("#drawerSwitchAccountBtn")) { openAccountSwitcher(); return; }
    if (e.target.id === "accSwitcherCloseBtn" || e.target.id === "accSwitcherModal") { closeAccountSwitcher(); return; }
    if (e.target.id === "accSwitcherAddBtn") {
      try {
        clearSessionId();
        await switchGoogleAccount("");
        closeAccountSwitcher();
        toast("Switched account securely.", "success");
      } catch (err) {
        if (err?.code !== "auth/popup-closed-by-user") toast(err?.message || "Account switch cancelled.", "error");
      }
      return;
    }
    const switchBtn = e.target.closest("[data-acc-switch-email]");
    if (switchBtn) {
      try {
        clearSessionId();
        await switchGoogleAccount(switchBtn.dataset.accSwitchEmail);
        closeAccountSwitcher();
        toast(`Switched to ${switchBtn.dataset.accSwitchEmail}`, "success");
      } catch (err) {
        if (err?.code !== "auth/popup-closed-by-user") toast(err?.message || "Account switch cancelled.", "error");
      }
      return;
    }
    if (e.target.id === "accSwitcherDevicesBtn") {
      closeAccountSwitcher();
      const targetTab = isPrimaryAdminUser(auth.currentUser) ? "admin-hub" : "customer-auth";
      if (isPrimaryAdminUser(auth.currentUser)) state.adminActiveTab = "devices";
      if (typeof window.__dineflowNavigate === "function") window.__dineflowNavigate(targetTab);
      else document.querySelector(`[data-view="${targetTab}"]`)?.click();
      return;
    }
    if (e.target.id === "accSwitcherLogoutBtn") {
      closeAccountSwitcher();
      if (state.sessionId) {
        await apiFetch("/api/sessions/revoke", { method: "POST", body: JSON.stringify({ sessionId: state.sessionId }) }).catch(() => {});
      }
      clearSessionId();
      await signOutUser();
      toast("Signed out securely.", "info");
      return;
    }
    if (e.target.id === "accSwitcherLogoutAllBtn") {
      if (!confirm("Log out from ALL devices and clear remembered accounts on this device?")) return;
      closeAccountSwitcher();
      await apiFetch("/api/sessions/revoke-all", { method: "POST" }).catch(() => {});
      clearSessionId();
      clearRememberedAccounts();
      await signOutUser();
      toast("Logged out from all devices.", "info");
      return;
    }

    if (e.target.id === "accCapRefreshBtn") { await loadNewCaptcha(); return; }
    if (e.target.id === "accCapVerifyBtn") {
      const answer = document.getElementById("accCapAnswerInput")?.value || "";
      const { ok, data } = await apiFetch("/api/captcha/verify", {
        method: "POST",
        body: JSON.stringify({ challengeId: state.captcha?.challengeId, answer })
      });
      if (ok) {
        state.captchaVerified = true;
        renderCaptchaWidget();
        toast("CAPTCHA verified!", "success");
      } else {
        toast(data.error || "Incorrect CAPTCHA.", "error");
        await loadNewCaptcha();
      }
      return;
    }

    if (e.target.id === "accVerifyBillBtn") {
      const billId = document.getElementById("accBillIdInput")?.value || "";
      const outEl = document.getElementById("accBillVerifyResult");
      if (!auth.currentUser) { toast("Please sign in with Google to verify your Bill ID.", "info"); return; }
      const { ok, data } = await apiFetch("/api/bills/verify", { method: "POST", body: JSON.stringify({ billId }) });
      if (!outEl) return;
      if (!ok) {
        outEl.innerHTML = `<div class="rms-alert-banner" style="margin-top:8px;">${esc(data.error || "Could not verify Bill ID.")}</div>`;
        return;
      }
      outEl.innerHTML = `
        <div class="acc-bill-verified-card">
          <strong>✓ Verified ${esc(data.invoiceNumber)}</strong>
          <div class="rms-row-sub">${data.alreadyReviewed ? "You already reviewed this bill." : `Eligible to rate ${data.items.length} dish(es) within ${data.ratingWindowDays} days.`}</div>
          ${data.items.length ? `<ul style="margin:8px 0 0;padding-left:18px;font-size:13px;">${data.items.map(it => `<li>${esc(it.name)}</li>`).join("")}</ul>` : ""}
        </div>
      `;
      return;
    }

    const logoutSid = e.target.closest("[data-acc-logout-sid]");
    if (logoutSid) {
      const sid = logoutSid.dataset.accLogoutSid;
      const { ok } = await apiFetch("/api/sessions/revoke", { method: "POST", body: JSON.stringify({ sessionId: sid }) });
      if (ok) {
        if (sid === state.sessionId) {
          clearSessionId();
          await signOutUser();
          toast("Signed out from this device.", "info");
        } else {
          toast("Device logged out remotely!", "success");
          await loadMySessions();
        }
      }
      return;
    }
    if (e.target.closest("[data-acc-logout-all]")) {
      if (!confirm("Log out from ALL your active devices?")) return;
      const { ok, data } = await apiFetch("/api/sessions/revoke-all", { method: "POST" });
      if (ok) {
        clearSessionId();
        await signOutUser();
        toast(`Logged out ${data.revokedCount || 0} device(s).`, "info");
      }
      return;
    }

    const adminTab = e.target.closest("[data-admin-tab]");
    if (adminTab) { state.adminActiveTab = adminTab.dataset.adminTab; renderAdminHub(); return; }

    if (e.target.id === "accAdminRefreshBtn") { await loadAdminData(); toast("Refreshed live admin data.", "success"); return; }

    const accStat = e.target.closest("[data-admin-acc-status]");
    if (accStat) {
      const [uid, nextSt] = accStat.dataset.adminAccStatus.split(":");
      const { ok, data } = await apiFetch("/api/admin/accounts/status", { method: "POST", body: JSON.stringify({ targetUid: uid, status: nextSt }) });
      if (ok) { toast(`Account set to ${nextSt}. Revoked ${data.revokedCount || 0} device(s).`, "success"); await loadAdminData(); }
      else toast(data.error || "Failed.", "error");
      return;
    }

    const revUser = e.target.closest("[data-admin-revoke-user]");
    if (revUser) {
      const { ok, data } = await apiFetch("/api/admin/sessions/revoke", { method: "POST", body: JSON.stringify({ targetUid: revUser.dataset.adminRevokeUser, all: true }) });
      if (ok) { toast(`Terminated ${data.revokedCount || 0} session(s)!`, "success"); await loadAdminData(); }
      return;
    }

    const revSid = e.target.closest("[data-admin-revoke-sid]");
    if (revSid) {
      const { ok } = await apiFetch("/api/admin/sessions/revoke", { method: "POST", body: JSON.stringify({ sessionId: revSid.dataset.adminRevokeSid }) });
      if (ok) { toast("Device session terminated remotely!", "success"); await loadAdminData(); }
      return;
    }

    if (e.target.id === "gdPublishNowBtn" || e.target.id === "studioPublishGlobalBtn") {
      try { await publishGlobalDesign({ immediate: true }); renderAdminHub(); } catch (err) { toast(err.message, "error"); }
      return;
    }
    if (e.target.id === "accSavePhoneBtn") {
      const phone = document.getElementById("accOwnerPhoneInput")?.value || "";
      const { ok, data } = await apiFetch("/api/accounts/contact", {
        method: "POST",
        body: JSON.stringify({ phone })
      });
      if (ok) toast("Confidential phone number saved (visible to Super Admin only).", "success");
      else toast(data.error || "Could not save phone number.", "error");
      return;
    }
    if (e.target.id === "gdScheduleBtn") {
      const sched = document.getElementById("gdScheduleInput")?.value || "";
      if (!sched) { toast("Pick a date/time first.", "error"); return; }
      try { await publishGlobalDesign({ immediate: false, scheduledAt: sched }); renderAdminHub(); } catch (err) { toast(err.message, "error"); }
      return;
    }
    const rb = e.target.closest("[data-gd-rollback]");
    if (rb) {
      const item = state.globalDesignHistory.find(h => h.id === rb.dataset.gdRollback);
      if (item?.config) {
        try {
          localStorage.setItem("dineflow_studio_config_v2", JSON.stringify(item.config));
          await publishGlobalDesign({ immediate: true });
          renderAdminHub();
        } catch (err) { toast(err.message, "error"); }
      }
    }
  });

  document.addEventListener("change", e => {
    if (e.target.id === "accAdminRoleSel") { state.adminRoleFilter = e.target.value; loadAdminData(); }
    if (e.target.id === "accAdminRestVisSel") { state.adminRestVis = e.target.value; loadAdminData(); }
    if (e.target.id === "accAdminRestSortSel") { state.adminRestSort = e.target.value; loadAdminData(); }
    if (e.target.dataset.gdLock) {
      const set = new Set(state.globalDesign.mandatoryLocks || []);
      if (e.target.checked) set.add(e.target.dataset.gdLock); else set.delete(e.target.dataset.gdLock);
      state.globalDesign.mandatoryLocks = Array.from(set);
    }
  });
  document.addEventListener("input", e => {
    if (e.target.id === "accAdminSearchInp") {
      state.adminSearch = e.target.value;
      clearTimeout(state._sTimer);
      state._sTimer = setTimeout(() => loadAdminData(), 300);
    }
    if (e.target.id === "accAdminRestSearchInp") {
      state.adminRestSearch = e.target.value;
      clearTimeout(state._rTimer);
      state._rTimer = setTimeout(() => loadAdminData(), 300);
    }
  });
}

function renderOwnerContactBox() {
  const mount = document.getElementById("accOwnerContactMount");
  if (!mount) return;
  if (!auth.currentUser) { mount.innerHTML = ""; return; }
  mount.innerHTML = `
    <div class="panel stack-form" style="margin-top:14px;">
      <h4>Confidential Contact (Admin Only)</h4>
      <p class="studio-tip" style="margin:0;">Your email (<strong>${esc(auth.currentUser.email || "")}</strong>) and phone number are strictly confidential — hidden from customers and other restaurant owners. Only Super Admin can view them.</p>
      <div class="rms-actions">
        <input id="accOwnerPhoneInput" type="tel" inputmode="tel" maxlength="24" placeholder="+91 98765 43210" style="flex:1 1 180px;">
        <button type="button" class="btn btn-sm btn-primary" id="accSavePhoneBtn">Save Private Phone</button>
      </div>
    </div>
  `;
}

async function enforceGlobalLogoutEpoch() {
  try {
    const acked = localStorage.getItem(LAST_LOGOUT_EPOCH_KEY) || "";
    if (acked === GLOBAL_LOGOUT_EPOCH) return false;
    clearSessionId();
    clearRememberedAccounts();
    localStorage.setItem(LAST_LOGOUT_EPOCH_KEY, GLOBAL_LOGOUT_EPOCH);
    if (auth.currentUser) {
      await signOutUser().catch(() => {});
      toast("All devices were logged out by Super Admin. Please sign in again.", "info");
      return true;
    }
  } catch (_) {}
  return false;
}

const PREFILL_OWNER_KEY = "dineflow_owner_prefill_v1";
const welcomeUi = { tab: "signin", role: "owner", adminPortal: false };

function updateWelcomeAuthUi() {
  const tabs = document.querySelectorAll("[data-df-auth-tab]");
  const roles = document.querySelectorAll("[data-df-auth-role]");
  const sub = document.getElementById("dfAuthSubtitle");
  const signupBox = document.getElementById("dfOwnerSignupFields");
  const adminNotice = document.getElementById("dfAdminPortalNotice");
  const googleBtn = document.getElementById("ownerGoogleSignInBtn");
  const custQrBtn = document.getElementById("dfCustomerQrBtn");
  const primaryLabel = document.getElementById("dfPrimaryAuthBtnLabel");
  const note = document.getElementById("dfAuthNote");
  const adminBtn = document.getElementById("dfOpenAdminPortalBtn");

  tabs.forEach(t => t.classList.toggle("is-active", !welcomeUi.adminPortal && t.dataset.dfAuthTab === welcomeUi.tab));
  roles.forEach(r => r.classList.toggle("is-active", !welcomeUi.adminPortal && r.dataset.dfAuthRole === welcomeUi.role));

  if (adminNotice) adminNotice.style.display = welcomeUi.adminPortal ? "inline-flex" : "none";
  if (adminBtn) adminBtn.textContent = welcomeUi.adminPortal ? "← Back to Owner / Customer Login" : "🔒 Private Admin Portal";

  if (welcomeUi.adminPortal) {
    if (sub) sub.textContent = "Sign in with your authorized Super Admin account.";
    if (signupBox) signupBox.hidden = true;
    if (googleBtn) googleBtn.hidden = false;
    if (custQrBtn) custQrBtn.hidden = true;
    if (primaryLabel) primaryLabel.textContent = "Verify Super Admin Account";
    if (note) note.textContent = "No public Admin registration. Unauthorized accounts are automatically denied.";
    return;
  }

  if (welcomeUi.role === "customer") {
    if (sub) sub.textContent = "Order food & rate dishes using the QR code provided by your restaurant.";
    if (signupBox) signupBox.hidden = true;
    if (googleBtn) googleBtn.hidden = true;
    if (custQrBtn) custQrBtn.hidden = false;
    if (note) note.textContent = "Other owners' restaurants are kept private — scan your table or bill QR to start.";
    return;
  }

  // Restaurant Owner mode
  if (googleBtn) googleBtn.hidden = false;
  if (custQrBtn) custQrBtn.hidden = true;
  if (welcomeUi.tab === "signup") {
    if (sub) sub.textContent = "Create your private restaurant owner account.";
    if (signupBox) signupBox.hidden = false;
    if (primaryLabel) primaryLabel.textContent = "Create Owner Account with Google";
    if (note) note.textContent = "Your details are staged securely & saved privately after Google verification. Email & phone stay confidential (Admin only).";
  } else {
    if (sub) sub.textContent = "Welcome back, sign in to manage your restaurant.";
    if (signupBox) signupBox.hidden = true;
    if (primaryLabel) primaryLabel.textContent = "Sign in with Google";
    if (note) note.textContent = "Secured by Google Firebase Auth & server-side CAPTCHA. Owner email & phone stay strictly confidential (Admin only).";
  }
}

function captureOwnerSignupPrefill() {
  if (welcomeUi.role !== "owner" || welcomeUi.tab !== "signup") return;
  const fullName = String(document.getElementById("dfPreFullName")?.value || "").trim().slice(0, 60);
  const restName = String(document.getElementById("dfPreRestName")?.value || "").trim().slice(0, 80);
  const phone = String(document.getElementById("dfPrePhone")?.value || "").trim().slice(0, 24);
  if (fullName || restName || phone) {
    try { localStorage.setItem(PREFILL_OWNER_KEY, JSON.stringify({ fullName, restName, phone })); } catch (_) {}
  }
}

async function applyOwnerSignupPrefillAfterLogin() {
  let staged = null;
  try { staged = JSON.parse(localStorage.getItem(PREFILL_OWNER_KEY) || "null"); } catch (_) {}
  if (!staged) return;
  if (staged.restName) {
    const reqNameEl = document.getElementById("ownerReqRestName");
    if (reqNameEl && !reqNameEl.value) reqNameEl.value = staged.restName;
  }
  if (staged.fullName) {
    const reqNoteEl = document.getElementById("ownerReqNote");
    if (reqNoteEl && !reqNoteEl.value) reqNoteEl.value = `Owner: ${staged.fullName}`;
  }
  if (staged.phone && auth.currentUser) {
    const phoneEl = document.getElementById("accOwnerPhoneInput");
    if (phoneEl) phoneEl.value = staged.phone;
    await apiFetch("/api/accounts/contact", { method: "POST", body: JSON.stringify({ phone: staged.phone }) }).catch(() => {});
  }
  try { localStorage.removeItem(PREFILL_OWNER_KEY); } catch (_) {}
}

function wireWelcomeAuthControls() {
  document.addEventListener("click", e => {
    const tabBtn = e.target.closest("[data-df-auth-tab]");
    if (tabBtn) {
      welcomeUi.adminPortal = false;
      welcomeUi.tab = tabBtn.dataset.dfAuthTab;
      updateWelcomeAuthUi();
      return;
    }
    const roleBtn = e.target.closest("[data-df-auth-role]");
    if (roleBtn) {
      welcomeUi.adminPortal = false;
      welcomeUi.role = roleBtn.dataset.dfAuthRole;
      updateWelcomeAuthUi();
      return;
    }
    if (e.target.id === "dfOpenAdminPortalBtn") {
      welcomeUi.adminPortal = !welcomeUi.adminPortal;
      updateWelcomeAuthUi();
      return;
    }
    if (e.target.closest("#ownerGoogleSignInBtn")) {
      captureOwnerSignupPrefill();
    }
  });
  updateWelcomeAuthUi();
}

export function initAccountsModule() {
  enforceGlobalLogoutEpoch();
  subscribeGlobalDesign();
  renderBillVerifyCard();
  loadNewCaptcha();
  wireEvents();
  wireWelcomeAuthControls();
  startHeartbeat();

  auth.onAuthStateChanged(async user => {
    if (await enforceGlobalLogoutEpoch()) return;
    updateAdminNavVisibility();
    renderOwnerContactBox();
    if (user) {
      await registerThisDeviceSession();
      await applyOwnerSignupPrefillAfterLogin();
      rememberCurrentAccount();
      if (isPrimaryAdminUser(user)) await loadAdminData();
    } else {
      state.mySessions = [];
      state.lastVerifiedUid = "";
      renderMyDevicesPanels();
      renderAdminHub();
    }
  });

  window.__dineflowAccounts = {
    openAdminHub: () => { loadAdminData(); },
    openAccountSwitcher: () => { openAccountSwitcher(); },
    publishGlobalDesignNow: () => publishGlobalDesign({ immediate: true })
  };
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAccountsModule);
} else {
  initAccountsModule();
}
