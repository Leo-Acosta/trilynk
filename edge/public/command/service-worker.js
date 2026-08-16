const CACHE = "trilynk-gate-02-responsive-shell-v4";
const SHELL = [
  "/command",
  "/command/index.html",
  "/command/styles.css",
  "/command/field-shell.css",
  "/command/app.js",
  "/command/responsive-shell.js",
  "/command/gps-domain.js",
  "/command/map-catalog.js",
  "/command/manifest.webmanifest",
  "/command/icons/trilynk-192.png",
  "/command/icons/trilynk-512.png",
  "/command/offline-map.js",
  "/command/compass-math.js",
  "/command/plan-editing.js",
  "/vendor/maplibre/maplibre-gl.css"
];

self.addEventListener("install", (event) => event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (event) => event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || request.headers.has("range") || url.pathname.startsWith("/v1/") || url.pathname.endsWith(".pmtiles")) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then((response) => { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put("/command", copy)); return response; }).catch(() => caches.match("/command")));
    return;
  }
  if (!url.pathname.startsWith("/command/") && !url.pathname.startsWith("/vendor/")) return;
  event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => { if (response.ok && response.status === 200) { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put(request, copy)); } return response; })));
});
