# RestaurantRate — Rate Dishes & Improve Your Kitchen

A mobile-friendly dining feedback and improvement intelligence web app. Diners rate individual dishes with specific kitchen dimensions and quick feedback tags, while restaurant owners get an automatically ranked **Where to Improve** dashboard.

## What's New

### For Diners (**Rate Food**)
- Search dishes by name, description, or category
- Filter by category (`Starters`, `Biryani`, `Main Course`, `Desserts`, `Drinks`), dietary type (`Veg` / `Non-Veg`), and sort order
- Quick 1–5 star ratings right on each dish card + full **structured feedback sheet**:
  - Overall 1–5 star rating
  - Optional aspect scores: **Taste & Flavor**, **Serving Temp**, **Portion Size**, **Value for Money**, **Presentation**
  - Multi-select improvement tags (*Too salty*, *Too oily*, *Served cold*, *Small portion*, etc.) and praise tags (*Great flavor*, *Perfect spice*, *Served hot*, etc.)
  - Written suggestion, optional name, and table number (remembered across dishes)
- **Rate an unlisted dish** flow for items not yet on the menu

### For Restaurant Owners (**Owner Insights**)
- **Sample demo reviews** included out of the box so you can preview insights immediately (one-click **Clear sample data** when going live)
- **KPI Summary**: Overall score, total reviews, dishes needing focus, weakest kitchen area
- **Kitchen Aspect Scores**: Visual bar breakdown across all five dining dimensions with automated coaching takeaways
- **Top Recurring Feedback**: Clickable frequency bars for issues flagged and what diners love (tap any tag to filter reviews)
- **Priority Action Plan**: Auto-generated, plain-English improvement diagnoses sorted by urgency, with **In Progress / Resolved** workflow tracking
- **Dish Performance Breakdown**: Sortable side-by-side table of every menu item
- **Customer Feedback Feed**: Filter by dish, sentiment (`Needs work ≤ 3★` / `Praise ≥ 4★`), or tag
- **Export & Print**: Download **CSV** feedback reports, **JSON** backups, or print a clean kitchen briefing (`Print Briefing`)

### Menu & QR Tools
- **Menu Manager**: Add, edit, and delete dishes with category, price (₹), Veg/Non-Veg type, description, and optional image URL
- **Multi-Restaurant Support**: Switch between saved restaurants or create a blank restaurant workspace
- **QR Code Generator**: Printable table-tent preview pointing to `?restaurant=<id>`, PNG download, and copy share link
- **QR Scanner**: Camera scanner (`Html5Qrcode`) with safe `?restaurant=` link parsing plus manual Restaurant ID lookup

### Cloud Sync & Google Sign-In (Firebase)
- **Live multi-device sync**: Powered by **Firestore Enterprise** (`restaurantrate-db` in `asia-southeast1`) on free Google Cloud Starter Tier project `majestic-text-p4flp`
- **Google Sign-In**: Popup-based authentication (`signInWithPopup`) — diners see the menu immediately without a login wall, and sign in to publish menus or submit synced reviews
- **Least-privilege security rules**: Prototype rules deployed via `gcloud alpha firebase security-rules release` (audited **4/5**) covering `/restaurants`, `/dishes`, and PII-free `/reviews`

## Project Structure

```
RestaurantRate/
├── index.html                  # Semantic layout, views, auth strip & modals
├── style.css                   # Warm obsidian culinary design system & print styles
├── script.js                   # App controller, rating engine, insights & realtime wiring
├── firebase.js                 # Firebase Auth (Google Sign-In) & Firestore CRUD/listeners
├── firebase-applet-config.json # Firebase Web App config + firestoreDatabaseId
├── firebase-blueprint.json     # Firestore data model schema
├── firestore.rules             # Deployed least-privilege Firestore security rules
├── .firebaserc                 # Bound Google Cloud project (majestic-text-p4flp)
├── assets/                     # Local optimized editorial food photography
└── README.md
```

## Technologies
- HTML5, CSS3 (Vanilla responsive design + print stylesheet)
- Vanilla JavaScript (ES6 modules, zero build step)
- Firebase Web SDK v11 (Firestore Enterprise + Google Sign-In)
- LocalStorage fallback for offline/pre-sign-in preview
- QRCode.js & HTML5 QR Code (via CDN, with graceful offline fallbacks)

## How to Run
1. Serve the folder over HTTP (`python3 -m http.server 8090`) or deploy to HTTPS (Cloud Run / hosting). ES modules require HTTP/HTTPS rather than `file://`.
2. For **Google Sign-In** and the **mobile camera QR scanner**, open the deployed HTTPS URL on your phone (or `http://localhost` on desktop — `127.0.0.1` auto-redirects to `localhost`).
3. Sign in with Google, tap **Publish to Cloud**, and share your generated table QR link so diners' reviews appear live in **Owner Insights**.
