// ================================================================
// DineFlow Ultimate Admin Design Studio — Themes, Palettes, Fonts,
// Backgrounds, Patterns, Effects, Layouts & Contrast Utilities
// ================================================================

function makeTheme(id, name, group, mode, bg, card, sidebar, header, primary, secondary, accent, text, border, inputBg, buttonBg, buttonText = "#111317") {
  return {
    id, name, group, mode,
    tokens: {
      primary,
      secondary,
      accent,
      bg,
      card,
      sidebar,
      header,
      text,
      textMuted: mode === "light" ? "#5B6472" : "#A1A7B3",
      border,
      buttonBg: buttonBg || accent,
      buttonText,
      hoverBg: mode === "light" ? "rgba(15, 23, 42, 0.06)" : "rgba(255, 255, 255, 0.06)",
      activeNavBg: accent,
      inputBg
    }
  };
}

// 35 Complete Themes (15 Dark, 10 Light, 10 Colourful)
export const STUDIO_THEMES = [
  // ---- 15 DARK THEMES ----
  makeTheme("obsidian_dark", "Obsidian Dark", "dark", "dark", "#0B0D10", "#1B1F26", "#14171C", "#111419", "#FFB547", "#38C98A", "#FFB547", "#F5F5F5", "rgba(255,255,255,0.10)", "#14171C", "#FFB547", "#111317"),
  makeTheme("midnight_black", "Midnight Black", "dark", "dark", "#06080C", "#12161F", "#0C0F16", "#0A0D13", "#60A5FA", "#34D399", "#60A5FA", "#F8FAFC", "rgba(255,255,255,0.09)", "#0D1119", "#60A5FA", "#08101C"),
  makeTheme("carbon_black", "Carbon Black", "dark", "dark", "#0E0E10", "#1A1A1F", "#131316", "#111114", "#F59E0B", "#10B981", "#F59E0B", "#FAFAFA", "rgba(255,255,255,0.11)", "#141418", "#F59E0B", "#111111"),
  makeTheme("amoled_black", "AMOLED Black", "dark", "dark", "#000000", "#0E0F12", "#060608", "#050507", "#FBBF24", "#22C55E", "#FBBF24", "#FFFFFF", "rgba(255,255,255,0.14)", "#090A0D", "#FBBF24", "#000000"),
  makeTheme("graphite_dark", "Graphite Dark", "dark", "dark", "#181A1F", "#242830", "#1D2027", "#1B1E24", "#EAB308", "#2DD4BF", "#EAB308", "#F3F4F6", "rgba(255,255,255,0.12)", "#1E2229", "#EAB308", "#111317"),
  makeTheme("slate_dark", "Slate Dark", "dark", "dark", "#0F172A", "#1E293B", "#152033", "#111C2D", "#38BDF8", "#4ADE80", "#38BDF8", "#F1F5F9", "rgba(148,163,184,0.22)", "#162135", "#38BDF8", "#082032"),
  makeTheme("midnight_blue", "Midnight Blue", "dark", "dark", "#070E22", "#111C3A", "#0B142C", "#091126", "#818CF8", "#34D399", "#818CF8", "#EEF2FF", "rgba(129,140,248,0.22)", "#0D1631", "#818CF8", "#0B1026"),
  makeTheme("deep_navy", "Deep Navy", "dark", "dark", "#061224", "#0F223D", "#0A1930", "#08162B", "#F59E0B", "#38BDF8", "#F59E0B", "#F8FAFC", "rgba(255,255,255,0.13)", "#0C1D36", "#F59E0B", "#081221"),
  makeTheme("charcoal_pro", "Charcoal Pro", "dark", "dark", "#121316", "#1E2025", "#16181C", "#14161A", "#FB923C", "#4ADE80", "#FB923C", "#F4F4F5", "rgba(255,255,255,0.11)", "#17191E", "#FB923C", "#181008"),
  makeTheme("dark_luxury_gold", "Dark Luxury Gold", "dark", "dark", "#0C0A08", "#1B1712", "#14110D", "#110E0B", "#D4AF37", "#FDE68A", "#D4AF37", "#FAF5E8", "rgba(212,175,55,0.28)", "#16120D", "#D4AF37", "#141007"),
  makeTheme("dark_emerald", "Dark Emerald", "dark", "dark", "#07130E", "#10241B", "#0B1B14", "#091711", "#10B981", "#FBBF24", "#10B981", "#ECFDF5", "rgba(16,185,129,0.24)", "#0D1F17", "#10B981", "#042015"),
  makeTheme("dark_purple", "Dark Purple", "dark", "dark", "#0F091A", "#1C132E", "#150E24", "#120C20", "#C084FC", "#F472B6", "#C084FC", "#FAF5FF", "rgba(192,132,252,0.24)", "#171026", "#C084FC", "#1B0B2E"),
  makeTheme("dark_burgundy", "Dark Burgundy", "dark", "dark", "#16090D", "#261118", "#1D0C12", "#190A0F", "#FB7185", "#FBBF24", "#FB7185", "#FFF1F2", "rgba(251,113,133,0.24)", "#200E14", "#FB7185", "#23070D"),
  makeTheme("dark_ocean", "Dark Ocean", "dark", "dark", "#06141B", "#0E2530", "#091C25", "#071820", "#22D3EE", "#34D399", "#22D3EE", "#ECFEFF", "rgba(34,211,238,0.24)", "#0B1F29", "#22D3EE", "#041E24"),
  makeTheme("cyber_neon", "Cyber Neon", "dark", "dark", "#090614", "#151029", "#0E0A1D", "#0B0818", "#00F5D4", "#FF2A85", "#00F5D4", "#F8FAFC", "rgba(0,245,212,0.32)", "#120D24", "#00F5D4", "#071214"),

  // ---- 10 LIGHT THEMES ----
  makeTheme("pure_white", "Pure White", "light", "light", "#FFFFFF", "#F8FAFC", "#F1F5F9", "#FFFFFF", "#D97706", "#059669", "#D97706", "#0F172A", "rgba(15,23,42,0.12)", "#F1F5F9", "#D97706", "#FFFFFF"),
  makeTheme("snow_white", "Snow White", "light", "light", "#F9FAFB", "#FFFFFF", "#F3F4F6", "#FFFFFF", "#EA580C", "#16A34A", "#EA580C", "#111827", "rgba(17,24,39,0.10)", "#F3F4F6", "#EA580C", "#FFFFFF"),
  makeTheme("minimal_light", "Minimal Light", "light", "light", "#F4F5F7", "#FFFFFF", "#ECEEF2", "#FFFFFF", "#2563EB", "#10B981", "#2563EB", "#1E293B", "rgba(30,41,59,0.10)", "#F1F3F6", "#2563EB", "#FFFFFF"),
  makeTheme("soft_ivory", "Soft Ivory", "light", "light", "#FDFBF7", "#FFFFFF", "#F6F1E7", "#FCF9F2", "#B45309", "#15803D", "#B45309", "#292524", "rgba(120,53,15,0.12)", "#F7F2E9", "#B45309", "#FFFFFF"),
  makeTheme("warm_cream", "Warm Cream", "light", "light", "#FAF5EB", "#FFFDF9", "#F3EAD9", "#FAF3E6", "#C2410C", "#0D9488", "#C2410C", "#292018", "rgba(124,45,18,0.13)", "#F5ECDC", "#C2410C", "#FFFFFF"),
  makeTheme("professional_grey", "Professional Grey", "light", "light", "#E5E7EB", "#F9FAFB", "#D1D5DB", "#F3F4F6", "#3B82F6", "#10B981", "#3B82F6", "#111827", "rgba(17,24,39,0.14)", "#FFFFFF", "#3B82F6", "#FFFFFF"),
  makeTheme("cloud_white", "Cloud White", "light", "light", "#F0F4F8", "#FFFFFF", "#E2E8F0", "#F8FAFC", "#0284C7", "#059669", "#0284C7", "#0F172A", "rgba(15,23,42,0.10)", "#F1F5F9", "#0284C7", "#FFFFFF"),
  makeTheme("silver_mist", "Silver Mist", "light", "light", "#ECEFF1", "#FFFFFF", "#CFD8DC", "#F5F7F8", "#4F46E5", "#14B8A6", "#4F46E5", "#1E293B", "rgba(30,41,59,0.12)", "#ECEFF1", "#4F46E5", "#FFFFFF"),
  makeTheme("elegant_beige", "Elegant Beige", "light", "light", "#F5EFE6", "#FFFDFB", "#EAE0D0", "#F7F2EA", "#9A3412", "#15803D", "#9A3412", "#2C221A", "rgba(120,53,15,0.14)", "#F3EAE0", "#9A3412", "#FFFFFF"),
  makeTheme("pearl_white", "Pearl White", "light", "light", "#FAFAFC", "#FFFFFF", "#F1F1F6", "#FFFFFF", "#7C3AED", "#10B981", "#7C3AED", "#18181B", "rgba(24,24,27,0.10)", "#F4F4F8", "#7C3AED", "#FFFFFF"),

  // ---- 10 COLOURFUL THEMES ----
  makeTheme("ocean_blue", "Ocean Blue", "colourful", "dark", "#062038", "#0D3052", "#092642", "#08223B", "#38BDF8", "#2DD4BF", "#38BDF8", "#F0F9FF", "rgba(56,189,248,0.25)", "#0B2947", "#38BDF8", "#062038"),
  makeTheme("royal_purple", "Royal Purple", "colourful", "dark", "#1C0D38", "#2B1752", "#221142", "#1E0F3B", "#A855F7", "#FBBF24", "#E879F9", "#FAF5FF", "rgba(232,121,249,0.25)", "#241345", "#E879F9", "#1C0D38"),
  makeTheme("emerald_green", "Emerald Green", "colourful", "dark", "#06281E", "#0D3B2D", "#083024", "#072B20", "#34D399", "#FDE047", "#34D399", "#ECFDF5", "rgba(52,211,153,0.26)", "#0A3327", "#34D399", "#05261C"),
  makeTheme("sunset_orange", "Sunset Orange", "colourful", "dark", "#2B1008", "#401A0F", "#33140B", "#2E1109", "#FB923C", "#FACC15", "#FB923C", "#FFF7ED", "rgba(251,146,60,0.28)", "#38160C", "#FB923C", "#240B04"),
  makeTheme("rose_gold", "Rose Gold", "colourful", "dark", "#241217", "#361D24", "#2B161C", "#261318", "#F4A29E", "#FDE68A", "#F4A29E", "#FFF1F2", "rgba(244,162,158,0.28)", "#2F1920", "#F4A29E", "#241015"),
  makeTheme("cherry_red", "Cherry Red", "colourful", "dark", "#280810", "#3D0E1B", "#300A14", "#2B0912", "#FB7185", "#FBBF24", "#F43F5E", "#FFF1F2", "rgba(244,63,94,0.30)", "#340C17", "#F43F5E", "#FFFFFF"),
  makeTheme("sky_blue", "Sky Blue", "colourful", "light", "#E0F2FE", "#FFFFFF", "#BAE6FD", "#F0F9FF", "#0284C7", "#0D9488", "#0284C7", "#0C4A6E", "rgba(2,132,199,0.20)", "#F0F9FF", "#0284C7", "#FFFFFF"),
  makeTheme("lavender", "Lavender", "colourful", "light", "#F3E8FF", "#FFFFFF", "#E9D5FF", "#FAF5FF", "#9333EA", "#10B981", "#9333EA", "#3B0764", "rgba(147,51,234,0.20)", "#FAF5FF", "#9333EA", "#FFFFFF"),
  makeTheme("mint_green", "Mint Green", "colourful", "light", "#D1FAE5", "#FFFFFF", "#A7F3D0", "#ECFDF5", "#059669", "#0284C7", "#059669", "#064E3B", "rgba(5,150,105,0.20)", "#ECFDF5", "#059669", "#FFFFFF"),
  makeTheme("titanium_silver", "Titanium Silver", "colourful", "dark", "#1C2128", "#2B313B", "#222730", "#1F242C", "#94A3B8", "#38BDF8", "#CBD5E1", "#F8FAFC", "rgba(203,213,225,0.24)", "#252B34", "#CBD5E1", "#0F172A")
];

// 42 Preset Accent Colours
export const ACCENT_SWATCHES = [
  { name: "Gold", hex: "#D4AF37" },
  { name: "DineFlow Amber", hex: "#FFB547" },
  { name: "Warm Amber", hex: "#F59E0B" },
  { name: "Sunset Orange", hex: "#FB923C" },
  { name: "Deep Orange", hex: "#EA580C" },
  { name: "Bright Yellow", hex: "#FACC15" },
  { name: "Lemon", hex: "#EAB308" },
  { name: "Crimson Red", hex: "#EF4444" },
  { name: "Cherry Red", hex: "#F43F5E" },
  { name: "Ruby", hex: "#DC2626" },
  { name: "Rose", hex: "#FB7185" },
  { name: "Rose Gold", hex: "#E09F9A" },
  { name: "Hot Pink", hex: "#EC4899" },
  { name: "Soft Pink", hex: "#F472B6" },
  { name: "Magenta", hex: "#D946EF" },
  { name: "Orchid", hex: "#E879F9" },
  { name: "Royal Purple", hex: "#A855F7" },
  { name: "Deep Purple", hex: "#7C3AED" },
  { name: "Violet", hex: "#8B5CF6" },
  { name: "Indigo", hex: "#6366F1" },
  { name: "Cobalt Blue", hex: "#3B82F6" },
  { name: "Royal Blue", hex: "#2563EB" },
  { name: "Sky Blue", hex: "#38BDF8" },
  { name: "Ocean Blue", hex: "#0284C7" },
  { name: "Cyan", hex: "#22D3EE" },
  { name: "Electric Cyan", hex: "#06B6D4" },
  { name: "Teal", hex: "#14B8A6" },
  { name: "Turquoise", hex: "#2DD4BF" },
  { name: "Emerald", hex: "#10B981" },
  { name: "DineFlow Green", hex: "#38C98A" },
  { name: "Forest Green", hex: "#16A34A" },
  { name: "Lime", hex: "#84CC16" },
  { name: "Mint", hex: "#34D399" },
  { name: "Neon Mint", hex: "#00F5D4" },
  { name: "Espresso Brown", hex: "#92400E" },
  { name: "Caramel", hex: "#B45309" },
  { name: "Bronze", hex: "#CD7F32" },
  { name: "Copper", hex: "#B87333" },
  { name: "Silver", hex: "#CBD5E1" },
  { name: "Titanium", hex: "#94A3B8" },
  { name: "Pure White", hex: "#FFFFFF" },
  { name: "Slate Grey", hex: "#64748B" }
];

// 20 Font Families
export const FONT_FAMILIES = [
  "Plus Jakarta Sans", "Outfit", "Inter", "Roboto", "Poppins",
  "Montserrat", "Lato", "Open Sans", "Nunito", "Ubuntu",
  "Merriweather", "Playfair Display", "Raleway", "Source Sans 3", "Work Sans",
  "DM Sans", "Manrope", "Oswald", "Noto Sans", "System Default"
];

// Solid & Gradient Background Collections
export const SOLID_BACKGROUNDS = [
  { name: "Pure Black", hex: "#000000" },
  { name: "Deep Black", hex: "#06080C" },
  { name: "Obsidian", hex: "#0B0D10" },
  { name: "Charcoal", hex: "#14171C" },
  { name: "Graphite", hex: "#1E2026" },
  { name: "Slate", hex: "#0F172A" },
  { name: "Navy", hex: "#071329" },
  { name: "White", hex: "#FFFFFF" },
  { name: "Cream", hex: "#FAF5EB" },
  { name: "Beige", hex: "#F5EFE6" },
  { name: "Grey", hex: "#E5E7EB" }
];

export const GRADIENT_PRESETS = [
  { id: "black_gold", name: "Black to Gold", c1: "#0B0D10", c2: "#4A3508", dir: "135deg" },
  { id: "midnight_black", name: "Midnight Blue to Black", c1: "#0F1E3D", c2: "#05070A", dir: "135deg" },
  { id: "purple_blue", name: "Purple to Blue", c1: "#2A124C", c2: "#0B2447", dir: "135deg" },
  { id: "ocean_blue", name: "Ocean Blue", c1: "#062038", c2: "#0D4B6E", dir: "135deg" },
  { id: "emerald_grad", name: "Emerald Gradient", c1: "#062419", c2: "#0E4A36", dir: "135deg" },
  { id: "sunset_grad", name: "Sunset Gradient", c1: "#33120A", c2: "#6B2611", dir: "135deg" },
  { id: "rose_gold_grad", name: "Rose Gold Gradient", c1: "#2B141A", c2: "#592A33", dir: "135deg" },
  { id: "orange_grad", name: "Orange Gradient", c1: "#2E1505", c2: "#7C3108", dir: "135deg" },
  { id: "red_grad", name: "Red Gradient", c1: "#29070E", c2: "#611020", dir: "135deg" },
  { id: "silver_grad", name: "Silver Gradient", c1: "#1D222B", c2: "#394252", dir: "135deg" }
];

export const BUILTIN_IMAGE_COLLECTIONS = [
  { id: "none", name: "None", category: "None", css: "" },
  { id: "abstract_amber", name: "Abstract Amber Silk", category: "Abstract", css: "radial-gradient(circle at 15% 20%, rgba(255,181,71,0.22), transparent 45%), radial-gradient(circle at 85% 80%, rgba(56,201,138,0.16), transparent 45%), linear-gradient(135deg, #0B0D10, #161A22)" },
  { id: "luxury_gold", name: "Luxury Gold Satin", category: "Luxury", css: "radial-gradient(ellipse at top right, rgba(212,175,55,0.24), transparent 55%), linear-gradient(160deg, #0D0B08 0%, #1C160E 55%, #0A0907 100%)" },
  { id: "marble_dark", name: "Dark Marble Vein", category: "Marble", css: "repeating-linear-gradient(125deg, rgba(255,255,255,0.02) 0px, rgba(255,255,255,0.02) 2px, transparent 2px, transparent 28px), radial-gradient(circle at 60% 30%, rgba(255,255,255,0.05), transparent 60%), #0D0F13" },
  { id: "carbon_fibre", name: "Carbon Fibre", category: "Carbon", css: "radial-gradient(black 15%, transparent 16%) 0 0, radial-gradient(black 15%, transparent 16%) 8px 8px, radial-gradient(rgba(255,255,255,0.08) 15%, transparent 20%) 0 1px, radial-gradient(rgba(255,255,255,0.08) 15%, transparent 20%) 8px 9px, #14161A" },
  { id: "minimal_aura", name: "Minimal Aura", category: "Minimal", css: "radial-gradient(circle at 50% 0%, rgba(96,165,250,0.18), transparent 60%), #0B0E14" },
  { id: "restaurant_warm", name: "Bistro Candlelight", category: "Restaurant", css: "radial-gradient(circle at 25% 25%, rgba(251,146,60,0.22), transparent 50%), radial-gradient(circle at 75% 75%, rgba(212,175,55,0.16), transparent 50%), #140D0A" },
  { id: "food_spice", name: "Saffron & Spice", category: "Food", css: "radial-gradient(circle at 80% 15%, rgba(245,158,11,0.24), transparent 45%), radial-gradient(circle at 20% 85%, rgba(239,68,68,0.16), transparent 45%), #120B09" },
  { id: "geometric_prism", name: "Geometric Prism", category: "Geometric", css: "linear-gradient(30deg, rgba(255,255,255,0.03) 12%, transparent 12.5%, transparent 87%, rgba(255,255,255,0.03) 87.5%), linear-gradient(150deg, rgba(255,255,255,0.03) 12%, transparent 12.5%, transparent 87%, rgba(255,255,255,0.03) 87.5%), #0D1017" },
  { id: "nature_sage", name: "Forest Sage", category: "Nature", css: "radial-gradient(circle at 20% 20%, rgba(52,211,153,0.20), transparent 50%), linear-gradient(145deg, #071611, #0E2920)" }
];

export const PATTERN_PRESETS = [
  { id: "none", name: "None" },
  { id: "grid", name: "Grid" },
  { id: "dots", name: "Dots" },
  { id: "lines", name: "Lines" },
  { id: "diagonal", name: "Diagonal Lines" },
  { id: "hexagon", name: "Hexagon" },
  { id: "waves", name: "Waves" },
  { id: "geometric", name: "Geometric Shapes" },
  { id: "carbon", name: "Carbon Pattern" },
  { id: "minimal", name: "Minimal Decorative" }
];

export const VISUAL_EFFECTS = [
  { id: "none", name: "Standard" },
  { id: "glass", name: "Glassmorphism" },
  { id: "frosted", name: "Frosted Glass" },
  { id: "transparent", name: "Transparent" },
  { id: "soft-shadow", name: "Soft Shadows" },
  { id: "deep-shadow", name: "Deep Shadows" },
  { id: "glow", name: "Glow Effects" },
  { id: "neon", name: "Neon Effects" },
  { id: "metallic", name: "Metallic Effects" },
  { id: "matte", name: "Matte Finish" },
  { id: "gradient-border", name: "Gradient Borders" }
];

export const CARD_STYLES = ["modern", "minimal", "glass", "flat", "elevated", "outlined", "gradient", "neumorphic", "luxury", "compact", "soft-shadow", "transparent"];
export const BUTTON_STYLES = ["rounded", "pill", "square", "outlined", "gradient", "glass", "neon", "flat", "elevated", "minimal"];
export const INPUT_STYLES = ["standard", "rounded", "underlined", "outlined", "filled", "glass"];

export const LAYOUT_PRESETS = [
  { id: "classic_admin", name: "Classic Admin" },
  { id: "modern_dashboard", name: "Modern Dashboard" },
  { id: "minimal_admin", name: "Minimal Admin" },
  { id: "sidebar_admin", name: "Sidebar Admin" },
  { id: "compact_admin", name: "Compact Admin" },
  { id: "wide_dashboard", name: "Wide Dashboard" },
  { id: "fullscreen_dashboard", name: "Full-Screen Dashboard" },
  { id: "floating_nav", name: "Floating Navigation" },
  { id: "top_nav", name: "Top Navigation" },
  { id: "collapsible_sidebar", name: "Collapsible Sidebar" },
  { id: "two_column", name: "Two-Column Layout" },
  { id: "three_column", name: "Three-Column Layout" }
];

export const STUDIO_WIDGETS = [
  { id: "kpi_summary", name: "KPI Summary", icon: "📊" },
  { id: "total_sales", name: "Total Sales", icon: "💰" },
  { id: "total_orders", name: "Total Orders", icon: "🧾" },
  { id: "expenses_card", name: "Expenses", icon: "📉" },
  { id: "net_profit", name: "Net Profit", icon: "📈" },
  { id: "payment_breakdown", name: "Payment Breakdown", icon: "💳" },
  { id: "revenue_chart", name: "Sales vs Expenses", icon: "📶" },
  { id: "best_sellers", name: "Best-Selling Dishes", icon: "🍽️" },
  { id: "customer_reviews", name: "Customer Reviews", icon: "⭐" },
  { id: "recent_orders", name: "Recent Orders", icon: "🛎️" },
  { id: "recent_activities", name: "Recent Activities", icon: "🕒" },
  { id: "expense_pnl", name: "30-Day P&L Overview", icon: "🧮" },
  { id: "revenue_trends", name: "Revenue Trends", icon: "🚀" },
  { id: "inventory_alerts", name: "Inventory Alerts", icon: "📦" }
];

// WCAG 2.1 Relative Luminance & Contrast Ratio Calculator
function hexToRgb(hex) {
  const clean = String(hex || "").replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 0, g: 0, b: 0 };
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16)
  };
}

export function hexToRgbString(hex) {
  const { r, g, b } = hexToRgb(hex);
  return `rgb(${r}, ${g}, ${b})`;
}

export function hexToHslString(hex) {
  let { r, g, b } = hexToRgb(hex);
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return `hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
}

export function getContrastRatio(hex1, hex2) {
  const lum = (hex) => {
    const { r, g, b } = hexToRgb(hex);
    const [rs, gs, bs] = [r, g, b].map(v => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
  };
  const l1 = lum(hex1);
  const l2 = lum(hex2);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return Math.round(((bright + 0.05) / (dark + 0.05)) * 100) / 100;
}

export function loadGoogleFont(fontName) {
  if (!fontName || fontName === "System Default" || fontName === "system-ui") return;
  const id = `df-gfont-${fontName.replace(/[^a-zA-Z0-9]/g, "-")}`;
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fontName)}:wght@400;500;600;700&display=swap`;
  document.head.appendChild(link);
}
