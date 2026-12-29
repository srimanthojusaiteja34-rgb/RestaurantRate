/* ================================================================
   DineFlow — Progressive Web App Service Worker (v28)
   Network-first for HTML/CSS/JS so updates never serve mismatched files.
   ================================================================ */

const CACHE_NAME = "dineflow-pwa-v28";
const OFFLINE_URL = "/offline.html";

const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/style.css",
  "/script.js",
  "/firebase.js",
  "/manifest.json?v=4",
  "/offline.html",
  "/assets/dineflow-cloche-192.png",
  "/assets/dineflow-cloche-512.png",
  "/assets/dineflow-cloche-maskable-192.png",
  "/assets/dineflow-cloche-maskable-512.png",
  "/assets/dineflow-cloche-apple-touch.png",
  "/assets/dineflow-cloche-full.png",
  "/assets/paneer-tikka.jpg",
  "/assets/butter-chicken.jpg",
  "/assets/chicken-biryani.jpg",
  "/assets/chocolate-brownie.jpg",
  "/assets/chicken-65.jpg",
  "/assets/fresh-juice.jpg",
  "/assets/veg-fried-rice.jpg",
  "/assets/gulab-jamun.jpg",
  "/assets/crispy-corn.jpg",
  "/assets/tandoori-chicken.jpg",
  "/assets/hara-bhara-kabab.jpg",
  "/assets/garlic-pepper-prawns.jpg"
];

// Never cache Firebase Auth, Firestore live sync, or external API calls
function shouldBypassCache(url) {
  const host = url.hostname;
  if (url.origin !== self.location.origin) return true;
  if (host.includes("googleapis.com") || host.includes("firebase")) return true;
  return false;
}

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      await Promise.allSettled(
        PRECACHE_URLS.map(async assetUrl => {
          try {
            const response = await fetch(assetUrl, { cache: "reload" });
            if (response && response.ok) {
              await cache.put(assetUrl, response);
            }
          } catch (_) {
            // Skip individual optional precache misses
          }
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(oldKey => caches.delete(oldKey))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", event => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const data = event.notification.data || {};
  const allowedViews = ["insights", "orders", "owner-auth", "rate"];
  const targetView = allowedViews.includes(data.view) ? data.view : "rate";
  const targetUrl = `/?notifView=${encodeURIComponent(targetView)}`;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(clientList => {
      for (const client of clientList) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          client.postMessage({ type: "OPEN_VIEW", view: targetView });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch (_) {
    return;
  }

  if ((url.protocol !== "http:" && url.protocol !== "https:") || shouldBypassCache(url)) {
    return;
  }

  // Navigation requests: network-first, fall back to cached app shell, then offline.html
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response && response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then(cache => {
              if (url.pathname === "/" || url.pathname === "/index.html") {
                cache.put("/index.html", clone);
              }
            }).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const cachedShell = (await cache.match("/index.html")) || (await cache.match("/"));
          if (cachedShell) return cachedShell;
          const offlineFallback = await cache.match(OFFLINE_URL);
          if (offlineFallback) return offlineFallback;
          return new Response("Offline — please check your internet connection.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" }
          });
        })
    );
    return;
  }

  // Code files (JS/CSS/manifest): network-first so index.html and script.js NEVER go out of sync
  const isCodeAsset =
    url.pathname.endsWith(".js") ||
    url.pathname.endsWith(".css") ||
    url.pathname.endsWith(".json") ||
    url.pathname.endsWith(".html");

  if (isCodeAsset) {
    event.respondWith(
      fetch(request)
        .then(networkResponse => {
          if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, clone)).catch(() => {});
          }
          return networkResponse;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Static images (/assets/*): stale-while-revalidate for fast repeat loads
  event.respondWith(
    caches.match(request).then(cached => {
      const fetchPromise = fetch(request)
        .then(networkResponse => {
          if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, clone)).catch(() => {});
          }
          return networkResponse;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
