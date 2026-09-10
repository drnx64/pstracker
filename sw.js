/*
  Service worker: cache-first app shell so the tracker works fully offline
  once it's been opened once (or installed).

  FUTURE UPDATE NOTE:
  - Every time you change any file in APP_SHELL, bump CACHE_NAME.
    Use dev versioning: "ps-tracker-v1.1.27-dev.3" format.
    Otherwise returning users will keep getting the old cached version and
    won't see your changes until they clear storage.
  - If you add new files (e.g. a new page or icon), add their paths to APP_SHELL.
*/

const CACHE_NAME = "ps-tracker-v2.0.0";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/styles.css",
  "./js/icons.js",
  "./js/storage.js",
  "./js/parser.js",
  "./js/render.js",
  "./js/app.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// Cache-first, falling back to network, falling back to nothing (fully offline app).
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((response) => {
          // Cache new same-origin GET requests as we discover them.
          if (response && response.status === 200 && event.request.url.startsWith(self.location.origin)) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => cached);
    })
  );
});
