/* ================================================================
   DineFlow — Progressive Web App Service Worker (v74)
   Network-first for HTML/CSS/JS, lean batched precache, safe fallbacks.
   ================================================================ */

const CACHE_NAME = "dineflow-pwa-v74";
const OFFLINE_URL = "/offline.html";

// Keep initial precache lean (core shell + app logos) so first load on slow mobile data stays fast.
// Food photos and language packs cache automatically as users browse or pick a language.
const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/style.css?v=73",
  "/rms-ui.css?v=48",
  "/rms-studio.css?v=67",
  "/rms-anim.css?v=62",
  "/rms-accounts.css?v=57",
  "/script.js?v=74",
  "/rms-app.js?v=71",
  "/rms-studio.js?v=68",
  "/rms-anim.js?v=62",
  "/rms-accounts.js?v=72",
  "/rms-studio-themes.js",
  "/rms-logos.js",
  "/rms-data.js",
  "/rms-i18n.js",
  "/maps-shim.js",
  "/firebase.js",
  "/offline.html",
  "/assets/dineflow-cloche-192.png",
  "/assets/dineflow-cloche-512.png",
  "/assets/dineflow-cloche-maskable-192.png",
  "/assets/dineflow-cloche-maskable-512.png",
  "/assets/dineflow-cloche-apple-touch.png",
  "/assets/dineflow-cloche-full.png"
];

// Never cache Firebase Auth, Firestore live sync, API proxies, dynamic manifest, vendor bundles, APK downloads, assetlinks, or external API calls
function shouldBypassCache(url) {
  const host = url.hostname;
  if (url.origin !== self.location.origin) return true;
  if (
    url.pathname === "/manifest.json" ||
    url.pathname.startsWith("/download/") ||
    url.pathname.startsWith("/.well-known/") ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/vendor/")
  ) return true;
  if (host.includes("googleapis.com") || host.includes("firebase")) return true;
  return false;
}

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      // Fetch in small batches of 3 so precaching never starves critical page resources on mobile
      for (let i = 0; i < PRECACHE_URLS.length; i += 3) {
        const batch = PRECACHE_URLS.slice(i, i + 3);
        await Promise.allSettled(
          batch.map(async assetUrl => {
            try {
              const response = await fetch(assetUrl, { cache: "no-cache" });
              if (response && response.ok) {
                await cache.put(assetUrl, response);
              }
            } catch (_) {
              // Skip individual optional precache misses
            }
          })
        );
      }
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
  const allowedViews = ["insights", "orders", "owner-auth", "rate", "discover", "favorites", "map"];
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

async function matchCachedOrFallback(request) {
  const exact = await caches.match(request);
  if (exact) return exact;
  const loose = await caches.match(request, { ignoreSearch: true });
  if (loose) return loose;
  return new Response("", {
    status: 504,
    statusText: "Gateway Timeout",
    headers: { "Content-Type": "text/plain; charset=utf-8" }
  });
}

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

  // Code files (JS/CSS/manifest): network-first so index.html and assets stay in sync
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
        .catch(() => matchCachedOrFallback(request))
    );
    return;
  }

  // Static images (/assets/*): stale-while-revalidate for fast repeat loads
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(cached => {
      const fetchPromise = fetch(request)
        .then(networkResponse => {
          if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, clone)).catch(() => {});
          }
          return networkResponse;
        })
        .catch(() => cached || new Response("", { status: 504 }));
      return cached || fetchPromise;
    })
  );
});

// Receive closed-app background Web Push notifications (VAPID) with owner vibration & style prefs
self.addEventListener("push", event => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (_) {
    payload = { title: "DineFlow Alert", body: event.data ? event.data.text() : "" };
  }
  const title = String(payload.title || "DineFlow Alert").slice(0, 90);
  const body = String(payload.body || "Open DineFlow to respond.").slice(0, 200);
  const vibrate = Array.isArray(payload.vibrate) && payload.vibrate.length ? payload.vibrate : undefined;
  const options = {
    body,
    icon: "/assets/dineflow-cloche-192.png",
    badge: "/assets/dineflow-cloche-192.png",
    tag: String(payload.tag || `dineflow-push-${Date.now()}`),
    renotify: true,
    requireInteraction: Boolean(payload.requireInteraction),
    silent: Boolean(payload.silent),
    vibrate,
    actions: [
      { action: "open", title: "Open" },
      { action: "dismiss", title: "Dismiss" }
    ],
    data: {
      view: String(payload.view || "orders"),
      type: String(payload.type || "order")
    }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

// Open the exact DineFlow view when tapping a mobile notification alert
self.addEventListener("notificationclick", event => {
  const notif = event.notification;
  const action = event.action || "";
  const targetView = (notif && notif.data && notif.data.view) ? String(notif.data.view) : "orders";
  if (notif) notif.close();
  if (action === "dismiss") return;

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(clientList => {
      for (const client of clientList) {
        if ("focus" in client) {
          client.postMessage({ type: "DINEFLOW_OPEN_VIEW", view: targetView });
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(`/?view=${encodeURIComponent(targetView)}`);
      }
    })
  );
});
