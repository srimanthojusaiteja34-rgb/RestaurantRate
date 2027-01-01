// ================================================================
// DineFlow Premium Animation Engine & Global Animation Studio
// Handles: Opening Splash, Page Transitions, Click Ripples,
// Viewport Scroll Reveals, KPI Counters, Background Animations,
// Live Preview & Global Super-Admin Sync (with Mandatory Locks)
// ================================================================

import {
  db,
  auth,
  isPrimaryAdminUser,
  collection,
  doc,
  getDocs,
  setDoc,
  onSnapshot,
  serverTimestamp
} from "./firebase.js";
import { saveRestaurantUiConfig } from "./rms-data.js";

const ANIM_LOCAL_KEY = "dineflow_anim_individual_v1";
const ANIM_GLOBAL_CACHE_KEY = "dineflow_anim_global_cache_v1";
const ANIM_CUSTOM_PRESETS_KEY = "dineflow_anim_custom_presets_v1";

export const DEFAULT_ANIM_CONFIG = {
  preset: "luxury",
  disabled: false,
  splashEnabled: true,
  splashPreset: "cinematic-glow",
  splashDurationMs: 900,
  splashBg: "#0B0D10",
  pageStyle: "slide-up",
  pageDurationMs: 240,
  modalSmooth: true,
  btnPress: true,
  ripple: true,
  hoverLift: true,
  scrollEnabled: true,
  scrollStyle: "slide-up",
  scrollDurationMs: 420,
  scrollProgressBar: true,
  bgEffect: "subtle-glow",
  bgSpeedSec: 18,
  bgGlowOpacity: 45
};

export const ANIM_PRESETS = {
  minimal: { ...DEFAULT_ANIM_CONFIG, preset: "minimal", splashPreset: "scale-fade", splashDurationMs: 600, pageStyle: "fade", pageDurationMs: 180, ripple: false, hoverLift: false, scrollStyle: "fade", bgEffect: "none" },
  elegant: { ...DEFAULT_ANIM_CONFIG, preset: "elegant", splashPreset: "scale-fade", splashDurationMs: 850, pageStyle: "fade", pageDurationMs: 240, scrollStyle: "slide-up", bgEffect: "subtle-glow", bgGlowOpacity: 35 },
  luxury: { ...DEFAULT_ANIM_CONFIG, preset: "luxury", splashPreset: "gold-shimmer", splashDurationMs: 950, pageStyle: "slide-up", pageDurationMs: 260, bgEffect: "aurora", bgGlowOpacity: 45 },
  modern: { ...DEFAULT_ANIM_CONFIG, preset: "modern", splashPreset: "cinematic-glow", splashDurationMs: 800, pageStyle: "scale", pageDurationMs: 220, bgEffect: "moving-mesh", bgGlowOpacity: 40 },
  futuristic: { ...DEFAULT_ANIM_CONFIG, preset: "futuristic", splashPreset: "blur-reveal", splashDurationMs: 900, pageStyle: "blur-clear", pageDurationMs: 260, bgEffect: "floating-particles", bgGlowOpacity: 55 },
  glass: { ...DEFAULT_ANIM_CONFIG, preset: "glass", splashPreset: "blur-reveal", splashDurationMs: 850, pageStyle: "blur-clear", pageDurationMs: 250, bgEffect: "aurora", bgGlowOpacity: 50 },
  dynamic: { ...DEFAULT_ANIM_CONFIG, preset: "dynamic", splashPreset: "cinematic-glow", splashDurationMs: 750, pageStyle: "slide-left", pageDurationMs: 230, bgEffect: "animated-gradient", bgSpeedSec: 12 },
  cinematic: { ...DEFAULT_ANIM_CONFIG, preset: "cinematic", splashPreset: "cinematic-glow", splashDurationMs: 1100, pageStyle: "zoom", pageDurationMs: 300, bgEffect: "subtle-waves", bgGlowOpacity: 50 },
  professional: { ...DEFAULT_ANIM_CONFIG, preset: "professional", splashPreset: "scale-fade", splashDurationMs: 700, pageStyle: "slide-up", pageDurationMs: 210, bgEffect: "subtle-glow", bgGlowOpacity: 30 }
};

const animState = {
  globalDoc: { version: 1, config: { ...DEFAULT_ANIM_CONFIG }, mandatoryLocks: [], publishMode: "immediate", scheduledAt: "" },
  individualConfig: null,
  draftConfig: { ...DEFAULT_ANIM_CONFIG },
  effectiveConfig: { ...DEFAULT_ANIM_CONFIG },
  history: [],
  activeTab: "presets",
  scope: "individual", // "individual" | "global"
  restaurantId: "",
  isOwner: false,
  isSuperAdmin: false,
  lastSeenGlobalVersion: 0,
  scrollObserver: null,
  bgLayerEl: null,
  progressEl: null
};

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function toast(msg, type = "info") {
  if (typeof window.__dineflowToast === "function") window.__dineflowToast(msg, type);
}

// Resolve Global Priority over Individual overrides for locked sections
export function resolveEffectiveAnimConfig(globalDoc, individualCfg) {
  const gCfg = { ...DEFAULT_ANIM_CONFIG, ...(globalDoc?.config || {}) };
  const iCfg = individualCfg ? { ...gCfg, ...individualCfg } : { ...gCfg };
  const locks = new Set(Array.isArray(globalDoc?.mandatoryLocks) ? globalDoc.mandatoryLocks : []);

  const out = { ...iCfg };
  if (locks.has("app")) {
    out.splashEnabled = gCfg.splashEnabled;
    out.splashPreset = gCfg.splashPreset;
    out.splashDurationMs = gCfg.splashDurationMs;
    out.splashBg = gCfg.splashBg;
  }
  if (locks.has("page")) {
    out.pageStyle = gCfg.pageStyle;
    out.pageDurationMs = gCfg.pageDurationMs;
    out.modalSmooth = gCfg.modalSmooth;
  }
  if (locks.has("interaction")) {
    out.btnPress = gCfg.btnPress;
    out.ripple = gCfg.ripple;
    out.hoverLift = gCfg.hoverLift;
  }
  if (locks.has("scroll")) {
    out.scrollEnabled = gCfg.scrollEnabled;
    out.scrollStyle = gCfg.scrollStyle;
    out.scrollDurationMs = gCfg.scrollDurationMs;
    out.scrollProgressBar = gCfg.scrollProgressBar;
  }
  if (locks.has("background")) {
    out.bgEffect = gCfg.bgEffect;
    out.bgSpeedSec = gCfg.bgSpeedSec;
    out.bgGlowOpacity = gCfg.bgGlowOpacity;
  }
  if (gCfg.disabled) out.disabled = true;
  return out;
}

export function applyAnimationConfig(cfg) {
  const c = { ...DEFAULT_ANIM_CONFIG, ...(cfg || {}) };
  animState.effectiveConfig = c;
  const root = document.documentElement;
  const body = document.body;

  root.style.setProperty("--df-splash-dur", `${c.splashDurationMs}ms`);
  root.style.setProperty("--df-page-dur", `${c.pageDurationMs}ms`);
  root.style.setProperty("--df-scroll-dur", `${c.scrollDurationMs}ms`);
  root.style.setProperty("--df-bg-speed", `${c.bgSpeedSec}s`);
  root.style.setProperty("--df-bg-glow", String((Number(c.bgGlowOpacity) || 45) / 100));

  const clearClasses = Array.from(body.classList).filter(cls =>
    cls.startsWith("df-page-") || cls.startsWith("df-scroll-") ||
    ["df-animations-disabled", "df-modal-smooth", "df-btn-press-on", "df-hover-lift"].includes(cls)
  );
  clearClasses.forEach(cls => body.classList.remove(cls));

  if (c.disabled) {
    body.classList.add("df-animations-disabled");
  } else {
    body.classList.add(`df-page-${c.pageStyle}`);
    if (c.modalSmooth) body.classList.add("df-modal-smooth");
    if (c.btnPress) body.classList.add("df-btn-press-on");
    if (c.hoverLift) body.classList.add("df-hover-lift");
    if (c.scrollEnabled) {
      body.classList.add("df-scroll-on", `df-scroll-${c.scrollStyle}`);
    }
  }

  // Background Animation Layer
  if (!animState.bgLayerEl) {
    const el = document.createElement("div");
    el.className = "df-bg-anim-layer";
    el.setAttribute("aria-hidden", "true");
    document.body.prepend(el);
    animState.bgLayerEl = el;
  }
  animState.bgLayerEl.className = "df-bg-anim-layer";
  if (!c.disabled && c.bgEffect && c.bgEffect !== "none") {
    animState.bgLayerEl.classList.add(`is-${c.bgEffect}`);
  }

  // Scroll Progress Bar
  if (!animState.progressEl) {
    const bar = document.createElement("div");
    bar.id = "dfScrollProgress";
    bar.className = "df-scroll-progress";
    bar.setAttribute("aria-hidden", "true");
    document.body.appendChild(bar);
    animState.progressEl = bar;
  }
  animState.progressEl.hidden = Boolean(c.disabled || !c.scrollProgressBar);

  // Splash Screen config
  const splash = document.getElementById("dfSplash");
  if (splash) {
    splash.classList.remove("df-splash-cinematic-glow", "df-splash-scale-fade", "df-splash-blur-reveal", "df-splash-gold-shimmer");
    if (c.splashPreset && c.splashPreset !== "disabled") {
      splash.classList.add(`df-splash-${c.splashPreset}`);
    }
    if (c.splashBg) splash.style.background = c.splashBg;
  }

  setupScrollRevealObserver();
}

// ==================== SCROLL & RIPPLE ENGINES ====================
function setupScrollRevealObserver() {
  if (animState.scrollObserver) {
    animState.scrollObserver.disconnect();
    animState.scrollObserver = null;
  }
  const c = animState.effectiveConfig;
  if (c.disabled || !c.scrollEnabled || !("IntersectionObserver" in window)) {
    document.querySelectorAll(".df-scroll-target").forEach(el => el.classList.add("is-revealed"));
    return;
  }
  const targets = document.querySelectorAll(".panel, .kpi-card, .food-card");
  targets.forEach(el => el.classList.add("df-scroll-target"));

  animState.scrollObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-revealed");
        animState.scrollObserver?.unobserve(entry.target);
      }
    });
  }, { threshold: 0.06, rootMargin: "0px 0px -20px 0px" });

  targets.forEach(el => {
    if (!el.classList.contains("is-revealed")) animState.scrollObserver.observe(el);
  });
}

function wireGlobalScrollAndRipple() {
  let ticking = false;
  window.addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const scrollY = window.scrollY || 0;
      const header = document.querySelector(".site-header");
      if (header) header.classList.toggle("is-scrolled", scrollY > 12);
      if (animState.progressEl && !animState.progressEl.hidden) {
        const docH = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        animState.progressEl.style.width = `${Math.min(100, Math.round((scrollY / docH) * 100))}%`;
      }
      ticking = false;
    });
  }, { passive: true });

  document.addEventListener("pointerdown", e => {
    if (animState.effectiveConfig.disabled || !animState.effectiveConfig.ripple) return;
    const target = e.target.closest(".btn, .rms-tab-btn, .studio-tab, .rms-pos-dish-btn");
    if (!target) return;
    target.classList.add("df-ripple-host");
    const rect = target.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const wave = document.createElement("span");
    wave.className = "df-ripple-wave";
    wave.style.width = `${size}px`;
    wave.style.height = `${size}px`;
    wave.style.left = `${e.clientX - rect.left - size / 2}px`;
    wave.style.top = `${e.clientY - rect.top - size / 2}px`;
    target.appendChild(wave);
    setTimeout(() => wave.remove(), 480);
  }, { passive: true });
}

export function animateCounter(el, targetValue, prefix = "", suffix = "") {
  if (!el) return;
  const end = Number(targetValue) || 0;
  if (animState.effectiveConfig.disabled) {
    el.textContent = `${prefix}${end}${suffix}`;
    return;
  }
  const start = 0;
  const dur = 420;
  const t0 = performance.now();
  const step = now => {
    const p = Math.min(1, (now - t0) / dur);
    const val = Math.round((start + (end - start) * (1 - Math.pow(1 - p, 3))) * 100) / 100;
    el.textContent = `${prefix}${val}${suffix}`;
    if (p < 1) requestAnimationFrame(step);
    else el.textContent = `${prefix}${end}${suffix}`;
  };
  requestAnimationFrame(step);
}

// ==================== GLOBAL SYNC & PUBLISHING ====================
function subscribeGlobalAnimations() {
  onSnapshot(
    doc(db, "appSettings", "globalAnimation"),
    snap => {
      if (!snap.exists()) return;
      const data = snap.data() || {};
      const isScheduledFuture = data.publishMode === "scheduled" && data.scheduledAt && new Date(data.scheduledAt).getTime() > Date.now();
      if (isScheduledFuture) return;

      const prevVer = animState.lastSeenGlobalVersion;
      const newVer = Number(data.version) || 1;
      animState.globalDoc = {
        version: newVer,
        config: { ...DEFAULT_ANIM_CONFIG, ...(data.config || {}) },
        mandatoryLocks: Array.isArray(data.mandatoryLocks) ? data.mandatoryLocks : [],
        publishMode: data.publishMode || "immediate",
        scheduledAt: data.scheduledAt || ""
      };
      try { localStorage.setItem(ANIM_GLOBAL_CACHE_KEY, JSON.stringify(animState.globalDoc)); } catch (_) {}

      const effective = resolveEffectiveAnimConfig(animState.globalDoc, animState.individualConfig);
      applyAnimationConfig(effective);

      if (prevVer > 0 && newVer > prevVer) {
        toast(`Animation Studio updated to Global v${newVer}.0!`, "info");
      }
      animState.lastSeenGlobalVersion = newVer;
      renderAnimStudio();
    },
    err => console.warn("Global animation listener:", err?.code || err)
  );
}

async function publishGlobalAnimationConfig({ immediate = true, scheduledAt = "" }) {
  if (!isPrimaryAdminUser(auth.currentUser)) {
    throw new Error("Only Super Admin can publish global animation updates.");
  }
  const nextVer = (Number(animState.globalDoc.version) || 1) + 1;
  const payload = {
    version: nextVer,
    config: animState.draftConfig,
    mandatoryLocks: animState.globalDoc.mandatoryLocks || [],
    publishMode: immediate ? "immediate" : "scheduled",
    scheduledAt: immediate ? "" : String(scheduledAt || ""),
    updatedAt: serverTimestamp()
  };
  await setDoc(doc(db, "appSettings", "globalAnimation"), payload);
  await setDoc(doc(db, "appSettings", "globalAnimation", "history", `v${nextVer}_${Date.now()}`), {
    version: nextVer,
    config: animState.draftConfig,
    mandatoryLocks: payload.mandatoryLocks,
    publishedBy: auth.currentUser.uid,
    createdAt: serverTimestamp()
  });
  await loadGlobalHistory();
  toast(`Published Global Animation v${nextVer}.0!`, "success");
}

async function loadGlobalHistory() {
  if (!isPrimaryAdminUser(auth.currentUser)) return;
  try {
    const snap = await getDocs(collection(db, "appSettings", "globalAnimation", "history"));
    animState.history = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.version || 0) - (a.version || 0));
    renderAnimStudio();
  } catch (_) {}
}

// ==================== ADMIN ANIMATION STUDIO UI ====================
function renderAnimStudio() {
  const mount = document.getElementById("rmsAnimStudioMount");
  if (!mount) return;

  const d = animState.draftConfig;
  const locks = new Set(animState.globalDoc.mandatoryLocks || []);
  const isSuper = isPrimaryAdminUser(auth.currentUser);
  animState.isSuperAdmin = isSuper;

  const tabs = [
    ["presets", "Presets (10)"],
    ["app", "App Opening"],
    ["page", "Page & Modal"],
    ["interaction", "Interactions"],
    ["scroll", "Scroll Engine"],
    ["background", "Backgrounds"],
    ["global", "Global Sync & History"]
  ];

  const isLockedForOwner = (cat) => !isSuper && locks.has(cat);

  let panelHtml = "";
  if (animState.activeTab === "presets") {
    let customList = [];
    try { customList = JSON.parse(localStorage.getItem(ANIM_CUSTOM_PRESETS_KEY) || "[]"); } catch (_) {}
    panelHtml = `
      <div class="rms-tabs">
        ${Object.keys(ANIM_PRESETS).map(k => `<button type="button" class="rms-tab-btn ${d.preset === k ? "is-active" : ""}" data-anim-preset="${k}">${k.toUpperCase()}</button>`).join("")}
        ${customList.map(cp => `<button type="button" class="rms-tab-btn" data-anim-custom-preset="${esc(cp.id)}">★ ${esc(cp.name)}</button>`).join("")}
      </div>
      <div class="rms-actions">
        <button type="button" class="btn btn-sm btn-secondary" id="animSaveCustomPresetBtn">+ Save Current as Custom Preset</button>
        <label class="rms-perm-check"><input type="checkbox" id="animDisableAllChk" ${d.disabled ? "checked" : ""}> Disable All Animations (Accessibility)</label>
      </div>
    `;
  } else if (animState.activeTab === "app") {
    const locked = isLockedForOwner("app");
    panelHtml = `
      ${locked ? `<div class="rms-alert-banner">Mandatory Super Admin setting — locked globally.</div>` : ""}
      <div class="field-row">
        <label class="rms-perm-check"><input type="checkbox" id="animSplashEn" ${d.splashEnabled ? "checked" : ""} ${locked ? "disabled" : ""}> Enable Opening Splash</label>
        <label class="field"><span>Splash Preset</span>
          <select id="animSplashPreset" ${locked ? "disabled" : ""}>
            ${["cinematic-glow", "scale-fade", "blur-reveal", "gold-shimmer", "disabled"].map(p => `<option value="${p}" ${d.splashPreset === p ? "selected" : ""}>${p}</option>`).join("")}
          </select>
        </label>
      </div>
      <div class="field-row" style="margin-top:10px;">
        <label class="field"><span>Duration (${d.splashDurationMs}ms)</span><input id="animSplashDur" type="range" min="400" max="2000" step="50" value="${d.splashDurationMs}" ${locked ? "disabled" : ""}></label>
        <label class="field"><span>Splash Background</span><input id="animSplashBg" type="color" value="${esc(d.splashBg)}" style="height:40px;padding:3px;" ${locked ? "disabled" : ""}></label>
      </div>
    `;
  } else if (animState.activeTab === "page") {
    const locked = isLockedForOwner("page");
    panelHtml = `
      ${locked ? `<div class="rms-alert-banner">Mandatory Super Admin setting — locked globally.</div>` : ""}
      <div class="field-row">
        <label class="field"><span>Page Transition Style</span>
          <select id="animPageStyle" ${locked ? "disabled" : ""}>
            ${["fade", "slide-up", "slide-left", "slide-right", "scale", "blur-clear", "zoom"].map(p => `<option value="${p}" ${d.pageStyle === p ? "selected" : ""}>${p}</option>`).join("")}
          </select>
        </label>
        <label class="field"><span>Speed (${d.pageDurationMs}ms)</span><input id="animPageDur" type="range" min="120" max="500" step="20" value="${d.pageDurationMs}" ${locked ? "disabled" : ""}></label>
      </div>
      <label class="rms-perm-check" style="margin-top:10px;"><input type="checkbox" id="animModalSmooth" ${d.modalSmooth ? "checked" : ""} ${locked ? "disabled" : ""}> Smooth Modal &amp; Drawer Entrance</label>
    `;
  } else if (animState.activeTab === "interaction") {
    const locked = isLockedForOwner("interaction");
    panelHtml = `
      ${locked ? `<div class="rms-alert-banner">Mandatory Super Admin setting — locked globally.</div>` : ""}
      <div class="rms-perm-grid">
        <label class="rms-perm-check"><input type="checkbox" id="animBtnPress" ${d.btnPress ? "checked" : ""} ${locked ? "disabled" : ""}> Button Press Scale</label>
        <label class="rms-perm-check"><input type="checkbox" id="animRipple" ${d.ripple ? "checked" : ""} ${locked ? "disabled" : ""}> Click Ripple Effect</label>
        <label class="rms-perm-check"><input type="checkbox" id="animHoverLift" ${d.hoverLift ? "checked" : ""} ${locked ? "disabled" : ""}> Desktop Card Hover Lift</label>
      </div>
    `;
  } else if (animState.activeTab === "scroll") {
    const locked = isLockedForOwner("scroll");
    panelHtml = `
      ${locked ? `<div class="rms-alert-banner">Mandatory Super Admin setting — locked globally.</div>` : ""}
      <div class="field-row">
        <label class="rms-perm-check"><input type="checkbox" id="animScrollEn" ${d.scrollEnabled ? "checked" : ""} ${locked ? "disabled" : ""}> Enable Scroll Reveal</label>
        <label class="rms-perm-check"><input type="checkbox" id="animScrollProg" ${d.scrollProgressBar ? "checked" : ""} ${locked ? "disabled" : ""}> Top Scroll Progress Bar</label>
      </div>
      <div class="field-row" style="margin-top:10px;">
        <label class="field"><span>Scroll Reveal Style</span>
          <select id="animScrollStyle" ${locked ? "disabled" : ""}>
            ${["fade", "slide-up", "slide-left", "scale"].map(s => `<option value="${s}" ${d.scrollStyle === s ? "selected" : ""}>${s}</option>`).join("")}
          </select>
        </label>
        <label class="field"><span>Reveal Speed (${d.scrollDurationMs}ms)</span><input id="animScrollDur" type="range" min="200" max="800" step="20" value="${d.scrollDurationMs}" ${locked ? "disabled" : ""}></label>
      </div>
    `;
  } else if (animState.activeTab === "background") {
    const locked = isLockedForOwner("background");
    panelHtml = `
      ${locked ? `<div class="rms-alert-banner">Mandatory Super Admin setting — locked globally.</div>` : ""}
      <div class="field-row">
        <label class="field"><span>Background Animation Style</span>
          <select id="animBgEffect" ${locked ? "disabled" : ""}>
            ${["none", "animated-gradient", "aurora", "floating-particles", "subtle-glow", "moving-mesh", "subtle-waves"].map(b => `<option value="${b}" ${d.bgEffect === b ? "selected" : ""}>${b}</option>`).join("")}
          </select>
        </label>
        <label class="field"><span>Speed (${d.bgSpeedSec}s)</span><input id="animBgSpeed" type="range" min="6" max="32" value="${d.bgSpeedSec}" ${locked ? "disabled" : ""}></label>
      </div>
      <label class="field" style="margin-top:10px;"><span>Glow / Opacity Intensity (${d.bgGlowOpacity}%)</span><input id="animBgGlow" type="range" min="10" max="90" value="${d.bgGlowOpacity}" ${locked ? "disabled" : ""}></label>
    `;
  } else if (animState.activeTab === "global") {
    panelHtml = `
      <div class="rms-row-card" style="margin-bottom:12px;">
        <div class="rms-row-main">
          <strong>Global Animation Version: v${animState.globalDoc.version || 1}.0</strong>
          <div class="rms-row-sub">Synchronizes automatically to all participating restaurant owners without reinstalling.</div>
        </div>
      </div>
      ${isSuper ? `
        <div class="panel" style="margin-bottom:12px;">
          <h4>Super Admin Mandatory Locks (Global Priority)</h4>
          <div class="rms-perm-grid" style="margin-top:8px;">
            ${["app", "page", "interaction", "scroll", "background"].map(cat => `
              <label class="rms-perm-check"><input type="checkbox" data-anim-lock="${cat}" ${locks.has(cat) ? "checked" : ""}> Lock ${cat.toUpperCase()}</label>
            `).join("")}
          </div>
          <div class="field-row" style="margin-top:12px;">
            <button type="button" class="btn btn-sm btn-primary" id="animPublishGlobalNowBtn">Publish Global Update (v${(animState.globalDoc.version || 1) + 1}.0)</button>
            <div class="rms-actions">
              <input id="animScheduleTime" type="datetime-local" style="max-width:200px;">
              <button type="button" class="btn btn-sm btn-secondary" id="animPublishScheduledBtn">Schedule</button>
            </div>
          </div>
        </div>
        <div class="panel">
          <h4>Global Version History &amp; Rollback</h4>
          <div class="rms-list" style="margin-top:8px;">
            ${animState.history.slice(0, 8).map(h => `
              <div class="rms-row-card">
                <div class="rms-row-main"><strong>Global v${h.version}.0</strong><div class="rms-row-sub">Preset: ${esc(h.config?.preset || "custom")}</div></div>
                <button type="button" class="btn btn-sm btn-secondary" data-anim-rollback="${esc(h.id)}">Rollback</button>
              </div>
            `).join("") || `<div class="rms-row-sub">Publish a global update to record version history.</div>`}
          </div>
        </div>
      ` : `<div class="empty-state">You are using Individual Restaurant Scope. Super Admin controls Global publishing &amp; mandatory locks.</div>`}
    `;
  }

  mount.innerHTML = `
    <div class="panel" style="margin-top:16px;">
      <div class="panel-head">
        <div>
          <h3>Animation Studio <span class="rms-pill is-info">Global v${animState.globalDoc.version || 1}.0</span></h3>
          <p class="panel-caption">Customize opening splash, page transitions, click ripples, scroll reveals &amp; background motion.</p>
        </div>
        <div class="rms-actions">
          <button type="button" class="btn btn-sm btn-secondary" id="animPreviewBtn">Preview</button>
          <button type="button" class="btn btn-sm btn-secondary" id="animSaveDraftBtn">Save Draft</button>
          <button type="button" class="btn btn-sm btn-primary" id="animPublishIndividualBtn">Publish Individual</button>
          <button type="button" class="btn btn-sm btn-ghost" id="animResetDefaultBtn">Reset Default</button>
        </div>
      </div>

      <div class="studio-tabs">
        ${tabs.map(([tid, lbl]) => `<button type="button" class="studio-tab ${animState.activeTab === tid ? "is-active" : ""}" data-anim-tab="${tid}">${lbl}</button>`).join("")}
      </div>

      ${panelHtml}

      <div class="studio-preview-stage" style="margin-top:14px;">
        <div class="rms-summary-row" style="margin-bottom:8px;">
          <strong>Live Animation Preview &amp; Comparison</strong>
          <span class="rms-row-sub">Current Global: ${esc(animState.globalDoc.config.preset)} · Proposed Draft: ${esc(d.preset)}</span>
        </div>
        <div class="rms-actions">
          <button type="button" class="btn btn-sm btn-primary" id="animTestRippleBtn">Test Click &amp; Ripple</button>
          <button type="button" class="btn btn-sm btn-secondary" id="animTestSplashBtn">Replay Opening Splash</button>
          <button type="button" class="btn btn-sm btn-secondary" id="animTestErrorShakeBtn">Test Validation Shake</button>
        </div>
      </div>
    </div>
  `;
}

function wireAnimStudioEvents() {
  const mount = document.getElementById("rmsAnimStudioMount");
  if (!mount) return;

  mount.addEventListener("click", async e => {
    const tab = e.target.closest("[data-anim-tab]");
    if (tab) { animState.activeTab = tab.dataset.animTab; if (animState.activeTab === "global") loadGlobalHistory(); renderAnimStudio(); return; }

    const pre = e.target.closest("[data-anim-preset]");
    if (pre) {
      const p = ANIM_PRESETS[pre.dataset.animPreset];
      if (p) { animState.draftConfig = { ...p }; applyAnimationConfig(animState.draftConfig); renderAnimStudio(); toast(`Previewing ${pre.dataset.animPreset} preset`, "info"); }
      return;
    }

    const rb = e.target.closest("[data-anim-rollback]");
    if (rb) {
      const item = animState.history.find(h => h.id === rb.dataset.animRollback);
      if (item?.config) {
        animState.draftConfig = { ...DEFAULT_ANIM_CONFIG, ...item.config };
        await publishGlobalAnimationConfig({ immediate: true });
        renderAnimStudio();
      }
      return;
    }

    if (e.target.id === "animPreviewBtn") {
      applyAnimationConfig(animState.draftConfig);
      toast("Previewing proposed animations live!", "info");
      return;
    }
    if (e.target.id === "animSaveDraftBtn") {
      try { localStorage.setItem(ANIM_LOCAL_KEY, JSON.stringify(animState.draftConfig)); } catch (_) {}
      toast("Animation draft saved locally.", "success");
      return;
    }
    if (e.target.id === "animPublishIndividualBtn") {
      animState.individualConfig = { ...animState.draftConfig };
      try { localStorage.setItem(ANIM_LOCAL_KEY, JSON.stringify(animState.individualConfig)); } catch (_) {}
      if (animState.restaurantId) {
        await saveRestaurantUiConfig(animState.restaurantId, { animJson: JSON.stringify(animState.individualConfig) }).catch(() => {});
      }
      applyAnimationConfig(resolveEffectiveAnimConfig(animState.globalDoc, animState.individualConfig));
      toast("Published animation settings to your restaurant!", "success");
      return;
    }
    if (e.target.id === "animPublishGlobalNowBtn") {
      try { await publishGlobalAnimationConfig({ immediate: true }); } catch (err) { toast(err.message, "error"); }
      return;
    }
    if (e.target.id === "animPublishScheduledBtn") {
      const sched = document.getElementById("animScheduleTime")?.value || "";
      if (!sched) { toast("Pick a date/time to schedule global publish.", "error"); return; }
      try { await publishGlobalAnimationConfig({ immediate: false, scheduledAt: sched }); } catch (err) { toast(err.message, "error"); }
      return;
    }
    if (e.target.id === "animResetDefaultBtn") {
      animState.draftConfig = { ...DEFAULT_ANIM_CONFIG };
      applyAnimationConfig(animState.draftConfig);
      renderAnimStudio();
      toast("Reset to default luxury animation settings.", "info");
      return;
    }
    if (e.target.id === "animSaveCustomPresetBtn") {
      const name = prompt("Custom animation preset name:", "My Smooth Preset");
      if (!name) return;
      let list = [];
      try { list = JSON.parse(localStorage.getItem(ANIM_CUSTOM_PRESETS_KEY) || "[]"); } catch (_) {}
      list.push({ id: `cp_${Date.now()}`, name: name.slice(0, 32), config: { ...animState.draftConfig, preset: "custom" } });
      try { localStorage.setItem(ANIM_CUSTOM_PRESETS_KEY, JSON.stringify(list)); } catch (_) {}
      renderAnimStudio();
      toast(`Saved preset "${name}"`, "success");
      return;
    }
    if (e.target.id === "animTestRippleBtn") {
      e.target.classList.add("df-pop-success");
      setTimeout(() => e.target.classList.remove("df-pop-success"), 320);
      return;
    }
    if (e.target.id === "animTestErrorShakeBtn") {
      e.target.classList.add("df-shake-error");
      setTimeout(() => e.target.classList.remove("df-shake-error"), 360);
      return;
    }
    if (e.target.id === "animTestSplashBtn") {
      const splash = document.getElementById("dfSplash");
      if (splash) {
        splash.classList.remove("is-hidden", "is-leaving");
        splash.style.display = "flex";
        const svg = splash.querySelector(".df-cloche-svg");
        if (svg) {
          svg.classList.remove("is-playing");
          void svg.getBoundingClientRect();
          svg.classList.add("is-playing");
        }
        const dur = Math.max(1200, animState.draftConfig.splashDurationMs || 1450);
        setTimeout(() => {
          splash.classList.add("is-leaving");
          setTimeout(() => { splash.classList.add("is-hidden"); splash.classList.remove("is-leaving"); }, 360);
        }, dur);
      }
    }
  });

  mount.addEventListener("change", e => {
    const id = e.target.id;
    const d = animState.draftConfig;
    if (id === "animDisableAllChk") d.disabled = e.target.checked;
    if (id === "animSplashEn") d.splashEnabled = e.target.checked;
    if (id === "animSplashPreset") d.splashPreset = e.target.value;
    if (id === "animSplashDur") d.splashDurationMs = Number(e.target.value);
    if (id === "animSplashBg") d.splashBg = e.target.value;
    if (id === "animPageStyle") d.pageStyle = e.target.value;
    if (id === "animPageDur") d.pageDurationMs = Number(e.target.value);
    if (id === "animModalSmooth") d.modalSmooth = e.target.checked;
    if (id === "animBtnPress") d.btnPress = e.target.checked;
    if (id === "animRipple") d.ripple = e.target.checked;
    if (id === "animHoverLift") d.hoverLift = e.target.checked;
    if (id === "animScrollEn") d.scrollEnabled = e.target.checked;
    if (id === "animScrollProg") d.scrollProgressBar = e.target.checked;
    if (id === "animScrollStyle") d.scrollStyle = e.target.value;
    if (id === "animScrollDur") d.scrollDurationMs = Number(e.target.value);
    if (id === "animBgEffect") d.bgEffect = e.target.value;
    if (id === "animBgSpeed") d.bgSpeedSec = Number(e.target.value);
    if (id === "animBgGlow") d.bgGlowOpacity = Number(e.target.value);
    if (e.target.dataset.animLock) {
      const set = new Set(animState.globalDoc.mandatoryLocks || []);
      if (e.target.checked) set.add(e.target.dataset.animLock); else set.delete(e.target.dataset.animLock);
      animState.globalDoc.mandatoryLocks = Array.from(set);
    }
    applyAnimationConfig(d);
    renderAnimStudio();
  });
}

export function initAnimationEngine() {
  try {
    const cachedG = JSON.parse(localStorage.getItem(ANIM_GLOBAL_CACHE_KEY) || "null");
    if (cachedG) animState.globalDoc = cachedG;
    const savedI = JSON.parse(localStorage.getItem(ANIM_LOCAL_KEY) || "null");
    if (savedI) { animState.individualConfig = savedI; animState.draftConfig = { ...DEFAULT_ANIM_CONFIG, ...savedI }; }
  } catch (_) {}

  applyAnimationConfig(resolveEffectiveAnimConfig(animState.globalDoc, animState.individualConfig));
  wireGlobalScrollAndRipple();
  subscribeGlobalAnimations();
  renderAnimStudio();
  wireAnimStudioEvents();

  window.__dineflowAnim = {
    animateCounter,
    syncRestaurant(restId, isOwner, uiConfig) {
      animState.restaurantId = restId || "";
      animState.isOwner = Boolean(isOwner);
      if (uiConfig && uiConfig.animJson) {
        try {
          animState.individualConfig = JSON.parse(uiConfig.animJson);
          animState.draftConfig = { ...DEFAULT_ANIM_CONFIG, ...animState.individualConfig };
          applyAnimationConfig(resolveEffectiveAnimConfig(animState.globalDoc, animState.individualConfig));
        } catch (_) {}
      }
      renderAnimStudio();
    }
  };
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAnimationEngine);
} else {
  initAnimationEngine();
}
