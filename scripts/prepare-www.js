const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const WWW = path.join(ROOT, "www");
const APP_URL = "https://restaurant-rate-513495301489.asia-southeast1.run.app/";

fs.rmSync(WWW, { recursive: true, force: true });
fs.mkdirSync(path.join(WWW, "assets"), { recursive: true });

// Copy brand icon for offline screen so it renders with zero internet.
const iconSrc = path.join(ROOT, "assets", "dineflow-cloche-192.png");
if (fs.existsSync(iconSrc)) {
  fs.copyFileSync(iconSrc, path.join(WWW, "assets", "dineflow-cloche-192.png"));
}

// Build www/offline.html from the root offline.html with live Cloud Run retry target
// and relative asset path so Capacitor's bundled fallback works completely offline.
const offlineSrc = path.join(ROOT, "offline.html");
if (!fs.existsSync(offlineSrc)) {
  throw new Error("Missing root offline.html");
}

let offlineHtml = fs.readFileSync(offlineSrc, "utf8");
offlineHtml = offlineHtml
  .replace(/href="\/assets\/dineflow-cloche-192\.png"/g, 'href="./assets/dineflow-cloche-192.png"')
  .replace(/src="\/assets\/dineflow-cloche-192\.png"/g, 'src="./assets/dineflow-cloche-192.png"')
  .replace(/window\.location\.href\s*=\s*"\/"/g, `window.location.href = "${APP_URL}"`);

fs.writeFileSync(path.join(WWW, "offline.html"), offlineHtml, "utf8");

// Capacitor requires an index.html inside webDir even when server.url is set.
// Keep it lightweight and immediately aligned with the live Cloud Run origin.
fs.writeFileSync(path.join(WWW, "index.html"), offlineHtml, "utf8");

// Bundle all 9 language packs into www/i18n/ for offline APK readiness.
const i18nSrc = path.join(ROOT, "i18n");
if (fs.existsSync(i18nSrc)) {
  const i18nDst = path.join(WWW, "i18n");
  fs.mkdirSync(i18nDst, { recursive: true });
  for (const f of fs.readdirSync(i18nSrc)) {
    if (f.endsWith(".json")) {
      fs.copyFileSync(path.join(i18nSrc, f), path.join(i18nDst, f));
    }
  }
}

console.log(`Prepared Capacitor www/ directory at ${WWW}`);
