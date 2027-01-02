// ================================================================
// DineFlow Ultimate Admin Design Studio v51 — User-Friendly Controller
// Features: Beginner/Advanced Mode, 8 One-Click Brand Kits, 50 Themes,
// Visual Card/Button/Input/Gradient/Pattern/Effect Tiles, 60 Accents
// + HEX/RGB/HSL + Auto-Fix Contrast, 24 Fonts, Surface Overrides,
// Custom Theme Rename/Duplicate/Delete, 3-Stop Gradients, Favorites,
// Compressed Image Upload, Live Slider Readouts, Drag-Drop Widgets,
// 10 Languages, Surprise Me, Undo/Redo, Mini Live Device Preview &
// Share App with QR + WhatsApp!
// ================================================================

import {
  STUDIO_THEMES,
  BRAND_KITS,
  ACCENT_SWATCHES,
  FONT_FAMILIES,
  SOLID_BACKGROUNDS,
  GRADIENT_PRESETS,
  BUILTIN_IMAGE_COLLECTIONS,
  PATTERN_PRESETS,
  VISUAL_EFFECTS,
  CARD_STYLES,
  BUTTON_STYLES,
  INPUT_STYLES,
  LAYOUT_PRESETS,
  STUDIO_WIDGETS,
  SETTINGS_SEARCH_INDEX,
  isValidHex,
  hexToRgbString,
  hexToHslString,
  getContrastRatio,
  pickAccessibleTextColor,
  loadGoogleFont
} from "./rms-studio-themes.js";
import {
  STUDIO_LOGOS,
  DEFAULT_LOGO_ID,
  resolveLogoUrl
} from "./rms-logos.js";
import {
  SUPPORTED_LANGUAGES,
  getLang,
  setLang,
  getLocalePrefs,
  saveLocalePrefs
} from "./rms-i18n.js";
import { saveRestaurantUiConfig } from "./rms-data.js";

const STUDIO_STORAGE_KEY = "dineflow_studio_config_v2";
const CUSTOM_BG_LOCAL_KEY = "dineflow_studio_custom_bg_v1";
const CUSTOM_THEMES_KEY = "dineflow_studio_custom_themes_v1";
const FAV_THEMES_KEY = "dineflow_studio_fav_themes_v1";
const FAV_GRADS_KEY = "dineflow_studio_fav_grads_v1";

export const DEFAULT_STUDIO_CONFIG = {
  themeId: "obsidian_dark",
  mode: "dark",
  tokens: { ...STUDIO_THEMES[0].tokens },
  statusColors: {
    success: "#38C98A",
    warning: "#FFB547",
    error: "#FF5C5C",
    info: "#38BDF8"
  },
  bgMode: "solid", // "solid" | "gradient" | "image"
  bgSolid: "#0B0D10",
  bgGradient: { dir: "135deg", c1: "#0B0D10", c2: "#4A3508", c3: "#0B0D10", stops: 2 },
  bgImage: { presetId: "none", hasLocalCustom: false, size: "cover", pos: "center", opacity: 100, blur: 0, overlay: 25 },
  bgPattern: "none",
  visualEffect: "none",
  surfaceOverrides: {}, // { header, sidebar, card, footer, login, modal, bottomNav }
  fontFamily: "Plus Jakarta Sans",
  headingFont: "Plus Jakarta Sans",
  fontSizePx: 15,
  fontWeight: 500,
  lineHeight: 1.5,
  letterSpacingPx: 0,
  cardStyle: "modern",
  buttonStyle: "rounded",
  inputStyle: "standard",
  borderRadiusPx: 16,
  borderWidthPx: 1,
  cardPaddingPx: 18,
  layoutPreset: "modern_dashboard",
  contentMaxWidthPx: 1240,
  headerHeightPx: 64,
  navIconOnly: false,
  navCompact: false,
  navGlassStyle: "liquid", // "liquid" | "apple" | "frosted" | "pill" | "solid" | "minimal" | "neon"
  navShape: "floating", // "floating" | "full"
  navGlassBlurPx: 14,
  navGlassOpacityPct: 58,
  navGlassGlowPct: 65,
  animIntensity: "normal",
  brandName: "DineFlow",
  logoId: DEFAULT_LOGO_ID,
  customLogoUrl: "",
  logoSizePx: 32,
  footerText: "Turning honest plate feedback into better kitchens.",
  footerAlign: "center",
  loginWelcomeText: "Welcome back to DineFlow",
  widgetsOrder: STUDIO_WIDGETS.map(w => w.id),
  hiddenWidgets: []
};

const studioState = {
  config: structuredClone(DEFAULT_STUDIO_CONFIG),
  savedSnapshot: structuredClone(DEFAULT_STUDIO_CONFIG),
  undoStack: [],
  redoStack: [],
  activeTab: "quick",
  themeGroupFilter: "all",
  logoCatFilter: "All",
  beginnerMode: true,
  searchQuery: "",
  previewDevice: "mobile",
  bgTargetSurface: "main",
  recentChanges: [],
  kitCycleIdx: 0,
  dragWidgetId: "",
  restaurantId: "",
  isOwner: false,
  unsaved: false
};

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toast(msg, type = "info") {
  if (typeof window.__dineflowToast === "function") window.__dineflowToast(msg, type);
}

function getLocalCustomBg() {
  try { return localStorage.getItem(CUSTOM_BG_LOCAL_KEY) || ""; } catch (_) { return ""; }
}
function setLocalCustomBg(dataUrl) {
  try {
    if (dataUrl) localStorage.setItem(CUSTOM_BG_LOCAL_KEY, dataUrl);
    else localStorage.removeItem(CUSTOM_BG_LOCAL_KEY);
  } catch (_) {}
}

function getCustomThemes() {
  try { return JSON.parse(localStorage.getItem(CUSTOM_THEMES_KEY) || "[]"); } catch (_) { return []; }
}
function saveCustomThemes(list) {
  try { localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(list)); } catch (_) {}
}
function getFavSet(key) {
  try { return new Set(JSON.parse(localStorage.getItem(key) || "[]")); } catch (_) { return new Set(); }
}
function saveFavSet(key, set) {
  try { localStorage.setItem(key, JSON.stringify(Array.from(set))); } catch (_) {}
}
function getFavGrads() {
  try { return JSON.parse(localStorage.getItem(FAV_GRADS_KEY) || "[]"); } catch (_) { return []; }
}
function saveFavGrads(list) {
  try { localStorage.setItem(FAV_GRADS_KEY, JSON.stringify(list.slice(0, 12))); } catch (_) {}
}

function trackRecent(label, tab) {
  studioState.recentChanges = [
    { label, tab },
    ...studioState.recentChanges.filter(x => x.label !== label)
  ].slice(0, 4);
}

function pushUndo(label = "", tab = "") {
  studioState.undoStack.push(structuredClone(studioState.config));
  if (studioState.undoStack.length > 30) studioState.undoStack.shift();
  studioState.redoStack = [];
  studioState.unsaved = true;
  if (label) trackRecent(label, tab || studioState.activeTab);
}

function updateLiveReadout(key, text) {
  const el = document.querySelector(`[data-live-val="${key}"]`);
  if (el) el.textContent = text;
}

function buildGradientCss(g) {
  const stops = Number(g.stops) === 3 && g.c3
    ? `${g.c1}, ${g.c2}, ${g.c3}`
    : `${g.c1}, ${g.c2}`;
  return `linear-gradient(${g.dir || "135deg"}, ${stops})`;
}

export function applyStudioConfig(cfg) {
  const c = {
    ...DEFAULT_STUDIO_CONFIG,
    ...(cfg || {}),
    tokens: { ...DEFAULT_STUDIO_CONFIG.tokens, ...(cfg?.tokens || {}) },
    statusColors: { ...DEFAULT_STUDIO_CONFIG.statusColors, ...(cfg?.statusColors || {}) },
    bgGradient: { ...DEFAULT_STUDIO_CONFIG.bgGradient, ...(cfg?.bgGradient || {}) },
    bgImage: { ...DEFAULT_STUDIO_CONFIG.bgImage, ...(cfg?.bgImage || {}) },
    surfaceOverrides: { ...(cfg?.surfaceOverrides || {}) }
  };
  studioState.config = c;

  const root = document.documentElement;
  if (c.mode === "light") root.setAttribute("data-theme", "light");
  else root.removeAttribute("data-theme");

  const t = c.tokens;
  const cardBg = c.surfaceOverrides.card || t.card;
  root.style.setProperty("--bg", t.bg);
  root.style.setProperty("--surface", cardBg);
  root.style.setProperty("--surface-elevated", cardBg);
  root.style.setProperty("--bg-subtle", t.inputBg);
  root.style.setProperty("--accent", t.accent);
  root.style.setProperty("--text", t.text);
  root.style.setProperty("--text-secondary", t.textMuted);
  root.style.setProperty("--text-muted", t.textMuted);
  root.style.setProperty("--border", t.border);
  root.style.setProperty("--border-strong", t.border);
  root.style.setProperty("--radius-lg", `${c.borderRadiusPx}px`);
  root.style.setProperty("--max-width", `${c.contentMaxWidthPx}px`);
  root.style.setProperty("--success", c.statusColors.success);
  root.style.setProperty("--warn", c.statusColors.warning);
  root.style.setProperty("--danger", c.statusColors.error);
  root.style.setProperty("--df-card-pad", `${c.cardPaddingPx}px`);
  root.style.setProperty("--df-border-w", `${c.borderWidthPx}px`);

  loadGoogleFont(c.fontFamily);
  loadGoogleFont(c.headingFont);
  const indicFallback = ", 'Noto Sans Telugu', 'Noto Sans Devanagari', 'Noto Sans', system-ui, -apple-system, sans-serif";
  const fontStack = c.fontFamily === "System Default" ? "system-ui, -apple-system, sans-serif" : `'${c.fontFamily}'${indicFallback}`;
  const headingStack = c.headingFont === "System Default" ? fontStack : `'${c.headingFont}'${indicFallback}`;
  document.body.style.fontFamily = fontStack;
  document.body.style.fontSize = `${c.fontSizePx}px`;
  document.body.style.fontWeight = String(c.fontWeight);
  document.body.style.lineHeight = String(c.lineHeight);
  document.body.style.letterSpacing = `${c.letterSpacingPx}px`;
  root.style.setProperty("--font-display", headingStack);

  // Main background
  let bgCss = t.bg;
  if (c.bgMode === "solid") {
    bgCss = c.bgSolid || t.bg;
  } else if (c.bgMode === "gradient") {
    bgCss = buildGradientCss(c.bgGradient);
  } else if (c.bgMode === "image") {
    const localImg = c.bgImage.hasLocalCustom ? getLocalCustomBg() : "";
    if (localImg && localImg.startsWith("data:image/")) {
      const ov = (c.bgImage.overlay || 0) / 100;
      bgCss = `linear-gradient(rgba(0,0,0,${ov}), rgba(0,0,0,${ov})), url("${localImg}") ${c.bgImage.pos || "center"} / ${c.bgImage.size || "cover"} no-repeat fixed`;
    } else {
      const preset = BUILTIN_IMAGE_COLLECTIONS.find(x => x.id === c.bgImage.presetId);
      if (preset && preset.css) bgCss = preset.css;
    }
  }
  document.body.style.background = bgCss;

  // Dynamic body classes
  const toRemove = Array.from(document.body.classList).filter(cls =>
    cls.startsWith("df-card-") || cls.startsWith("df-btn-") || cls.startsWith("df-input-") ||
    cls.startsWith("df-pattern-") || cls.startsWith("df-fx-") || cls.startsWith("df-anim-") ||
    cls.startsWith("df-layout-") || cls.startsWith("df-nav-style-") || cls.startsWith("df-nav-shape-") ||
    cls === "df-nav-icon-only" || cls === "df-nav-compact" ||
    cls === "df-custom-pad" || cls === "df-custom-border"
  );
  toRemove.forEach(cls => document.body.classList.remove(cls));

  const validNavStyles = ["liquid", "apple", "frosted", "pill", "solid", "minimal", "neon"];
  const navGlassStyle = validNavStyles.includes(c.navGlassStyle) ? c.navGlassStyle : "liquid";
  const navShape = c.navShape === "full" ? "full" : "floating";
  const navBlur = Math.max(0, Math.min(28, Number(c.navGlassBlurPx ?? 14)));
  const navOpacity = Math.max(0.12, Math.min(0.98, Number(c.navGlassOpacityPct ?? 58) / 100));
  const navGlow = Math.max(0, Math.min(1, Number(c.navGlassGlowPct ?? 65) / 100));

  root.style.setProperty("--df-nav-blur", `${navBlur}px`);
  root.style.setProperty("--df-nav-opacity", navOpacity.toFixed(2));
  root.style.setProperty("--df-nav-glow", navGlow.toFixed(2));
  const toRgbTriplet = (hex, fallback) => {
    if (!isValidHex(hex)) return fallback;
    return String(hexToRgbString(hex)).replace(/^rgb\(\s*([^)]+?)\s*\)$/i, "$1") || fallback;
  };
  root.style.setProperty("--df-nav-rgb", toRgbTriplet(t.header, c.mode === "light" ? "255, 255, 255" : "18, 22, 29"));
  root.style.setProperty("--df-accent-rgb", toRgbTriplet(t.accent, "255, 181, 71"));

  document.body.classList.add(
    `df-card-${c.cardStyle}`,
    `df-btn-${c.buttonStyle}`,
    `df-input-${c.inputStyle}`,
    `df-pattern-${c.bgPattern}`,
    `df-fx-${c.visualEffect}`,
    `df-anim-${c.animIntensity}`,
    `df-layout-${c.layoutPreset}`,
    `df-nav-style-${navGlassStyle}`,
    `df-nav-shape-${navShape}`,
    "df-custom-pad",
    "df-custom-border"
  );
  if (c.navIconOnly) document.body.classList.add("df-nav-icon-only");
  if (c.navCompact) document.body.classList.add("df-nav-compact");

  const useGlassSurfaces = navGlassStyle !== "solid";
  // Surface overrides actually wired to real UI elements
  const headerEl = document.querySelector(".site-header");
  if (headerEl) {
    headerEl.style.minHeight = `${c.headerHeightPx}px`;
    headerEl.style.background = c.surfaceOverrides.header || (useGlassSurfaces ? "" : t.header);
  }
  const drawerEl = document.querySelector(".nav-drawer-panel");
  if (drawerEl) {
    drawerEl.style.background = c.surfaceOverrides.sidebar || (useGlassSurfaces ? "" : t.sidebar);
  }
  const bottomNavEl = document.querySelector(".bottom-nav");
  if (bottomNavEl) {
    bottomNavEl.style.background = c.surfaceOverrides.bottomNav || "";
  }
  document.querySelectorAll(".modal-sheet").forEach(m => {
    m.style.background = c.surfaceOverrides.modal || "";
  });
  document.querySelectorAll(".auth-page-view").forEach(lv => {
    lv.style.background = c.surfaceOverrides.login || "";
  });
  const footerEl = document.querySelector(".site-footer");
  if (footerEl) {
    footerEl.style.background = c.surfaceOverrides.footer || "";
    footerEl.style.textAlign = c.footerAlign || "center";
  }
  const footerCopy = document.querySelector(".footer-copy");
  if (footerCopy && c.footerText) footerCopy.textContent = c.footerText;
  const activeLogoUrl = resolveLogoUrl(c.logoId || DEFAULT_LOGO_ID, c.customLogoUrl);
  const isDefaultCloche = (c.logoId || DEFAULT_LOGO_ID) === DEFAULT_LOGO_ID && !c.customLogoUrl;
  window.__dineflowGetActiveLogoUrl = () => activeLogoUrl;

  document.querySelectorAll(".brand-icon").forEach(img => {
    img.src = activeLogoUrl;
    img.style.width = `${c.logoSizePx}px`;
    img.style.height = `${c.logoSizePx}px`;
  });
  const billLogo = document.getElementById("billBrandLogo");
  if (billLogo) billLogo.src = activeLogoUrl;

  // Dynamic browser favicon & apple-touch-icon
  document.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]').forEach(lnk => {
    if (lnk.getAttribute("href") !== activeLogoUrl) lnk.setAttribute("href", activeLogoUrl);
  });

  // Dynamic PWA manifest link so Chrome/Add-to-Home-Screen picks up the active logo & restaurant name
  try {
    const manifestLink = document.querySelector('link[rel="manifest"]');
    if (manifestLink) {
      const urlParams = new URLSearchParams(window.location.search);
      const qrSlug = (urlParams.get("restaurant") || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
      const mParams = new URLSearchParams({
        v: `${c.logoId || DEFAULT_LOGO_ID}_${(c.customLogoUrl || "").length}`
      });
      if (qrSlug) mParams.set("restaurant", qrSlug);
      const nextHref = `/manifest.json?${mParams.toString()}`;
      if (manifestLink.getAttribute("href") !== nextHref) manifestLink.setAttribute("href", nextHref);
    }
  } catch (_) {}

  // Update splash & welcome logo stages (keep animated cloche SVG for default Gold Cloche)
  document.querySelectorAll("#welcomeLogoBtn, #dfSplash .df-cloche-stage").forEach(stage => {
    const svg = stage.querySelector("svg.df-cloche-svg");
    let customImg = stage.querySelector("img.df-custom-logo-img");
    if (isDefaultCloche) {
      if (svg) svg.style.display = "";
      if (customImg) customImg.remove();
    } else {
      if (svg) svg.style.display = "none";
      if (!customImg) {
        customImg = document.createElement("img");
        customImg.className = "df-custom-logo-img";
        customImg.alt = c.brandName || "App Logo";
        stage.appendChild(customImg);
      }
      if (customImg.src !== activeLogoUrl) customImg.src = activeLogoUrl;
    }
  });

  document.querySelectorAll(".brand-name, .brand-text").forEach(el => {
    if (c.brandName) el.textContent = c.brandName;
  });
  const authTitle = document.getElementById("ownerAuthHeading");
  if (authTitle && c.loginWelcomeText && c.loginWelcomeText !== DEFAULT_STUDIO_CONFIG.loginWelcomeText) {
    authTitle.textContent = c.loginWelcomeText;
  }

  // Dashboard widgets order & visibility
  const widgetContainer = document.getElementById("rmsAnalyticsWidgets");
  if (widgetContainer) {
    const hidden = new Set(c.hiddenWidgets || []);
    c.widgetsOrder.forEach(wid => {
      const node = widgetContainer.querySelector(`[data-widget-id="${wid}"]`);
      if (node) {
        node.hidden = hidden.has(wid);
        widgetContainer.appendChild(node);
      }
    });
  }

  try { localStorage.setItem(STUDIO_STORAGE_KEY, JSON.stringify(c)); } catch (_) {}
}

function getSectionResetPatch(tab) {
  switch (tab) {
    case "themes": return { themeId: DEFAULT_STUDIO_CONFIG.themeId, mode: "dark", tokens: { ...DEFAULT_STUDIO_CONFIG.tokens } };
    case "backgrounds": return { bgMode: "solid", bgSolid: DEFAULT_STUDIO_CONFIG.bgSolid, bgGradient: { ...DEFAULT_STUDIO_CONFIG.bgGradient }, bgImage: { ...DEFAULT_STUDIO_CONFIG.bgImage }, bgPattern: "none", visualEffect: "none", surfaceOverrides: {} };
    case "colors": return { tokens: { ...DEFAULT_STUDIO_CONFIG.tokens }, statusColors: { ...DEFAULT_STUDIO_CONFIG.statusColors } };
    case "typography": return { fontFamily: DEFAULT_STUDIO_CONFIG.fontFamily, headingFont: DEFAULT_STUDIO_CONFIG.headingFont, fontSizePx: 15, fontWeight: 500, lineHeight: 1.5, letterSpacingPx: 0 };
    case "components": return { cardStyle: "modern", buttonStyle: "rounded", inputStyle: "standard", borderRadiusPx: 16, borderWidthPx: 1, cardPaddingPx: 18 };
    case "layout": return {
      layoutPreset: "modern_dashboard",
      contentMaxWidthPx: 1240,
      headerHeightPx: 64,
      navIconOnly: false,
      navCompact: false,
      navGlassStyle: "liquid",
      navShape: "floating",
      navGlassBlurPx: 14,
      navGlassOpacityPct: 58,
      navGlassGlowPct: 65,
      animIntensity: "normal"
    };
    case "widgets": return { widgetsOrder: STUDIO_WIDGETS.map(w => w.id), hiddenWidgets: [] };
    case "brand": return { brandName: "DineFlow", logoId: DEFAULT_LOGO_ID, customLogoUrl: "", logoSizePx: 32, footerText: DEFAULT_STUDIO_CONFIG.footerText, footerAlign: "center", loginWelcomeText: DEFAULT_STUDIO_CONFIG.loginWelcomeText };
    default: return null;
  }
}

function renderSlider(id, label, value, min, max, step, unit, key) {
  return `
    <label class="studio-slider-row">
      <div class="studio-slider-head">
        <span>${label}</span>
        <strong data-live-val="${key}">${value}${unit}</strong>
      </div>
      <input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">
    </label>
  `;
}

function renderShareQr() {
  const box = document.getElementById("stShareQrBox");
  if (!box || box.childElementCount > 0) return;
  if (typeof window.QRCode === "function") {
    try {
      new window.QRCode(box, {
        text: window.location.origin,
        width: 150,
        height: 150,
        colorDark: "#0B0D10",
        colorLight: "#FFFFFF"
      });
    } catch (_) {}
  }
}

function renderStudio() {
  const root = document.getElementById("rmsStudioMount");
  if (!root) return;
  const c = studioState.config;
  const q = studioState.searchQuery.trim().toLowerCase();
  const allThemes = [...STUDIO_THEMES, ...getCustomThemes()];
  const favThemes = getFavSet(FAV_THEMES_KEY);

  const beginnerTabs = [
    { id: "quick", label: "⚡ Quick Looks" },
    { id: "themes", label: "🎨 Themes (50)" },
    { id: "backgrounds", label: "🖼️ Backgrounds" },
    { id: "colors", label: "🎯 Colours" },
    { id: "share", label: "🔗 Share App" }
  ];
  const advancedTabs = [
    { id: "quick", label: "⚡ Quick Looks" },
    { id: "themes", label: "🎨 Themes (50)" },
    { id: "backgrounds", label: "🖼️ Backgrounds" },
    { id: "colors", label: "🎯 Colours (60)" },
    { id: "typography", label: "🔤 Fonts (24)" },
    { id: "components", label: "🃏 Cards & Buttons" },
    { id: "layout", label: "📐 Layout & Nav" },
    { id: "widgets", label: "📊 Widgets (14)" },
    { id: "localization", label: "🌐 Language (10)" },
    { id: "brand", label: "🏷️ Brand & Login" },
    { id: "share", label: "🔗 Share App" }
  ];
  const tabs = studioState.beginnerMode ? beginnerTabs : advancedTabs;
  if (!tabs.some(tb => tb.id === studioState.activeTab)) studioState.activeTab = "quick";

  const contrast = getContrastRatio(c.tokens.text, c.tokens.bg);
  const contrastBadge = contrast >= 4.5
    ? `<span class="rms-pill is-ok">Readable (${contrast}:1)</span>`
    : `<span class="rms-pill is-bad">Low Contrast (${contrast}:1)</span>`;

  const searchHits = q
    ? SETTINGS_SEARCH_INDEX.filter(item =>
        item.keywords.includes(q) || item.label.toLowerCase().includes(q)
      )
    : [];

  let bodyHtml = "";

  if (studioState.activeTab === "quick") {
    bodyHtml = `
      <div class="panel">
        <div class="studio-section-head">
          <h4>One-Click Complete Brand Kits</h4>
          <button type="button" class="btn btn-sm btn-primary" id="stSurpriseBtn">✨ Surprise Me</button>
        </div>
        <p class="studio-tip">Tap any kit to instantly style the entire app — theme, background, font, cards, buttons &amp; corners in one click.</p>
        <div class="studio-kit-grid">
          ${BRAND_KITS.map(kit => {
            const kt = STUDIO_THEMES.find(x => x.id === kit.patch.themeId);
            const barBg = kt ? `linear-gradient(90deg, ${kt.tokens.bg}, ${kt.tokens.accent})` : "#FFB547";
            return `
              <button type="button" class="studio-kit-card ${c.themeId === kit.patch.themeId ? "is-active" : ""}" data-st-kit="${esc(kit.id)}">
                <div class="studio-kit-top">
                  <strong style="font-size:13.5px;">${kit.icon} ${esc(kit.name)}</strong>
                </div>
                <div class="studio-kit-bar" style="background:${barBg};"></div>
                <span class="studio-kit-desc">${esc(kit.desc)}</span>
              </button>
            `;
          }).join("")}
        </div>
      </div>
    `;
  } else if (studioState.activeTab === "themes") {
    const filteredThemes = allThemes.filter(th => {
      if (studioState.themeGroupFilter === "fav" && !favThemes.has(th.id)) return false;
      if (!["all", "fav"].includes(studioState.themeGroupFilter) && th.group !== studioState.themeGroupFilter) return false;
      if (q && !th.name.toLowerCase().includes(q)) return false;
      return true;
    });
    bodyHtml = `
      <div class="panel">
        <div class="studio-section-head">
          <h4>Theme Library (${allThemes.length} Themes)</h4>
          <button type="button" class="btn btn-sm btn-ghost" data-st-reset-sec="themes">Reset Themes</button>
        </div>
        <p class="studio-tip">Tap a card to apply instantly. Use ★ to favorite your top themes.</p>
        <div class="rms-tabs">
          ${[["all", "All (50+)"], ["dark", "Dark (15)"], ["light", "Light (10)"], ["colourful", "Colourful (10)"], ["restaurant", "Restaurant (15)"], ["fav", "★ Favorites"], ["custom", "Custom"]].map(([gid, glbl]) =>
            `<button type="button" class="rms-tab-btn ${studioState.themeGroupFilter === gid ? "is-active" : ""}" data-st-tgroup="${gid}">${glbl}</button>`
          ).join("")}
        </div>
        <div class="studio-theme-grid">
          ${filteredThemes.map(th => `
            <div class="studio-theme-card ${c.themeId === th.id ? "is-active" : ""}" data-st-apply-theme="${esc(th.id)}">
              <div class="studio-theme-thumb" style="background:${esc(th.tokens.bg)};border-color:${esc(th.tokens.border)};">
                <div style="height:8px;width:62%;border-radius:4px;background:${esc(th.tokens.accent)};"></div>
                <div class="studio-theme-dots">
                  <span style="background:${esc(th.tokens.card)};border:1px solid rgba(255,255,255,0.2);"></span>
                  <span style="background:${esc(th.tokens.primary)};"></span>
                  <span style="background:${esc(th.tokens.secondary)};"></span>
                </div>
              </div>
              <div class="rms-summary-row" style="align-items:center;">
                <strong style="font-size:11.5px;color:var(--text);">${esc(th.name)}</strong>
                <button type="button" class="link-btn" data-st-fav-theme="${esc(th.id)}" title="Favorite">${favThemes.has(th.id) ? "★" : "☆"}</button>
              </div>
              ${th.group === "custom" ? `
                <div class="studio-theme-actions">
                  <button type="button" class="studio-mini-icon-btn" data-st-ren-theme="${esc(th.id)}" title="Rename">✏️</button>
                  <button type="button" class="studio-mini-icon-btn" data-st-dup-theme="${esc(th.id)}" title="Duplicate">📄</button>
                  <button type="button" class="studio-mini-icon-btn" data-st-del-theme="${esc(th.id)}" title="Delete">🗑️</button>
                </div>
              ` : ""}
            </div>
          `).join("") || `<div class="empty-state">No themes match this filter yet.</div>`}
        </div>
        <div class="rms-actions" style="margin-top:14px;">
          <button type="button" class="btn btn-sm btn-primary" id="stCreateCustomThemeBtn">+ Save Current as Custom Theme</button>
          <button type="button" class="btn btn-sm btn-secondary" id="stExportThemeBtn">Export JSON</button>
          <label class="btn btn-sm btn-secondary" style="cursor:pointer;">Import JSON<input type="file" id="stImportThemeInput" accept=".json" hidden></label>
        </div>
      </div>
    `;
  } else if (studioState.activeTab === "backgrounds") {
    const favGrads = getFavGrads();
    const curSurf = studioState.bgTargetSurface || "main";
    const curSurfVal = c.surfaceOverrides[curSurf] || c.tokens.bg;
    bodyHtml = `
      <div class="rms-grid-2">
        <div class="panel stack-form">
          <div class="studio-section-head">
            <h4>Background Mode &amp; Solid Colours</h4>
            <button type="button" class="btn btn-sm btn-ghost" data-st-reset-sec="backgrounds">Reset</button>
          </div>
          <div class="field-row">
            <label class="field"><span>Apply To Surface</span>
              <select id="stBgSurfaceSel">
                ${[["main", "Main App"], ["header", "Header"], ["sidebar", "Sidebar / Drawer"], ["card", "Cards"], ["bottomNav", "Bottom Nav"], ["footer", "Footer"], ["login", "Login Screen"], ["modal", "Modals"]].map(([k, v]) => `<option value="${k}" ${curSurf === k ? "selected" : ""}>${v}</option>`).join("")}
              </select>
            </label>
            <label class="field"><span>Background Mode</span>
              <select id="stBgModeSel">
                <option value="solid" ${c.bgMode === "solid" ? "selected" : ""}>Solid Colour</option>
                <option value="gradient" ${c.bgMode === "gradient" ? "selected" : ""}>Gradient</option>
                <option value="image" ${c.bgMode === "image" ? "selected" : ""}>Image / Texture</option>
              </select>
            </label>
          </div>
          ${curSurf !== "main" ? `
            <div class="rms-row-card">
              <div class="rms-row-main"><strong>Custom colour for ${esc(curSurf)}</strong><div class="rms-row-sub">Overrides theme colour for this area only</div></div>
              <div class="rms-actions">
                <input id="stSurfaceColorInp" type="color" value="${esc(isValidHex(curSurfVal) ? curSurfVal : "#14171C")}" style="width:42px;height:36px;padding:2px;">
                <button type="button" class="btn btn-sm btn-ghost" id="stResetSurfaceBtn">Clear</button>
              </div>
            </div>
          ` : ""}
          <p class="studio-tip">16 Solid Backgrounds:</p>
          <div class="studio-swatch-grid">
            ${SOLID_BACKGROUNDS.map(sb => `<button type="button" class="studio-swatch ${c.bgSolid === sb.hex && c.bgMode === "solid" ? "is-active" : ""}" style="background:${sb.hex};" title="${sb.name}" data-st-solid="${sb.hex}"></button>`).join("")}
          </div>

          <h4 style="margin-top:8px;">20 Gradient Presets</h4>
          <div class="studio-tile-grid is-4">
            ${GRADIENT_PRESETS.map(g => `<button type="button" class="studio-tile" data-st-grad-preset="${g.id}"><div class="studio-tile-swatch" style="background:linear-gradient(${g.dir}, ${g.c1}, ${g.c2});"></div><span>${esc(g.name)}</span></button>`).join("")}
          </div>

          ${!studioState.beginnerMode ? `
            <h4 style="margin-top:8px;">Custom Gradient Builder (2 or 3 Stops)</h4>
            <div class="field-row">
              <label class="field"><span>Direction</span>
                <select id="stGradDir">${["135deg", "90deg", "180deg", "45deg", "225deg", "to right", "to bottom"].map(d => `<option value="${d}" ${c.bgGradient.dir === d ? "selected" : ""}>${d}</option>`).join("")}</select>
              </label>
              <label class="field"><span>Stops</span>
                <select id="stGradStops"><option value="2" ${Number(c.bgGradient.stops) !== 3 ? "selected" : ""}>2 Colours</option><option value="3" ${Number(c.bgGradient.stops) === 3 ? "selected" : ""}>3 Colours</option></select>
              </label>
            </div>
            <div class="rms-actions">
              <input id="stGradC1" type="color" value="${esc(c.bgGradient.c1)}" title="Start Colour" style="width:44px;height:40px;padding:2px;">
              <input id="stGradC2" type="color" value="${esc(c.bgGradient.c2)}" title="Middle / End Colour" style="width:44px;height:40px;padding:2px;">
              ${Number(c.bgGradient.stops) === 3 ? `<input id="stGradC3" type="color" value="${esc(c.bgGradient.c3 || "#0B0D10")}" title="End Colour" style="width:44px;height:40px;padding:2px;">` : ""}
              <button type="button" class="btn btn-sm btn-secondary" id="stSaveFavGradBtn">★ Save Gradient</button>
            </div>
            ${favGrads.length ? `<div class="studio-tile-grid is-4">${favGrads.map((fg, i) => `<button type="button" class="studio-tile" data-st-fav-grad="${i}"><div class="studio-tile-swatch" style="background:${buildGradientCss(fg)};"></div><span>Fav #${i + 1}</span></button>`).join("")}</div>` : ""}
          ` : ""}
        </div>

        <div class="panel stack-form">
          <h4>16 Built-in Textures &amp; Photo Upload</h4>
          <div class="studio-tile-grid">
            ${BUILTIN_IMAGE_COLLECTIONS.map(im => `<button type="button" class="studio-tile ${c.bgMode === "image" && c.bgImage.presetId === im.id && !c.bgImage.hasLocalCustom ? "is-active" : ""}" data-st-img-preset="${im.id}"><div class="studio-tile-swatch" style="${im.css ? `background:${im.css};` : "background:#14171C;"}"></div><span>${esc(im.name)}</span></button>`).join("")}
          </div>
          <label class="field" style="margin-top:8px;"><span>Upload Custom Background Photo (auto-compressed)</span>
            <input id="stImgUploadInput" type="file" accept="image/*">
          </label>
          ${c.bgImage.hasLocalCustom ? `<button type="button" class="btn btn-sm btn-ghost" id="stClearCustomImgBtn">Remove Uploaded Photo</button>` : ""}
          ${renderSlider("stImgOverlay", "Photo Overlay Darkness", c.bgImage.overlay, 0, 85, 5, "%", "overlay")}

          <h4 style="margin-top:8px;">12 Pattern Overlays</h4>
          <div class="studio-tile-grid is-4">
            ${PATTERN_PRESETS.map(p => `<button type="button" class="studio-tile ${c.bgPattern === p.id ? "is-active" : ""}" data-st-pattern="${p.id}"><span>${esc(p.name)}</span></button>`).join("")}
          </div>

          <h4 style="margin-top:8px;">12 Visual Effects</h4>
          <div class="studio-tile-grid is-4">
            ${VISUAL_EFFECTS.map(fx => `<button type="button" class="studio-tile ${c.visualEffect === fx.id ? "is-active" : ""}" data-st-fx="${fx.id}"><span>${esc(fx.name)}</span></button>`).join("")}
          </div>
        </div>
      </div>
    `;
  } else if (studioState.activeTab === "colors") {
    bodyHtml = `
      <div class="rms-grid-2">
        <div class="panel stack-form">
          <div class="studio-section-head">
            <h4>60 Accent Colour Presets</h4>
            ${contrastBadge}
          </div>
          <p class="studio-tip">Tap any colour swatch for instant brand styling. Use <strong>Auto-Fix Contrast</strong> if text ever looks hard to read.</p>
          <div class="studio-swatch-grid">
            ${ACCENT_SWATCHES.map(sw => `<button type="button" class="studio-swatch ${c.tokens.accent.toLowerCase() === sw.hex.toLowerCase() ? "is-active" : ""}" style="background:${sw.hex};" title="${sw.name} (${sw.hex})" data-st-accent="${sw.hex}"></button>`).join("")}
          </div>
          <div class="rms-row-card" style="margin-top:8px;">
            <div class="rms-row-main">
              <strong>Accent: <code>${esc(c.tokens.accent)}</code></strong>
              <div class="rms-row-sub">${esc(hexToRgbString(c.tokens.accent))} · ${esc(hexToHslString(c.tokens.accent))}</div>
            </div>
            <button type="button" class="btn btn-sm btn-primary" id="stAutoContrastBtn">Auto-Fix Contrast</button>
          </div>
        </div>
        <div class="panel stack-form">
          <div class="studio-section-head">
            <h4>Exact Colour Picker &amp; HEX</h4>
            <button type="button" class="btn btn-sm btn-ghost" data-st-reset-sec="colors">Reset</button>
          </div>
          ${[["accent", "Accent Colour"], ["bg", "Background"], ["card", "Card Surface"], ["text", "Primary Text"], ["sidebar", "Sidebar / Drawer"], ["header", "Header Bar"]].map(([tok, lbl]) => `
            <div class="field">
              <span>${lbl}</span>
              <div class="studio-hex-row">
                <input type="color" data-st-tok="${tok}" value="${esc(isValidHex(c.tokens[tok]) ? c.tokens[tok] : "#FFB547")}">
                <input type="text" data-st-tok-hex="${tok}" value="${esc(c.tokens[tok])}" maxlength="7" placeholder="#FFB547">
              </div>
            </div>
          `).join("")}
          ${!studioState.beginnerMode ? `
            <div class="field-row">
              <label class="field"><span>Success</span><input type="color" data-st-status="success" value="${esc(c.statusColors.success)}" style="height:40px;padding:3px;"></label>
              <label class="field"><span>Warning</span><input type="color" data-st-status="warning" value="${esc(c.statusColors.warning)}" style="height:40px;padding:3px;"></label>
            </div>
            <div class="field-row">
              <label class="field"><span>Error</span><input type="color" data-st-status="error" value="${esc(c.statusColors.error)}" style="height:40px;padding:3px;"></label>
              <label class="field"><span>Info</span><input type="color" data-st-status="info" value="${esc(c.statusColors.info)}" style="height:40px;padding:3px;"></label>
            </div>
          ` : ""}
        </div>
      </div>
    `;
  } else if (studioState.activeTab === "typography") {
    bodyHtml = `
      <div class="panel stack-form">
        <div class="studio-section-head">
          <h4>Typography Studio (24 Fonts + Telugu/Hindi Fallbacks)</h4>
          <button type="button" class="btn btn-sm btn-ghost" data-st-reset-sec="typography">Reset</button>
        </div>
        <p class="studio-tip">Tap a font card to preview it across the whole app immediately.</p>
        <div class="studio-font-grid">
          ${FONT_FAMILIES.map(f => `<button type="button" class="studio-font-card ${c.fontFamily === f ? "is-active" : ""}" data-st-font="${esc(f)}"><div class="studio-font-sample" style="font-family:'${esc(f)}',sans-serif;">Aa Bb</div><div class="studio-font-name">${esc(f)}</div></button>`).join("")}
        </div>
        <div class="field-row" style="margin-top:10px;">
          <label class="field"><span>Heading Font</span>
            <select id="stHeadingFontSel">${FONT_FAMILIES.map(f => `<option value="${esc(f)}" ${c.headingFont === f ? "selected" : ""}>${esc(f)}</option>`).join("")}</select>
          </label>
          <label class="field"><span>Font Weight</span>
            <select id="stFontWeight">${[400, 500, 600, 700].map(w => `<option value="${w}" ${Number(c.fontWeight) === w ? "selected" : ""}>${w}</option>`).join("")}</select>
          </label>
        </div>
        <div class="field-row">
          ${renderSlider("stFontSize", "Base Font Size", c.fontSizePx, 13, 19, 1, "px", "fontSize")}
          ${renderSlider("stLineHeight", "Line Height", c.lineHeight, 1.2, 1.9, 0.05, "", "lineHeight")}
        </div>
        ${renderSlider("stLetterSpacing", "Letter Spacing", c.letterSpacingPx, -0.5, 2, 0.1, "px", "letterSpacing")}
      </div>
    `;
  } else if (studioState.activeTab === "components") {
    bodyHtml = `
      <div class="panel stack-form">
        <div class="studio-section-head">
          <h4>Cards (12), Buttons (10) &amp; Inputs (6)</h4>
          <button type="button" class="btn btn-sm btn-ghost" data-st-reset-sec="components">Reset</button>
        </div>
        <h4>Card Style</h4>
        <div class="studio-tile-grid is-4">
          ${CARD_STYLES.map(s => `<button type="button" class="studio-tile ${c.cardStyle === s ? "is-active" : ""}" data-st-card="${s}"><span>${s}</span></button>`).join("")}
        </div>
        <h4 style="margin-top:6px;">Button Style</h4>
        <div class="studio-tile-grid is-4">
          ${BUTTON_STYLES.map(s => `<button type="button" class="studio-tile ${c.buttonStyle === s ? "is-active" : ""}" data-st-btn="${s}"><span>${s}</span></button>`).join("")}
        </div>
        <h4 style="margin-top:6px;">Input Style</h4>
        <div class="studio-tile-grid is-4">
          ${INPUT_STYLES.map(s => `<button type="button" class="studio-tile ${c.inputStyle === s ? "is-active" : ""}" data-st-input="${s}"><span>${s}</span></button>`).join("")}
        </div>
        <div class="field-row" style="margin-top:8px;">
          ${renderSlider("stRadiusRange", "Corner Roundness", c.borderRadiusPx, 2, 28, 1, "px", "radius")}
          ${renderSlider("stCardPadRange", "Card Padding", c.cardPaddingPx, 10, 30, 1, "px", "cardPad")}
        </div>
        ${renderSlider("stBorderWRange", "Border Thickness", c.borderWidthPx, 0, 3, 1, "px", "borderW")}
      </div>
    `;
  } else if (studioState.activeTab === "layout") {
    bodyHtml = `
      <div class="panel stack-form">
        <div class="studio-section-head">
          <h4>Layout Presets (12), Navigation &amp; Motion</h4>
          <button type="button" class="btn btn-sm btn-ghost" data-st-reset-sec="layout">Reset</button>
        </div>
        <div class="studio-tile-grid is-4">
          ${LAYOUT_PRESETS.map(l => `<button type="button" class="studio-tile ${c.layoutPreset === l.id ? "is-active" : ""}" data-st-layout="${l.id}"><span>${esc(l.name)}</span></button>`).join("")}
        </div>
        <div class="studio-nav-glass-panel">
          <div class="studio-section-head">
            <h4>Liquid Glass Navigation Bar</h4>
            <span class="rms-pill is-ok">Header · Bottom Nav · Drawer</span>
          </div>
          <p class="studio-tip">Smooth GPU-friendly glass styling across your bottom navigation bar, top header, and slide-out menu drawer. Syncs globally when Admin publishes Global Design.</p>
          <div class="studio-tile-grid">
            ${[
              ["liquid", "Liquid Glass"],
              ["apple", "Apple Glass"],
              ["frosted", "Frosted"],
              ["pill", "Floating Pill"],
              ["solid", "Solid Bar"],
              ["minimal", "Minimal Clear"],
              ["neon", "Neon Edge"]
            ].map(([id, label]) => `<button type="button" class="studio-tile ${(c.navGlassStyle || "liquid") === id ? "is-active" : ""}" data-st-navstyle="${id}"><span>${esc(label)}</span></button>`).join("")}
          </div>
          <div class="studio-nav-shape-row" role="group" aria-label="Navigation Bar Shape">
            <span class="studio-tip" style="margin:0;font-weight:700;">Bar Shape</span>
            <div class="rms-actions">
              <button type="button" class="btn btn-sm ${(c.navShape || "floating") === "floating" ? "btn-primary" : "btn-secondary"}" data-st-navshape="floating">Floating Pill</button>
              <button type="button" class="btn btn-sm ${c.navShape === "full" ? "btn-primary" : "btn-secondary"}" data-st-navshape="full">Full-Width Bar</button>
            </div>
          </div>
          <div class="field-row" style="margin-top:8px;">
            ${renderSlider("stNavBlurRange", "Blur Strength", c.navGlassBlurPx ?? 14, 0, 28, 1, "px", "navBlur")}
            ${renderSlider("stNavOpacityRange", "Glass Opacity / Tint", c.navGlassOpacityPct ?? 58, 15, 98, 1, "%", "navOpacity")}
          </div>
          ${renderSlider("stNavGlowRange", "Highlight Rim & Glow", c.navGlassGlowPct ?? 65, 0, 100, 5, "%", "navGlow")}
        </div>
        <div class="field-row" style="margin-top:8px;">
          <label class="field"><span>Animation Speed Preset</span>
            <select id="stAnimSel">${["none", "subtle", "normal", "smooth", "advanced"].map(a => `<option value="${a}" ${c.animIntensity === a ? "selected" : ""}>${a}</option>`).join("")}</select>
          </label>
          <div class="rms-perm-grid" style="margin-top:18px;">
            <label class="rms-perm-check"><input type="checkbox" id="stNavIconOnlyChk" ${c.navIconOnly ? "checked" : ""}> Icon-only Nav</label>
            <label class="rms-perm-check"><input type="checkbox" id="stNavCompactChk" ${c.navCompact ? "checked" : ""}> Compact Menu</label>
          </div>
        </div>
        <div class="field-row">
          ${renderSlider("stMaxWidthRange", "Content Width", c.contentMaxWidthPx, 960, 1560, 20, "px", "maxWidth")}
          ${renderSlider("stHeaderHRange", "Header Height", c.headerHeightPx, 52, 88, 2, "px", "headerH")}
        </div>
      </div>
    `;
  } else if (studioState.activeTab === "widgets") {
    const hidden = new Set(c.hiddenWidgets || []);
    bodyHtml = `
      <div class="panel stack-form">
        <div class="studio-section-head">
          <h4>Dashboard Widgets (14) — Drag or Tap ↑/↓</h4>
          <button type="button" class="btn btn-sm btn-ghost" data-st-reset-sec="widgets">Reset Order</button>
        </div>
        <p class="studio-tip">Uncheck to hide a widget, or drag items to rearrange your analytics dashboard.</p>
        <div class="rms-list" id="stWidgetDragList">
          ${c.widgetsOrder.map((wid, idx) => {
            const meta = STUDIO_WIDGETS.find(w => w.id === wid) || { name: wid, icon: "🧩" };
            return `
              <div class="rms-drag-item" draggable="true" data-st-wid="${esc(wid)}">
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                  <input type="checkbox" data-st-wtog="${esc(wid)}" ${hidden.has(wid) ? "" : "checked"}>
                  <span>${meta.icon} ${esc(meta.name)}</span>
                </label>
                <div class="rms-actions">
                  <button type="button" class="btn btn-sm btn-ghost" data-st-wmove="${idx}:up">↑</button>
                  <button type="button" class="btn btn-sm btn-ghost" data-st-wmove="${idx}:down">↓</button>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  } else if (studioState.activeTab === "localization") {
    const lp = getLocalePrefs();
    bodyHtml = `
      <div class="panel stack-form">
        <h4>Language &amp; Localization (10 Languages)</h4>
        <div class="field-row">
          <label class="field"><span>Default App Language</span>
            <select id="stLangSel" data-no-i18n>
              ${SUPPORTED_LANGUAGES.map(l => `<option value="${l.code}" data-no-i18n ${getLang() === l.code ? "selected" : ""}>${l.native}</option>`).join("")}
            </select>
          </label>
          <label class="field"><span>Currency</span>
            <select id="stCurrencySel">${[["INR", "INR (₹)"], ["USD", "USD ($)"], ["EUR", "EUR (€)"], ["GBP", "GBP (£)"]].map(([k, v]) => `<option value="${k}" ${lp.currency === k ? "selected" : ""}>${v}</option>`).join("")}</select>
          </label>
        </div>
        <div class="field-row">
          <label class="field"><span>Date Format</span>
            <select id="stDateFmtSel">${["dd-mm-yyyy", "mm-dd-yyyy", "yyyy-mm-dd"].map(f => `<option value="${f}" ${lp.dateFormat === f ? "selected" : ""}>${f.toUpperCase()}</option>`).join("")}</select>
          </label>
          <label class="field"><span>Time Format</span>
            <select id="stTimeFmtSel"><option value="12h" ${lp.timeFormat === "12h" ? "selected" : ""}>12-Hour (AM/PM)</option><option value="24h" ${lp.timeFormat === "24h" ? "selected" : ""}>24-Hour</option></select>
          </label>
        </div>
      </div>
    `;
  } else if (studioState.activeTab === "brand") {
    const logoCats = ["All", "Classic", "Luxury", "Kitchen", "Fresh", "Modern", "Neon"];
    const activeLogoCat = studioState.logoCatFilter || "All";
    const visibleLogos = activeLogoCat === "All"
      ? STUDIO_LOGOS
      : STUDIO_LOGOS.filter(l => l.category === activeLogoCat);
    const activeLogoUrl = resolveLogoUrl(c.logoId || DEFAULT_LOGO_ID, c.customLogoUrl);
    bodyHtml = `
      <div class="panel stack-form">
        <div class="studio-section-head">
          <h4>App Logo Gallery (${STUDIO_LOGOS.length} Designs + Upload)</h4>
          <button type="button" class="btn btn-sm btn-ghost" data-st-reset-sec="brand">Reset</button>
        </div>
        <p class="studio-tip">Updates top header, splash screen, welcome/login logo, browser icon &amp; printed bills. Super Admin can publish globally to all apps; Owners customize for their restaurant.</p>
        <div class="studio-logo-upload-row">
          <img src="${esc(activeLogoUrl)}" alt="" class="studio-logo-preview-thumb">
          <div style="flex:1 1 160px;min-width:0;">
            <strong style="display:block;font-size:13px;">Upload Custom Logo</strong>
            <span class="rms-row-sub">PNG, JPG or WebP — auto-compressed for fast loading</span>
          </div>
          <label class="btn btn-sm btn-primary" style="cursor:pointer;">
            Upload Logo
            <input type="file" id="stLogoUploadInput" accept="image/png,image/jpeg,image/webp" hidden>
          </label>
          ${c.logoId === "custom" && c.customLogoUrl ? `<button type="button" class="btn btn-sm btn-ghost" id="stRemoveCustomLogoBtn">Use Preset</button>` : ""}
        </div>
        <div class="studio-logo-cats" role="group" aria-label="Logo categories">
          ${logoCats.map(cat => `<button type="button" class="studio-logo-cat ${activeLogoCat === cat ? "is-active" : ""}" data-st-logo-cat="${cat}">${cat}</button>`).join("")}
        </div>
        <div class="studio-logo-grid">
          ${visibleLogos.map(l => `
            <button type="button" class="studio-logo-tile ${(c.logoId || DEFAULT_LOGO_ID) === l.id ? "is-active" : ""}" data-st-logo-id="${l.id}" title="${esc(l.name)}">
              <img src="${esc(l.url)}" alt="${esc(l.name)}" loading="lazy">
              <span>${esc(l.name)}</span>
            </button>
          `).join("")}
        </div>
        <div class="field-row">
          <label class="field"><span>Brand Name</span><input id="stBrandName" value="${esc(c.brandName)}"></label>
          ${renderSlider("stLogoSize", "Logo Size", c.logoSizePx, 24, 52, 1, "px", "logoSize")}
        </div>
        <label class="field"><span>Login Welcome Text</span><input id="stLoginWelcome" value="${esc(c.loginWelcomeText)}"></label>
        <div class="field-row">
          <label class="field"><span>Footer Text</span><input id="stFooterText" value="${esc(c.footerText)}"></label>
          <label class="field"><span>Footer Alignment</span>
            <select id="stFooterAlign">${["left", "center", "right"].map(a => `<option value="${a}" ${c.footerAlign === a ? "selected" : ""}>${a}</option>`).join("")}</select>
          </label>
        </div>
      </div>
    `;
  } else if (studioState.activeTab === "share") {
    const shareUrl = window.location.origin;
    const waUrl = `https://wa.me/?text=${encodeURIComponent(`Try ${c.brandName} — install or open it here: ${shareUrl}`)}`;
    bodyHtml = `
      <div class="panel stack-form">
        <h4>Share ${esc(c.brandName)} App</h4>
        <p class="studio-tip">Send this link or QR code to friends, family, staff, or other restaurant owners.</p>
        <div class="rms-row-card">
          <div class="rms-row-main"><strong>Live App Link</strong><div class="rms-row-sub">${esc(shareUrl)}</div></div>
          <div class="rms-actions">
            <button type="button" class="btn btn-sm btn-primary" id="stNativeShareBtn">Share Now</button>
            <button type="button" class="btn btn-sm btn-secondary" id="stCopyShareUrlBtn">Copy Link</button>
            <a class="btn btn-sm btn-secondary" href="${esc(waUrl)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
          </div>
        </div>
        <div class="studio-preview-qr" id="stShareQrBox"></div>
      </div>
    `;
  }

  root.innerHTML = `
    <div class="studio-topbar">
      <div class="studio-topbar-left">
        <button type="button" class="btn btn-sm btn-secondary" id="stModeToggleBtn">${studioState.beginnerMode ? "🌱 Simple Mode" : "🛠️ Advanced Mode"}</button>
        <button type="button" class="btn btn-sm btn-secondary" id="stUndoBtn" ${studioState.undoStack.length ? "" : "disabled"}>↶ Undo</button>
        <button type="button" class="btn btn-sm btn-secondary" id="stRedoBtn" ${studioState.redoStack.length ? "" : "disabled"}>↷ Redo</button>
        ${studioState.unsaved ? `<span class="studio-unsaved-dot">● Unsaved</span>` : ""}
      </div>
      <div class="studio-topbar-right">
        <button type="button" class="btn btn-sm btn-primary" id="stSaveCloudBtn">Save Design</button>
        <button type="button" class="btn btn-sm btn-secondary" id="stCancelBtn">Cancel</button>
        <button type="button" class="btn btn-sm btn-ghost" id="stResetAllBtn">Reset All</button>
      </div>
    </div>

    <div class="studio-search-row">
      <input id="stSearchInput" type="search" value="${esc(studioState.searchQuery)}" placeholder="Search anything (gold, font, glow, logo, login, share)...">
      <div class="rms-actions">
        ${[["mobile", "📱"], ["tablet", "📲"], ["laptop", "💻"], ["desktop", "🖥️"]].map(([d, ico]) =>
          `<button type="button" class="btn btn-sm ${studioState.previewDevice === d ? "btn-primary" : "btn-secondary"}" data-st-device="${d}" title="${d} preview">${ico}</button>`
        ).join("")}
      </div>
    </div>

    ${searchHits.length ? `
      <div class="studio-search-hits">
        ${searchHits.map(h => `<button type="button" class="studio-chip-btn" data-st-jump="${h.tab}">Go to ${esc(h.label)} →</button>`).join("")}
      </div>
    ` : ""}

    ${studioState.recentChanges.length ? `
      <div class="studio-recent-bar">
        <span>Recent:</span>
        ${studioState.recentChanges.map(r => `<button type="button" class="studio-chip-btn" data-st-jump="${esc(r.tab)}">${esc(r.label)}</button>`).join("")}
      </div>
    ` : ""}

    <div class="studio-tabs">
      ${tabs.map(tb => `<button type="button" class="studio-tab ${studioState.activeTab === tb.id ? "is-active" : ""}" data-st-tab="${tb.id}">${tb.label}</button>`).join("")}
    </div>

    ${bodyHtml}

    <div class="studio-preview-stage" style="margin-top:16px;">
      <div class="studio-section-head">
        <strong>Live Device Preview (${esc(studioState.previewDevice.toUpperCase())})</strong>
        ${contrastBadge}
      </div>
      <div class="studio-preview-frame is-${esc(studioState.previewDevice)}">
        <div style="padding:10px 14px;background:${esc(c.surfaceOverrides.header || c.tokens.header)};border-bottom:1px solid ${esc(c.tokens.border)};display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:14px;">${esc(c.brandName)}</strong>
          <span class="rms-pill is-ok">${esc(c.cardStyle)} · ${esc(c.buttonStyle)}</span>
        </div>
        <div style="padding:14px;">
          <div class="panel" style="margin:0 0 10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <strong style="font-size:14px;">Today's Sales</strong>
              <span style="color:${esc(c.tokens.accent)};font-weight:800;">₹24,850</span>
            </div>
            <p style="margin:0 0 10px;color:var(--text-secondary);font-size:12.5px;">${esc(c.fontFamily)} (${c.fontSizePx}px) · Radius ${c.borderRadiusPx}px</p>
            <div class="field" style="margin-bottom:10px;"><input type="text" placeholder="Sample ${esc(c.inputStyle)} input..." readonly></div>
            <div class="rms-actions">
              <button type="button" class="btn btn-sm btn-primary">Primary</button>
              <button type="button" class="btn btn-sm btn-secondary">Secondary</button>
            </div>
          </div>
          <div style="text-align:${esc(c.footerAlign)};font-size:11px;color:var(--text-muted);">${esc(c.footerText)}</div>
        </div>
      </div>
    </div>
  `;

  if (studioState.activeTab === "share") renderShareQr();
}

function compressUploadedImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        const maxW = 1080;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function wireStudioEvents() {
  const root = document.getElementById("rmsStudioMount");
  if (!root) return;

  root.addEventListener("click", async e => {
    const logoCatBtn = e.target.closest("[data-st-logo-cat]");
    if (logoCatBtn) {
      studioState.logoCatFilter = logoCatBtn.dataset.stLogoCat;
      renderStudio();
      return;
    }
    const autoSaveLogoSelection = async label => {
      try {
        if (studioState.isOwner && studioState.restaurantId) {
          const compact = {
            accent: isValidHex(studioState.config.tokens.accent) ? studioState.config.tokens.accent : "#FFB547",
            themePreset: String(studioState.config.themeId || "obsidian_dark").slice(0, 60),
            mode: studioState.config.mode === "light" ? "light" : "dark",
            fontFamily: String(studioState.config.fontFamily || "Plus Jakarta Sans").slice(0, 60),
            widgetsOrder: studioState.config.widgetsOrder.slice(0, 14),
            hiddenWidgets: studioState.config.hiddenWidgets.slice(0, 14),
            studioJson: JSON.stringify(studioState.config).slice(0, 28000)
          };
          await saveRestaurantUiConfig(studioState.restaurantId, compact);
          studioState.savedSnapshot = structuredClone(studioState.config);
          studioState.unsaved = false;
          toast(`${label} — customers scanning your QR now see it!`, "success");
          return;
        }
        const curMode = window.__dineflowGetMode ? window.__dineflowGetMode() : "";
        if (curMode === "admin" && window.__dineflowAccounts?.publishGlobalDesignNow) {
          await window.__dineflowAccounts.publishGlobalDesignNow();
          studioState.savedSnapshot = structuredClone(studioState.config);
          studioState.unsaved = false;
          toast(`${label} — published globally to all apps!`, "success");
          return;
        }
      } catch (err) {
        console.warn("Logo auto-save skipped:", err?.message || err);
      }
      toast(`${label} (saved on this device).`, "info");
    };

    const logoTile = e.target.closest("[data-st-logo-id]");
    if (logoTile) {
      const nextId = logoTile.dataset.stLogoId;
      pushUndo("App Logo", "brand");
      applyStudioConfig({ ...studioState.config, logoId: nextId, customLogoUrl: "" });
      renderStudio();
      await autoSaveLogoSelection("Logo updated");
      return;
    }
    if (e.target.id === "stRemoveCustomLogoBtn") {
      pushUndo("Reset Logo", "brand");
      applyStudioConfig({ ...studioState.config, logoId: DEFAULT_LOGO_ID, customLogoUrl: "" });
      renderStudio();
      await autoSaveLogoSelection("Switched back to preset logo");
      return;
    }
    const jump = e.target.closest("[data-st-jump]");
    if (jump) { studioState.activeTab = jump.dataset.stJump; renderStudio(); return; }

    const tabBtn = e.target.closest("[data-st-tab]");
    if (tabBtn) { studioState.activeTab = tabBtn.dataset.stTab; renderStudio(); return; }

    const resetSec = e.target.closest("[data-st-reset-sec]");
    if (resetSec) {
      const patch = getSectionResetPatch(resetSec.dataset.stResetSec);
      if (patch) { pushUndo(`Reset ${resetSec.dataset.stResetSec}`); applyStudioConfig({ ...studioState.config, ...patch }); renderStudio(); toast("Section reset to default.", "info"); }
      return;
    }

    const kitBtn = e.target.closest("[data-st-kit]");
    if (kitBtn) {
      const kit = BRAND_KITS.find(k => k.id === kitBtn.dataset.stKit);
      const th = kit ? STUDIO_THEMES.find(x => x.id === kit.patch.themeId) : null;
      if (kit && th) {
        pushUndo(kit.name, "quick");
        applyStudioConfig({ ...studioState.config, ...kit.patch, tokens: { ...th.tokens } });
        renderStudio();
        toast(`Applied "${kit.name}" brand kit!`, "success");
      }
      return;
    }

    if (e.target.id === "stSurpriseBtn") {
      const kit = BRAND_KITS[studioState.kitCycleIdx % BRAND_KITS.length];
      studioState.kitCycleIdx++;
      const th = STUDIO_THEMES.find(x => x.id === kit.patch.themeId);
      if (th) {
        pushUndo(kit.name, "quick");
        applyStudioConfig({ ...studioState.config, ...kit.patch, tokens: { ...th.tokens } });
        renderStudio();
        toast(`✨ Inspired look: ${kit.name}`, "success");
      }
      return;
    }

    const tGrp = e.target.closest("[data-st-tgroup]");
    if (tGrp) { studioState.themeGroupFilter = tGrp.dataset.stTgroup; renderStudio(); return; }

    const favBtn = e.target.closest("[data-st-fav-theme]");
    if (favBtn) {
      e.stopPropagation();
      const set = getFavSet(FAV_THEMES_KEY);
      const tid = favBtn.dataset.stFavTheme;
      if (set.has(tid)) set.delete(tid); else set.add(tid);
      saveFavSet(FAV_THEMES_KEY, set);
      renderStudio();
      return;
    }

    const renBtn = e.target.closest("[data-st-ren-theme]");
    if (renBtn) {
      e.stopPropagation();
      const list = getCustomThemes();
      const th = list.find(x => x.id === renBtn.dataset.stRenTheme);
      if (th) {
        const next = prompt("Rename custom theme:", th.name);
        if (next) { th.name = next.slice(0, 40); saveCustomThemes(list); renderStudio(); }
      }
      return;
    }
    const dupBtn = e.target.closest("[data-st-dup-theme]");
    if (dupBtn) {
      e.stopPropagation();
      const list = getCustomThemes();
      const th = list.find(x => x.id === dupBtn.dataset.stDupTheme);
      if (th) {
        list.push({ ...structuredClone(th), id: `custom_${Date.now()}`, name: `${th.name} Copy`.slice(0, 40) });
        saveCustomThemes(list); renderStudio(); toast("Custom theme duplicated!", "success");
      }
      return;
    }
    const delBtn = e.target.closest("[data-st-del-theme]");
    if (delBtn) {
      e.stopPropagation();
      if (!confirm("Delete this custom theme?")) return;
      saveCustomThemes(getCustomThemes().filter(x => x.id !== delBtn.dataset.stDelTheme));
      renderStudio();
      return;
    }

    const applyBtn = e.target.closest("[data-st-apply-theme]");
    if (applyBtn) {
      const th = [...STUDIO_THEMES, ...getCustomThemes()].find(x => x.id === applyBtn.dataset.stApplyTheme);
      if (th) {
        pushUndo(th.name, "themes");
        applyStudioConfig({ ...studioState.config, themeId: th.id, mode: th.mode, bgMode: "solid", bgSolid: th.tokens.bg, tokens: { ...th.tokens } });
        renderStudio();
        toast(`Applied theme: ${th.name}`, "success");
      }
      return;
    }

    const solidBtn = e.target.closest("[data-st-solid]");
    if (solidBtn) { pushUndo("Solid BG", "backgrounds"); applyStudioConfig({ ...studioState.config, bgMode: "solid", bgSolid: solidBtn.dataset.stSolid, tokens: { ...studioState.config.tokens, bg: solidBtn.dataset.stSolid } }); renderStudio(); return; }

    const gradPre = e.target.closest("[data-st-grad-preset]");
    if (gradPre) {
      const gp = GRADIENT_PRESETS.find(x => x.id === gradPre.dataset.stGradPreset);
      if (gp) { pushUndo(gp.name, "backgrounds"); applyStudioConfig({ ...studioState.config, bgMode: "gradient", bgGradient: { dir: gp.dir, c1: gp.c1, c2: gp.c2, c3: gp.c3, stops: 2 } }); renderStudio(); }
      return;
    }

    const favGrad = e.target.closest("[data-st-fav-grad]");
    if (favGrad) {
      const fg = getFavGrads()[Number(favGrad.dataset.stFavGrad)];
      if (fg) { pushUndo("Fav Gradient", "backgrounds"); applyStudioConfig({ ...studioState.config, bgMode: "gradient", bgGradient: { ...fg } }); renderStudio(); }
      return;
    }

    if (e.target.id === "stSaveFavGradBtn") {
      const list = getFavGrads();
      list.unshift({ ...studioState.config.bgGradient });
      saveFavGrads(list); renderStudio(); toast("Saved favorite gradient!", "success"); return;
    }

    const imgPre = e.target.closest("[data-st-img-preset]");
    if (imgPre) { pushUndo("Texture BG", "backgrounds"); applyStudioConfig({ ...studioState.config, bgMode: "image", bgImage: { ...studioState.config.bgImage, presetId: imgPre.dataset.stImgPreset, hasLocalCustom: false } }); renderStudio(); return; }

    if (e.target.id === "stClearCustomImgBtn") {
      setLocalCustomBg(""); pushUndo("Clear BG Photo", "backgrounds");
      applyStudioConfig({ ...studioState.config, bgMode: "solid", bgImage: { ...studioState.config.bgImage, hasLocalCustom: false } });
      renderStudio(); return;
    }

    if (e.target.id === "stResetSurfaceBtn") {
      const nextOv = { ...studioState.config.surfaceOverrides };
      delete nextOv[studioState.bgTargetSurface];
      pushUndo("Reset Surface", "backgrounds");
      applyStudioConfig({ ...studioState.config, surfaceOverrides: nextOv });
      renderStudio(); return;
    }

    const patBtn = e.target.closest("[data-st-pattern]");
    if (patBtn) { pushUndo("Pattern", "backgrounds"); applyStudioConfig({ ...studioState.config, bgPattern: patBtn.dataset.stPattern }); renderStudio(); return; }

    const fxBtn = e.target.closest("[data-st-fx]");
    if (fxBtn) { pushUndo("Effect", "backgrounds"); applyStudioConfig({ ...studioState.config, visualEffect: fxBtn.dataset.stFx }); renderStudio(); return; }

    const accBtn = e.target.closest("[data-st-accent]");
    if (accBtn) { pushUndo("Accent Colour", "colors"); applyStudioConfig({ ...studioState.config, tokens: { ...studioState.config.tokens, accent: accBtn.dataset.stAccent, primary: accBtn.dataset.stAccent } }); renderStudio(); return; }

    if (e.target.id === "stAutoContrastBtn") {
      const bestText = pickAccessibleTextColor(studioState.config.tokens.bg);
      pushUndo("Auto Contrast", "colors");
      applyStudioConfig({ ...studioState.config, tokens: { ...studioState.config.tokens, text: bestText } });
      renderStudio(); toast(`Adjusted text to ${bestText} for clear readability!`, "success"); return;
    }

    const fontBtn = e.target.closest("[data-st-font]");
    if (fontBtn) { pushUndo(fontBtn.dataset.stFont, "typography"); applyStudioConfig({ ...studioState.config, fontFamily: fontBtn.dataset.stFont }); renderStudio(); return; }

    const cardBtn = e.target.closest("[data-st-card]");
    if (cardBtn) { pushUndo(`Card: ${cardBtn.dataset.stCard}`, "components"); applyStudioConfig({ ...studioState.config, cardStyle: cardBtn.dataset.stCard }); renderStudio(); return; }

    const btnBtn = e.target.closest("[data-st-btn]");
    if (btnBtn) { pushUndo(`Button: ${btnBtn.dataset.stBtn}`, "components"); applyStudioConfig({ ...studioState.config, buttonStyle: btnBtn.dataset.stBtn }); renderStudio(); return; }

    const inpBtn = e.target.closest("[data-st-input]");
    if (inpBtn) { pushUndo(`Input: ${inpBtn.dataset.stInput}`, "components"); applyStudioConfig({ ...studioState.config, inputStyle: inpBtn.dataset.stInput }); renderStudio(); return; }

    const layBtn = e.target.closest("[data-st-layout]");
    if (layBtn) { pushUndo("Layout Preset", "layout"); applyStudioConfig({ ...studioState.config, layoutPreset: layBtn.dataset.stLayout }); renderStudio(); return; }

    const navStyleBtn = e.target.closest("[data-st-navstyle]");
    if (navStyleBtn) {
      const styleId = navStyleBtn.dataset.stNavstyle;
      const presets = {
        liquid:  { navGlassBlurPx: 14, navGlassOpacityPct: 58, navGlassGlowPct: 65, navShape: "floating" },
        apple:   { navGlassBlurPx: 24, navGlassOpacityPct: 44, navGlassGlowPct: 90, navShape: "floating" },
        frosted: { navGlassBlurPx: 18, navGlassOpacityPct: 72, navGlassGlowPct: 35, navShape: "full" },
        pill:    { navGlassBlurPx: 10, navGlassOpacityPct: 84, navGlassGlowPct: 40, navShape: "floating" },
        solid:   { navGlassBlurPx: 0,  navGlassOpacityPct: 98, navGlassGlowPct: 10, navShape: "full" },
        minimal: { navGlassBlurPx: 8,  navGlassOpacityPct: 30, navGlassGlowPct: 25, navShape: "floating" },
        neon:    { navGlassBlurPx: 16, navGlassOpacityPct: 64, navGlassGlowPct: 100, navShape: "floating" }
      };
      const patch = presets[styleId] || presets.liquid;
      pushUndo(`Nav: ${styleId}`, "layout");
      applyStudioConfig({ ...studioState.config, navGlassStyle: styleId, ...patch });
      renderStudio();
      return;
    }

    const navShapeBtn = e.target.closest("[data-st-navshape]");
    if (navShapeBtn) {
      pushUndo("Nav Shape", "layout");
      applyStudioConfig({ ...studioState.config, navShape: navShapeBtn.dataset.stNavshape === "full" ? "full" : "floating" });
      renderStudio();
      return;
    }

    const devBtn = e.target.closest("[data-st-device]");
    if (devBtn) { studioState.previewDevice = devBtn.dataset.stDevice; renderStudio(); return; }

    const wMove = e.target.closest("[data-st-wmove]");
    if (wMove) {
      const [idxStr, dir] = wMove.dataset.stWmove.split(":");
      const idx = Number(idxStr);
      const arr = [...studioState.config.widgetsOrder];
      const sw = dir === "up" ? idx - 1 : idx + 1;
      if (sw >= 0 && sw < arr.length) {
        pushUndo("Reorder Widgets", "widgets");
        [arr[idx], arr[sw]] = [arr[sw], arr[idx]];
        applyStudioConfig({ ...studioState.config, widgetsOrder: arr });
        renderStudio();
      }
      return;
    }

    if (e.target.id === "stUndoBtn" && studioState.undoStack.length) {
      studioState.redoStack.push(structuredClone(studioState.config));
      applyStudioConfig(studioState.undoStack.pop()); renderStudio(); return;
    }
    if (e.target.id === "stRedoBtn" && studioState.redoStack.length) {
      studioState.undoStack.push(structuredClone(studioState.config));
      applyStudioConfig(studioState.redoStack.pop()); renderStudio(); return;
    }
    if (e.target.id === "stModeToggleBtn") {
      studioState.beginnerMode = !studioState.beginnerMode;
      renderStudio();
      toast(studioState.beginnerMode ? "Switched to Simple Mode" : "Unlocked all Advanced controls!", "info");
      return;
    }
    if (e.target.id === "stSaveCloudBtn") {
      try {
        if (studioState.restaurantId) {
          const compact = {
            accent: isValidHex(studioState.config.tokens.accent) ? studioState.config.tokens.accent : "#FFB547",
            themePreset: String(studioState.config.themeId || "obsidian_dark").slice(0, 60),
            mode: studioState.config.mode === "light" ? "light" : "dark",
            fontFamily: String(studioState.config.fontFamily || "Plus Jakarta Sans").slice(0, 60),
            widgetsOrder: studioState.config.widgetsOrder.slice(0, 14),
            hiddenWidgets: studioState.config.hiddenWidgets.slice(0, 14),
            studioJson: JSON.stringify(studioState.config).slice(0, 28000)
          };
          await saveRestaurantUiConfig(studioState.restaurantId, compact);
        }
        studioState.savedSnapshot = structuredClone(studioState.config);
        studioState.unsaved = false;
        renderStudio();
        toast("Design Studio saved to cloud & device!", "success");
      } catch (err) {
        toast(err?.message || "Saved locally on this device.", "info");
      }
      return;
    }
    if (e.target.id === "stCancelBtn") {
      applyStudioConfig(studioState.savedSnapshot);
      studioState.unsaved = false; renderStudio(); toast("Reverted unsaved changes.", "info"); return;
    }
    if (e.target.id === "stResetAllBtn") {
      if (!confirm("Reset all Design Studio settings back to Obsidian Dark default?")) return;
      pushUndo("Reset All"); setLocalCustomBg(""); applyStudioConfig(DEFAULT_STUDIO_CONFIG); renderStudio(); toast("Reset to DineFlow Obsidian Dark default.", "info"); return;
    }
    if (e.target.id === "stCreateCustomThemeBtn") {
      const name = prompt("Name for your custom theme:", "My Custom Theme");
      if (!name) return;
      const list = getCustomThemes();
      list.push({ id: `custom_${Date.now()}`, name: name.slice(0, 40), group: "custom", mode: studioState.config.mode, tokens: { ...studioState.config.tokens } });
      saveCustomThemes(list); toast(`Saved custom theme "${name}"!`, "success"); renderStudio(); return;
    }
    if (e.target.id === "stExportThemeBtn") {
      const blob = new Blob([JSON.stringify(studioState.config, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = "dineflow-design-studio.json";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    if (e.target.id === "stNativeShareBtn") {
      const url = window.location.origin;
      if (navigator.share) navigator.share({ title: `${studioState.config.brandName} — Restaurant App`, text: "Check out DineFlow!", url }).catch(() => {});
      else { await navigator.clipboard?.writeText(url); toast("App link copied!", "success"); }
      return;
    }
    if (e.target.id === "stCopyShareUrlBtn") {
      await navigator.clipboard?.writeText(window.location.origin);
      toast("App link copied to clipboard!", "success");
    }
  });

  // Live drag-and-drop for widgets
  root.addEventListener("dragstart", e => {
    const item = e.target.closest("[data-st-wid]");
    if (item) { studioState.dragWidgetId = item.dataset.stWid; item.classList.add("is-dragging"); }
  });
  root.addEventListener("dragend", e => {
    const item = e.target.closest("[data-st-wid]");
    if (item) item.classList.remove("is-dragging");
    studioState.dragWidgetId = "";
  });
  root.addEventListener("dragover", e => { if (e.target.closest("[data-st-wid]")) e.preventDefault(); });
  root.addEventListener("drop", e => {
    const target = e.target.closest("[data-st-wid]");
    if (!target || !studioState.dragWidgetId || target.dataset.stWid === studioState.dragWidgetId) return;
    e.preventDefault();
    const arr = [...studioState.config.widgetsOrder];
    const from = arr.indexOf(studioState.dragWidgetId);
    const to = arr.indexOf(target.dataset.stWid);
    if (from >= 0 && to >= 0) {
      pushUndo("Drag Widgets", "widgets");
      arr.splice(from, 1); arr.splice(to, 0, studioState.dragWidgetId);
      applyStudioConfig({ ...studioState.config, widgetsOrder: arr }); renderStudio();
    }
  });

  root.addEventListener("input", e => {
    const id = e.target.id;
    if (id === "stSearchInput") {
      studioState.searchQuery = e.target.value;
      const pos = e.target.selectionStart;
      renderStudio();
      const inp = document.getElementById("stSearchInput");
      if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (_) {} }
      return;
    }
    if (e.target.dataset.stTok) {
      pushUndo("Colour Token", "colors");
      applyStudioConfig({ ...studioState.config, tokens: { ...studioState.config.tokens, [e.target.dataset.stTok]: e.target.value } });
      return;
    }
    if (e.target.dataset.stTokHex && isValidHex(e.target.value)) {
      pushUndo("HEX Colour", "colors");
      applyStudioConfig({ ...studioState.config, tokens: { ...studioState.config.tokens, [e.target.dataset.stTokHex]: e.target.value } });
      return;
    }
    if (e.target.dataset.stStatus) {
      pushUndo("Status Colour", "colors");
      applyStudioConfig({ ...studioState.config, statusColors: { ...studioState.config.statusColors, [e.target.dataset.stStatus]: e.target.value } });
      return;
    }
    if (id === "stSurfaceColorInp") {
      pushUndo("Surface Colour", "backgrounds");
      applyStudioConfig({ ...studioState.config, surfaceOverrides: { ...studioState.config.surfaceOverrides, [studioState.bgTargetSurface]: e.target.value } });
      return;
    }
    if (id === "stGradC1" || id === "stGradC2" || id === "stGradC3") {
      pushUndo("Gradient Colour", "backgrounds");
      applyStudioConfig({
        ...studioState.config,
        bgMode: "gradient",
        bgGradient: {
          ...studioState.config.bgGradient,
          c1: document.getElementById("stGradC1")?.value || studioState.config.bgGradient.c1,
          c2: document.getElementById("stGradC2")?.value || studioState.config.bgGradient.c2,
          c3: document.getElementById("stGradC3")?.value || studioState.config.bgGradient.c3
        }
      });
      return;
    }
    if (id === "stImgOverlay") { updateLiveReadout("overlay", `${e.target.value}%`); pushUndo(); applyStudioConfig({ ...studioState.config, bgImage: { ...studioState.config.bgImage, overlay: Number(e.target.value) } }); return; }
    if (id === "stFontSize") { updateLiveReadout("fontSize", `${e.target.value}px`); pushUndo(); applyStudioConfig({ ...studioState.config, fontSizePx: Number(e.target.value) }); return; }
    if (id === "stLineHeight") { updateLiveReadout("lineHeight", `${e.target.value}`); pushUndo(); applyStudioConfig({ ...studioState.config, lineHeight: Number(e.target.value) }); return; }
    if (id === "stLetterSpacing") { updateLiveReadout("letterSpacing", `${e.target.value}px`); pushUndo(); applyStudioConfig({ ...studioState.config, letterSpacingPx: Number(e.target.value) }); return; }
    if (id === "stRadiusRange") { updateLiveReadout("radius", `${e.target.value}px`); pushUndo(); applyStudioConfig({ ...studioState.config, borderRadiusPx: Number(e.target.value) }); return; }
    if (id === "stCardPadRange") { updateLiveReadout("cardPad", `${e.target.value}px`); pushUndo(); applyStudioConfig({ ...studioState.config, cardPaddingPx: Number(e.target.value) }); return; }
    if (id === "stBorderWRange") { updateLiveReadout("borderW", `${e.target.value}px`); pushUndo(); applyStudioConfig({ ...studioState.config, borderWidthPx: Number(e.target.value) }); return; }
    if (id === "stMaxWidthRange") { updateLiveReadout("maxWidth", `${e.target.value}px`); pushUndo(); applyStudioConfig({ ...studioState.config, contentMaxWidthPx: Number(e.target.value) }); return; }
    if (id === "stHeaderHRange") { updateLiveReadout("headerH", `${e.target.value}px`); pushUndo(); applyStudioConfig({ ...studioState.config, headerHeightPx: Number(e.target.value) }); return; }
    if (id === "stNavBlurRange") { updateLiveReadout("navBlur", `${e.target.value}px`); pushUndo(); applyStudioConfig({ ...studioState.config, navGlassBlurPx: Number(e.target.value) }); return; }
    if (id === "stNavOpacityRange") { updateLiveReadout("navOpacity", `${e.target.value}%`); pushUndo(); applyStudioConfig({ ...studioState.config, navGlassOpacityPct: Number(e.target.value) }); return; }
    if (id === "stNavGlowRange") { updateLiveReadout("navGlow", `${e.target.value}%`); pushUndo(); applyStudioConfig({ ...studioState.config, navGlassGlowPct: Number(e.target.value) }); return; }
    if (id === "stLogoSize") { updateLiveReadout("logoSize", `${e.target.value}px`); pushUndo(); applyStudioConfig({ ...studioState.config, logoSizePx: Number(e.target.value) }); return; }
    if (id === "stBrandName") { pushUndo("Brand Name", "brand"); applyStudioConfig({ ...studioState.config, brandName: e.target.value }); return; }
    if (id === "stFooterText") { pushUndo("Footer Text", "brand"); applyStudioConfig({ ...studioState.config, footerText: e.target.value }); return; }
    if (id === "stLoginWelcome") { pushUndo("Login Text", "brand"); applyStudioConfig({ ...studioState.config, loginWelcomeText: e.target.value }); }
  });

  root.addEventListener("change", async e => {
    const id = e.target.id;
    if (id === "stBgSurfaceSel") { studioState.bgTargetSurface = e.target.value; renderStudio(); return; }
    if (id === "stBgModeSel") { pushUndo("BG Mode", "backgrounds"); applyStudioConfig({ ...studioState.config, bgMode: e.target.value }); renderStudio(); return; }
    if (id === "stGradDir") { pushUndo(); applyStudioConfig({ ...studioState.config, bgMode: "gradient", bgGradient: { ...studioState.config.bgGradient, dir: e.target.value } }); return; }
    if (id === "stGradStops") { pushUndo(); applyStudioConfig({ ...studioState.config, bgMode: "gradient", bgGradient: { ...studioState.config.bgGradient, stops: Number(e.target.value) } }); renderStudio(); return; }
    if (id === "stLogoUploadInput" && e.target.files?.[0]) {
      try {
        const file = e.target.files[0];
        if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) {
          throw new Error("Please select a PNG, JPG, or WebP logo image.");
        }
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error("Could not read image."));
          reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error("Invalid image file."));
            img.onload = () => {
              const size = 160;
              const canvas = document.createElement("canvas");
              canvas.width = size;
              canvas.height = size;
              const ctx = canvas.getContext("2d");
              const scale = Math.max(size / img.width, size / img.height);
              const w = img.width * scale;
              const h = img.height * scale;
              ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
              let out = canvas.toDataURL("image/webp", 0.78);
              if (!out.startsWith("data:image/webp") || out.length > 20000) {
                for (const q of [0.72, 0.58, 0.45, 0.34]) {
                  const cand = canvas.toDataURL("image/jpeg", q);
                  out = cand;
                  if (cand.length <= 18500) break;
                }
              }
              resolve(out);
            };
            img.src = reader.result;
          };
          reader.readAsDataURL(file);
        });
        pushUndo("Custom Logo", "brand");
        applyStudioConfig({ ...studioState.config, logoId: "custom", customLogoUrl: dataUrl });
        renderStudio();
        if (studioState.isOwner && studioState.restaurantId) {
          const compact = {
            accent: isValidHex(studioState.config.tokens.accent) ? studioState.config.tokens.accent : "#FFB547",
            themePreset: String(studioState.config.themeId || "obsidian_dark").slice(0, 60),
            mode: studioState.config.mode === "light" ? "light" : "dark",
            fontFamily: String(studioState.config.fontFamily || "Plus Jakarta Sans").slice(0, 60),
            widgetsOrder: studioState.config.widgetsOrder.slice(0, 14),
            hiddenWidgets: studioState.config.hiddenWidgets.slice(0, 14),
            studioJson: JSON.stringify(studioState.config).slice(0, 28000)
          };
          await saveRestaurantUiConfig(studioState.restaurantId, compact).catch(() => {});
          studioState.savedSnapshot = structuredClone(studioState.config);
          studioState.unsaved = false;
          toast("Custom logo saved — customers scanning your QR now see it!", "success");
        } else if ((window.__dineflowGetMode ? window.__dineflowGetMode() : "") === "admin" && window.__dineflowAccounts?.publishGlobalDesignNow) {
          await window.__dineflowAccounts.publishGlobalDesignNow().catch(() => {});
          toast("Custom logo published globally to all apps!", "success");
        } else {
          toast("Custom logo uploaded & applied!", "success");
        }
      } catch (err) { toast(err?.message || "Could not load logo.", "error"); }
      return;
    }
    if (id === "stImgUploadInput" && e.target.files?.[0]) {
      try {
        const compressed = await compressUploadedImage(e.target.files[0]);
        setLocalCustomBg(compressed);
        pushUndo("Uploaded Photo", "backgrounds");
        applyStudioConfig({ ...studioState.config, bgMode: "image", bgImage: { ...studioState.config.bgImage, hasLocalCustom: true } });
        renderStudio();
        toast("Background photo applied (auto-compressed)!", "success");
      } catch (err) { toast(err?.message || "Could not load image.", "error"); }
      return;
    }
    if (id === "stHeadingFontSel") { pushUndo("Heading Font", "typography"); applyStudioConfig({ ...studioState.config, headingFont: e.target.value }); return; }
    if (id === "stFontWeight") { pushUndo(); applyStudioConfig({ ...studioState.config, fontWeight: Number(e.target.value) }); return; }
    if (id === "stAnimSel") { pushUndo(); applyStudioConfig({ ...studioState.config, animIntensity: e.target.value }); return; }
    if (id === "stNavIconOnlyChk") { pushUndo(); applyStudioConfig({ ...studioState.config, navIconOnly: e.target.checked }); return; }
    if (id === "stNavCompactChk") { pushUndo(); applyStudioConfig({ ...studioState.config, navCompact: e.target.checked }); return; }
    if (id === "stFooterAlign") { pushUndo(); applyStudioConfig({ ...studioState.config, footerAlign: e.target.value }); return; }
    if (id === "stLangSel") {
      setLang(e.target.value).then(() => {
        const msg = typeof window.__dineflowT === "function" ? window.__dineflowT("Language updated!") : "Language updated!";
        toast(msg, "success");
      });
      return;
    }
    if (id === "stCurrencySel") { saveLocalePrefs({ currency: e.target.value }); toast("Currency updated!", "success"); return; }
    if (id === "stDateFmtSel") { saveLocalePrefs({ dateFormat: e.target.value }); return; }
    if (id === "stTimeFmtSel") { saveLocalePrefs({ timeFormat: e.target.value }); return; }
    if (e.target.dataset.stWtog) {
      pushUndo("Toggle Widget", "widgets");
      const set = new Set(studioState.config.hiddenWidgets || []);
      if (e.target.checked) set.delete(e.target.dataset.stWtog); else set.add(e.target.dataset.stWtog);
      applyStudioConfig({ ...studioState.config, hiddenWidgets: Array.from(set) });
      return;
    }
    if (id === "stImportThemeInput" && e.target.files?.[0]) {
      try {
        const parsed = JSON.parse(await e.target.files[0].text());
        if (typeof parsed !== "object" || !parsed) throw new Error("Invalid");
        pushUndo("Imported Theme"); applyStudioConfig(parsed); renderStudio(); toast("Theme imported!", "success");
      } catch (_) { toast("Invalid theme JSON.", "error"); }
    }
  });
}

export function initDesignStudio() {
  try {
    const saved = JSON.parse(localStorage.getItem(STUDIO_STORAGE_KEY) || "null");
    if (saved) { studioState.savedSnapshot = saved; applyStudioConfig(saved); }
  } catch (_) {}
  renderStudio();
  wireStudioEvents();

  window.__dineflowStudio = {
    getCurrentConfig() {
      return JSON.parse(JSON.stringify(studioState.config));
    },
    applyGlobalDesign(globalCfg, mandatoryLocks = []) {
      if (!globalCfg || typeof globalCfg !== "object") return;
      // Admin-only design policy: Super Admin's published Global Design always applies to ALL owners & customers.
      const cur = studioState.config;
      const merged = {
        ...cur,
        themeId: globalCfg.themeId || cur.themeId,
        mode: globalCfg.mode || cur.mode,
        bgMode: globalCfg.bgMode || cur.bgMode,
        bgSolid: globalCfg.bgSolid || cur.bgSolid,
        bgGradient: globalCfg.bgGradient || cur.bgGradient,
        bgPattern: globalCfg.bgPattern || cur.bgPattern,
        visualEffect: globalCfg.visualEffect || cur.visualEffect,
        tokens: { ...cur.tokens, ...(globalCfg.tokens || {}) },
        statusColors: { ...cur.statusColors, ...(globalCfg.statusColors || {}) },
        fontFamily: globalCfg.fontFamily || cur.fontFamily,
        headingFont: globalCfg.headingFont || cur.headingFont,
        fontSizePx: globalCfg.fontSizePx || cur.fontSizePx,
        cardStyle: globalCfg.cardStyle || cur.cardStyle,
        buttonStyle: globalCfg.buttonStyle || cur.buttonStyle,
        inputStyle: globalCfg.inputStyle || cur.inputStyle,
        borderRadiusPx: globalCfg.borderRadiusPx ?? cur.borderRadiusPx,
        layoutPreset: globalCfg.layoutPreset || cur.layoutPreset,
        navGlassStyle: globalCfg.navGlassStyle || cur.navGlassStyle || "liquid",
        navShape: globalCfg.navShape || cur.navShape || "floating",
        navGlassBlurPx: globalCfg.navGlassBlurPx ?? cur.navGlassBlurPx ?? 14,
        navGlassOpacityPct: globalCfg.navGlassOpacityPct ?? cur.navGlassOpacityPct ?? 58,
        navGlassGlowPct: globalCfg.navGlassGlowPct ?? cur.navGlassGlowPct ?? 65,
        brandName: globalCfg.brandName || cur.brandName,
        logoId: globalCfg.logoId || cur.logoId || DEFAULT_LOGO_ID,
        customLogoUrl: globalCfg.logoId === "custom" ? (globalCfg.customLogoUrl || "") : ""
      };
      // When Super Admin publishes a Global Design, apply immediately across all accounts,
      // but preserve a scanned restaurant's own custom logo if the customer opened that restaurant's QR.
      studioState.globalConfig = merged;
      studioState.mandatoryLocks = Array.isArray(mandatoryLocks) ? mandatoryLocks : [];
      if (studioState.hasRestaurantLogo) {
        merged.logoId = studioState.config.logoId;
        merged.customLogoUrl = studioState.config.customLogoUrl || "";
      }
      try { localStorage.setItem(STUDIO_STORAGE_KEY, JSON.stringify(merged)); } catch (_) {}
      applyStudioConfig(merged);
      renderStudio();
    },
    syncRestaurant(restId, isOwner, uiConfig) {
      studioState.restaurantId = restId || "";
      studioState.isOwner = Boolean(isOwner);
      const g = studioState.globalConfig;
      const defaultLogoId = g?.logoId || DEFAULT_LOGO_ID;
      const defaultCustomLogo = defaultLogoId === "custom" ? (g?.customLogoUrl || "") : "";
      if (!uiConfig || !uiConfig.studioJson) {
        studioState.hasRestaurantLogo = false;
        const resetLogoCfg = { ...studioState.config, logoId: defaultLogoId, customLogoUrl: defaultCustomLogo };
        applyStudioConfig(resetLogoCfg);
        renderStudio();
        return;
      }
      try {
        const parsed = JSON.parse(uiConfig.studioJson);
        const locks = new Set(Array.isArray(studioState.mandatoryLocks) ? studioState.mandatoryLocks : []);
        const merged = { ...parsed };
        if (g && locks.size) {
          if (locks.has("theme")) {
            merged.themeId = g.themeId; merged.mode = g.mode; merged.bgMode = g.bgMode;
            merged.bgSolid = g.bgSolid; merged.bgGradient = g.bgGradient; merged.bgPattern = g.bgPattern; merged.visualEffect = g.visualEffect;
          }
          if (locks.has("colors")) { merged.tokens = g.tokens; merged.statusColors = g.statusColors; }
          if (locks.has("typography")) { merged.fontFamily = g.fontFamily; merged.headingFont = g.headingFont; merged.fontSizePx = g.fontSizePx; }
          if (locks.has("components")) { merged.cardStyle = g.cardStyle; merged.buttonStyle = g.buttonStyle; merged.inputStyle = g.inputStyle; merged.borderRadiusPx = g.borderRadiusPx; }
          if (locks.has("layout")) {
            merged.layoutPreset = g.layoutPreset;
            merged.navGlassStyle = g.navGlassStyle;
            merged.navShape = g.navShape;
            merged.navGlassBlurPx = g.navGlassBlurPx;
            merged.navGlassOpacityPct = g.navGlassOpacityPct;
            merged.navGlassGlowPct = g.navGlassGlowPct;
          }
        }
        // Strict per-QR logo isolation: ALWAYS use the scanned restaurant's own logo if set;
        // otherwise cleanly fall back to global/default (never bleed another restaurant's cached logo).
        if (parsed.logoId || parsed.customLogoUrl) {
          studioState.hasRestaurantLogo = true;
          merged.logoId = parsed.logoId || DEFAULT_LOGO_ID;
          merged.customLogoUrl = merged.logoId === "custom" ? (parsed.customLogoUrl || "") : "";
        } else {
          studioState.hasRestaurantLogo = false;
          merged.logoId = defaultLogoId;
          merged.customLogoUrl = defaultCustomLogo;
        }
        studioState.savedSnapshot = merged;
        applyStudioConfig(merged);
        renderStudio();
      } catch (_) {}
    }
  };
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initDesignStudio);
} else {
  initDesignStudio();
}
