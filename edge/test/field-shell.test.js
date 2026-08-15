import assert from "node:assert/strict";
import fs from "node:fs/promises";
import test from "node:test";
import { selectLayoutProfile, resolveShellMode, SHELL_PROFILES } from "../public/command/responsive-shell.js";
import { CAMERA_MODE, distanceToBoundsKm, GPS_STATUS, gpsStatusAfterEvent, isFreshGpsSample, pointInBounds } from "../public/command/gps-domain.js";
import { smallestVerifiedMapForPoint, validateMapCatalog, verifiedFallback } from "../public/command/map-catalog.js";

test("selects real phone, tablet and command layouts without CSS scaling", () => {
  assert.equal(selectLayoutProfile({ width: 800, height: 360, touch: true }), SHELL_PROFILES.PHONE_LANDSCAPE);
  assert.equal(selectLayoutProfile({ width: 360, height: 800, touch: true }), SHELL_PROFILES.PHONE_PORTRAIT);
  assert.equal(selectLayoutProfile({ width: 915, height: 600, touch: true }), SHELL_PROFILES.TABLET);
  assert.equal(selectLayoutProfile({ width: 1280, height: 800, touch: false }), SHELL_PROFILES.COMMAND);
  assert.equal(resolveShellMode({ profile: SHELL_PROFILES.PHONE_LANDSCAPE }), "CAMPO");
  assert.equal(resolveShellMode({ profile: SHELL_PROFILES.COMMAND }), "COMANDO");
  assert.equal(resolveShellMode({ profile: SHELL_PROFILES.PHONE_LANDSCAPE, manualMode: "COMANDO" }), "COMANDO");
});

test("models honest GPS transitions, stale samples and camera modes", () => {
  assert.equal(gpsStatusAfterEvent(GPS_STATUS.OFF, "ACTIVATE"), GPS_STATUS.REQUESTING_PERMISSION);
  assert.equal(gpsStatusAfterEvent(GPS_STATUS.REQUESTING_PERMISSION, "PERMISSION_GRANTED"), GPS_STATUS.ACQUIRING);
  assert.equal(gpsStatusAfterEvent(GPS_STATUS.ACQUIRING, "POSITION"), GPS_STATUS.TRACKING);
  assert.equal(gpsStatusAfterEvent(GPS_STATUS.TRACKING, "SAMPLE_STALE"), GPS_STATUS.STALE);
  assert.equal(gpsStatusAfterEvent(GPS_STATUS.REQUESTING_PERMISSION, "PERMISSION_DENIED"), GPS_STATUS.DENIED);
  assert.equal(gpsStatusAfterEvent(GPS_STATUS.REQUESTING_PERMISSION, "NOT_SUPPORTED"), GPS_STATUS.UNAVAILABLE);
  assert.equal(gpsStatusAfterEvent(GPS_STATUS.REQUESTING_PERMISSION, "INSECURE"), GPS_STATUS.INSECURE_CONTEXT);
  assert.equal(isFreshGpsSample({ source: "browser-gps", timestamp: new Date(10_000).toISOString() }, { now: 20_000, staleAfterMs: 15_000 }), true);
  assert.equal(isFreshGpsSample({ source: "browser-gps", timestamp: new Date(1_000).toISOString() }, { now: 20_000, staleAfterMs: 15_000 }), false);
  assert.deepEqual(Object.values(CAMERA_MODE), ["LIBRE", "CENTRAR", "SEGUIR", "RUMBO_ARRIBA"]);
});

test("separates valid GPS from offline map coverage", () => {
  const bounds = { west: -58.490738, south: -34.693531, east: -58.272462, north: -34.513869 };
  assert.equal(pointInBounds({ lat: -34.6037, lon: -58.3816 }, bounds), true);
  assert.equal(pointInBounds({ lat: -34.72164, lon: -58.41701 }, bounds), false);
  assert.ok(distanceToBoundsKm({ lat: -34.72164, lon: -58.41701 }, bounds) > 3);
});

test("validates catalog and selects the smallest verified covering package", async () => {
  const catalog = JSON.parse(await fs.readFile(new URL("../data/maps/catalog.json", import.meta.url), "utf8"));
  assert.deepEqual(validateMapCatalog(catalog), { ok: true, errors: [] });
  assert.equal(smallestVerifiedMapForPoint(catalog, { lat: -34.6037, lon: -58.3816 })?.id, "buenos-aires-10km-v1");
  assert.equal(smallestVerifiedMapForPoint(catalog, { lat: -34.72164, lon: -58.41701 })?.id, "buenos-aires-50km-v1");
  assert.equal(smallestVerifiedMapForPoint(catalog, { lat: -35.2, lon: -58.41701 }), null);
  assert.equal(verifiedFallback(catalog, "missing")?.id, "buenos-aires-10km-v1");
});

test("selects the smallest covering map and ignores an unverified package", () => {
  const catalog = {
    version: 1,
    packages: [
      { id: "large", file: "large.pmtiles", format: "pmtiles", bounds: [-59, -35, -58, -34], sha256: "1".repeat(64), status: "verified" },
      { id: "small", file: "small.pmtiles", format: "pmtiles", bounds: [-58.5, -34.7, -58.2, -34.5], sha256: "2".repeat(64), status: "verified", fallback: true },
      { id: "unsafe", file: "unsafe.pmtiles", format: "pmtiles", bounds: [-58.4, -34.65, -58.3, -34.55], sha256: "3".repeat(64), status: "unverified" }
    ]
  };
  assert.equal(smallestVerifiedMapForPoint(catalog, { lat: -34.6037, lon: -58.3816 })?.id, "small");
  assert.equal(verifiedFallback(catalog, "unsafe")?.id, "small");
});

test("PWA manifest is standalone and service worker bypasses PMTiles range requests", async () => {
  const manifest = JSON.parse(await fs.readFile(new URL("../public/command/manifest.webmanifest", import.meta.url), "utf8"));
  const worker = await fs.readFile(new URL("../public/command/service-worker.js", import.meta.url), "utf8");
  const css = await fs.readFile(new URL("../public/command/styles.css", import.meta.url), "utf8");
  const fieldCss = await fs.readFile(new URL("../public/command/field-shell.css", import.meta.url), "utf8");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.orientation, "any");
  assert.match(worker, /request\.headers\.has\("range"\)/);
  assert.match(worker, /\.pmtiles/);
  assert.doesNotMatch(css, /transform:\s*scale\(/);
  assert.doesNotMatch(fieldCss, /transform:\s*scale\(/);
  assert.match(fieldCss, /min-height:\s*44px/);
  assert.match(fieldCss, /overflow-x:\s*hidden/);
  assert.match(fieldCss, /100dvh/);
  assert.match(fieldCss, /safe-area-inset/);
});

test("rotation resizes the existing map and GPS lifecycle cleans up its watcher", async () => {
  const shell = await fs.readFile(new URL("../public/command/responsive-shell.js", import.meta.url), "utf8");
  const mapRuntime = await fs.readFile(new URL("../public/command/offline-map.js", import.meta.url), "utf8");
  const app = await fs.readFile(new URL("../public/command/app.js", import.meta.url), "utf8");
  assert.match(shell, /orientationchange/);
  assert.match(shell, /ResizeObserver/);
  assert.match(shell, /setTimeout\(onMapResize, 120\)/);
  assert.match(mapRuntime, /map\?\.resize\(\)/);
  assert.match(mapRuntime, /map\.getCenter\(\)/);
  assert.match(mapRuntime, /map\.getZoom\(\)/);
  assert.match(app, /navigator\.geolocation\.watchPosition/);
  assert.match(app, /navigator\.geolocation\.clearWatch/);
  assert.match(app, /Seguimiento suspendido por exploracion manual/);
  assert.match(app, /Rumbo GPS no disponible/);
});
