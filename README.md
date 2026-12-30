# DineFlow — Standalone Android App, Web Platform & Restaurant Intelligence

**DineFlow** (`RestaurantRate`) is a production restaurant discovery, table QR ordering, auto-billing, instant UPI payment, dish-level feedback, and nutrition analysis platform — available both as a live Cloud Run web/PWA app and as a **standalone Capacitor Android application** (`app.dineflow.restaurant`).

- **Live Backend & Web App**: https://restaurant-rate-513495301489.asia-southeast1.run.app
- **GitHub Release (`DineFlow Android App`)**: https://github.com/srimanthojusaiteja34-rgb/RestaurantRate/releases/tag/v2.1.0
- **Direct APK Download (GitHub Release)**: https://github.com/srimanthojusaiteja34-rgb/RestaurantRate/releases/download/v2.1.0/DineFlow.apk
- **Direct APK Download (Cloud Run Mirror)**: https://restaurant-rate-513495301489.asia-southeast1.run.app/download/DineFlow.apk
- **Android Package ID**: `app.dineflow.restaurant` (`v2.1.0`, `versionCode 5`)
- **GitHub Repository**: https://github.com/srimanthojusaiteja34-rgb/RestaurantRate

---

## Core Features

### For Diners
- **Smart Restaurant Discovery**: Search by name, cuisine, category, Veg/Non-Veg, price range, rating, and distance, with trending & top-rated rankings
- **Nearby Restaurants Map**: Interactive Google Maps view with GPS permission fallback & manual location search (requires `GOOGLE_MAPS_CLIENT_KEY`)
- **Table QR Ordering & Unlimited Items**: Order 15–32+ dishes in one single ticket directly from a table QR scan
- **Auto-Generated Bills & UPI Payments**: Bill totals are generated in the Owner dashboard with linked Payment QR (`upi://` native intent) and Rate-Our-Food QR scoped to dishes from that bill
- **Dish-Level Ratings & Photo Reviews**: 1–5★ overall + Taste, Temperature, Portion Size, Value & Presentation ratings, feedback tags, photo reviews, duplicate-review protection, and edit/delete controls
- **Favorites & AI/Smart Recommendations**: Save restaurants/dishes and get mood- and budget-based dish recommendations
- **Automatic Food Nutrition Analyzer**: 8 nutrients (`kcal`, sugar, protein, fat, saturated fat, carbs, fiber, sodium), ingredient breakdown, 9 allergens, high-sugar/sodium warnings, and live Portion Size Calculator (`100g`, `1 serving`, `2 servings`, `Custom`)

### For Restaurant Owners & Admins
- **Private Workspaces & Role-Based Access**: Separate Owner login/signup and Customer experience; ownership claims require admin approval
- **Owner SaaS Analytics Dashboard**: Average rating, total reviews, best/lowest dishes, aspect analytics, feedback trends, improvement plan, CSV/JSON exports, and print briefing
- **Menu & Image Management**: Add, edit, and delete restaurants and dishes with images; owners can configure restaurant UPI ID/QR
- **Automatic Nutrition Migration & Editor**: Auto-analyzes new dishes on save without blocking menu creation; one-click batch analysis & owner ingredient/quantity editor (`dishNutrition/{dishId}`)
- **Real-Time Alerts**: Deduplicated notifications for new ratings, table orders, and ownership requests (persistent seen IDs prevent old popups on refresh)
- **Floating Mobile Navigation**: 5-tab rounded pill bar + right-edge slide-out drawer (`#navDrawer`) with desktop sidebar parity

### Security & Stability
- **Global Zoom Lock**: Pinch-to-zoom, double-tap zoom, iOS gesture zoom, and `Ctrl`/`Cmd` zoom disabled across HTML/CSS/JS and Android `WebSettings`
- **Firestore Enterprise Rules**: Deployed least-privilege rules (`restaurantrate-db`, audited **4/5**) covering restaurants, dishes, orders, bills, reviews, favorites, reports, claims, and `dishNutrition`
- **API Rate Limiting**: Sliding-window rate limiter on `/api/*` endpoints inside `server.js`

---

## Architecture

### 1. Frontend (Vanilla Web + PWA)
- `index.html`, `style.css`, `script.js` — Zero-build Obsidian Dark (`#0B0D10`) + Amber (`#FFB547`) UI with ES Modules
- `firebase.js` — Firebase Web SDK v11 (Google Sign-In + Firestore Enterprise real-time sync)
- `manifest.json`, `sw.js`, `offline.html` — PWA manifest, service worker, and offline fallback
- `maps-shim.js` — Google Maps JS loader bridge served with `/vendor/js-api-loader/index.js`

### 2. Backend (`server.js` — Node.js 22 on Cloud Run)
`server.js` stays hosted on **Google Cloud Run** (Node.js cannot run directly inside Android WebView). It serves static assets and exposes:

| Endpoint | Purpose |
| --- | --- |
| `GET /api/maps-config` | Supplies public client Maps key & Map ID (`DEMO_MAP_ID`) |
| `GET /api/ai-status` | Reports whether Gemini AI key is configured |
| `GET /api/nutrition/status` | Reports nutrition engine provider & ingredient/template counts |
| `POST /api/nutrition/analyze` | 3-tier nutrition analyzer (Recipe/USDA/Gemini fallback + 91-ingredient DB) |
| `GET /api/geocode` | Server-side geocoding proxy (`GOOGLE_MAPS_API_KEY`) |
| `POST /api/recommendations` | Personalized Gemini AI or Smart Rule Engine recommendations |
| `GET /.well-known/assetlinks.json` | Android App Links verification for `app.dineflow.restaurant` |
| `GET /download/DineFlow.apk` | Direct standalone APK download |

### 3. Standalone Android App (Capacitor 7)
- Wraps DineFlow inside **Capacitor 7 (`BridgeActivity`)** using the Android system WebView — **no Chrome or Chrome Custom Tabs dependency** for normal app navigation
- Loads the live Cloud Run origin (`https://restaurant-rate-513495301489.asia-southeast1.run.app`) so menu/UI/security updates ship instantly without requiring users to reinstall the APK
- Bundles `www/offline.html` + `assets/dineflow-cloche-192.png` via `server.errorPath` for full offline handling
- Custom `MainActivity.java`:
  - Subclasses `BridgeWebViewClient` (keeps `window.Capacitor` intact) with `onRenderProcessGone` crash recovery
  - Enforces native zoom lock (`setSupportZoom(false)`, `setBuiltInZoomControls(false)`, `setTextZoom(100)`)
  - Cleans User-Agent (`; wv` stripped) and persists cookies across launches
  - Opens Firebase/Google OAuth popups in an **in-app `Dialog` WebView** (never Chrome)
  - Routes `upi:`, `tel:`, `mailto:`, `geo:`, `whatsapp:`, `wa.me`, and Google Maps to native Android intents
  - Wires hardware/gesture **Back button** (`OnBackPressedCallback`) to `window.__dfHandleNativeBack()` with double-back-to-exit at root Home
  - Requests runtime `POST_NOTIFICATIONS` permission on Android 13+
  - Declares verified Android App Links (`android:autoVerify="true"`)

---

## Project Structure

```text
RestaurantRate/
├── index.html                  # Main UI, PWA tags & modals
├── style.css                   # Obsidian Dark + Amber responsive design system & zoom lock
├── script.js                   # App controller, ordering, billing, nutrition, back-nav hook
├── firebase.js                 # Firebase Auth (Google Sign-In) & Firestore listeners/CRUD
├── nutrition-engine.js         # 91-ingredient & 35-template Food Nutrition Analyzer engine
├── server.js                   # Node.js 22 Cloud Run HTTP server & /api/* routes
├── maps-shim.js                # Google Maps Platform loader shim
├── manifest.json               # Web App Manifest (standalone)
├── sw.js                       # Service worker & offline cache
├── offline.html                # Branded offline fallback page
├── capacitor.config.json       # Capacitor 7 Android configuration
├── scripts/
│   └── prepare-www.js          # Generates Capacitor www/ fallback bundle from offline.html
├── android/                    # Full Capacitor Gradle Android project (app.dineflow.restaurant)
│   ├── app/build.gradle        # versionCode 5, versionName 2.1.0, env-based release signing
│   └── app/src/main/
│       ├── AndroidManifest.xml # Permissions, intent <queries>, App Links, security flags
│       ├── java/app/dineflow/restaurant/MainActivity.java
│       └── res/                # Adaptive icons (mdpi–xxxhdpi), splash_logo.png & Obsidian theme
├── download/
│   └── DineFlow.apk            # Signed standalone release APK served at /download/DineFlow.apk
├── .github/workflows/
│   └── build-apk.yml           # GitHub Actions CI workflow (debug + optional signed release APK)
├── .env.example                # Safe environment variable template (no real secrets)
├── .gitignore                  # Excludes secrets, keystores, node_modules, www & Gradle build dirs
├── .gcloudignore               # Keeps Cloud Run deploy uploads compact
├── firestore.rules             # Least-privilege Firestore security rules
├── firebase-blueprint.json     # Firestore data model schema
├── firebase-applet-config.json # Public Firebase Web App config + database ID
├── assets/                     # Food photos & DineFlow icons
└── package.json                # Node >=22 + Capacitor build scripts
```

---

## Setup & Local Development

### Prerequisites
- **Node.js 22+** and `npm`
- For Android APK builds: **JDK 21** + **Android SDK (API 35)** or **Android Studio**

### Run the Web App / Backend Locally
```bash
git clone https://github.com/srimanthojusaiteja34-rgb/RestaurantRate.git
cd RestaurantRate
npm install
cp .env.example .env   # Fill in any optional keys you want locally
npm start              # Starts http://localhost:8080
```

### Environment Variables (`.env.example`)
| Variable | Required | Purpose |
| --- | --- | --- |
| `GOOGLE_MAPS_CLIENT_KEY` | Optional | Public referrer-restricted Maps JS key for Nearby Map |
| `GOOGLE_MAPS_MAP_ID` | Optional | Google Maps Map ID (default: `DEMO_MAP_ID`) |
| `GOOGLE_MAPS_API_KEY` | Optional | Server-only Geocoding proxy key (`/api/geocode`) |
| `GEMINI_API_KEY` | Optional | Gemini API key for AI recommendations & nutrition detection (rule-based fallback works without it) |
| `GEMINI_MODEL` | Optional | Default: `gemini-2.0-flash` |
| `USDA_FDC_API_KEY` | Optional | Optional USDA FoodData Central enrichment for nutrition analysis |
| `PORT` | Optional | Default: `8080` |

> Never commit `.env`, `*.jks`, `*.keystore`, `keystore.env`, or API keys.

---

## Capacitor Android Build Instructions

### npm Scripts
```bash
npm run build:www          # Builds www/ offline fallback bundle
npm run cap:sync           # Rebuilds www/ and syncs Capacitor plugins into android/
npm run cap:open           # Opens android/ in Android Studio
npm run cap:build:debug    # Syncs & builds debug APK
npm run cap:build:release  # Syncs & builds release APK (signed if env vars are set)
```

### Build via Command Line (Linux/macOS)
```bash
export JAVA_HOME=/path/to/jdk-21
export ANDROID_HOME=/path/to/android-sdk

npm ci
npm run cap:sync
cd android
./gradlew assembleDebug
```
Debug APK output:
`android/app/build/outputs/apk/debug/app-debug.apk`

### Build a Signed Release APK
Supply your release keystore strictly via environment variables (never hardcoded):
```bash
export KEYSTORE_PATH=/secure/path/to/dineflow-release.jks
export KEYSTORE_PASS="your-store-password"
export KEY_ALIAS="your-key-alias"

cd android
./gradlew assembleRelease
```
Signed release APK output:
`android/app/build/outputs/apk/release/app-release.apk`

### Build via Android Studio
1. Run `npm ci && npm run cap:sync`
2. Run `npm run cap:open` (or open the `android/` folder in Android Studio)
3. Wait for Gradle Sync to finish
4. Go to **Build → Build Bundle(s) / APK(s) → Build APK(s)** (or **Generate Signed Bundle / APK**)

### GitHub Actions Automated Builds
Every push affecting Android/Capacitor files (or manual run under **Actions → Build DineFlow Android APK**) compiles `DineFlow-debug-apk` automatically.
To also produce signed release APKs in CI, add these **Repository Secrets**:
- `ANDROID_KEYSTORE_BASE64` (base64-encoded `.jks` file)
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`

---

## Download & Install on Android (QR Code & GitHub Release)

Scan the QR code below with any Android phone camera to download the **signed standalone DineFlow APK (`v2.1.0`, `3.1 MB`, Android 6.0+)** directly from the public GitHub Release:

<p align="center">
  <img src="distribution/DineFlow-APK-QR-Card.png" alt="Scan to Download DineFlow Android APK" width="380" />
</p>

### Direct Links
- **GitHub Release (`DineFlow Android App`)**: https://github.com/srimanthojusaiteja34-rgb/RestaurantRate/releases/tag/v2.1.0
- **Direct APK Download (QR Target)**: https://github.com/srimanthojusaiteja34-rgb/RestaurantRate/releases/download/v2.1.0/DineFlow.apk
- **Cloud Run APK Mirror**: https://restaurant-rate-513495301489.asia-southeast1.run.app/download/DineFlow.apk
- **SHA-256 Checksum**: https://github.com/srimanthojusaiteja34-rgb/RestaurantRate/releases/download/v2.1.0/SHA256SUMS.txt

### Distribution Folder (`distribution/`)
| File | Description |
| --- | --- |
| `distribution/DineFlow.apk` | Signed release APK (`app.dineflow.restaurant`, `v2.1.0`, `versionCode 5`, `3.1 MB`) |
| `distribution/DineFlow-APK-QR.png` | High-contrast 1200×1200 (300 DPI) printable QR code linking directly to the GitHub Release APK |
| `distribution/DineFlow-APK-QR-Card.png` | Branded 1200×1580 (300 DPI) printable poster card with DineFlow logo & install steps |
| `distribution/SHA256SUMS.txt` | SHA-256 integrity hash (`0ce9b85bcaf9b94432806076b82f86c672f097898cf9e8a109cb4e8f1362bf30`) |
| `distribution/RELEASE_NOTES.md` | Release notes used by `.github/workflows/publish-release.yml` |

### Install Steps (e.g., Motorola Edge 70 Fusion & any Android phone)
1. Scan **`DineFlow-APK-QR.png`** (or the poster card above) with your phone camera, **or** open the direct APK download link above.
2. Tap the downloaded **`DineFlow.apk`** file from your notifications or **Files** app.
3. If prompted, allow **Install unknown apps** for your browser or Files app.
4. Tap **Install** (or **Update** if an earlier `app.dineflow.restaurant` build with the same signing key is installed).
5. Launch **DineFlow** from your home screen or app drawer.

> Tip: If Android shows **"App not installed as package conflicts with an existing package"**, uninstall any debug-signed build first and install the release-signed APK.

---

## Backend Deployment (Google Cloud Run)

Deploy the Node.js 22 backend without overwriting existing Maps environment variables:
```bash
gcloud alpha run deploy restaurant-rate \
  --project="majestic-text-p4flp" \
  --source . \
  --no-build \
  --base-image=nodejs22 \
  --run-upload \
  --region=asia-southeast1 \
  --allow-unauthenticated \
  --max=1 \
  --no-cpu-boost \
  --quiet
```

`.gcloudignore` excludes `android/`, `www/`, `scripts/`, `.github/`, and `@capacitor/*` devDependencies so Cloud Run deployments remain fast and compact while preserving `@googlemaps/js-api-loader`.
