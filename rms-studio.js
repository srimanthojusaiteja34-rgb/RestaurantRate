// ================================================================
// DineFlow Ultimate Admin Design Studio Controller
// Complete Live Theme, Background, Colour, Typography, Component,
// Layout, Navigation, Widget, Animation, i18n, Login/Header/Footer
// & App Share Engine
// ================================================================

import {
  STUDIO_THEMES,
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
  hexToRgbString,
  hexToHslString,
  getContrastRatio,
  loadGoogleFont
} from "./rms-studio-themes.js";
import {
  SUPPORTED_LANGUAGES,
  getLang,
  setLang,
  getLocalePrefs,
  saveLocalePrefs
} from "./rms-i18n.js";
import { saveRestaurantUiConfig } from "./rms-data.js";

const STUDIO_STORAGE_KEY = "dineflow_studio_config_v2";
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
  bgGradient: { dir: "135deg", c1: "#0B0D10", c2: "#4A3508", intensity: 100 },
  bgImage: { presetId: "none", customUrl: "", size: "cover", pos: "center", opacity: 100, blur: 0, overlay: 25 },
  bgPattern: "none",
  visualEffect: "none",
  surfaceOverrides: {}, // { header: "#...", sidebar: "#...", card: "#...", footer: "#...", login: "#...", modal: "#..." }
  fontFamily: "Plus Jakarta Sans",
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
  navPosition: "default",
  navIconOnly: false,
  animIntensity: "normal",
  brandName: "DineFlow",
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
  activeTab: "themes",
  themeGroupFilter: "all",
  beginnerMode: false,
  searchQuery: "",
  previewDevice: "desktop",
  bgTargetSurface: "main",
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

function pushUndo() {
  studioState.undoStack.push(structuredClone(studioState.config));
  if (studioState.undoStack.length > 30) studioState.undoStack.shift();
  studioState.redoStack = [];
  studioState.unsaved = true;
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
  root.style.setProperty("--bg", t.bg);
  root.style.setProperty("--surface", t.card);
  root.style.setProperty("--surface-elevated", t.card);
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

  loadGoogleFont(c.fontFamily);
  const indicFallback = ", 'Noto Sans Telugu', 'Noto Sans Devanagari', 'Noto Sans', system-ui, -apple-system, sans-serif";
  const fontStack = c.fontFamily === "System Default" ? "system-ui, -apple-system, sans-serif" : `'${c.fontFamily}'${indicFallback}`;
  document.body.style.fontFamily = fontStack;
  document.body.style.fontSize = `${c.fontSizePx}px`;
  document.body.style.fontWeight = String(c.fontWeight);
  document.body.style.lineHeight = String(c.lineHeight);
  document.body.style.letterSpacing = `${c.letterSpacingPx}px`;

  // Background application
  let bgCss = t.bg;
  if (c.bgMode === "solid") {
    bgCss = c.bgSolid || t.bg;
  } else if (c.bgMode === "gradient") {
    bgCss = `linear-gradient(${c.bgGradient.dir}, ${c.bgGradient.c1}, ${c.bgGradient.c2})`;
  } else if (c.bgMode === "image") {
    if (c.bgImage.customUrl) {
      bgCss = `linear-gradient(rgba(0,0,0,${(c.bgImage.overlay || 0) / 100}), rgba(0,0,0,${(c.bgImage.overlay || 0) / 100})), url("${c.bgImage.customUrl}") ${c.bgImage.pos || "center"} / ${c.bgImage.size || "cover"} no-repeat`;
    } else {
      const preset = BUILTIN_IMAGE_COLLECTIONS.find(x => x.id === c.bgImage.presetId);
      if (preset && preset.css) bgCss = preset.css;
    }
  }
  document.body.style.background = bgCss;

  // Apply dynamic body classes cleanly
  const toRemove = Array.from(document.body.classList).filter(cls =>
    cls.startsWith("df-card-") || cls.startsWith("df-btn-") || cls.startsWith("df-input-") ||
    cls.startsWith("df-pattern-") || cls.startsWith("df-fx-") || cls.startsWith("df-anim-") ||
    cls.startsWith("df-layout-")
  );
  toRemove.forEach(cls => document.body.classList.remove(cls));
  document.body.classList.add(
    `df-card-${c.cardStyle}`,
    `df-btn-${c.buttonStyle}`,
    `df-input-${c.inputStyle}`,
    `df-pattern-${c.bgPattern}`,
    `df-fx-${c.visualEffect}`,
    `df-anim-${c.animIntensity}`,
    `df-layout-${c.layoutPreset}`
  );

  // Header, Footer, Brand & Logo customization
  const headerEl = document.querySelector(".site-header");
  if (headerEl) {
    headerEl.style.minHeight = `${c.headerHeightPx}px`;
    headerEl.style.background = c.surfaceOverrides.header || t.header;
  }
  const footerEl = document.querySelector(".site-footer");
  if (footerEl) {
    footerEl.style.background = c.surfaceOverrides.footer || "";
    footerEl.style.textAlign = c.footerAlign || "center";
  }
  const footerCopy = document.querySelector(".footer-copy");
  if (footerCopy && c.footerText) footerCopy.textContent = c.footerText;
  const brandIcons = document.querySelectorAll(".brand-icon");
  brandIcons.forEach(img => { img.style.width = `${c.logoSizePx}px`; img.style.height = `${c.logoSizePx}px`; });
  const brandTexts = document.querySelectorAll(".brand-name, .brand-text");
  brandTexts.forEach(el => { if (c.brandName) el.textContent = c.brandName; });

  // Login screen welcome text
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

// ==================== STUDIO RENDERER ====================
function renderStudio() {
  const root = document.getElementById("rmsStudioMount");
  if (!root) return;
  const c = studioState.config;
  const q = studioState.searchQuery.trim().toLowerCase();
  const allThemes = [...STUDIO_THEMES, ...getCustomThemes()];
  const favThemes = getFavSet(FAV_THEMES_KEY);

  const tabs = [
    { id: "themes", label: "Themes (35+)" },
    { id: "backgrounds", label: "Backgrounds" },
    { id: "colors", label: "Colours & Contrast" },
    { id: "typography", label: "Typography (20)" },
    { id: "components", label: "Cards & Buttons" },
    { id: "layout", label: "Layout & Nav" },
    { id: "widgets", label: "Widgets (14)" },
    { id: "localization", label: "Language (10)" },
    { id: "brand", label: "Header, Footer & Login" },
    { id: "share", label: "Share App" }
  ];

  const contrast = getContrastRatio(c.tokens.text, c.tokens.bg);
  const contrastBadge = contrast >= 4.5
    ? `<span class="rms-pill is-ok">WCAG AA Pass (${contrast}:1)</span>`
    : `<span class="rms-pill is-bad">Low Contrast (${contrast}:1)</span>`;

  let bodyHtml = "";

  if (studioState.activeTab === "themes") {
    const filteredThemes = allThemes.filter(th => {
      if (studioState.themeGroupFilter === "fav" && !favThemes.has(th.id)) return false;
      if (!["all", "fav"].includes(studioState.themeGroupFilter) && th.group !== studioState.themeGroupFilter) return false;
      if (q && !th.name.toLowerCase().includes(q)) return false;
      return true;
    });
    bodyHtml = `
      <div class="rms-tabs">
        ${[["all", "All (35+)"], ["dark", "Dark (15)"], ["light", "Light (10)"], ["colourful", "Colourful (10)"], ["fav", "Favorites"], ["custom", "Custom"]].map(([gid, glbl]) =>
          `<button type="button" class="rms-tab-btn ${studioState.themeGroupFilter === gid ? "is-active" : ""}" data-st-tgroup="${gid}">${glbl}</button>`
        ).join("")}
      </div>
      <div class="studio-theme-grid">
        ${filteredThemes.map(th => `
          <div class="studio-theme-card ${c.themeId === th.id ? "is-active" : ""}" data-st-apply-theme="${esc(th.id)}">
            <div class="studio-theme-thumb" style="background:${esc(th.tokens.bg)};border-color:${esc(th.tokens.border)};">
              <div style="height:8px;width:60%;border-radius:4px;background:${esc(th.tokens.accent)};"></div>
              <div class="studio-theme-dots">
                <span style="background:${esc(th.tokens.card)};"></span>
                <span style="background:${esc(th.tokens.primary)};"></span>
                <span style="background:${esc(th.tokens.secondary)};"></span>
              </div>
            </div>
            <div class="rms-summary-row" style="align-items:center;">
              <strong style="font-size:12px;color:var(--text);">${esc(th.name)}</strong>
              <button type="button" class="link-btn" data-st-fav-theme="${esc(th.id)}" title="Favorite">${favThemes.has(th.id) ? "★" : "☆"}</button>
            </div>
          </div>
        `).join("")}
      </div>
      <div class="panel" style="margin-top:14px;">
        <h4>Theme Management</h4>
        <div class="rms-actions" style="margin-top:8px;">
          <button type="button" class="btn btn-sm btn-primary" id="stCreateCustomThemeBtn">+ Save Current as Custom Theme</button>
          <button type="button" class="btn btn-sm btn-secondary" id="stExportThemeBtn">Export Theme JSON</button>
          <label class="btn btn-sm btn-secondary" style="cursor:pointer;">Import Theme JSON<input type="file" id="stImportThemeInput" accept=".json" hidden></label>
        </div>
      </div>
    `;
  } else if (studioState.activeTab === "backgrounds") {
    bodyHtml = `
      <div class="rms-grid-2">
        <div class="panel stack-form">
          <h4>Background Type &amp; Target</h4>
          <div class="field-row">
            <label class="field"><span>Apply To Surface</span>
              <select id="stBgSurfaceSel">
                <option value="main">Main Application</option>
                <option value="header">Header</option>
                <option value="sidebar">Sidebar / Drawer</option>
                <option value="card">Cards</option>
                <option value="footer">Footer</option>
                <option value="login">Login Screen</option>
                <option value="modal">Modal Windows</option>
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

          <h4>Solid Presets</h4>
          <div class="studio-swatch-grid">
            ${SOLID_BACKGROUNDS.map(sb => `<button type="button" class="studio-swatch" style="background:${sb.hex};" title="${sb.name}" data-st-solid="${sb.hex}"></button>`).join("")}
          </div>

          <h4>Gradient Studio</h4>
          <div class="field-row">
            <label class="field"><span>Direction</span>
              <select id="stGradDir">
                ${["135deg", "90deg", "180deg", "45deg", "to right", "to bottom"].map(d => `<option value="${d}" ${c.bgGradient.dir === d ? "selected" : ""}>${d}</option>`).join("")}
              </select>
            </label>
            <label class="field"><span>Stop 1</span><input id="stGradC1" type="color" value="${esc(c.bgGradient.c1)}" style="height:40px;padding:3px;"></label>
          </div>
          <div class="field-row">
            <label class="field"><span>Stop 2</span><input id="stGradC2" type="color" value="${esc(c.bgGradient.c2)}" style="height:40px;padding:3px;"></label>
            <label class="field"><span>Preset Gradients</span>
              <select id="stGradPresetSel">
                <option value="">Choose Gradient Preset...</option>
                ${GRADIENT_PRESETS.map(g => `<option value="${g.id}">${g.name}</option>`).join("")}
              </select>
            </label>
          </div>
        </div>

        <div class="panel stack-form">
          <h4>Image, Pattern &amp; Visual Effects</h4>
          <label class="field"><span>Built-in Texture / Image Collection</span>
            <select id="stImgPresetSel">
              ${BUILTIN_IMAGE_COLLECTIONS.map(im => `<option value="${im.id}" ${c.bgImage.presetId === im.id ? "selected" : ""}>${im.category}: ${im.name}</option>`).join("")}
            </select>
          </label>
          <label class="field"><span>Upload Custom Background Image</span>
            <input id="stImgUploadInput" type="file" accept="image/*">
          </label>
          <div class="field-row">
            <label class="field"><span>Overlay Darkness (${c.bgImage.overlay}%)</span><input id="stImgOverlay" type="range" min="0" max="85" value="${c.bgImage.overlay}"></label>
            <label class="field"><span>Pattern Overlay</span>
              <select id="stPatternSel">
                ${PATTERN_PRESETS.map(p => `<option value="${p.id}" ${c.bgPattern === p.id ? "selected" : ""}>${p.name}</option>`).join("")}
              </select>
            </label>
          </div>
          <label class="field"><span>Premium Visual Effect</span>
            <select id="stEffectSel">
              ${VISUAL_EFFECTS.map(fx => `<option value="${fx.id}" ${c.visualEffect === fx.id ? "selected" : ""}>${fx.name}</option>`).join("")}
            </select>
          </label>
        </div>
      </div>
    `;
  } else if (studioState.activeTab === "colors") {
    bodyHtml = `
      <div class="rms-grid-2">
        <div class="panel stack-form">
          <div class="rms-summary-row"><h4>42 Accent Colour Presets</h4>${contrastBadge}</div>
          <div class="studio-swatch-grid">
            ${ACCENT_SWATCHES.map(sw => `<button type="button" class="studio-swatch ${c.tokens.accent.toLowerCase() === sw.hex.toLowerCase() ? "is-active" : ""}" style="background:${sw.hex};" title="${sw.name} (${sw.hex})" data-st-accent="${sw.hex}"></button>`).join("")}
          </div>
          <div class="rms-row-sub">Accent HEX: <code>${esc(c.tokens.accent)}</code> · ${esc(hexToRgbString(c.tokens.accent))} · ${esc(hexToHslString(c.tokens.accent))}</div>
        </div>
        <div class="panel stack-form">
          <h4>Component Colour Editor</h4>
          <div class="field-row">
            <label class="field"><span>Accent Colour</span><input type="color" data-st-tok="accent" value="${esc(c.tokens.accent)}" style="height:40px;padding:3px;"></label>
            <label class="field"><span>Background</span><input type="color" data-st-tok="bg" value="${esc(c.tokens.bg)}" style="height:40px;padding:3px;"></label>
          </div>
          <div class="field-row">
            <label class="field"><span>Card Surface</span><input type="color" data-st-tok="card" value="${esc(c.tokens.card)}" style="height:40px;padding:3px;"></label>
            <label class="field"><span>Primary Text</span><input type="color" data-st-tok="text" value="${esc(c.tokens.text)}" style="height:40px;padding:3px;"></label>
          </div>
          <div class="field-row">
            <label class="field"><span>Success Colour</span><input type="color" data-st-status="success" value="${esc(c.statusColors.success)}" style="height:40px;padding:3px;"></label>
            <label class="field"><span>Error Colour</span><input type="color" data-st-status="error" value="${esc(c.statusColors.error)}" style="height:40px;padding:3px;"></label>
          </div>
        </div>
      </div>
    `;
  } else if (studioState.activeTab === "typography") {
    bodyHtml = `
      <div class="panel stack-form">
        <h4>Typography Studio (20 Font Families + Indic Fallbacks)</h4>
        <div class="field-row">
          <label class="field"><span>Font Family</span>
            <select id="stFontSel">
              ${FONT_FAMILIES.map(f => `<option value="${esc(f)}" ${c.fontFamily === f ? "selected" : ""}>${esc(f)}</option>`).join("")}
            </select>
          </label>
          <label class="field"><span>Base Font Size (${c.fontSizePx}px)</span>
            <input id="stFontSize" type="range" min="13" max="18" value="${c.fontSizePx}">
          </label>
        </div>
        <div class="field-row">
          <label class="field"><span>Font Weight (${c.fontWeight})</span>
            <select id="stFontWeight">
              ${[400, 500, 600, 700].map(w => `<option value="${w}" ${Number(c.fontWeight) === w ? "selected" : ""}>${w}</option>`).join("")}
            </select>
          </label>
          <label class="field"><span>Line Height (${c.lineHeight})</span>
            <input id="stLineHeight" type="range" min="1.2" max="1.9" step="0.05" value="${c.lineHeight}">
          </label>
        </div>
      </div>
    `;
  } else if (studioState.activeTab === "components") {
    bodyHtml = `
      <div class="panel stack-form">
        <h4>Card, Button &amp; Input Design Studio</h4>
        <div class="field-row">
          <label class="field"><span>Card Style (12)</span>
            <select id="stCardStyleSel">${CARD_STYLES.map(s => `<option value="${s}" ${c.cardStyle === s ? "selected" : ""}>${s}</option>`).join("")}</select>
          </label>
          <label class="field"><span>Button Style (10)</span>
            <select id="stBtnStyleSel">${BUTTON_STYLES.map(s => `<option value="${s}" ${c.buttonStyle === s ? "selected" : ""}>${s}</option>`).join("")}</select>
          </label>
        </div>
        <div class="field-row">
          <label class="field"><span>Input Style (6)</span>
            <select id="stInputStyleSel">${INPUT_STYLES.map(s => `<option value="${s}" ${c.inputStyle === s ? "selected" : ""}>${s}</option>`).join("")}</select>
          </label>
          <label class="field"><span>Border Radius (${c.borderRadiusPx}px)</span>
            <input id="stRadiusRange" type="range" min="4" max="28" value="${c.borderRadiusPx}">
          </label>
        </div>
      </div>
    `;
  } else if (studioState.activeTab === "layout") {
    bodyHtml = `
      <div class="panel stack-form">
        <h4>Layout, Navigation &amp; Animation Studio</h4>
        <div class="field-row">
          <label class="field"><span>Layout Preset (12)</span>
            <select id="stLayoutSel">${LAYOUT_PRESETS.map(l => `<option value="${l.id}" ${c.layoutPreset === l.id ? "selected" : ""}>${l.name}</option>`).join("")}</select>
          </label>
          <label class="field"><span>Animation Intensity</span>
            <select id="stAnimSel">${["none", "subtle", "normal", "smooth", "advanced"].map(a => `<option value="${a}" ${c.animIntensity === a ? "selected" : ""}>${a}</option>`).join("")}</select>
          </label>
        </div>
        <div class="field-row">
          <label class="field"><span>Content Max Width (${c.contentMaxWidthPx}px)</span>
            <input id="stMaxWidthRange" type="range" min="960" max="1560" step="20" value="${c.contentMaxWidthPx}">
          </label>
          <label class="field"><span>Header Height (${c.headerHeightPx}px)</span>
            <input id="stHeaderHRange" type="range" min="52" max="88" value="${c.headerHeightPx}">
          </label>
        </div>
      </div>
    `;
  } else if (studioState.activeTab === "widgets") {
    const hidden = new Set(c.hiddenWidgets || []);
    bodyHtml = `
      <div class="panel stack-form">
        <h4>Dashboard Widget Studio (14 Widgets — Drag &amp; Drop or ↑/↓)</h4>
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
        <h4>Language &amp; Localization Studio (10 Languages)</h4>
        <div class="field-row">
          <label class="field"><span>Default App Language</span>
            <select id="stLangSel">
              ${SUPPORTED_LANGUAGES.map(l => `<option value="${l.code}" ${getLang() === l.code ? "selected" : ""}>${l.native} (${l.label})</option>`).join("")}
            </select>
          </label>
          <label class="field"><span>Currency</span>
            <select id="stCurrencySel">
              ${[["INR", "INR (₹)"], ["USD", "USD ($)"], ["EUR", "EUR (€)"], ["GBP", "GBP (£)"]].map(([k, v]) => `<option value="${k}" ${lp.currency === k ? "selected" : ""}>${v}</option>`).join("")}
            </select>
          </label>
        </div>
        <div class="field-row">
          <label class="field"><span>Date Format</span>
            <select id="stDateFmtSel">
              ${["dd-mm-yyyy", "mm-dd-yyyy", "yyyy-mm-dd"].map(f => `<option value="${f}" ${lp.dateFormat === f ? "selected" : ""}>${f.toUpperCase()}</option>`).join("")}
            </select>
          </label>
          <label class="field"><span>Time Format</span>
            <select id="stTimeFmtSel">
              <option value="12h" ${lp.timeFormat === "12h" ? "selected" : ""}>12-Hour (AM/PM)</option>
              <option value="24h" ${lp.timeFormat === "24h" ? "selected" : ""}>24-Hour</option>
            </select>
          </label>
        </div>
      </div>
    `;
  } else if (studioState.activeTab === "brand") {
    bodyHtml = `
      <div class="panel stack-form">
        <h4>Header, Footer &amp; Login Page Customizer</h4>
        <div class="field-row">
          <label class="field"><span>Brand Name</span><input id="stBrandName" value="${esc(c.brandName)}"></label>
          <label class="field"><span>Logo Size (${c.logoSizePx}px)</span><input id="stLogoSize" type="range" min="24" max="48" value="${c.logoSizePx}"></label>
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
    bodyHtml = `
      <div class="panel stack-form">
        <h4>Share DineFlow App</h4>
        <p class="panel-caption">Invite restaurant owners, staff, or customers to open and install DineFlow on Android, iPhone, or desktop.</p>
        <div class="rms-row-card">
          <div class="rms-row-main"><strong>App Link</strong><div class="rms-row-sub">${esc(shareUrl)}</div></div>
          <div class="rms-actions">
            <button type="button" class="btn btn-sm btn-primary" id="stNativeShareBtn">Share Now</button>
            <button type="button" class="btn btn-sm btn-secondary" id="stCopyShareUrlBtn">Copy Link</button>
          </div>
        </div>
      </div>
    `;
  }

  root.innerHTML = `
    <div class="studio-topbar">
      <div class="rms-actions">
        <button type="button" class="btn btn-sm btn-secondary" id="stUndoBtn" ${studioState.undoStack.length ? "" : "disabled"}>↶ Undo</button>
        <button type="button" class="btn btn-sm btn-secondary" id="stRedoBtn" ${studioState.redoStack.length ? "" : "disabled"}>↷ Redo</button>
        <button type="button" class="btn btn-sm btn-secondary" id="stModeToggleBtn">${studioState.beginnerMode ? "Beginner Mode" : "Advanced Mode"}</button>
        ${studioState.unsaved ? `<span class="studio-unsaved-dot">● Unsaved Changes</span>` : ""}
      </div>
      <div class="rms-actions">
        <button type="button" class="btn btn-sm btn-primary" id="stSaveCloudBtn">Save Design</button>
        <button type="button" class="btn btn-sm btn-secondary" id="stCancelBtn">Cancel</button>
        <button type="button" class="btn btn-sm btn-ghost" id="stResetAllBtn">Reset All</button>
      </div>
    </div>

    <div class="studio-search-row">
      <input id="stSearchInput" type="search" value="${esc(studioState.searchQuery)}" placeholder="Search themes, backgrounds, fonts, widgets...">
      <div class="rms-actions">
        ${[["mobile", "📱 Mobile"], ["tablet", "📲 Tablet"], ["laptop", "💻 Laptop"], ["desktop", "🖥️ Desktop"]].map(([d, lbl]) =>
          `<button type="button" class="btn btn-sm ${studioState.previewDevice === d ? "btn-primary" : "btn-secondary"}" data-st-device="${d}">${lbl}</button>`
        ).join("")}
      </div>
    </div>

    <div class="studio-tabs">
      ${tabs.map(tb => `<button type="button" class="studio-tab ${studioState.activeTab === tb.id ? "is-active" : ""}" data-st-tab="${tb.id}">${tb.label}</button>`).join("")}
    </div>

    ${bodyHtml}

    <div class="studio-preview-stage" style="margin-top:16px;">
      <div class="rms-summary-row" style="margin-bottom:8px;">
        <strong>Live Device Preview (${esc(studioState.previewDevice.toUpperCase())})</strong>
        ${contrastBadge}
      </div>
      <div class="studio-preview-frame is-${esc(studioState.previewDevice)}">
        <div style="padding:12px 16px;background:${esc(c.tokens.header)};border-bottom:1px solid ${esc(c.tokens.border)};display:flex;justify-content:space-between;align-items:center;">
          <strong>${esc(c.brandName)}</strong>
          <span class="rms-pill is-ok">${esc(c.cardStyle)} · ${esc(c.buttonStyle)}</span>
        </div>
        <div style="padding:16px;">
          <div class="panel" style="margin:0;">
            <h4 style="margin:0 0 6px;">Sample Dashboard Card</h4>
            <p style="margin:0 0 10px;color:var(--text-secondary);font-size:13px;">Previewing ${esc(c.fontFamily)} (${c.fontSizePx}px) with ${esc(c.tokens.accent)} accent.</p>
            <button type="button" class="btn btn-sm btn-primary">Sample Action</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function wireStudioEvents() {
  const root = document.getElementById("rmsStudioMount");
  if (!root) return;

  root.addEventListener("click", async e => {
    const tabBtn = e.target.closest("[data-st-tab]");
    if (tabBtn) { studioState.activeTab = tabBtn.dataset.stTab; renderStudio(); return; }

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

    const applyBtn = e.target.closest("[data-st-apply-theme]");
    if (applyBtn) {
      const all = [...STUDIO_THEMES, ...getCustomThemes()];
      const th = all.find(x => x.id === applyBtn.dataset.stApplyTheme);
      if (th) {
        pushUndo();
        applyStudioConfig({
          ...studioState.config,
          themeId: th.id,
          mode: th.mode,
          bgMode: "solid",
          bgSolid: th.tokens.bg,
          tokens: { ...th.tokens }
        });
        renderStudio();
        toast(`Applied theme: ${th.name}`, "success");
      }
      return;
    }

    const solidBtn = e.target.closest("[data-st-solid]");
    if (solidBtn) {
      pushUndo();
      applyStudioConfig({ ...studioState.config, bgMode: "solid", bgSolid: solidBtn.dataset.stSolid, tokens: { ...studioState.config.tokens, bg: solidBtn.dataset.stSolid } });
      renderStudio();
      return;
    }

    const accBtn = e.target.closest("[data-st-accent]");
    if (accBtn) {
      pushUndo();
      applyStudioConfig({ ...studioState.config, tokens: { ...studioState.config.tokens, accent: accBtn.dataset.stAccent, primary: accBtn.dataset.stAccent } });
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
        pushUndo();
        [arr[idx], arr[sw]] = [arr[sw], arr[idx]];
        applyStudioConfig({ ...studioState.config, widgetsOrder: arr });
        renderStudio();
      }
      return;
    }

    if (e.target.id === "stUndoBtn" && studioState.undoStack.length) {
      studioState.redoStack.push(structuredClone(studioState.config));
      applyStudioConfig(studioState.undoStack.pop());
      renderStudio();
      return;
    }
    if (e.target.id === "stRedoBtn" && studioState.redoStack.length) {
      studioState.undoStack.push(structuredClone(studioState.config));
      applyStudioConfig(studioState.redoStack.pop());
      renderStudio();
      return;
    }
    if (e.target.id === "stModeToggleBtn") {
      studioState.beginnerMode = !studioState.beginnerMode;
      renderStudio();
      return;
    }
    if (e.target.id === "stSaveCloudBtn") {
      try {
        if (studioState.restaurantId) {
          const compact = {
            accent: studioState.config.tokens.accent,
            themePreset: studioState.config.themeId,
            mode: studioState.config.mode,
            fontFamily: studioState.config.fontFamily,
            widgetsOrder: studioState.config.widgetsOrder.slice(0, 14),
            hiddenWidgets: studioState.config.hiddenWidgets.slice(0, 14),
            studioJson: JSON.stringify(studioState.config).slice(0, 28000)
          };
          await saveRestaurantUiConfig(studioState.restaurantId, compact);
        }
        studioState.savedSnapshot = structuredClone(studioState.config);
        studioState.unsaved = false;
        renderStudio();
        toast("Design Studio configuration saved!", "success");
      } catch (err) {
        toast(err?.message || "Saved locally on this device.", "info");
      }
      return;
    }
    if (e.target.id === "stCancelBtn") {
      applyStudioConfig(studioState.savedSnapshot);
      studioState.unsaved = false;
      renderStudio();
      toast("Reverted unsaved changes.", "info");
      return;
    }
    if (e.target.id === "stResetAllBtn") {
      if (!confirm("Reset all Design Studio settings back to Obsidian Dark default?")) return;
      pushUndo();
      applyStudioConfig(DEFAULT_STUDIO_CONFIG);
      renderStudio();
      toast("Reset to DineFlow Obsidian Dark default.", "info");
      return;
    }
    if (e.target.id === "stCreateCustomThemeBtn") {
      const name = prompt("Name for your custom theme:", "My Custom Theme");
      if (!name) return;
      const list = getCustomThemes();
      const id = `custom_${Date.now()}`;
      list.push({ id, name: name.slice(0, 40), group: "custom", mode: studioState.config.mode, tokens: { ...studioState.config.tokens } });
      saveCustomThemes(list);
      toast(`Saved custom theme "${name}"!`, "success");
      renderStudio();
      return;
    }
    if (e.target.id === "stExportThemeBtn") {
      const blob = new Blob([JSON.stringify(studioState.config, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "dineflow-theme-config.json";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    if (e.target.id === "stNativeShareBtn") {
      const url = window.location.origin;
      if (navigator.share) {
        navigator.share({ title: `${studioState.config.brandName} — Restaurant App`, text: "Check out DineFlow!", url }).catch(() => {});
      } else {
        navigator.clipboard?.writeText(url);
        toast("App link copied!", "success");
      }
      return;
    }
    if (e.target.id === "stCopyShareUrlBtn") {
      await navigator.clipboard?.writeText(window.location.origin);
      toast("App link copied to clipboard!", "success");
    }
  });

  root.addEventListener("input", e => {
    const id = e.target.id;
    if (id === "stSearchInput") { studioState.searchQuery = e.target.value; renderStudio(); return; }
    if (e.target.dataset.stTok) {
      pushUndo();
      applyStudioConfig({ ...studioState.config, tokens: { ...studioState.config.tokens, [e.target.dataset.stTok]: e.target.value } });
      return;
    }
    if (e.target.dataset.stStatus) {
      pushUndo();
      applyStudioConfig({ ...studioState.config, statusColors: { ...studioState.config.statusColors, [e.target.dataset.stStatus]: e.target.value } });
      return;
    }
    if (id === "stGradC1" || id === "stGradC2") {
      pushUndo();
      applyStudioConfig({ ...studioState.config, bgMode: "gradient", bgGradient: { ...studioState.config.bgGradient, c1: document.getElementById("stGradC1").value, c2: document.getElementById("stGradC2").value } });
      return;
    }
    if (id === "stImgOverlay") {
      pushUndo();
      applyStudioConfig({ ...studioState.config, bgImage: { ...studioState.config.bgImage, overlay: Number(e.target.value) } });
      return;
    }
    if (id === "stFontSize") { pushUndo(); applyStudioConfig({ ...studioState.config, fontSizePx: Number(e.target.value) }); return; }
    if (id === "stLineHeight") { pushUndo(); applyStudioConfig({ ...studioState.config, lineHeight: Number(e.target.value) }); return; }
    if (id === "stRadiusRange") { pushUndo(); applyStudioConfig({ ...studioState.config, borderRadiusPx: Number(e.target.value) }); return; }
    if (id === "stMaxWidthRange") { pushUndo(); applyStudioConfig({ ...studioState.config, contentMaxWidthPx: Number(e.target.value) }); return; }
    if (id === "stHeaderHRange") { pushUndo(); applyStudioConfig({ ...studioState.config, headerHeightPx: Number(e.target.value) }); return; }
    if (id === "stLogoSize") { pushUndo(); applyStudioConfig({ ...studioState.config, logoSizePx: Number(e.target.value) }); return; }
    if (id === "stBrandName") { pushUndo(); applyStudioConfig({ ...studioState.config, brandName: e.target.value }); return; }
    if (id === "stFooterText") { pushUndo(); applyStudioConfig({ ...studioState.config, footerText: e.target.value }); return; }
    if (id === "stLoginWelcome") { pushUndo(); applyStudioConfig({ ...studioState.config, loginWelcomeText: e.target.value }); }
  });

  root.addEventListener("change", async e => {
    const id = e.target.id;
    if (id === "stBgModeSel") { pushUndo(); applyStudioConfig({ ...studioState.config, bgMode: e.target.value }); renderStudio(); return; }
    if (id === "stGradDir") { pushUndo(); applyStudioConfig({ ...studioState.config, bgMode: "gradient", bgGradient: { ...studioState.config.bgGradient, dir: e.target.value } }); return; }
    if (id === "stGradPresetSel") {
      const gp = GRADIENT_PRESETS.find(x => x.id === e.target.value);
      if (gp) { pushUndo(); applyStudioConfig({ ...studioState.config, bgMode: "gradient", bgGradient: { dir: gp.dir, c1: gp.c1, c2: gp.c2, intensity: 100 } }); renderStudio(); }
      return;
    }
    if (id === "stImgPresetSel") { pushUndo(); applyStudioConfig({ ...studioState.config, bgMode: "image", bgImage: { ...studioState.config.bgImage, presetId: e.target.value, customUrl: "" } }); return; }
    if (id === "stImgUploadInput" && e.target.files?.[0]) {
      const reader = new FileReader();
      reader.onload = () => {
        pushUndo();
        applyStudioConfig({ ...studioState.config, bgMode: "image", bgImage: { ...studioState.config.bgImage, customUrl: String(reader.result || "") } });
      };
      reader.readAsDataURL(e.target.files[0]);
      return;
    }
    if (id === "stPatternSel") { pushUndo(); applyStudioConfig({ ...studioState.config, bgPattern: e.target.value }); return; }
    if (id === "stEffectSel") { pushUndo(); applyStudioConfig({ ...studioState.config, visualEffect: e.target.value }); return; }
    if (id === "stFontSel") { pushUndo(); applyStudioConfig({ ...studioState.config, fontFamily: e.target.value }); renderStudio(); return; }
    if (id === "stFontWeight") { pushUndo(); applyStudioConfig({ ...studioState.config, fontWeight: Number(e.target.value) }); return; }
    if (id === "stCardStyleSel") { pushUndo(); applyStudioConfig({ ...studioState.config, cardStyle: e.target.value }); renderStudio(); return; }
    if (id === "stBtnStyleSel") { pushUndo(); applyStudioConfig({ ...studioState.config, buttonStyle: e.target.value }); renderStudio(); return; }
    if (id === "stInputStyleSel") { pushUndo(); applyStudioConfig({ ...studioState.config, inputStyle: e.target.value }); return; }
    if (id === "stLayoutSel") { pushUndo(); applyStudioConfig({ ...studioState.config, layoutPreset: e.target.value }); return; }
    if (id === "stAnimSel") { pushUndo(); applyStudioConfig({ ...studioState.config, animIntensity: e.target.value }); return; }
    if (id === "stFooterAlign") { pushUndo(); applyStudioConfig({ ...studioState.config, footerAlign: e.target.value }); return; }
    if (id === "stLangSel") { setLang(e.target.value); toast("Language updated!", "success"); return; }
    if (id === "stCurrencySel") { saveLocalePrefs({ currency: e.target.value }); toast("Currency updated!", "success"); return; }
    if (id === "stDateFmtSel") { saveLocalePrefs({ dateFormat: e.target.value }); return; }
    if (id === "stTimeFmtSel") { saveLocalePrefs({ timeFormat: e.target.value }); return; }
    if (e.target.dataset.stWtog) {
      pushUndo();
      const set = new Set(studioState.config.hiddenWidgets || []);
      if (e.target.checked) set.delete(e.target.dataset.stWtog); else set.add(e.target.dataset.stWtog);
      applyStudioConfig({ ...studioState.config, hiddenWidgets: Array.from(set) });
      return;
    }
    if (id === "stImportThemeInput" && e.target.files?.[0]) {
      try {
        const parsed = JSON.parse(await e.target.files[0].text());
        pushUndo();
        applyStudioConfig(parsed);
        renderStudio();
        toast("Theme imported!", "success");
      } catch (_) { toast("Invalid theme JSON.", "error"); }
    }
  });
}

export function initDesignStudio() {
  try {
    const saved = JSON.parse(localStorage.getItem(STUDIO_STORAGE_KEY) || "null");
    if (saved) {
      studioState.savedSnapshot = saved;
      applyStudioConfig(saved);
    }
  } catch (_) {}
  renderStudio();
  wireStudioEvents();

  window.__dineflowStudio = {
    syncRestaurant(restId, isOwner, uiConfig) {
      studioState.restaurantId = restId || "";
      studioState.isOwner = Boolean(isOwner);
      if (uiConfig && uiConfig.studioJson) {
        try {
          const parsed = JSON.parse(uiConfig.studioJson);
          studioState.savedSnapshot = parsed;
          applyStudioConfig(parsed);
          renderStudio();
        } catch (_) {}
      }
    }
  };
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initDesignStudio);
} else {
  initDesignStudio();
}
