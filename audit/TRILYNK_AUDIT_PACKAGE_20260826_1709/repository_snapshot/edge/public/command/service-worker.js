const BUILD = "gate-17-5-operator-dedupe-1";
const CACHE_PREFIX = "trilynk-command-";
const CACHE = `${CACHE_PREFIX}${BUILD}`;
const CORE_SHELL = [
  "/command",
  "/command/index.html",
  "/command/styles.css",
  "/command/field-shell.css",
  "/command/gate-15-4.css",
  "/command/app.js",
  "/command/responsive-shell.js",
  "/command/context-actions.js",
  "/command/pwa-lifecycle.js",
  "/command/build.json",
  "/command/gps-domain.js",
  "/command/map-catalog.js",
  "/command/map-workspace.js",
  "/command/manifest.webmanifest",
  "/command/icons/trilynk-192.png",
  "/command/icons/trilynk-512.png",
  "/command/offline-map.js",
  "/command/cartography-domain.js",
  "/command/compass-math.js",
  "/command/compass-domain.js",
  "/command/pnt-domain.js",
  "/command/plan-editing.js",
  "/vendor/maplibre/maplibre-gl.css",
  "/vendor/maplibre/maplibre-gl.mjs",
  "/vendor/pmtiles/pmtiles.js"
];
const OPTIONAL_SHELL = [
  "/maps/assets/fonts/Noto%20Sans%20Regular/0-255.pbf",
  "/maps/assets/fonts/Noto%20Sans%20Regular/256-511.pbf",
  "/maps/assets/fonts/Noto%20Sans%20Medium/0-255.pbf",
  "/maps/assets/fonts/Noto%20Sans%20Medium/256-511.pbf",
  "/maps/assets/sprites/trilynk-dark.json",
  "/maps/assets/sprites/trilynk-dark.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE_SHELL);
    await Promise.allSettled(OPTIONAL_SHELL.map((asset) => cache.add(asset)));
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "TRILYNK_ACTIVATE_UPDATE") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.method !== "GET" || request.headers.has("range") || url.pathname.startsWith("/v1/") || url.pathname.endsWith(".pmtiles")) return;
  if (request.mode === "navigate") {
    event.respondWith(caches.match("/command").then((cached) => cached || fetch(request)));
    return;
  }
  if (!url.pathname.startsWith("/command/") && !url.pathname.startsWith("/vendor/") && !url.pathname.startsWith("/maps/assets/")) return;
  event.respondWith(caches.match(url.pathname).then((cached) => cached || fetch(request)));
});
