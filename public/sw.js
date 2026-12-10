// Hand-written offline Service Worker for Footballfans.
// No build plugin: this file is served as-is from /public/sw.js.
// Bump CACHE_NAME on every release so a new deploy never serves old JS.
const CACHE_NAME = "footballfans-v1";
const PRECACHE_URLS = ["/", "/overview", "/manifest.json", "/apple-touch-icon.png", "/favicon.ico"];

self.addEventListener("install", (event) => {
  // Precache the app shell; one missing file must not fail the install.
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url)))),
  );
});

self.addEventListener("activate", (event) => {
  // Drop caches from older releases.
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
    ),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Never intercept or cache anything but same-origin GET requests:
  // POSTs, /api/* calls and the live SSE feed must always reach the server
  // (the session is an HttpOnly cookie and must never be served stale).
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Navigations: network first, fall back to the cached app shell offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => caches.match("/overview").then((res) => res ?? caches.match("/"))),
    );
    return;
  }

  // Hashed static assets: cache first, refresh the cache in the background.
  const isStatic =
    url.pathname.startsWith("/_assets/") ||
    /\.(?:js|css|png|jpg|jpeg|webp|svg|ico|woff|woff2)$/.test(url.pathname);
  if (isStatic) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ??
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }

  // Everything else: network only (no caching).
  event.respondWith(fetch(request));
});
