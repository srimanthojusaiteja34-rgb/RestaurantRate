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
  me: null,
  adminTeam: { primaryEmail: "", extraEmails: [], canManage: false },
  adminTeamEditEmail: "",
  selectedLoginMode: "customer",
  globalDesign: { version: 1, config: null, mandatoryLocks: [], publishMode: "immediate", scheduledAt: "", updatedAt: "" },
  globalDesignHistory: [],
  lastSeenDesignVer: 0,
  heartbeatTimer: null,
  lastVerifiedUid: ""
};

function isAdminAccount() {
  return Boolean(state.me?.isAdmin || isPrimaryAdminUser(auth.currentUser));
}

function canManageAdminTeam() {
  return Boolean(state.me?.canManageAdmins || isPrimaryAdminUser(auth.currentUser));
}

function isPrimaryAdminOnly() {
  return Boolean(isPrimaryAdminUser(auth.currentUser));
}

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
    brandName: String(currentCfg.brandName || "DineFlow").slice(0, 40),
    logoId: String(currentCfg.logoId || "cloche_gold").slice(0, 48),
    customLogoUrl: (currentCfg.logoId === "custom" && typeof currentCfg.customLogoUrl === "string" && currentCfg.customLogoUrl.length <= 90000)
      ? currentCfg.customLogoUrl
      : ""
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
      if (typeof window.__dineflowForceSignOut === "function") {
        window.__dineflowForceSignOut(
          "Session Ended",
          "You were logged out remotely from all devices by Admin. Please sign in again."
        );
      } else {
        toast("You were logged out remotely from this device.", "error");
        try { await signOutUser(); } catch (_) {}
      }
      return;
    }
    if (status === 403 && (data.code === "ACCOUNT_SUSPENDED" || data.code === "ACCOUNT_REVOKED")) {
      const isRev = data.code === "ACCOUNT_REVOKED";
      clearSessionId();
      if (typeof window.__dineflowForceSignOut === "function") {
        window.__dineflowForceSignOut(
          isRev ? "Access Revoked" : "Access Suspended",
          data.error || (isRev
            ? "Your access has been revoked by Admin. Please contact the platform Admin to restore access."
            : "Your access has been suspended by Admin. Your restaurant and menu remain saved safely until Admin reactivates your account.")
        );
      } else {
        toast(data.error || "Account suspended by Super Admin.", "error");
        try { await signOutUser(); } catch (_) {}
      }
      return;
    }
    return;
  }
  state.role = data.role || "customer";
  state.uniqueId = data.uniqueId || "";
  state.lastVerifiedUid = auth.currentUser.uid;
  await loadMyAccountRole();
  updateAdminNavVisibility();
  await loadMySessions();
}

async function loadMyAccountRole() {
  if (!auth.currentUser) { state.me = null; return; }
  const { ok, data } = await apiFetch("/api/accounts/me");
  if (ok && data?.ok) {
    state.me = data;
    if (typeof window.__dineflowApplyModeUi === "function") window.__dineflowApplyModeUi();
    syncDrawerModeSwitcher();
  }
}

async function loadAdminTeam() {
  if (!isAdminAccount()) return;
  const { ok, data } = await apiFetch("/api/admin/team");
  if (ok && data?.ok) {
    state.adminTeam = {
      primaryEmail: data.primaryEmail || "",
      extraEmails: Array.isArray(data.extraEmails) ? data.extraEmails : [],
      canManage: Boolean(data.canManage)
    };
  }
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
  const checkNow = () => {
    if (auth.currentUser && document.visibilityState === "visible") {
      registerThisDeviceSession();
    }
  };
  state.heartbeatTimer = setInterval(checkNow, 15000);
  if (!state._visibilityBound) {
    state._visibilityBound = true;
    document.addEventListener("visibilitychange", checkNow);
    window.addEventListener("focus", checkNow);
  }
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
        ${active.length > 0 ? `<button type="button" class="btn btn-sm btn-ghost" data-acc-logout-all="1">Sign out ALL devices</button>` : ""}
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
              <button type="button" class="btn btn-sm btn-secondary" data-acc-logout-sid="${esc(s.id)}">${isCur ? "Sign Out" : "Remote Sign Out"}</button>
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
    role: state.role || (isAdminAccount() ? "super_admin" : "customer"),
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
  const curRole = u ? (isAdminAccount() ? "super_admin" : state.role || "customer") : "guest";
  const curRoleLabel = curRole === "super_admin" ? "Admin" : curRole === "owner" ? "Restaurant Owner" : curRole === "customer" ? "Customer" : "Guest";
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
      ${u ? `<button type="button" class="btn btn-sm btn-secondary" id="accSwitcherLogoutBtn">Sign Out</button>` : ""}
      ${u ? `<button type="button" class="btn btn-sm btn-ghost" id="accSwitcherLogoutAllBtn" style="color:#FF5C5C;">Sign Out All</button>` : ""}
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

// ==================== 3-MODE WELCOME CARDS & DRAWER SWITCHER ====================
function syncModeCards() {
  const cards = document.querySelectorAll("#dfModeCards [data-select-mode]");
  const custPanel = document.getElementById("dfCustomerModePanel");
  const authOut = document.getElementById("ownerAuthSignedOut");
  const subtitle = document.getElementById("dfModeAuthSubtitle");
  const note = document.getElementById("dfModeAuthNote");
  const mode = state.selectedLoginMode || "customer";

  cards.forEach(btn => {
    const active = btn.dataset.selectMode === mode;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });

  if (auth.currentUser) {
    if (custPanel) custPanel.hidden = true;
    if (authOut) authOut.hidden = true;
    return;
  }

  if (mode === "customer") {
    if (custPanel) custPanel.hidden = false;
    if (authOut) authOut.hidden = true;
  } else {
    if (custPanel) custPanel.hidden = true;
    if (authOut) authOut.hidden = false;
    if (subtitle) {
      subtitle.textContent = mode === "admin"
        ? "Authorized Admin emails only — sign in with Google."
        : "Sign in with your approved restaurant owner account.";
    }
    if (note) {
      note.textContent = mode === "admin"
        ? "Only Primary Admin and added Admin emails can open Admin Mode."
        : "Each restaurant account stays private and secure.";
    }
  }
}

function selectLoginMode(mode) {
  if (!["admin", "owner", "customer"].includes(mode)) mode = "customer";
  state.selectedLoginMode = mode;
  syncModeCards();
}

function syncDrawerModeSwitcher() {
  const box = document.getElementById("drawerModeSwitcher");
  if (!box) return;
  const curAppMode = window.__dineflowGetMode ? window.__dineflowGetMode() : (document.body.dataset.appMode || "auth-gate");
  const isAdm = isAdminAccount();
  const isOwn = Boolean(window.__dineflowCanOwner?.());
  const signedIn = Boolean(auth.currentUser);

  const adminPill = box.querySelector('[data-switch-mode="admin"]');
  const ownerPill = box.querySelector('[data-switch-mode="owner"]');
  const custPill = box.querySelector('[data-switch-mode="customer"]');

  if (signedIn) {
    if (adminPill) adminPill.hidden = !isAdm;
    if (ownerPill) ownerPill.hidden = !(isOwn || isAdm);
    if (custPill) custPill.hidden = false;
  } else {
    if (adminPill) adminPill.hidden = false;
    if (ownerPill) ownerPill.hidden = false;
    if (custPill) custPill.hidden = false;
  }

  const activePill = !signedIn
    ? (state.selectedLoginMode || "customer")
    : curAppMode === "admin" ? "admin"
    : curAppMode === "owner" ? "owner"
    : "customer";

  [adminPill, ownerPill, custPill].forEach(p => {
    if (!p) return;
    p.classList.toggle("is-active", p.dataset.switchMode === activePill);
  });
}

// ==================== SUPER ADMIN ACCOUNT, RESTAURANT & DEVICE HUB ====================
async function loadAdminData() {
  if (!isAdminAccount()) return;
  const [ov, acc, rests] = await Promise.all([
    apiFetch("/api/admin/overview"),
    apiFetch(`/api/admin/accounts?role=${encodeURIComponent(state.adminRoleFilter)}&status=${encodeURIComponent(state.adminStatusFilter)}&q=${encodeURIComponent(state.adminSearch)}`),
    apiFetch(`/api/admin/restaurants?q=${encodeURIComponent(state.adminRestSearch)}&visibility=${encodeURIComponent(state.adminRestVis)}&sort=${encodeURIComponent(state.adminRestSort)}`)
  ]);
  if (ov.ok) state.adminOverview = ov.data;
  if (acc.ok) state.adminAccounts = acc.data.accounts || [];
  if (rests.ok) state.adminRestaurants = rests.data.restaurants || [];
  await loadAdminTeam();
  if (isPrimaryAdminOnly()) await loadGlobalDesignHistory();
  renderAdminHub();
}

function updateAdminNavVisibility() {
  const isSuper = isAdminAccount();
  document.querySelectorAll("[data-super-admin-only]").forEach(el => {
    el.hidden = !isSuper;
  });
  syncDrawerModeSwitcher();
}

function renderAdminHub() {
  const mount = document.getElementById("accAdminHubMount");
  if (!mount) return;
  if (!isAdminAccount()) {
    mount.innerHTML = `<div class="empty-state"><strong>Admin Only</strong>This dashboard is strictly restricted to authorized Admin accounts.</div>`;
    return;
  }

  const ov = state.adminOverview;
  const c = ov?.counts || { restaurants: 0, publicRestaurants: 0, admins: 0, owners: 0, customers: 0, activeAccounts: 0, suspendedAccounts: 0, activeSessions: 0, revokedSessions: 0 };
  const locks = new Set(state.globalDesign.mandatoryLocks || []);
  const team = state.adminTeam || { primaryEmail: "", extraEmails: [], canManage: false };
  const canEditTeam = canManageAdminTeam();

  let tabHtml = "";
  if (state.adminActiveTab === "overview") {
    tabHtml = `
      <div class="admin-health-card" id="accAdminHealthCard">
        <div class="admin-health-top">
          <div>
            <strong style="font-size:15px;">Platform Health Summary</strong>
            <div class="rms-row-sub">${c.restaurants} restaurants · ${c.activeSessions} active devices · ${c.owners} owners · Design v${state.globalDesign.version || 1}.0</div>
          </div>
          <span class="acc-status-badge is-active">${c.suspendedAccounts > 0 ? `${c.suspendedAccounts} Suspended` : "All Healthy"}</span>
        </div>
        <div class="admin-health-actions">
          <button type="button" class="btn btn-sm btn-primary" data-admin-tab="restaurants">Restaurants (${c.restaurants})</button>
          <button type="button" class="btn btn-sm btn-secondary" data-admin-tab="accounts">Accounts (${c.activeAccounts})</button>
          <button type="button" class="btn btn-sm btn-secondary" data-admin-tab="admins">Admin Team (${1 + (team.extraEmails?.length || 0)})</button>
          <button type="button" class="btn btn-sm btn-secondary" data-admin-tab="devices">Active Devices (${c.activeSessions})</button>
          <button type="button" class="btn btn-sm btn-secondary" data-jump-view="customize">Design Studio</button>
        </div>
      </div>
      <div class="acc-privacy-pill">🛡 Strict Privacy Enforced — Admin manages Global Design, Registrations, Admin Team &amp; Devices only. Private bills, orders, menus, prices, inventory, expenses &amp; customer records are blocked by database rules.</div>
      <div class="acc-kpi-grid">
        <div class="acc-kpi-card"><span class="acc-kpi-label">Registered Restaurants</span><strong class="acc-kpi-val">${c.restaurants}</strong></div>
        <div class="acc-kpi-card"><span class="acc-kpi-label">Restaurant Owners</span><strong class="acc-kpi-val">${c.owners}</strong></div>
        <div class="acc-kpi-card"><span class="acc-kpi-label">Customers</span><strong class="acc-kpi-val">${c.customers}</strong></div>
        <div class="acc-kpi-card"><span class="acc-kpi-label">Active Sessions</span><strong class="acc-kpi-val">${c.activeSessions}</strong></div>
        <div class="acc-kpi-card"><span class="acc-kpi-label">Admins</span><strong class="acc-kpi-val">${Math.max(c.admins, 1 + (team.extraEmails?.length || 0))}</strong></div>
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
  } else if (state.adminActiveTab === "admins") {
    tabHtml = `
      <div class="panel stack-form" id="accAdminTeamPanel">
        <h4>Admin Team Access</h4>
        <p class="studio-tip">${canEditTeam
          ? "Primary Admin can add, edit, or remove extra Admin emails (up to 10). Only verified Google accounts on this list can open Admin Mode."
          : "Read-only Admin directory. Only the Primary Admin can add, edit, or remove Admin emails."}</p>
        ${canEditTeam ? `
          <div class="acc-admin-team-form">
            <input type="email" id="accAdminTeamAddInput" maxlength="120" placeholder="Enter Admin email (e.g. manager@gmail.com)">
            <button type="button" class="btn btn-sm btn-primary" id="accAdminTeamAddBtn">Add Admin Email</button>
          </div>
        ` : ""}
        <div class="rms-list">
          <div class="acc-admin-team-row is-primary">
            <div class="rms-row-main">
              <strong>${esc(team.primaryEmail || "srimanthojusaiteja34@gmail.com")}</strong>
              <div class="rms-row-sub">Primary Admin · Locked (cannot be edited or removed)</div>
            </div>
            <span class="acc-role-badge is-super_admin">Primary</span>
          </div>
          ${(team.extraEmails || []).map(em => `
            <div class="acc-admin-team-row">
              <div class="rms-row-main">
                <strong>${esc(em)}</strong>
                <div class="rms-row-sub">Authorized Admin email</div>
              </div>
              ${canEditTeam ? `
                <div class="rms-actions">
                  <button type="button" class="btn btn-sm btn-secondary" data-admin-team-edit="${esc(em)}">Edit</button>
                  <button type="button" class="btn btn-sm btn-ghost" style="color:#FF5C5C;" data-admin-team-remove="${esc(em)}">Remove</button>
                </div>
                ${state.adminTeamEditEmail === em ? `
                  <div class="acc-admin-edit-inline">
                    <input type="email" id="accAdminTeamEditInput" maxlength="120" value="${esc(em)}" placeholder="Updated Admin email">
                    <button type="button" class="btn btn-sm btn-primary" id="accAdminTeamSaveEditBtn">Save</button>
                    <button type="button" class="btn btn-sm btn-ghost" id="accAdminTeamCancelEditBtn">Cancel</button>
                  </div>
                ` : ""}
              ` : `<span class="acc-status-badge is-active">Active</span>`}
            </div>
          `).join("") || `<div class="rms-row-sub" style="padding:6px 2px;">No extra Admin emails added yet.</div>`}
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
              ${r.ownerId && r.ownerId !== "5xKyzjD1z5X5FXBpirKxnaYebNu1" ? `
                <div class="acc-rest-actions">
                  ${r.ownerStatus === "active"
                    ? `
                      <button type="button" class="btn btn-sm btn-ghost" data-admin-acc-status="${esc(r.ownerId)}:suspended">Suspend</button>
                      <button type="button" class="btn btn-sm btn-danger-outline" data-admin-acc-status="${esc(r.ownerId)}:deactivated">Revoke</button>
                      <button type="button" class="btn btn-sm btn-secondary" data-admin-revoke-user="${esc(r.ownerId)}">Sign Out</button>
                    `
                    : `<button type="button" class="btn btn-sm btn-primary" data-admin-acc-status="${esc(r.ownerId)}:active">Reactivate</button>`
                  }
                </div>
              ` : `<span class="rms-row-sub" style="font-size:11px;">Primary Admin</span>`}
            </div>
          `).join("") || `<div class="empty-state">No registered restaurants match this filter.</div>`}
        </div>
      </div>
    `;
  } else if (state.adminActiveTab === "accounts") {
    tabHtml = `
      <div class="panel">
        <div class="acc-privacy-pill">Confidential Contact Data — Emails &amp; phone numbers are strictly hidden from customers and other owners. Visible ONLY to Admin.</div>
        <div class="field-row" style="margin-bottom:10px;">
          <input id="accAdminSearchInp" type="search" value="${esc(state.adminSearch)}" placeholder="Search ID, name or email...">
          <select id="accAdminRoleSel">
            <option value="">All Roles</option>
            <option value="super_admin" ${state.adminRoleFilter === "super_admin" ? "selected" : ""}>Admin</option>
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
                ${a.role !== "super_admin" && a.uid !== "5xKyzjD1z5X5FXBpirKxnaYebNu1" ? (
                  (a.status || "active") === "active"
                    ? `
                      <button type="button" class="btn btn-sm btn-ghost" data-admin-acc-status="${esc(a.uid)}:suspended">Suspend</button>
                      <button type="button" class="btn btn-sm btn-danger-outline" data-admin-acc-status="${esc(a.uid)}:deactivated">Revoke</button>
                    `
                    : `<button type="button" class="btn btn-sm btn-primary" data-admin-acc-status="${esc(a.uid)}:active">Reactivate</button>`
                ) : ""}
                <button type="button" class="btn btn-sm btn-secondary" data-admin-revoke-user="${esc(a.uid)}">Sign Out All Devices</button>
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
        ${!isPrimaryAdminOnly() ? `<div class="acc-privacy-pill">Publishing global design directly to Firestore is reserved for the Primary Admin account.</div>` : ""}
        <div class="rms-actions" style="margin-bottom:8px;">
          <button type="button" class="btn btn-sm btn-secondary" data-jump-view="customize">Open Full Design Studio →</button>
        </div>
        <div class="rms-perm-grid">
          ${["theme", "colors", "typography", "components", "layout", "animations", "navigation", "background"].map(k => `
            <label class="rms-perm-check"><input type="checkbox" data-gd-lock="${k}" ${locks.has(k) ? "checked" : ""}> Lock ${k.toUpperCase()}</label>
          `).join("")}
        </div>
        ${isPrimaryAdminOnly() ? `
          <div class="rms-actions" style="margin-top:10px;">
            <button type="button" class="btn btn-sm btn-primary" id="gdPublishNowBtn">Publish Global Design Now (v${(state.globalDesign.version || 1) + 1}.0)</button>
            <input id="gdScheduleInput" type="datetime-local" style="max-width:210px;">
            <button type="button" class="btn btn-sm btn-secondary" id="gdScheduleBtn">Schedule</button>
          </div>
        ` : ""}
        <h4 style="margin-top:14px;">Version History &amp; Rollback</h4>
        <div class="rms-list">
          ${state.globalDesignHistory.slice(0, 10).map(h => `
            <div class="rms-row-card">
              <div class="rms-row-main"><strong>Global Design v${h.version}.0</strong><div class="rms-row-sub">Theme: ${esc(h.config?.themeId || "obsidian_dark")}</div></div>
              ${isPrimaryAdminOnly() ? `<button type="button" class="btn btn-sm btn-secondary" data-gd-rollback="${esc(h.id)}">Rollback</button>` : ""}
            </div>
          `).join("") || `<div class="rms-row-sub">Publish once to save version history.</div>`}
        </div>
      </div>
    `;
  }

  mount.innerHTML = `
    <div class="acc-sync-banner">
      <span><strong>Signed in as ${isPrimaryAdminOnly() ? "Primary Admin" : "Admin"}:</strong> ${esc(auth.currentUser?.email || "")}</span>
      <div class="acc-sync-actions">
        <button type="button" class="btn btn-sm btn-secondary" id="accAdminRefreshBtn">↻ Refresh Live Data</button>
        <button type="button" class="btn btn-sm btn-secondary btn-logout-danger" id="accAdminLogoutBtn">Sign Out</button>
      </div>
    </div>
    <div class="studio-tabs">
      ${[["overview", "Overview"], ["admins", "Admin Team"], ["restaurants", "Restaurants"], ["accounts", "Accounts"], ["devices", "Active Devices"], ["global-design", "Global Design Sync"]].map(([tid, lbl]) =>
        `<button type="button" class="studio-tab ${state.adminActiveTab === tid ? "is-active" : ""}" data-admin-tab="${tid}">${lbl}</button>`
      ).join("")}
    </div>
    ${tabHtml}
  `;
}

function wireEvents() {
  document.addEventListener("click", async e => {
    const modeCard = e.target.closest("#dfModeCards [data-select-mode]");
    if (modeCard) {
      selectLoginMode(modeCard.dataset.selectMode);
      syncDrawerModeSwitcher();
      return;
    }

    const drawerModeBtn = e.target.closest("#drawerModeSwitcher [data-switch-mode]");
    if (drawerModeBtn) {
      const target = drawerModeBtn.dataset.switchMode;
      if (typeof window.__dineflowSetMode === "function") window.__dineflowSetMode(target);
      else selectLoginMode(target);
      return;
    }

    if (e.target.closest("#dfExitPreviewBtn")) {
      if (typeof window.__dineflowExitPreview === "function") window.__dineflowExitPreview();
      return;
    }

    if (e.target.id === "dfCustOpenRestBtn") {
      const raw = String(document.getElementById("dfCustRestCodeInput")?.value || "").trim();
      const code = raw.replace(/[^a-zA-Z0-9_-]/g, "");
      if (!code || code.length < 3) {
        toast("Please enter a valid Restaurant Code.", "error");
        return;
      }
      window.location.href = `/?restaurant=${encodeURIComponent(code)}`;
      return;
    }

    if (e.target.id === "dfCustVerifyBillBtn") {
      const billId = String(document.getElementById("dfCustBillIdInput")?.value || "").trim().toUpperCase();
      if (!billId || billId.length < 4) {
        toast("Please enter your Bill ID (e.g. INV-XXXXXX).", "error");
        return;
      }
      if (!auth.currentUser) {
        try { sessionStorage.setItem("df_pending_bill_id", billId); } catch (_) {}
        const authOut = document.getElementById("ownerAuthSignedOut");
        const subtitle = document.getElementById("dfModeAuthSubtitle");
        const note = document.getElementById("dfModeAuthNote");
        if (authOut) authOut.hidden = false;
        if (subtitle) subtitle.textContent = `Sign in with Google to verify Bill ${billId} and rate your dishes.`;
        if (note) note.textContent = "Other restaurants stay private — only dishes on your bill will open.";
        toast("Sign in with Google to verify your Bill ID.", "info");
        return;
      }
      const { ok, data } = await apiFetch("/api/bills/verify", { method: "POST", body: JSON.stringify({ billId }) });
      if (!ok) {
        toast(data.error || "Could not verify Bill ID.", "error");
        return;
      }
      const rid = data.restaurantId ? String(data.restaurantId) : "";
      if (rid) {
        const params = new URLSearchParams({ restaurant: rid, bill: data.invoiceNumber || billId });
        window.location.href = `/?${params.toString()}`;
      } else {
        toast(`Verified ${data.invoiceNumber || billId}!`, "success");
      }
      return;
    }

    if (e.target.id === "accAdminTeamAddBtn") {
      const email = String(document.getElementById("accAdminTeamAddInput")?.value || "").trim();
      const { ok, data } = await apiFetch("/api/admin/team", {
        method: "POST",
        body: JSON.stringify({ action: "add", email })
      });
      if (ok) {
        state.adminTeam = { primaryEmail: data.primaryEmail, extraEmails: data.extraEmails || [], canManage: Boolean(data.canManage) };
        toast("Admin email added!", "success");
        renderAdminHub();
      } else {
        toast(data.error || "Could not add Admin email.", "error");
      }
      return;
    }

    const editTeamBtn = e.target.closest("[data-admin-team-edit]");
    if (editTeamBtn) {
      state.adminTeamEditEmail = editTeamBtn.dataset.adminTeamEdit;
      renderAdminHub();
      return;
    }

    if (e.target.id === "accAdminTeamCancelEditBtn") {
      state.adminTeamEditEmail = "";
      renderAdminHub();
      return;
    }

    if (e.target.id === "accAdminTeamSaveEditBtn") {
      const oldEmail = state.adminTeamEditEmail;
      const newEmail = String(document.getElementById("accAdminTeamEditInput")?.value || "").trim();
      const { ok, data } = await apiFetch("/api/admin/team", {
        method: "POST",
        body: JSON.stringify({ action: "edit", oldEmail, email: newEmail })
      });
      if (ok) {
        state.adminTeamEditEmail = "";
        state.adminTeam = { primaryEmail: data.primaryEmail, extraEmails: data.extraEmails || [], canManage: Boolean(data.canManage) };
        toast("Admin email updated!", "success");
        renderAdminHub();
      } else {
        toast(data.error || "Could not update Admin email.", "error");
      }
      return;
    }

    const remTeamBtn = e.target.closest("[data-admin-team-remove]");
    if (remTeamBtn) {
      const em = remTeamBtn.dataset.adminTeamRemove;
      if (!confirm(`Remove ${em} from Admin Mode access?`)) return;
      const { ok, data } = await apiFetch("/api/admin/team", {
        method: "POST",
        body: JSON.stringify({ action: "remove", email: em })
      });
      if (ok) {
        state.adminTeam = { primaryEmail: data.primaryEmail, extraEmails: data.extraEmails || [], canManage: Boolean(data.canManage) };
        toast("Admin email removed.", "info");
        renderAdminHub();
      } else {
        toast(data.error || "Could not remove Admin email.", "error");
      }
      return;
    }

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
      const targetTab = isAdminAccount() ? "admin-hub" : "customer-auth";
      if (isAdminAccount()) state.adminActiveTab = "devices";
      if (typeof window.__dineflowNavigate === "function") window.__dineflowNavigate(targetTab);
      else document.querySelector(`[data-view="${targetTab}"]`)?.click();
      return;
    }
    if (e.target.id === "accAdminLogoutBtn") {
      if (typeof window.__dineflowRequestLogout === "function") window.__dineflowRequestLogout();
      return;
    }
    if (e.target.id === "accSwitcherLogoutBtn") {
      closeAccountSwitcher();
      if (typeof window.__dineflowRequestLogout === "function") {
        window.__dineflowRequestLogout();
        return;
      }
      if (state.sessionId) {
        await apiFetch("/api/sessions/revoke", { method: "POST", body: JSON.stringify({ sessionId: state.sessionId }) }).catch(() => {});
      }
      clearSessionId();
      await signOutUser();
      toast("Signed out securely.", "info");
      return;
    }
    if (e.target.id === "accSwitcherLogoutAllBtn") {
      if (!confirm("Sign out from ALL devices and clear remembered accounts on this device?")) return;
      closeAccountSwitcher();
      await apiFetch("/api/sessions/revoke-all", { method: "POST" }).catch(() => {});
      clearSessionId();
      clearRememberedAccounts();
      await signOutUser();
      toast("Signed out from all devices.", "info");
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
      if (!confirm("Sign out from ALL your active devices?")) return;
      const { ok, data } = await apiFetch("/api/sessions/revoke-all", { method: "POST" });
      if (ok) {
        clearSessionId();
        await signOutUser();
        toast(`Signed out ${data.revokedCount || 0} device(s).`, "info");
      }
      return;
    }

    const adminTab = e.target.closest("[data-admin-tab]");
    if (adminTab) { state.adminActiveTab = adminTab.dataset.adminTab; renderAdminHub(); return; }

    if (e.target.id === "accAdminRefreshBtn") { await loadAdminData(); toast("Refreshed live admin data.", "success"); return; }

    const accStat = e.target.closest("[data-admin-acc-status]");
    if (accStat) {
      const [uid, nextSt] = accStat.dataset.adminAccStatus.split(":");
      if (nextSt === "suspended" && !confirm("Suspend this account? They will be signed out immediately across all devices. Their restaurant and menu stay saved safely.")) return;
      if (nextSt === "deactivated" && !confirm("Revoke access for this account? They will be signed out immediately across all devices and blocked until reactivated. Their restaurant and menu stay saved safely.")) return;
      const reason = nextSt === "deactivated"
        ? "Your owner access has been revoked by Admin."
        : nextSt === "suspended"
          ? "Your access has been suspended by Admin."
          : "Access reactivated by Admin.";
      const { ok, data } = await apiFetch("/api/admin/accounts/status", {
        method: "POST",
        body: JSON.stringify({ targetUid: uid, status: nextSt, reason })
      });
      if (ok) {
        const label = nextSt === "deactivated" ? "Revoked" : nextSt === "suspended" ? "Suspended" : "Reactivated";
        toast(`${label}! Signed out ${data.revokedCount || 0} device(s).`, "success");
        await loadAdminData();
      } else toast(data.error || "Failed.", "error");
      return;
    }

    const revUser = e.target.closest("[data-admin-revoke-user]");
    if (revUser) {
      if (!confirm("Sign out this user from ALL devices immediately?")) return;
      const { ok, data } = await apiFetch("/api/admin/sessions/revoke", {
        method: "POST",
        body: JSON.stringify({ targetUid: revUser.dataset.adminRevokeUser, all: true, reason: "Signed out remotely by Admin." })
      });
      if (ok) { toast(`Signed out ${data.revokedCount || 0} device(s)!`, "success"); await loadAdminData(); }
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
      if (ok) toast("Confidential phone number saved (visible to Admin only).", "success");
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
      <p class="studio-tip" style="margin:0;">Your email (<strong>${esc(auth.currentUser.email || "")}</strong>) and phone number are strictly confidential — hidden from customers and other restaurant owners. Only Admin can view them.</p>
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

function updateWelcomeAuthUi() {
  const googleBtn = document.getElementById("ownerGoogleSignInBtn");
  const primaryLabel = document.getElementById("dfPrimaryAuthBtnLabel");
  if (googleBtn) googleBtn.hidden = false;
  if (primaryLabel && !primaryLabel.textContent.trim()) {
    primaryLabel.textContent = "Sign in with Google";
  }
}

async function applyOwnerSignupPrefillAfterLogin() {
  // No-op: welcome prefill tabs were removed per user request.
}

function wireWelcomeAuthControls() {
  updateWelcomeAuthUi();
  syncModeCards();
  syncDrawerModeSwitcher();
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
    if (!user) state.me = null;
    updateAdminNavVisibility();
    renderOwnerContactBox();
    syncModeCards();
    if (user) {
      await registerThisDeviceSession();
      await applyOwnerSignupPrefillAfterLogin();
      rememberCurrentAccount();
      try {
        const pendingBill = sessionStorage.getItem("df_pending_bill_id") || "";
        if (pendingBill) {
          sessionStorage.removeItem("df_pending_bill_id");
          const { ok, data } = await apiFetch("/api/bills/verify", { method: "POST", body: JSON.stringify({ billId: pendingBill }) });
          if (ok && data?.restaurantId) {
            const params = new URLSearchParams({ restaurant: String(data.restaurantId), bill: data.invoiceNumber || pendingBill });
            window.location.href = `/?${params.toString()}`;
            return;
          }
          toast(data?.error || "Could not verify Bill ID.", "error");
        }
      } catch (_) {}
      if (isAdminAccount()) await loadAdminData();
      syncDrawerModeSwitcher();
    } else {
      state.mySessions = [];
      state.lastVerifiedUid = "";
      renderMyDevicesPanels();
      renderAdminHub();
      syncDrawerModeSwitcher();
    }
  });

  window.__dineflowAccounts = {
    openAdminHub: () => { loadAdminData(); },
    openAccountSwitcher: () => { openAccountSwitcher(); },
    publishGlobalDesignNow: () => publishGlobalDesign({ immediate: true }),
    isDelegatedAdmin: () => Boolean(state.me?.isDelegatedAdmin),
    syncModeCards: () => syncModeCards(),
    selectLoginMode: mode => selectLoginMode(mode),
    syncDrawerModeSwitcher: () => syncDrawerModeSwitcher(),
    revokeCurrentSession: async () => {
      if (state.sessionId) {
        await apiFetch("/api/sessions/revoke", { method: "POST", body: JSON.stringify({ sessionId: state.sessionId }) }).catch(() => {});
      }
      clearSessionId();
      state.me = null;
    }
  };
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAccountsModule);
} else {
  initAccountsModule();
}
