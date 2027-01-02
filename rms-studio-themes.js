// ================================================================
// DineFlow Ultimate Admin Design Studio — Rich Asset Library (v51)
// 50 Themes, 8 One-Click Brand Kits, 60 Accent Swatches, 24 Fonts,
// 16 Solids, 20 Gradients, 16 Textures, 12 Patterns, 12 Effects,
// 12 Card Styles, 10 Button Styles, 6 Input Styles, 12 Layouts,
// 14 Widgets, Search Index & WCAG Contrast Utilities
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

// 50 Complete Themes (15 Dark, 10 Light, 10 Colourful, 15 Restaurant Vibes)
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
  makeTheme("titanium_silver", "Titanium Silver", "colourful", "dark", "#1C2128", "#2B313B", "#222730", "#1F242C", "#94A3B8", "#38BDF8", "#CBD5E1", "#F8FAFC", "rgba(203,213,225,0.24)", "#252B34", "#CBD5E1", "#0F172A"),

  // ---- 15 RESTAURANT VIBES ----
  makeTheme("tandoor_saffron", "Tandoor Saffron", "restaurant", "dark", "#1A0E07", "#2B170B", "#211209", "#1E1008", "#F59E0B", "#EF4444", "#FF9F1C", "#FFF7ED", "rgba(255,159,28,0.25)", "#24140A", "#FF9F1C", "#1A0E07"),
  makeTheme("biryani_royal", "Biryani Royal", "restaurant", "dark", "#180C10", "#2A151B", "#201014", "#1C0E12", "#D4AF37", "#FB923C", "#EAB308", "#FEF9C3", "rgba(234,179,8,0.26)", "#231217", "#EAB308", "#180C10"),
  makeTheme("cafe_latte", "Café Latte", "restaurant", "light", "#F4ECE1", "#FFFBF5", "#E9DCCC", "#F6EFE6", "#78350F", "#0D9488", "#92400E", "#2C1810", "rgba(120,53,15,0.16)", "#EFE4D6", "#92400E", "#FFFFFF"),
  makeTheme("matcha_bistro", "Matcha Bistro", "restaurant", "light", "#ECF3EA", "#FFFFFF", "#DCE8D8", "#F2F7F0", "#3F6212", "#059669", "#4D7C0F", "#1A2E05", "rgba(77,124,15,0.18)", "#E8F0E5", "#4D7C0F", "#FFFFFF"),
  makeTheme("sushi_zen", "Sushi Zen", "restaurant", "dark", "#0D1114", "#171E24", "#12171C", "#10151A", "#FB7185", "#2DD4BF", "#F43F5E", "#F1F5F9", "rgba(244,63,94,0.22)", "#141A20", "#F43F5E", "#FFFFFF"),
  makeTheme("steakhouse_noir", "Steakhouse Noir", "restaurant", "dark", "#110D0C", "#211917", "#181210", "#15100F", "#B45309", "#DC2626", "#D97706", "#FAF5F0", "rgba(217,119,6,0.24)", "#1C1513", "#D97706", "#110D0C"),
  makeTheme("italian_olive", "Italian Olive", "restaurant", "light", "#F6F4EC", "#FFFFFF", "#EAE6D5", "#F9F7F1", "#4D7C0F", "#B91C1C", "#65A30D", "#232618", "rgba(101,163,13,0.20)", "#EFECE0", "#65A30D", "#FFFFFF"),
  makeTheme("bakery_blush", "Bakery Blush", "restaurant", "light", "#FFF1F2", "#FFFFFF", "#FFE4E6", "#FFF5F6", "#E11D48", "#D97706", "#F43F5E", "#4C0519", "rgba(244,63,94,0.18)", "#FFE9EC", "#F43F5E", "#FFFFFF"),
  makeTheme("neon_diner", "Neon Diner", "restaurant", "dark", "#0B0816", "#17112B", "#110C21", "#0F0A1C", "#FF2E93", "#00E5FF", "#FF2E93", "#F8FAFC", "rgba(255,46,147,0.30)", "#140E26", "#FF2E93", "#FFFFFF"),
  makeTheme("bronze_heritage", "Bronze Heritage", "restaurant", "dark", "#140F0A", "#241B13", "#1B140E", "#18120C", "#CD7F32", "#EAB308", "#CD7F32", "#FEF3C7", "rgba(205,127,50,0.28)", "#1E160F", "#CD7F32", "#140F0A"),
  makeTheme("coastal_bar", "Coastal Bar", "restaurant", "dark", "#071821", "#0E2A38", "#0A202B", "#081C26", "#14B8A6", "#F59E0B", "#2DD4BF", "#F0FDFA", "rgba(45,212,191,0.25)", "#0C2430", "#2DD4BF", "#04201C"),
  makeTheme("sunset_coral", "Sunset Coral", "restaurant", "dark", "#1F0E12", "#33171E", "#281217", "#241015", "#FB7185", "#FB923C", "#FF6B6B", "#FFF1F2", "rgba(255,107,107,0.26)", "#2B141A", "#FF6B6B", "#1F0A0E"),
  makeTheme("golden_hour", "Golden Hour", "restaurant", "dark", "#171207", "#29200D", "#20190A", "#1C1608", "#FBBF24", "#FB923C", "#FACC15", "#FEFCE8", "rgba(250,204,21,0.28)", "#221A0B", "#FACC15", "#171207"),
  makeTheme("arctic_frost", "Arctic Frost", "restaurant", "light", "#F1F5F9", "#FFFFFF", "#E2E8F0", "#F8FAFC", "#0EA5E9", "#10B981", "#0284C7", "#0F172A", "rgba(14,165,233,0.18)", "#EBF2F7", "#0284C7", "#FFFFFF"),
  makeTheme("velvet_berry", "Velvet Berry", "restaurant", "dark", "#170A1E", "#281233", "#1F0D28", "#1B0B24", "#E879F9", "#F472B6", "#D946EF", "#FDF4FF", "rgba(217,70,239,0.26)", "#220F2B", "#D946EF", "#FFFFFF")
];

// 8 One-Click Complete Brand Kits (Theme + Background + Font + Card/Button/Input + Radius + Effect)
export const BRAND_KITS = [
  {
    id: "kit_obsidian_gold", name: "Fine Dining Obsidian", icon: "✨",
    desc: "Dark obsidian, warm amber, luxury cards & Playfair headings.",
    patch: { themeId: "obsidian_dark", mode: "dark", bgMode: "gradient", bgGradient: { dir: "135deg", c1: "#0B0D10", c2: "#2C200A", c3: "#0B0D10", stops: 2 }, bgPattern: "minimal", visualEffect: "soft-shadow", fontFamily: "Plus Jakarta Sans", headingFont: "Playfair Display", cardStyle: "luxury", buttonStyle: "pill", inputStyle: "rounded", borderRadiusPx: 18 }
  },
  {
    id: "kit_modern_cafe", name: "Modern Café Cream", icon: "☕",
    desc: "Warm latte light mode, espresso accents & friendly Nunito font.",
    patch: { themeId: "cafe_latte", mode: "light", bgMode: "solid", bgSolid: "#F4ECE1", bgPattern: "dots", visualEffect: "soft-shadow", fontFamily: "Nunito", headingFont: "Merriweather", cardStyle: "elevated", buttonStyle: "pill", inputStyle: "filled", borderRadiusPx: 20 }
  },
  {
    id: "kit_street_bold", name: "Spicy Kitchen Bold", icon: "🔥",
    desc: "Tandoor saffron, crisp cards & energetic Outfit typography.",
    patch: { themeId: "tandoor_saffron", mode: "dark", bgMode: "gradient", bgGradient: { dir: "135deg", c1: "#1A0E07", c2: "#4A1C0A", c3: "#1A0E07", stops: 2 }, bgPattern: "diagonal", visualEffect: "glow", fontFamily: "Outfit", headingFont: "Oswald", cardStyle: "gradient", buttonStyle: "gradient", inputStyle: "outlined", borderRadiusPx: 14 }
  },
  {
    id: "kit_cloud_neon", name: "Cyber Cloud Lounge", icon: "⚡",
    desc: "Neon cyan glow, glassmorphism cards & futuristic feel.",
    patch: { themeId: "cyber_neon", mode: "dark", bgMode: "image", bgImage: { presetId: "abstract_cyan", customUrl: "", size: "cover", pos: "center", opacity: 100, blur: 0, overlay: 20 }, bgPattern: "grid", visualEffect: "neon", fontFamily: "Space Grotesk", headingFont: "Space Grotesk", cardStyle: "glass", buttonStyle: "neon", inputStyle: "glass", borderRadiusPx: 16 }
  },
  {
    id: "kit_royal_heritage", name: "Royal Heritage", icon: "👑",
    desc: "Deep burgundy & gold accents with classic serif polish.",
    patch: { themeId: "biryani_royal", mode: "dark", bgMode: "gradient", bgGradient: { dir: "145deg", c1: "#180C10", c2: "#3D1821", c3: "#14090C", stops: 3 }, bgPattern: "hexagon", visualEffect: "gradient-border", fontFamily: "Lora", headingFont: "Playfair Display", cardStyle: "luxury", buttonStyle: "rounded", inputStyle: "outlined", borderRadiusPx: 16 }
  },
  {
    id: "kit_bistro_white", name: "Minimal Bistro White", icon: "🤍",
    desc: "Ultra-clean white light theme, flat borders & Inter clarity.",
    patch: { themeId: "pure_white", mode: "light", bgMode: "solid", bgSolid: "#FFFFFF", bgPattern: "none", visualEffect: "none", fontFamily: "Inter", headingFont: "Inter", cardStyle: "outlined", buttonStyle: "rounded", inputStyle: "standard", borderRadiusPx: 12 }
  },
  {
    id: "kit_organic_green", name: "Organic Fresh Green", icon: "🌿",
    desc: "Crisp matcha & emerald tones ideal for healthy/veg kitchens.",
    patch: { themeId: "matcha_bistro", mode: "light", bgMode: "solid", bgSolid: "#ECF3EA", bgPattern: "minimal", visualEffect: "soft-shadow", fontFamily: "DM Sans", headingFont: "DM Sans", cardStyle: "soft-shadow", buttonStyle: "pill", inputStyle: "rounded", borderRadiusPx: 18 }
  },
  {
    id: "kit_amoled_pro", name: "AMOLED Stealth Pro", icon: "🖤",
    desc: "True #000 black for battery-saving Android OLED screens.",
    patch: { themeId: "amoled_black", mode: "dark", bgMode: "solid", bgSolid: "#000000", bgPattern: "none", visualEffect: "none", fontFamily: "Manrope", headingFont: "Manrope", cardStyle: "outlined", buttonStyle: "pill", inputStyle: "filled", borderRadiusPx: 16 }
  }
];

// 60 Preset Accent Colours
export const ACCENT_SWATCHES = [
  { name: "Gold", hex: "#D4AF37" },
  { name: "Imperial Gold", hex: "#EAB308" },
  { name: "DineFlow Amber", hex: "#FFB547" },
  { name: "Warm Amber", hex: "#F59E0B" },
  { name: "Honey", hex: "#FBBF24" },
  { name: "Saffron", hex: "#FF9F1C" },
  { name: "Sunset Orange", hex: "#FB923C" },
  { name: "Tangerine", hex: "#F97316" },
  { name: "Deep Orange", hex: "#EA580C" },
  { name: "Coral", hex: "#FF6B6B" },
  { name: "Bright Yellow", hex: "#FACC15" },
  { name: "Champagne", hex: "#FDE68A" },
  { name: "Crimson Red", hex: "#EF4444" },
  { name: "Cherry Red", hex: "#F43F5E" },
  { name: "Ruby", hex: "#DC2626" },
  { name: "Wine", hex: "#9F1239" },
  { name: "Rose", hex: "#FB7185" },
  { name: "Rose Gold", hex: "#E09F9A" },
  { name: "Blush Pink", hex: "#FDA4AF" },
  { name: "Hot Pink", hex: "#EC4899" },
  { name: "Soft Pink", hex: "#F472B6" },
  { name: "Neon Pink", hex: "#FF2E93" },
  { name: "Magenta", hex: "#D946EF" },
  { name: "Orchid", hex: "#E879F9" },
  { name: "Plum", hex: "#C026D3" },
  { name: "Royal Purple", hex: "#A855F7" },
  { name: "Deep Purple", hex: "#7C3AED" },
  { name: "Lavender", hex: "#C084FC" },
  { name: "Violet", hex: "#8B5CF6" },
  { name: "Periwinkle", hex: "#A5B4FC" },
  { name: "Indigo", hex: "#6366F1" },
  { name: "Electric Indigo", hex: "#4F46E5" },
  { name: "Cobalt Blue", hex: "#3B82F6" },
  { name: "Royal Blue", hex: "#2563EB" },
  { name: "Sky Blue", hex: "#38BDF8" },
  { name: "Cerulean", hex: "#0EA5E9" },
  { name: "Ocean Blue", hex: "#0284C7" },
  { name: "Ice Blue", hex: "#7DD3FC" },
  { name: "Cyan", hex: "#22D3EE" },
  { name: "Electric Cyan", hex: "#06B6D4" },
  { name: "Aqua", hex: "#00E5FF" },
  { name: "Teal", hex: "#14B8A6" },
  { name: "Deep Teal", hex: "#0D9488" },
  { name: "Turquoise", hex: "#2DD4BF" },
  { name: "Emerald", hex: "#10B981" },
  { name: "DineFlow Green", hex: "#38C98A" },
  { name: "Forest Green", hex: "#16A34A" },
  { name: "Olive", hex: "#65A30D" },
  { name: "Lime", hex: "#84CC16" },
  { name: "Mint", hex: "#34D399" },
  { name: "Neon Mint", hex: "#00F5D4" },
  { name: "Espresso Brown", hex: "#92400E" },
  { name: "Caramel", hex: "#B45309" },
  { name: "Bronze", hex: "#CD7F32" },
  { name: "Copper", hex: "#B87333" },
  { name: "Silver", hex: "#CBD5E1" },
  { name: "Titanium", hex: "#94A3B8" },
  { name: "Slate Grey", hex: "#64748B" },
  { name: "Charcoal", hex: "#334155" },
  { name: "Pure White", hex: "#FFFFFF" }
];

// 24 Font Families (Google Fonts + Indic fallbacks)
export const FONT_FAMILIES = [
  "Plus Jakarta Sans", "Outfit", "Inter", "Roboto", "Poppins",
  "Montserrat", "Lato", "Open Sans", "Nunito", "Ubuntu",
  "Merriweather", "Playfair Display", "Raleway", "Source Sans 3", "Work Sans",
  "DM Sans", "Manrope", "Oswald", "Noto Sans", "Space Grotesk",
  "Lora", "Rubik", "Quicksand", "System Default"
];

// 16 Solid Backgrounds
export const SOLID_BACKGROUNDS = [
  { name: "Pure Black", hex: "#000000" },
  { name: "Deep Black", hex: "#06080C" },
  { name: "Obsidian", hex: "#0B0D10" },
  { name: "Charcoal", hex: "#14171C" },
  { name: "Graphite", hex: "#1E2026" },
  { name: "Slate", hex: "#0F172A" },
  { name: "Navy", hex: "#071329" },
  { name: "Espresso", hex: "#18100C" },
  { name: "Burgundy", hex: "#1B090F" },
  { name: "Pine", hex: "#071912" },
  { name: "White", hex: "#FFFFFF" },
  { name: "Snow", hex: "#F9FAFB" },
  { name: "Ivory", hex: "#FDFBF7" },
  { name: "Cream", hex: "#FAF5EB" },
  { name: "Beige", hex: "#F5EFE6" },
  { name: "Grey", hex: "#E5E7EB" }
];

// 20 Gradient Presets
export const GRADIENT_PRESETS = [
  { id: "black_gold", name: "Black to Gold", c1: "#0B0D10", c2: "#4A3508", c3: "#0B0D10", dir: "135deg" },
  { id: "midnight_black", name: "Midnight to Black", c1: "#0F1E3D", c2: "#05070A", c3: "#081229", dir: "135deg" },
  { id: "purple_blue", name: "Purple to Blue", c1: "#2A124C", c2: "#0B2447", c3: "#120A2A", dir: "135deg" },
  { id: "ocean_blue", name: "Ocean Blue", c1: "#062038", c2: "#0D4B6E", c3: "#041626", dir: "135deg" },
  { id: "emerald_grad", name: "Emerald Depth", c1: "#062419", c2: "#0E4A36", c3: "#041811", dir: "135deg" },
  { id: "sunset_grad", name: "Sunset Ember", c1: "#33120A", c2: "#6B2611", c3: "#1F0A05", dir: "135deg" },
  { id: "rose_gold_grad", name: "Rose Gold", c1: "#2B141A", c2: "#592A33", c3: "#1D0D11", dir: "135deg" },
  { id: "orange_grad", name: "Saffron Glow", c1: "#2E1505", c2: "#7C3108", c3: "#1C0C03", dir: "135deg" },
  { id: "red_grad", name: "Velvet Ruby", c1: "#29070E", c2: "#611020", c3: "#1B0509", dir: "135deg" },
  { id: "silver_grad", name: "Titanium Silver", c1: "#1D222B", c2: "#394252", c3: "#12161C", dir: "135deg" },
  { id: "aurora_borealis", name: "Aurora Night", c1: "#081922", c2: "#0E3B33", c3: "#1A1238", dir: "135deg" },
  { id: "champagne_dark", name: "Champagne Luxe", c1: "#141008", c2: "#3D2D12", c3: "#0D0B07", dir: "145deg" },
  { id: "cyber_dusk", name: "Cyber Dusk", c1: "#140829", c2: "#3B0E3B", c3: "#082032", dir: "135deg" },
  { id: "mocha_silk", name: "Mocha Silk", c1: "#1C130E", c2: "#422A1B", c3: "#120B08", dir: "135deg" },
  { id: "deep_indigo", name: "Deep Indigo", c1: "#0C112E", c2: "#242B6E", c3: "#080B1F", dir: "135deg" },
  { id: "mint_breeze", name: "Mint Breeze (Light)", c1: "#ECFDF5", c2: "#D1FAE5", c3: "#E0F2FE", dir: "135deg" },
  { id: "peach_cream", name: "Peach Cream (Light)", c1: "#FFF7ED", c2: "#FFEDD5", c3: "#FEE2E2", dir: "135deg" },
  { id: "sky_silk", name: "Sky Silk (Light)", c1: "#F0F9FF", c2: "#E0F2FE", c3: "#EDE9FE", dir: "135deg" },
  { id: "lavender_mist", name: "Lavender Mist (Light)", c1: "#FAF5FF", c2: "#F3E8FF", c3: "#FCE7F3", dir: "135deg" },
  { id: "linen_warm", name: "Warm Linen (Light)", c1: "#FDFBF7", c2: "#F5EFE6", c3: "#EAE0D0", dir: "135deg" }
];

// 16 Built-in Image / Texture Collections (zero external broken URLs)
export const BUILTIN_IMAGE_COLLECTIONS = [
  { id: "none", name: "None", category: "None", css: "" },
  { id: "abstract_amber", name: "Abstract Amber Silk", category: "Abstract", css: "radial-gradient(circle at 15% 20%, rgba(255,181,71,0.22), transparent 45%), radial-gradient(circle at 85% 80%, rgba(56,201,138,0.16), transparent 45%), linear-gradient(135deg, #0B0D10, #161A22)" },
  { id: "abstract_cyan", name: "Abstract Cyber Glow", category: "Abstract", css: "radial-gradient(circle at 18% 22%, rgba(0,245,212,0.24), transparent 42%), radial-gradient(circle at 82% 78%, rgba(255,42,133,0.22), transparent 45%), linear-gradient(135deg, #080614, #140F29)" },
  { id: "abstract_violet", name: "Violet Nebula", category: "Abstract", css: "radial-gradient(circle at 30% 10%, rgba(168,85,247,0.28), transparent 45%), radial-gradient(circle at 75% 85%, rgba(59,130,246,0.24), transparent 45%), #0B0816" },
  { id: "luxury_gold", name: "Luxury Gold Satin", category: "Luxury", css: "radial-gradient(ellipse at top right, rgba(212,175,55,0.26), transparent 55%), linear-gradient(160deg, #0D0B08 0%, #1C160E 55%, #0A0907 100%)" },
  { id: "luxury_rose", name: "Rose Velvet", category: "Luxury", css: "radial-gradient(circle at 75% 15%, rgba(244,162,158,0.22), transparent 50%), linear-gradient(155deg, #170C10, #2B151D)" },
  { id: "marble_dark", name: "Dark Marble Vein", category: "Marble", css: "repeating-linear-gradient(125deg, rgba(255,255,255,0.025) 0px, rgba(255,255,255,0.025) 2px, transparent 2px, transparent 28px), radial-gradient(circle at 60% 30%, rgba(255,255,255,0.06), transparent 60%), #0D0F13" },
  { id: "marble_gold", name: "Black & Gold Marble", category: "Marble", css: "repeating-linear-gradient(132deg, rgba(212,175,55,0.06) 0px, rgba(212,175,55,0.06) 1.5px, transparent 1.5px, transparent 44px), radial-gradient(circle at 40% 25%, rgba(212,175,55,0.12), transparent 55%), #0A0908" },
  { id: "carbon_fibre", name: "Carbon Fibre", category: "Carbon", css: "radial-gradient(black 15%, transparent 16%) 0 0, radial-gradient(black 15%, transparent 16%) 8px 8px, radial-gradient(rgba(255,255,255,0.08) 15%, transparent 20%) 0 1px, radial-gradient(rgba(255,255,255,0.08) 15%, transparent 20%) 8px 9px, #14161A" },
  { id: "minimal_aura", name: "Minimal Aura Blue", category: "Minimal", css: "radial-gradient(circle at 50% 0%, rgba(96,165,250,0.22), transparent 60%), #0B0E14" },
  { id: "minimal_warm", name: "Minimal Warm Sand", category: "Minimal", css: "radial-gradient(circle at 50% 0%, rgba(217,119,6,0.14), transparent 65%), #FAF5EB" },
  { id: "restaurant_warm", name: "Bistro Candlelight", category: "Restaurant", css: "radial-gradient(circle at 25% 25%, rgba(251,146,60,0.24), transparent 50%), radial-gradient(circle at 75% 75%, rgba(212,175,55,0.18), transparent 50%), #140D0A" },
  { id: "food_spice", name: "Saffron & Spice", category: "Food", css: "radial-gradient(circle at 80% 15%, rgba(245,158,11,0.26), transparent 45%), radial-gradient(circle at 20% 85%, rgba(239,68,68,0.18), transparent 45%), #120B09" },
  { id: "geometric_prism", name: "Geometric Prism", category: "Geometric", css: "linear-gradient(30deg, rgba(255,255,255,0.03) 12%, transparent 12.5%, transparent 87%, rgba(255,255,255,0.03) 87.5%), linear-gradient(150deg, rgba(255,255,255,0.03) 12%, transparent 12.5%, transparent 87%, rgba(255,255,255,0.03) 87.5%), #0D1017" },
  { id: "nature_sage", name: "Forest Sage", category: "Nature", css: "radial-gradient(circle at 20% 20%, rgba(52,211,153,0.22), transparent 50%), linear-gradient(145deg, #071611, #0E2920)" },
  { id: "nature_ocean", name: "Deep Sea Mist", category: "Nature", css: "radial-gradient(circle at 70% 20%, rgba(34,211,238,0.22), transparent 52%), linear-gradient(150deg, #04131A, #0B2A38)" }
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
  { id: "minimal", name: "Minimal Dots" },
  { id: "crosshatch", name: "Crosshatch" },
  { id: "blueprint", name: "Blueprint Fine" }
];

export const VISUAL_EFFECTS = [
  { id: "none", name: "Standard" },
  { id: "glass", name: "Glassmorphism" },
  { id: "frosted", name: "Frosted Glass" },
  { id: "transparent", name: "Transparent" },
  { id: "soft-shadow", name: "Soft Shadows" },
  { id: "deep-shadow", name: "Deep Shadows" },
  { id: "glow", name: "Warm Glow" },
  { id: "neon", name: "Neon Edge" },
  { id: "metallic", name: "Metallic Sheen" },
  { id: "matte", name: "Matte Finish" },
  { id: "gradient-border", name: "Accent Borders" },
  { id: "elevated-3d", name: "Elevated Depth" }
];

export const CARD_STYLES = ["modern", "minimal", "glass", "flat", "elevated", "outlined", "gradient", "neumorphic", "luxury", "compact", "soft-shadow", "transparent"];
export const BUTTON_STYLES = ["rounded", "pill", "square", "outlined", "gradient", "glass", "neon", "flat", "elevated", "minimal"];
export const INPUT_STYLES = ["standard", "rounded", "underlined", "outlined", "filled", "glass"];

export const NAV_STYLES = [
  { id: "liquid-glass", name: "Liquid Glass", desc: "Translucent optical lens with crisp specular rim & live refraction." },
  { id: "frosted", name: "Frosted Blur", desc: "Soft diffused frosted glass bar without bright edge highlights." },
  { id: "solid", name: "Solid Classic", desc: "Clean opaque surface matching your active theme." },
  { id: "minimal", name: "Minimal Clear", desc: "Airy transparent bar framed with a fine hairline border." }
];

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

// Global quick-search index so typing any term jumps straight to its tab
export const SETTINGS_SEARCH_INDEX = [
  { keywords: "quick look kit brand starter preset fine dining cafe neon liquid glass nav", tab: "quick", label: "Quick Looks & Brand Kits" },
  { keywords: "theme dark light colorful restaurant amoled obsidian gold white", tab: "themes", label: "Theme Library (50 Themes)" },
  { keywords: "background solid gradient image photo upload marble carbon pattern texture blur overlay glow glass", tab: "backgrounds", label: "Backgrounds, Patterns & Effects" },
  { keywords: "color colour accent hex rgb hsl contrast wcag swatch success error warning primary", tab: "colors", label: "Colours & Contrast Checker" },
  { keywords: "font typography size weight line height letter spacing heading telugu hindi", tab: "typography", label: "Typography Studio (24 Fonts)" },
  { keywords: "card button input radius border padding shadow glass neon pill square", tab: "components", label: "Cards, Buttons & Inputs" },
  { keywords: "layout width header height spacing animation sidebar nav navbar navigation bar liquid glass frosted blur opacity icon", tab: "layout", label: "Layout, Navigation & Speed" },
  { keywords: "widget kpi chart sales dashboard reorder drag hide show", tab: "widgets", label: "Dashboard Widgets (14)" },
  { keywords: "language telugu hindi tamil kannada currency inr usd date time", tab: "localization", label: "Language & Formats (10)" },
  { keywords: "logo brand name footer login welcome header surface", tab: "brand", label: "Header, Footer & Login" },
  { keywords: "share link whatsapp qr invite download", tab: "share", label: "Share DineFlow App" }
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

export function isValidHex(hex) {
  return /^#[0-9a-fA-F]{6}$/.test(String(hex || "").trim());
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

export function pickAccessibleTextColor(bgHex) {
  const cWhite = getContrastRatio("#FFFFFF", bgHex);
  const cDark = getContrastRatio("#0F172A", bgHex);
  return cWhite >= cDark ? "#FFFFFF" : "#0F172A";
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
