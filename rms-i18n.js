// ================================================================
// DineFlow — Strict Zero-Leak Multilingual & Localization Engine
// Supports 10 Languages: EN, TE, HI, TA, KN, ML, MR, BN, GU, PA
// When a non-English language is selected, EVERY UI label, button,
// tab, heading, placeholder, tooltip, modal, toast, and dynamic
// template is rendered in that language ONLY — zero English leaks.
// ================================================================

const LANG_STORAGE_KEY = "dineflow_language_v1";
const LOCALE_PREFS_KEY = "dineflow_locale_prefs_v1";
const PACK_VERSION = "70";
const PACK_CACHE_PREFIX = `dineflow_i18n_pack_v${PACK_VERSION}_`;

export const SUPPORTED_LANGUAGES = [
  { code: "en", label: "English", native: "English", short: "English", font: "" },
  { code: "te", label: "Telugu", native: "తెలుగు", short: "తెలుగు", font: "Noto+Sans+Telugu:wght@400;500;600;700" },
  { code: "hi", label: "Hindi", native: "हिन्दी", short: "हिन्दी", font: "Noto+Sans+Devanagari:wght@400;500;600;700" },
  { code: "ta", label: "Tamil", native: "தமிழ்", short: "தமிழ்", font: "Noto+Sans+Tamil:wght@400;500;600;700" },
  { code: "kn", label: "Kannada", native: "ಕನ್ನಡ", short: "ಕನ್ನಡ", font: "Noto+Sans+Kannada:wght@400;500;600;700" },
  { code: "ml", label: "Malayalam", native: "മലയാളം", short: "മലയാളം", font: "Noto+Sans+Malayalam:wght@400;500;600;700" },
  { code: "mr", label: "Marathi", native: "मराठी", short: "मराठी", font: "Noto+Sans+Devanagari:wght@400;500;600;700" },
  { code: "bn", label: "Bengali", native: "বাংলা", short: "বাংলা", font: "Noto+Sans+Bengali:wght@400;500;600;700" },
  { code: "gu", label: "Gujarati", native: "ગુજરાતી", short: "ગુજરાતી", font: "Noto+Sans+Gujarati:wght@400;500;600;700" },
  { code: "pa", label: "Punjabi", native: "ਪੰਜਾਬੀ", short: "ਪੰਜਾਬੀ", font: "Noto+Sans+Gurmukhi:wght@400;500;600;700" }
];

const LANG_MAP = Object.fromEntries(SUPPORTED_LANGUAGES.map(l => [l.code, l]));

// Canonical English semantic keys (used by data-i18n and t(key)).
// Non-English values are resolved strictly through the active language pack!
export const DICT = {
  en: {
    nav_rate: "Home",
    nav_orders: "Bills",
    nav_menu: "Menu",
    nav_insights: "Stats",
    nav_discover: "Discover",
    nav_map: "Map",
    nav_favorites: "Saved",
    nav_qr: "QR & Tables",
    nav_pos: "Billing",
    nav_inventory: "Stock & Items",
    nav_expenses: "Expenses & Profit",
    nav_customers: "Customers",
    nav_tables: "Tables & Bookings",
    nav_staff: "Staff & Access",
    nav_customize: "Design Studio",
    nav_backups: "Backup & Safety",
    pos_title: "Billing",
    pos_subtitle: "Make bills for dine-in, takeaway, and delivery with tax, discounts, and automatic stock updates.",
    pos_generate_bill: "Generate Bill & Checkout",
    pos_clear_ticket: "Clear Ticket",
    pos_billing_history: "Billing History & Refunds",
    pos_order_type: "Order Type",
    pos_dine_in: "Dine-in",
    pos_takeaway: "Takeaway",
    pos_delivery: "Delivery",
    pos_subtotal: "Subtotal",
    pos_discount: "Discount",
    pos_gst: "GST / Tax",
    pos_grand_total: "Grand Total",
    pos_print_invoice: "Print / Save PDF",
    pos_download_invoice: "Download Invoice",
    pos_refund_bill: "Refund / Cancel",
    orders_kds_mode: "Kitchen Display (KDS)",
    orders_list_mode: "Order Queue",
    inv_title: "Stock & Items",
    inv_subtitle: "Keep track of ingredients, recipes, low-stock alerts, suppliers, and wastage.",
    inv_add_item: "Add Stock Item",
    inv_low_stock: "Low Stock Alerts",
    inv_suppliers: "Suppliers",
    inv_recipes: "Dish Recipes (Auto-Deduct on Bill)",
    inv_movements: "Recent Stock Movements",
    exp_title: "Expenses & Profit",
    exp_subtitle: "Record daily rent, electricity, salaries, and purchases to see your estimated profit.",
    exp_add: "Record Expense",
    cust_title: "Customers & Rewards",
    cust_subtitle: "View guest profiles, past orders, reward points, and private contact details.",
    tbl_title: "Table & Reservation Management",
    tbl_subtitle: "Manage floor tables, live occupancy, table orders & guest reservations.",
    staff_title: "Staff & Access",
    staff_subtitle: "Set access for managers, cashiers, and kitchen staff and view activity history.",
    cust_ui_title: "Design Studio",
    cust_ui_subtitle: "Pick themes, colors, fonts, backgrounds, card styles, and animations with live preview.",
    sec_title: "Backup & Safety",
    sec_subtitle: "Save and restore backups of your menu, bills, stock, expenses, tables, and guests.",
    lang_label: "App Language",
    btn_save: "Save",
    btn_reset: "Reset",
    btn_export_csv: "Download Sheet",
    btn_export_pdf: "Export PDF (Print)",
    share_app: "Share DineFlow App",
    status_paid: "PAID",
    status_unpaid: "UNPAID",
    status_refunded: "REFUNDED",
    status_cancelled: "CANCELLED",
    lang_updated: "Language updated!"
  }
};

// Runtime pack cache: lang -> { exact: {}, lower: {}, words: {}, keys: {}, patterns: {} }
const packCache = new Map();
const packLoading = new Map();
const origTextMap = new WeakMap(); // Text node -> original English text
const origAttrMap = new WeakMap(); // Element -> { placeholder, title, aria-label, value }
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "SVG", "PATH", "CIRCLE", "RECT", "LINE", "POLYLINE", "POLYGON", "CODE", "PRE"]);
const TRANSLATABLE_ATTRS = ["placeholder", "title", "aria-label"];

let currentLang = readSavedLang();
let observer = null;
let isApplying = false;
let pendingRoots = new Set();
let flushScheduled = false;
let origDocTitle = document.title || "DineFlow";

function readSavedLang() {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved && LANG_MAP[saved]) return saved;
  } catch (_) {}
  return "en";
}

function normalizeStr(s) {
  return String(s || "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function shouldSkipText(str) {
  if (!str || str.length < 1) return true;
  if (!/[A-Za-z]/.test(str)) return true; // numbers, symbols, currency, already non-Latin
  if (/^https?:\/\//i.test(str)) return true;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) return true; // email
  if (/^[a-z0-9._-]+@[a-z0-9.-]+$/i.test(str)) return true; // UPI ID
  if (/^#[0-9a-f]{3,8}$/i.test(str)) return true; // hex color
  if (/^(INV|ORD|BILL|TXN|UTR|POS|REF|DF)-[A-Z0-9-]+$/i.test(str)) return true; // IDs
  if (/^[A-Z0-9]{8,}$/.test(str)) return true; // opaque codes
  return false;
}

function shouldSkipElement(el) {
  if (!el || el.nodeType !== 1) return true;
  if (SKIP_TAGS.has(el.tagName)) return true;
  if (el.hasAttribute("data-no-i18n")) return true;
  if (el.closest("[data-no-i18n], svg, code, pre")) return true;
  return false;
}

function ensureIndicFont(code) {
  const info = LANG_MAP[code];
  if (!info || !info.font) return;
  const linkId = `df-font-${code}`;
  if (document.getElementById(linkId)) return;
  const link = document.createElement("link");
  link.id = linkId;
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${info.font}&display=swap`;
  document.head.appendChild(link);
}

function compilePack(raw) {
  const phrases = (raw && raw.phrases) || {};
  const keys = (raw && raw.keys) || {};
  const words = (raw && raw.words) || {};
  const patterns = (raw && raw.patterns) || {};
  const lower = Object.create(null);
  const exact = Object.create(null);
  for (const [k, v] of Object.entries(phrases)) {
    const nk = normalizeStr(k);
    if (nk && typeof v === "string" && v.trim()) {
      exact[nk] = v;
      lower[nk.toLowerCase()] = v;
    }
  }
  const wordLower = Object.create(null);
  for (const [k, v] of Object.entries(words)) {
    const nk = normalizeStr(k).toLowerCase();
    if (nk && typeof v === "string" && v.trim()) wordLower[nk] = v;
  }
  // Build sorted multi-word + single-word keys for controlled fallback replacement
  const sortedWords = Object.keys(wordLower).sort((a, b) => b.length - a.length);
  return { exact, lower, keys, words: wordLower, sortedWords, patterns };
}

function loadCachedPackFromStorage(code) {
  try {
    const raw = localStorage.getItem(PACK_CACHE_PREFIX + code);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && parsed.phrases) {
      return compilePack(parsed);
    }
  } catch (_) {}
  return null;
}

function savePackToStorage(code, raw) {
  try {
    // Keep storage tidy: remove stale version packs
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith("dineflow_i18n_pack_v") && !k.startsWith(PACK_CACHE_PREFIX)) {
        localStorage.removeItem(k);
      }
    }
    localStorage.setItem(PACK_CACHE_PREFIX + code, JSON.stringify(raw));
  } catch (_) {}
}

async function fetchPack(code) {
  if (code === "en") return null;
  if (packCache.has(code)) return packCache.get(code);
  if (packLoading.has(code)) return packLoading.get(code);

  const stored = loadCachedPackFromStorage(code);
  if (stored) {
    packCache.set(code, stored);
  }

  const p = fetch(`/i18n/${encodeURIComponent(code)}.json?v=${PACK_VERSION}`, { cache: "default" })
    .then(res => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then(raw => {
      const compiled = compilePack(raw);
      packCache.set(code, compiled);
      savePackToStorage(code, raw);
      packLoading.delete(code);
      return compiled;
    })
    .catch(() => {
      packLoading.delete(code);
      return stored || null;
    });

  packLoading.set(code, p);
  return stored || p;
}

function fillTemplate(tpl, vars) {
  if (!tpl) return "";
  return String(tpl).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ""));
}

function translateByPatterns(norm, pack) {
  const pt = pack.patterns || {};
  let m;

  // Version labels
  if ((m = norm.match(/^Web v(\d+)$/i))) {
    return fillTemplate(pt.web_version || "v{v}", { v: m[1] });
  }
  if ((m = norm.match(/^App v([\d.]+) · Web v(\d+)$/i))) {
    return fillTemplate(pt.app_web_version || "v{a} · v{w}", { a: m[1], w: m[2] });
  }
  // Table / Bill / Order IDs
  if ((m = norm.match(/^Table\s+([A-Za-z0-9-]+)$/i))) {
    return fillTemplate(pt.table_n || "{table} {n}", { table: pack.words.table || "Table", n: m[1] });
  }
  if ((m = norm.match(/^Bill\s+#?([A-Za-z0-9-]+)$/i))) {
    return fillTemplate(pt.bill_n || "{bill} #{n}", { bill: pack.words.bill || "Bill", n: m[1] });
  }
  if ((m = norm.match(/^Order\s+#?([A-Za-z0-9-]+)$/i))) {
    return fillTemplate(pt.order_n || "{order} #{n}", { order: pack.words.order || "Order", n: m[1] });
  }
  // Counts & pills
  if ((m = norm.match(/^(\d+)\s+items?$/i))) {
    return fillTemplate(pt.n_items || "{n}", { n: m[1] });
  }
  if ((m = norm.match(/^(\d+)\s+dish(?:es)?$/i))) {
    return fillTemplate(pt.n_dishes || "{n}", { n: m[1] });
  }
  if ((m = norm.match(/^(\d+)\s+orders?$/i))) {
    return fillTemplate(pt.n_orders || "{n}", { n: m[1] });
  }
  if ((m = norm.match(/^(\d+)\s+reviews?$/i))) {
    return fillTemplate(pt.n_reviews || "{n}", { n: m[1] });
  }
  if ((m = norm.match(/^(\d+)m\s+ago$/i))) {
    return fillTemplate(pt.mins_ago || "{n}", { n: m[1] });
  }
  if ((m = norm.match(/^(\d+)h\s+ago$/i))) {
    return fillTemplate(pt.hours_ago || "{n}", { n: m[1] });
  }
  if ((m = norm.match(/^(\d+)d\s+ago$/i))) {
    return fillTemplate(pt.days_ago || "{n}", { n: m[1] });
  }
  if ((m = norm.match(/^(\d+)\s*\/\s*(\d+)\s+active$/i))) {
    return fillTemplate(pt.n_of_m_active || "{n} / {m}", { n: m[1], m: m[2] });
  }
  if ((m = norm.match(/^Admin Team\s*\((\d+)\)$/i)) && pt.admin_team_count) {
    return fillTemplate(pt.admin_team_count, { n: m[1] });
  }
  if ((m = norm.match(/^Sign in with Google to verify Bill\s+(.+)\s+and rate your dishes\.$/i)) && pt.verify_bill_prompt) {
    return fillTemplate(pt.verify_bill_prompt, { bill: m[1] });
  }
  if ((m = norm.match(/^Remove\s+(.+)\s+from Admin Mode access\?$/i)) && pt.remove_admin_confirm) {
    return fillTemplate(pt.remove_admin_confirm, { email: m[1] });
  }
  // Dynamic server-side math CAPTCHA prompts & accessible hints
  if ((m = norm.match(/^Security check:\s*What is\s+(\d+)\s*([+\-×x*])\s*(\d+)\?$/i))) {
    return fillTemplate(pt.captcha_q || "{a} {op} {b}?", { a: m[1], op: m[2], b: m[3] });
  }
  if ((m = norm.match(/^Add\s+(\d+)\s+and\s+(\d+)$/i))) {
    return fillTemplate(pt.captcha_add || "{a} + {b}", { a: m[1], b: m[2] });
  }
  if ((m = norm.match(/^Subtract\s+(\d+)\s+from\s+(\d+)$/i))) {
    return fillTemplate(pt.captcha_sub || "{b} - {a}", { a: m[1], b: m[2] });
  }
  // Grand Total (X dishes, Y qty)
  if ((m = norm.match(/^Grand Total \((\d+)\s+dish(?:es)?,\s*(\d+)\s+qty\)$/i))) {
    return fillTemplate(pt.grand_total_summary || "{total} ({d}, {q})", {
      total: pack.words.total || "Total",
      d: m[1],
      q: m[2]
    });
  }
  // Subtotal / Discount / GST line
  if (norm.includes("Subtotal:") && (norm.includes("CGST") || norm.includes("Discount") || !norm.includes("\n"))) {
    const subLabel = pack.words.subtotal || "Subtotal";
    const discLabel = pack.words.discount || "Discount";
    const cgstLabel = pack.words.cgst || "CGST";
    const sgstLabel = pack.words.sgst || "SGST";
    return norm
      .replace(/Subtotal:/g, `${subLabel}:`)
      .replace(/Discount:/g, `${discLabel}:`)
      .replace(/CGST\s*\(/g, `${cgstLabel} (`)
      .replace(/SGST\s*\(/g, `${sgstLabel} (`);
  }
  // Dual-QR captions
  if ((m = norm.match(/^Scan to rate the (\d+) dish(?:es)? on this bill \(([^)]+)\)$/i))) {
    return fillTemplate(pt.scan_rate_bill_dishes || "{n} ({b})", { n: m[1], b: m[2] });
  }
  if ((m = norm.match(/^Scan to rate dishes on Bill (.+)$/i))) {
    return fillTemplate(pt.scan_rate_bill || "{b}", { b: m[1] });
  }
  if ((m = norm.match(/^Scan to pay (₹[\d,.]+)\s*·\s*(.+)$/i))) {
    return fillTemplate(pt.scan_pay_upi || "{a} · {u}", { a: m[1], u: m[2] });
  }
  if ((m = norm.match(/^Scan to pay (₹[\d,.]+)$/i))) {
    return fillTemplate(pt.scan_pay || "{a}", { a: m[1] });
  }
  if ((m = norm.match(/^Paid via ([A-Za-z ]+)\s*·\s*(.+)$/i))) {
    return fillTemplate(pt.paid_via_detail || "{m} · {u}", { m: translateToken(m[1], pack), u: m[2] });
  }
  if ((m = norm.match(/^Paid via ([A-Za-z ]+)$/i))) {
    return fillTemplate(pt.paid_via || "{m}", { m: translateToken(m[1], pack) });
  }
  if ((m = norm.match(/^PAID\s*·\s*(.+)$/i))) {
    return `${pack.keys.status_paid || pack.words.paid || "PAID"} · ${translateToken(m[1], pack)}`;
  }
  if ((m = norm.match(/^✓ PAYMENT DONE \(([^)]+)\)$/i))) {
    return fillTemplate(pt.payment_done_mode || "✓ {m}", { m: translateToken(m[1], pack) });
  }
  if ((m = norm.match(/^Pay (₹[\d,.]+) in UPI App.*$/i))) {
    return fillTemplate(pt.pay_in_upi_app || "{a}", { a: m[1] });
  }
  if ((m = norm.match(/^Language switched to (.+)$/i))) {
    return fillTemplate(pt.lang_switched || "{l}", { l: m[1] });
  }
  if ((m = norm.match(/^Signed in as Super Admin:\s*(.+)$/i))) {
    return fillTemplate(pt.signed_in_admin || "{e}", { e: m[1] });
  }
  return null;
}

function translateToken(tok, pack) {
  const n = normalizeStr(tok).toLowerCase();
  if (pack.lower[n]) return pack.lower[n];
  if (pack.words[n]) return pack.words[n];
  return tok;
}

function translateByWords(norm, pack) {
  // Only replace known standalone English UI words inside short UI strings
  // (never mangle emails, URLs, or long sentences without exact matches)
  if (!pack.sortedWords || !pack.sortedWords.length) return null;
  if (/@|https?:\/\//.test(norm)) return null;
  if (norm.length > 90) return null;

  let changed = false;
  let out = norm;

  // Replace longest words/phrases first with word boundaries
  for (const w of pack.sortedWords) {
    if (w.length < 2) continue;
    const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rx = new RegExp(`\\b${escaped}\\b`, "gi");
    if (rx.test(out)) {
      out = out.replace(rx, () => {
        changed = true;
        return pack.words[w];
      });
    }
  }
  return changed ? out : null;
}

export function translateText(rawText, langOverride = "") {
  const lang = langOverride || currentLang;
  if (!rawText || lang === "en") return rawText;
  const norm = normalizeStr(rawText);
  if (shouldSkipText(norm)) return rawText;

  const pack = packCache.get(lang);
  if (!pack) return rawText;

  // Preserve leading/trailing whitespace from DOM text nodes
  const lead = (rawText.match(/^\s*/) || [""])[0];
  const trail = (rawText.match(/\s*$/) || [""])[0];

  // 1. Exact phrase match
  if (pack.exact[norm]) return lead + pack.exact[norm] + trail;
  const low = norm.toLowerCase();
  if (pack.lower[low]) return lead + pack.lower[low] + trail;

  // 2. Strip trailing punctuation/arrows/symbols and retry exact match
  const strippedMatch = norm.match(/^([✦★✓×+−→←·•🔒🌐✨♡♥\s]*)(.*?)([\s→←:*….,!?;]+)?$/u);
  if (strippedMatch && strippedMatch[2] && strippedMatch[2] !== norm) {
    const core = normalizeStr(strippedMatch[2]);
    const hit = pack.exact[core] || pack.lower[core.toLowerCase()];
    if (hit) {
      return lead + (strippedMatch[1] || "") + hit + (strippedMatch[3] || "") + trail;
    }
  }

  // 3. Dynamic regex pattern templates
  const patHit = translateByPatterns(norm, pack);
  if (patHit) return lead + patHit + trail;

  // 4. Multi-part separator strings ("Home · Menu · Rate" or "Owner | Customer")
  if (/(\s[·|]\s)/.test(norm)) {
    const parts = norm.split(/(\s[·|]\s)/);
    let anyChanged = false;
    const translated = parts.map(p => {
      if (/^\s[·|]\s$/.test(p)) return p;
      const sub = translateText(p, lang);
      if (sub !== p) anyChanged = true;
      return sub;
    }).join("");
    if (anyChanged) return lead + translated + trail;
  }

  // 5. Standalone UI word fallback for short phrases
  const wordHit = translateByWords(norm, pack);
  if (wordHit) return lead + wordHit + trail;

  return rawText;
}

export function getLang() {
  return currentLang;
}

export function t(key, fallback = "") {
  if (currentLang === "en") {
    return DICT.en[key] || fallback || key;
  }
  const pack = packCache.get(currentLang);
  if (pack && pack.keys && pack.keys[key]) return pack.keys[key];
  const enVal = DICT.en[key] || fallback || key;
  return translateText(enVal, currentLang);
}

function applyElementAttrs(el, lang) {
  if (shouldSkipElement(el)) return;
  let saved = origAttrMap.get(el);
  if (!saved) {
    saved = {};
    for (const attr of TRANSLATABLE_ATTRS) {
      if (el.hasAttribute(attr)) saved[attr] = el.getAttribute(attr);
    }
    if (el.tagName === "INPUT" && (el.type === "button" || el.type === "submit")) {
      saved.value = el.value;
    }
    origAttrMap.set(el, saved);
  }
  for (const attr of TRANSLATABLE_ATTRS) {
    if (Object.prototype.hasOwnProperty.call(saved, attr)) {
      const orig = saved[attr];
      const next = lang === "en" ? orig : translateText(orig, lang);
      if (el.getAttribute(attr) !== next) el.setAttribute(attr, next);
    }
  }
  if (Object.prototype.hasOwnProperty.call(saved, "value")) {
    const next = lang === "en" ? saved.value : translateText(saved.value, lang);
    if (el.value !== next) el.value = next;
  }
}

function applyTextNode(node, lang) {
  const parent = node.parentElement;
  if (!parent || shouldSkipElement(parent)) return;

  // Handle data-i18n elements directly at element level (skip duplicating here)
  if (!origTextMap.has(node)) {
    const val = node.nodeValue;
    if (!val || !val.trim()) return;
    // Only record non-empty text nodes when English or not yet translated
    origTextMap.set(node, val);
  }
  const orig = origTextMap.get(node);
  if (!orig || !orig.trim()) return;

  let next = orig;
  if (lang !== "en") {
    const key = parent.childNodes.length === 1 ? parent.getAttribute("data-i18n") : null;
    if (key) {
      const pack = packCache.get(lang);
      next = (pack && pack.keys && pack.keys[key]) || translateText(orig, lang);
    } else {
      next = translateText(orig, lang);
    }
  } else {
    const key = parent.childNodes.length === 1 ? parent.getAttribute("data-i18n") : null;
    if (key && DICT.en[key]) next = DICT.en[key];
  }

  if (node.nodeValue !== next) {
    node.nodeValue = next;
  }
}

function walkAndTranslate(root, lang) {
  if (!root) return;
  if (root.nodeType === 3) {
    applyTextNode(root, lang);
    return;
  }
  if (root.nodeType !== 1 && root.nodeType !== 11 && root.nodeType !== 9) return;

  if (root.nodeType === 1) {
    if (shouldSkipElement(root)) return;
    applyElementAttrs(root, lang);
  }

  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    {
      acceptNode(n) {
        if (n.nodeType === 1) {
          if (shouldSkipElement(n)) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
        return n.nodeValue && n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
    }
  );
  let cur;
  while ((cur = walker.nextNode())) {
    if (cur.nodeType === 1) {
      applyElementAttrs(cur, lang);
    } else if (cur.nodeType === 3) {
      applyTextNode(cur, lang);
    }
  }
}

export function applyI18n(root = document.body) {
  if (!root || isApplying) return;
  isApplying = true;
  try {
    if (observer) observer.disconnect();
    // Document title
    document.title = currentLang === "en" ? origDocTitle : translateText(origDocTitle, currentLang);
    // Data-i18n semantic elements first + full DOM pass
    walkAndTranslate(root, currentLang);
    syncLanguageControls();
  } finally {
    if (observer && document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true
      });
    }
    isApplying = false;
  }
}

function scheduleFlush() {
  if (flushScheduled) return;
  flushScheduled = true;
  const run = () => {
    flushScheduled = false;
    const roots = Array.from(pendingRoots);
    pendingRoots.clear();
    if (!roots.length || currentLang === "en") return;
    isApplying = true;
    try {
      if (observer) observer.disconnect();
      for (const r of roots) {
        if (r && (r.isConnected || r === document.body)) {
          walkAndTranslate(r, currentLang);
        }
      }
    } finally {
      if (observer && document.body) {
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          characterData: true
        });
      }
      isApplying = false;
    }
  };
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(run);
  } else {
    setTimeout(run, 16);
  }
}

function startObserver() {
  if (observer || typeof MutationObserver === "undefined" || !document.body) return;
  observer = new MutationObserver(mutations => {
    if (isApplying) return;
    for (const m of mutations) {
      if (m.type === "childList") {
        m.addedNodes.forEach(n => {
          if (n.nodeType === 1 || n.nodeType === 3) {
            if (currentLang === "en") {
              // Still snapshot original text for newly added English nodes!
              if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim() && !origTextMap.has(n)) {
                origTextMap.set(n, n.nodeValue);
              }
            } else {
              pendingRoots.add(n);
            }
          }
        });
      } else if (m.type === "characterData" && m.target) {
        const node = m.target;
        // Dynamically updated text (e.g. counters, button labels, status pills)
        origTextMap.set(node, node.nodeValue || "");
        if (currentLang !== "en") pendingRoots.add(node);
      }
    }
    if (pendingRoots.size) scheduleFlush();
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true
  });
}

function syncLanguageControls() {
  const info = LANG_MAP[currentLang] || LANG_MAP.en;
  const hLabel = document.getElementById("headerLangLabel");
  if (hLabel) hLabel.textContent = info.short;
  const wLabel = document.getElementById("welcomeLangLabel");
  if (wLabel) wLabel.textContent = info.native;

  // Keep all <select> language controls synced with pure native names only (English always visible as "English")
  ["rmsLangSelect", "stLangSel"].forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    sel.setAttribute("data-no-i18n", "");
    const mismatch =
      sel.options.length !== SUPPORTED_LANGUAGES.length ||
      SUPPORTED_LANGUAGES.some((l, i) => sel.options[i]?.value !== l.code || sel.options[i]?.text !== l.native);
    if (mismatch) {
      sel.innerHTML = SUPPORTED_LANGUAGES.map(l => `<option value="${l.code}" data-no-i18n>${l.native}</option>`).join("");
    }
    sel.value = currentLang;
  });

  // Update active state inside Language Picker grid
  const grid = document.getElementById("langPickerGrid");
  if (grid) {
    grid.querySelectorAll(".lang-picker-option").forEach(btn => {
      const active = btn.getAttribute("data-lang-code") === currentLang;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
      const chk = btn.querySelector(".lang-picker-check");
      if (chk) chk.textContent = active ? "✓" : "";
    });
  }
}

export function openLangPicker() {
  const modal = document.getElementById("langPickerModal");
  const grid = document.getElementById("langPickerGrid");
  if (!modal || !grid) return;
  grid.innerHTML = SUPPORTED_LANGUAGES.map(l => {
    const active = l.code === currentLang;
    return `<button type="button" class="lang-picker-option${active ? " is-active" : ""}" role="option" aria-selected="${active ? "true" : "false"}" data-lang-code="${l.code}" data-no-i18n>
      <span>${l.native}</span>
      <span class="lang-picker-check" aria-hidden="true">${active ? "✓" : ""}</span>
    </button>`;
  }).join("");
  modal.hidden = false;
  modal.setAttribute("aria-hidden", "false");
}

export function closeLangPicker() {
  const modal = document.getElementById("langPickerModal");
  if (!modal) return;
  modal.hidden = true;
  modal.setAttribute("aria-hidden", "true");
}

export async function setLang(code) {
  const safe = LANG_MAP[code] ? code : "en";
  currentLang = safe;
  try {
    localStorage.setItem(LANG_STORAGE_KEY, safe);
  } catch (_) {}
  document.documentElement.setAttribute("lang", safe);
  ensureIndicFont(safe);
  syncLanguageControls();

  if (safe !== "en") {
    const pack = await fetchPack(safe);
    if (pack && currentLang === safe) {
      applyI18n(document.body);
    }
  } else {
    applyI18n(document.body);
  }

  window.dispatchEvent(new CustomEvent("dineflow:langchange", { detail: { lang: safe } }));
  return safe;
}

function wireLangUi() {
  document.addEventListener("click", e => {
    const openBtn = e.target.closest("[data-open-lang-picker]");
    if (openBtn) {
      e.preventDefault();
      openLangPicker();
      return;
    }
    const pickBtn = e.target.closest(".lang-picker-option[data-lang-code]");
    if (pickBtn) {
      const code = pickBtn.getAttribute("data-lang-code");
      closeLangPicker();
      setLang(code).then(() => {
        if (typeof window.__dineflowToast === "function") {
          const native = (LANG_MAP[code] && LANG_MAP[code].native) || code;
          window.__dineflowToast(`${t("lang_updated", "Language updated!")} · ${native}`, "success");
        }
      });
      return;
    }
    if (e.target.closest("#closeLangPickerModal") || e.target.id === "langPickerModal") {
      closeLangPicker();
    }
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") closeLangPicker();
  });
}

// Expose global bridge for non-ES / dynamic modules
window.__dineflowT = (s, lang) => translateText(s, lang);
window.__dineflowSetLang = code => setLang(code);
window.__dineflowGetLang = () => getLang();
window.__dineflowOpenLangPicker = () => openLangPicker();
window.__dineflowTranslateDom = root => applyI18n(root || document.body);

// Boot immediately on module load
function initI18n() {
  if (document.documentElement) {
    document.documentElement.setAttribute("lang", currentLang);
  }
  ensureIndicFont(currentLang);
  wireLangUi();
  syncLanguageControls();
  startObserver();
  if (currentLang !== "en") {
    // Immediately apply cached pack synchronously if available, then refresh
    const cached = loadCachedPackFromStorage(currentLang);
    if (cached) {
      packCache.set(currentLang, cached);
      applyI18n(document.body);
    }
    setLang(currentLang);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initI18n, { once: true });
} else {
  initI18n();
}

export function getLocalePrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCALE_PREFS_KEY) || "{}");
    return {
      dateFormat: raw.dateFormat || "dd-mm-yyyy",
      timeFormat: raw.timeFormat || "12h",
      currency: raw.currency || "INR",
      numberFormat: raw.numberFormat || "en-IN"
    };
  } catch (_) {
    return { dateFormat: "dd-mm-yyyy", timeFormat: "12h", currency: "INR", numberFormat: "en-IN" };
  }
}

export function saveLocalePrefs(prefs) {
  const merged = { ...getLocalePrefs(), ...(prefs || {}) };
  try {
    localStorage.setItem(LOCALE_PREFS_KEY, JSON.stringify(merged));
  } catch (_) {}
  return merged;
}

export function formatMoney(amount) {
  const prefs = getLocalePrefs();
  const symMap = { INR: "₹", USD: "$", EUR: "€", GBP: "£" };
  const sym = symMap[prefs.currency] || "₹";
  const num = Number(amount) || 0;
  try {
    return `${sym}${num.toLocaleString(prefs.numberFormat || "en-IN", { maximumFractionDigits: 2 })}`;
  } catch (_) {
    return `${sym}${num}`;
  }
}
