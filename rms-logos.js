// ================================================================
// DineFlow Design Studio — 24 Built-In App Logo Presets
// Razor-sharp vector emblems (data:image/svg+xml) + classic PNGs.
// Instant 60fps rendering on Android, iOS, desktop & thermal prints.
// ================================================================

function svgDataUrl(svg) {
  const clean = svg.replace(/\s+/g, " ").trim();
  return `data:image/svg+xml;utf8,${encodeURIComponent(clean)}`;
}

function makeLogo({ id, name, category, bg1, bg2, stroke = "#F5D08A", inner }) {
  return {
    id,
    name,
    category,
    url: svgDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">` +
      `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
      `<stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/>` +
      `</linearGradient></defs>` +
      `<rect width="120" height="120" rx="28" fill="url(#g)"/>` +
      `<rect x="6" y="6" width="108" height="108" rx="23" fill="none" stroke="${stroke}" stroke-opacity="0.42" stroke-width="2.5"/>` +
      inner +
      `</svg>`
    )
  };
}

export const STUDIO_LOGOS = [
  // ---- Classic App Icons ----
  { id: "cloche_gold", name: "Gold Cloche", category: "Classic", url: "/assets/dineflow-cloche-192.png" },
  { id: "dineflow_classic", name: "DineFlow Seal", category: "Classic", url: "/assets/dineflow-192.png" },
  { id: "food_rate_badge", name: "Food Rate", category: "Classic", url: "/assets/food-rate-192.png" },

  // ---- Luxury & Monograms ----
  makeLogo({
    id: "df_royal_hex", name: "DF Monogram", category: "Luxury",
    bg1: "#14161B", bg2: "#07080B", stroke: "#FFB547",
    inner: `<polygon points="60,16 96,37 96,83 60,104 24,83 24,37" fill="none" stroke="#FFB547" stroke-width="3.5"/>` +
           `<text x="60" y="72" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="38" fill="#FFD384" letter-spacing="1">DF</text>`
  }),
  makeLogo({
    id: "crown_fork", name: "Royal Crown", category: "Luxury",
    bg1: "#1B160C", bg2: "#0A0907", stroke: "#E6B85C",
    inner: `<path d="M26 78 L34 40 L50 56 L60 32 L70 56 L86 40 L94 78 Z" fill="none" stroke="#FFD073" stroke-width="4" stroke-linejoin="round"/>` +
           `<rect x="28" y="84" width="64" height="7" rx="3.5" fill="#FFB547"/>` +
           `<circle cx="60" cy="28" r="4" fill="#FFE0A3"/>`
  }),
  makeLogo({
    id: "chef_hat", name: "Chef Toque", category: "Luxury",
    bg1: "#161B24", bg2: "#0B0D12", stroke: "#D8B46A",
    inner: `<path d="M36 62 C26 60 24 44 36 42 C38 28 54 24 60 30 C66 24 82 28 84 42 C96 44 94 60 84 62 Z" fill="none" stroke="#F8E2B0" stroke-width="4" stroke-linejoin="round"/>` +
           `<rect x="38" y="66" width="44" height="22" rx="6" fill="#FFB547" fill-opacity="0.22" stroke="#FFB547" stroke-width="3.5"/>` +
           `<line x1="48" y1="77" x2="72" y2="77" stroke="#FFD384" stroke-width="3" stroke-linecap="round"/>`
  }),
  makeLogo({
    id: "star_michelin", name: "5-Star Crest", category: "Luxury",
    bg1: "#19130D", bg2: "#080706", stroke: "#FFB547",
    inner: `<circle cx="60" cy="60" r="36" fill="none" stroke="#FFB547" stroke-width="3" stroke-dasharray="6 4"/>` +
           `<path d="M60 30 L68 50 L90 52 L73 66 L78 88 L60 76 L42 88 L47 66 L30 52 L52 50 Z" fill="#FFB547" fill-opacity="0.88"/>`
  }),
  makeLogo({
    id: "cutlery_crest", name: "Cutlery Shield", category: "Luxury",
    bg1: "#12161E", bg2: "#090B10", stroke: "#C9A563",
    inner: `<path d="M60 20 L92 34 V60 C92 80 76 93 60 100 C44 93 28 80 28 60 V34 Z" fill="none" stroke="#E5C07B" stroke-width="3.5"/>` +
           `<path d="M46 42 V78 M41 42 V54 C41 58 51 58 51 54 V42" fill="none" stroke="#FFE2A8" stroke-width="3.2" stroke-linecap="round"/>` +
           `<path d="M74 42 V78 M74 42 C80 46 80 58 74 62" fill="none" stroke="#FFE2A8" stroke-width="3.2" stroke-linecap="round"/>`
  }),

  // ---- Indian & Fine Dining ----
  makeLogo({
    id: "flame_grill", name: "Tandoor Flame", category: "Kitchen",
    bg1: "#2A120A", bg2: "#110705", stroke: "#FF8C42",
    inner: `<path d="M60 22 C74 38 86 50 86 68 C86 85 74 96 60 96 C46 96 34 85 34 68 C34 56 42 46 48 40 C48 49 52 54 55 54 C54 41 58 30 60 22 Z" fill="#FF7B2E" stroke="#FFD08A" stroke-width="2.5"/>` +
           `<path d="M60 54 C68 62 71 69 71 75 C71 83 66 88 60 88 C54 88 49 83 49 75 C49 67 55 61 60 54 Z" fill="#FFE082"/>`
  }),
  makeLogo({
    id: "spicy_bowl", name: "Biryani Bowl", category: "Kitchen",
    bg1: "#25170B", bg2: "#0D0805", stroke: "#FFB547",
    inner: `<path d="M24 60 H96 C94 82 78 92 60 92 C42 92 26 82 24 60 Z" fill="#FFB547" fill-opacity="0.25" stroke="#FFD073" stroke-width="4"/>` +
           `<line x1="40" y1="95" x2="80" y2="95" stroke="#FFD073" stroke-width="4" stroke-linecap="round"/>` +
           `<path d="M44 48 C40 40 48 34 44 26 M60 48 C56 38 64 32 60 22 M76 48 C72 40 80 34 76 26" fill="none" stroke="#FFE6A8" stroke-width="3.5" stroke-linecap="round"/>`
  }),
  makeLogo({
    id: "heritage_arch", name: "Royal Arch", category: "Kitchen",
    bg1: "#241418", bg2: "#0E0709", stroke: "#E6B85C",
    inner: `<path d="M28 92 V54 C28 34 60 22 60 22 C60 22 92 34 92 54 V92" fill="none" stroke="#FFD27D" stroke-width="4"/>` +
           `<path d="M40 92 V60 C40 46 60 36 60 36 C60 36 80 46 80 60 V92" fill="#E6B85C" fill-opacity="0.18" stroke="#E6B85C" stroke-width="2.5"/>` +
           `<circle cx="60" cy="68" r="9" fill="#FFB547"/>`
  }),
  makeLogo({
    id: "peacock_dining", name: "Sapphire Arch", category: "Kitchen",
    bg1: "#0B1E2E", bg2: "#06101A", stroke: "#48CAE4",
    inner: `<circle cx="60" cy="60" r="34" fill="none" stroke="#48CAE4" stroke-width="3"/>` +
           `<path d="M60 32 C76 46 76 74 60 88 C44 74 44 46 60 32 Z" fill="#48CAE4" fill-opacity="0.25" stroke="#ADE8F4" stroke-width="3"/>` +
           `<circle cx="60" cy="60" r="7" fill="#FFB547"/>`
  }),
  makeLogo({
    id: "ramen_wave", name: "Noodle Bowl", category: "Kitchen",
    bg1: "#1D1426", bg2: "#0B0710", stroke: "#F4A261",
    inner: `<line x1="36" y1="30" x2="94" y2="24" stroke="#FFD199" stroke-width="3.5" stroke-linecap="round"/>` +
           `<line x1="36" y1="40" x2="96" y2="38" stroke="#FFD199" stroke-width="3.5" stroke-linecap="round"/>` +
           `<path d="M24 58 H96 C94 82 78 94 60 94 C42 94 26 82 24 58 Z" fill="#E76F51" fill-opacity="0.32" stroke="#F4A261" stroke-width="4"/>` +
           `<path d="M36 72 Q48 64 60 72 T84 72" fill="none" stroke="#FFE5C2" stroke-width="3" stroke-linecap="round"/>`
  }),

  // ---- Pure Veg, Cafe & Fresh ----
  makeLogo({
    id: "veg_leaf", name: "Pure Veg Leaf", category: "Fresh",
    bg1: "#0D2419", bg2: "#06110C", stroke: "#38C98A",
    inner: `<path d="M84 30 C44 30 28 54 32 88 C66 92 90 74 84 30 Z" fill="#38C98A" fill-opacity="0.32" stroke="#6EE7B7" stroke-width="4"/>` +
           `<path d="M34 86 C48 70 64 56 80 34" fill="none" stroke="#D1FAE5" stroke-width="3.5" stroke-linecap="round"/>`
  }),
  makeLogo({
    id: "cafe_cup", name: "Artisan Cafe", category: "Fresh",
    bg1: "#231914", bg2: "#0F0A07", stroke: "#DDA15E",
    inner: `<path d="M30 50 H78 V72 C78 86 68 92 54 92 C40 92 30 86 30 72 Z" fill="#DDA15E" fill-opacity="0.28" stroke="#F6C88F" stroke-width="4"/>` +
           `<path d="M78 56 H86 C94 56 94 74 84 74 H78" fill="none" stroke="#F6C88F" stroke-width="4"/>` +
           `<path d="M44 40 C42 32 48 28 46 22 M60 40 C58 30 64 26 62 20" fill="none" stroke="#FFE5C2" stroke-width="3.5" stroke-linecap="round"/>`
  }),
  makeLogo({
    id: "juice_drop", name: "Fresh Juice", category: "Fresh",
    bg1: "#2B1805", bg2: "#140A02", stroke: "#FFA62B",
    inner: `<path d="M60 22 C76 46 86 58 86 72 C86 86 74 96 60 96 C46 96 34 86 34 72 C34 58 44 46 60 22 Z" fill="#FF9F1C" fill-opacity="0.38" stroke="#FFD166" stroke-width="4"/>` +
           `<path d="M48 70 C48 80 54 84 62 84" fill="none" stroke="#FFF3B0" stroke-width="3.5" stroke-linecap="round"/>`
  }),
  makeLogo({
    id: "bakery_whisk", name: "Sweet Bakery", category: "Fresh",
    bg1: "#2A1621", bg2: "#13090E", stroke: "#F2A6C0",
    inner: `<path d="M36 62 C28 54 34 40 48 40 C50 28 70 28 72 40 C86 40 92 54 84 62 Z" fill="#F2A6C0" fill-opacity="0.30" stroke="#FFC9DC" stroke-width="3.5"/>` +
           `<path d="M38 64 L44 92 H76 L82 64 Z" fill="#FFB547" fill-opacity="0.28" stroke="#FFE0A3" stroke-width="3.5" stroke-linejoin="round"/>` +
           `<circle cx="60" cy="27" r="5" fill="#FF5C8A"/>`
  }),

  // ---- Fast Casual & Modern ----
  makeLogo({
    id: "pizza_slice", name: "Pizza Slice", category: "Modern",
    bg1: "#28130E", bg2: "#120705", stroke: "#FF7043",
    inner: `<path d="M60 24 L92 86 C70 96 50 96 28 86 Z" fill="#FFB547" fill-opacity="0.28" stroke="#FFD08A" stroke-width="4" stroke-linejoin="round"/>` +
           `<path d="M29 84 C50 92 70 92 91 84" fill="none" stroke="#FF7043" stroke-width="5"/>` +
           `<circle cx="56" cy="56" r="5.5" fill="#FF5C5C"/><circle cx="68" cy="70" r="5.5" fill="#FF5C5C"/><circle cx="48" cy="73" r="4.5" fill="#FF5C5C"/>`
  }),
  makeLogo({
    id: "burger_stack", name: "Burger Craft", category: "Modern",
    bg1: "#1D160B", bg2: "#0B0804", stroke: "#FFB547",
    inner: `<path d="M28 54 C28 32 92 32 92 54 Z" fill="#FFB547" fill-opacity="0.35" stroke="#FFD27D" stroke-width="3.5"/>` +
           `<rect x="26" y="61" width="68" height="9" rx="4.5" fill="#38C98A"/>` +
           `<rect x="28" y="75" width="64" height="14" rx="7" fill="#E76F51" fill-opacity="0.55" stroke="#FFD27D" stroke-width="3"/>`
  }),
  makeLogo({
    id: "wine_bistro", name: "Fine Bistro", category: "Modern",
    bg1: "#1D101B", bg2: "#0B050A", stroke: "#E0A4C8",
    inner: `<path d="M40 26 H80 L76 54 C74 66 46 66 44 54 Z" fill="#E0A4C8" fill-opacity="0.28" stroke="#F8D2E8" stroke-width="3.5"/>` +
           `<line x1="60" y1="64" x2="60" y2="90" stroke="#F8D2E8" stroke-width="4"/>` +
           `<line x1="42" y1="90" x2="78" y2="90" stroke="#F8D2E8" stroke-width="4" stroke-linecap="round"/>`
  }),
  makeLogo({
    id: "grill_spark", name: "Grill Spark", category: "Modern",
    bg1: "#1B1228", bg2: "#0A0610", stroke: "#C084FC",
    inner: `<polygon points="64,20 34,64 56,64 52,100 86,52 62,52" fill="#C084FC" fill-opacity="0.35" stroke="#E9D5FF" stroke-width="3.5" stroke-linejoin="round"/>`
  }),

  // ---- Neon, Rose & Minimal ----
  makeLogo({
    id: "neon_cloche", name: "Cyber Cloche", category: "Neon",
    bg1: "#081421", bg2: "#160824", stroke: "#38BDF8",
    inner: `<polygon points="60,16 96,38 96,82 60,104 24,82 24,38" fill="none" stroke="#38BDF8" stroke-width="3.5"/>` +
           `<path d="M34 72 C34 52 86 52 86 72 Z" fill="#C084FC" fill-opacity="0.30" stroke="#38BDF8" stroke-width="3.5"/>` +
           `<line x1="28" y1="78" x2="92" y2="78" stroke="#F0ABFC" stroke-width="4" stroke-linecap="round"/>` +
           `<circle cx="60" cy="48" r="4" fill="#F0ABFC"/>`
  }),
  makeLogo({
    id: "rose_lotus", name: "Rose Lotus", category: "Neon",
    bg1: "#231218", bg2: "#0E0609", stroke: "#F4B4B4",
    inner: `<path d="M60 28 C72 44 74 62 60 80 C46 62 48 44 60 28 Z" fill="#F4B4B4" fill-opacity="0.32" stroke="#FFD6D6" stroke-width="3"/>` +
           `<path d="M60 80 C38 78 28 60 32 42 C46 50 54 64 60 80 Z" fill="#F4B4B4" fill-opacity="0.18" stroke="#F4B4B4" stroke-width="3"/>` +
           `<path d="M60 80 C82 78 92 60 88 42 C74 50 66 64 60 80 Z" fill="#F4B4B4" fill-opacity="0.18" stroke="#F4B4B4" stroke-width="3"/>` +
           `<line x1="34" y1="88" x2="86" y2="88" stroke="#FFD6D6" stroke-width="3.5" stroke-linecap="round"/>`
  }),
  makeLogo({
    id: "platinum_plate", name: "Platinum Ring", category: "Neon",
    bg1: "#191E26", bg2: "#0A0D12", stroke: "#CBD5E1",
    inner: `<circle cx="60" cy="60" r="34" fill="none" stroke="#E2E8F0" stroke-width="4"/>` +
           `<circle cx="60" cy="60" r="20" fill="none" stroke="#94A3B8" stroke-width="3"/>` +
           `<circle cx="60" cy="60" r="6" fill="#FFB547"/>`
  })
];

export const DEFAULT_LOGO_ID = "cloche_gold";

export function resolveLogoUrl(logoId, customLogoDataUrl) {
  if (logoId === "custom" && typeof customLogoDataUrl === "string" && (
    customLogoDataUrl.startsWith("data:image/") ||
    customLogoDataUrl.startsWith("https://") ||
    customLogoDataUrl.startsWith("/assets/")
  )) {
    return customLogoDataUrl;
  }
  const found = STUDIO_LOGOS.find(l => l.id === logoId);
  return found ? found.url : STUDIO_LOGOS[0].url;
}
