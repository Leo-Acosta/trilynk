import assert from "node:assert/strict";
import fs from "node:fs/promises";
import test from "node:test";
import {
  contextTargetForView,
  nextPanelState,
  resolveShellMode,
  selectLayoutProfile,
  SHELL_PANELS,
  SHELL_PROFILES,
  viewportState
} from "../public/command/responsive-shell.js";
import {
  buildGpsObservation,
  CAMERA_MODE,
  distanceToBoundsKm,
  evaluateCoverage,
  evaluateGpsHealth,
  GPS_STATUS,
  gpsStatusAfterEvent,
  isFreshGpsSample,
  pointInBounds
} from "../public/command/gps-domain.js";
import { smallestVerifiedMapForPoint, validateMapCatalog, verifiedFallback } from "../public/command/map-catalog.js";

test("selects real phone, tablet and command layouts without CSS scaling", () => {
  assert.equal(selectLayoutProfile({ width: 800, height: 360, touch: true }), SHELL_PROFILES.PHONE_LANDSCAPE);
  assert.equal(selectLayoutProfile({ width: 915, height: 412, touch: true }), SHELL_PROFILES.PHONE_LANDSCAPE);
  assert.equal(selectLayoutProfile({ width: 412, height: 915, touch: true }), SHELL_PROFILES.PHONE_PORTRAIT);
  assert.equal(selectLayoutProfile({ width: 360, height: 800, touch: true }), SHELL_PROFILES.PHONE_PORTRAIT);
  assert.equal(selectLayoutProfile({ width: 1024, height: 768, touch: true }), SHELL_PROFILES.TABLET);
  assert.equal(selectLayoutProfile({ width: 1280, height: 800, touch: false }), SHELL_PROFILES.COMMAND);
  assert.equal(selectLayoutProfile({ width: 0, height: 800, touch: true }), SHELL_PROFILES.COMMAND);
  assert.equal(resolveShellMode({ profile: SHELL_PROFILES.PHONE_LANDSCAPE }), "CAMPO");
  assert.equal(resolveShellMode({ profile: SHELL_PROFILES.COMMAND }), "COMANDO");
  assert.equal(resolveShellMode({ profile: SHELL_PROFILES.PHONE_LANDSCAPE, manualMode: "COMANDO" }), "CAMPO");
  assert.equal(resolveShellMode({ profile: SHELL_PROFILES.PHONE_PORTRAIT, manualMode: "COMANDO" }), "CAMPO");
  assert.equal(resolveShellMode({ profile: SHELL_PROFILES.TABLET }), "CAMPO");
});

test("labels Video and Air demo sources without inherited live telemetry", async () => {
  const html = await fs.readFile(new URL("../public/command/index.html", import.meta.url), "utf8");
  assert.match(html, /DEMO \/ NO ES TELEMETRIA/);
  assert.match(html, /DEMO \/ OCULTO DEL MAPA OPERATIVO/);
  assert.doesNotMatch(html, /4\.8 Mbps DEMO/);
  assert.doesNotMatch(html, /62 ms DEMO/);
  assert.doesNotMatch(html, /OPERADOR ALFA/);
  assert.doesNotMatch(html, /CAMARA FIJA 01/);
  assert.doesNotMatch(html, /class="air-route"/);
});

test("keeps navigation, context and plan editing mutually exclusive", () => {
  assert.equal(contextTargetForView("overview"), "field-context-overview");
  assert.equal(contextTargetForView("plan"), "field-context-plan");
  assert.equal(contextTargetForView("operations"), "");
  assert.equal(nextPanelState(SHELL_PANELS.NONE, "TOGGLE_NAVIGATION"), SHELL_PANELS.NAVIGATION);
  assert.equal(nextPanelState(SHELL_PANELS.NAVIGATION, "TOGGLE_CONTEXT", true), SHELL_PANELS.CONTEXT);
  assert.equal(nextPanelState(SHELL_PANELS.CONTEXT, "TOGGLE_EDITOR", true, true), SHELL_PANELS.EDITOR);
  assert.equal(nextPanelState(SHELL_PANELS.EDITOR, "TOGGLE_EDITOR", true, true), SHELL_PANELS.NONE);
  assert.equal(nextPanelState(SHELL_PANELS.NONE, "TOGGLE_EDITOR", true, false), SHELL_PANELS.NONE);
});

test("uses the visual viewport and detects the on-screen keyboard", () => {
  assert.deepEqual(viewportState({ layoutHeight: 915, visualHeight: 915, offsetTop: 0 }), {
    usableHeight: 915,
    offsetTop: 0,
    keyboardOpen: false
  });
  assert.deepEqual(viewportState({ layoutHeight: 915, visualHeight: 430, offsetTop: 12 }), {
    usableHeight: 430,
    offsetTop: 12,
    keyboardOpen: true
  });
  assert.deepEqual(viewportState({ layoutHeight: 844, visualHeight: 1688, offsetTop: 1800 }), {
    usableHeight: 844,
    offsetTop: 843,
    keyboardOpen: false
  });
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
  const bounds = { west: <REDACTED_COORDINATE>, south: <REDACTED_COORDINATE>, east: <REDACTED_COORDINATE>, north: <REDACTED_COORDINATE> };
  assert.equal(pointInBounds({ lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> }, bounds), true);
  assert.equal(pointInBounds({ lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> }, bounds), false);
  assert.ok(distanceToBoundsKm({ lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> }, bounds) > 3);
});

test("classifies real-time GPS quality, stale samples and signal loss", () => {
  const timestamp = new Date(100_000).toISOString();
  assert.deepEqual(evaluateGpsHealth({ source: "browser-gps", timestamp, accuracy: 12 }, { now: 105_000 }), {
    status: GPS_STATUS.TRACKING,
    ageMs: 5_000,
    quality: "ALTA",
    confidence: "ALTA"
  });
  assert.equal(evaluateGpsHealth({ source: "browser-gps", timestamp, accuracy: 120 }, { now: 105_000 }).status, GPS_STATUS.DEGRADED);
  assert.equal(evaluateGpsHealth({ source: "browser-gps", timestamp, accuracy: 12 }, { now: 120_000 }).status, GPS_STATUS.STALE);
  assert.equal(evaluateGpsHealth({ source: "browser-gps", timestamp, accuracy: 12 }, { now: 150_001 }).status, GPS_STATUS.LOST);
});

test("derives movement, speed and heading from consecutive GPS readings", () => {
  const first = buildGpsObservation({
    coords: { latitude: <REDACTED_COORDINATE>, longitude: <REDACTED_COORDINATE>, accuracy: 8, speed: null, heading: null },
    timestamp: 100_000
  });
  const second = buildGpsObservation({
    coords: { latitude: <REDACTED_COORDINATE>, longitude: <REDACTED_COORDINATE>, accuracy: 8, speed: null, heading: null },
    timestamp: 110_000
  }, first);
  assert.equal(second.operationalStatus, GPS_STATUS.TRACKING);
  assert.equal(second.moved, true);
  assert.ok(second.distanceMeters > 50);
  assert.ok(second.speed > 5);
  assert.ok(second.heading > 80 && second.heading < 100);
});

test("marks implausible GPS jumps degraded instead of presenting them as trusted movement", () => {
  const first = buildGpsObservation({ coords: { latitude: <REDACTED_COORDINATE>, longitude: <REDACTED_COORDINATE>, accuracy: 6 }, timestamp: 100_000 });
  const jump = buildGpsObservation({ coords: { latitude: <REDACTED_COORDINATE>, longitude: <REDACTED_COORDINATE>, accuracy: 6 }, timestamp: 101_000 }, first);
  assert.equal(jump.suspect, true);
  assert.equal(jump.operationalStatus, GPS_STATUS.DEGRADED);
  assert.equal(jump.confidence, "BAJA");
});

test("reports entry and exit from active offline coverage", () => {
  const bounds = { west: <REDACTED_COORDINATE>, south: <REDACTED_COORDINATE>, east: <REDACTED_COORDINATE>, north: <REDACTED_COORDINATE> };
  assert.deepEqual(evaluateCoverage({ lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> }, bounds), { status: "DENTRO", inside: true, distanceKm: 0 });
  const outside = evaluateCoverage({ lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> }, bounds);
  assert.equal(outside.status, "FUERA");
  assert.equal(outside.inside, false);
  assert.ok(outside.distanceKm > 3);
});

test("validates catalog and selects the smallest verified covering package", async () => {
  const catalog = JSON.parse(await fs.readFile(new URL("../data/maps/catalog.json", import.meta.url), "utf8"));
  assert.deepEqual(validateMapCatalog(catalog), { ok: true, errors: [] });
  assert.equal(smallestVerifiedMapForPoint(catalog, { lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> })?.id, "buenos-aires-10km-v1");
  assert.equal(smallestVerifiedMapForPoint(catalog, { lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> })?.id, "buenos-aires-50km-v1");
  assert.equal(smallestVerifiedMapForPoint(catalog, { lat: -35.2, lon: <REDACTED_COORDINATE> }), null);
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
  assert.equal(smallestVerifiedMapForPoint(catalog, { lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> })?.id, "small");
  assert.equal(verifiedFallback(catalog, "unsafe")?.id, "small");
});

test("PWA manifest is standalone and service worker bypasses PMTiles range requests", async () => {
  const manifest = JSON.parse(await fs.readFile(new URL("../public/command/manifest.webmanifest", import.meta.url), "utf8"));
  const worker = await fs.readFile(new URL("../public/command/service-worker.js", import.meta.url), "utf8");
  const css = await fs.readFile(new URL("../public/command/styles.css", import.meta.url), "utf8");
  const fieldCss = await fs.readFile(new URL("../public/command/field-shell.css", import.meta.url), "utf8");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.orientation, "any");
  assert.deepEqual(manifest.display_override, ["standalone", "fullscreen", "minimal-ui"]);
  assert.match(worker, /request\.headers\.has\("range"\)/);
  assert.match(worker, /\.pmtiles/);
  assert.match(worker, /TRILYNK_ACTIVATE_UPDATE/);
  assert.match(worker, /url\.origin !== self\.location\.origin/);
  assert.match(worker, /caches\.match\(url\.pathname\)/);
  assert.match(worker, /Promise\.allSettled\(OPTIONAL_SHELL/);
  const installHandler = worker.slice(
    worker.indexOf('addEventListener("install"'),
    worker.indexOf('addEventListener("activate"'),
  );
  assert.doesNotMatch(installHandler, /skipWaiting\(\)/);
  assert.doesNotMatch(css, /transform:\s*scale\(/);
  assert.doesNotMatch(fieldCss, /transform:\s*scale\(/);
  assert.match(fieldCss, /min-height:\s*44px/);
  assert.match(fieldCss, /overflow-x:\s*hidden/);
  assert.match(fieldCss, /100dvh/);
  assert.match(fieldCss, /safe-area-inset/);
  assert.match(fieldCss, /plan-tools-open/);
  assert.match(fieldCss, /--trilynk-viewport-height/);
  assert.match(fieldCss, /mobile-bottom-nav/);
  assert.match(fieldCss, /grid-template-columns:\s*repeat\(5/);
});

test("mobile shell exposes prioritized navigation and plan has no inherited fake waypoints", async () => {
  const html = await fs.readFile(new URL("../public/command/index.html", import.meta.url), "utf8");
  const app = await fs.readFile(new URL("../public/command/app.js", import.meta.url), "utf8");
  assert.match(html, /class="mobile-bottom-nav"/);
  assert.match(html, /data-view="overview"/);
  assert.match(html, /data-view="operations"/);
  assert.match(html, /data-view="plan"/);
  assert.match(html, /id="mobile-more"/);
  assert.doesNotMatch(html, /Marcador DEMO/);
  assert.doesNotMatch(html, /Mirador alto/);
  assert.doesNotMatch(html, /PLAN: RUTA NORTE/);
  assert.doesNotMatch(html, /Relays verificados/);
  assert.match(app, /Sin puntos persistidos/);
});

test("GATE 15.2 keeps static DOM identities unique and removes legacy route defaults", async () => {
  const html = await fs.readFile(new URL("../public/command/index.html", import.meta.url), "utf8");
  const store = await fs.readFile(new URL("../src/mission-plan-store.js", import.meta.url), "utf8");
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);

  assert.deepEqual([...new Set(duplicates)], []);
  assert.match(html, /PLAN: SIN PLAN/);
  assert.match(store, /waypoints:\s*\[\]/);
  assert.match(store, /coverageZones:\s*\[\]/);
  assert.match(store, /isLegacyDemoPlan/);
});

test("field shell never lays out inactive views beside the selected mobile workspace", async () => {
  const css = await fs.readFile(new URL("../public/command/field-shell.css", import.meta.url), "utf8");
  assert.match(css, /\.view:not\(\.is-visible\)\s*\{\s*display:\s*none\s*!important/);
  assert.match(css, /#view-operations\.view\.is-visible/);
  assert.doesNotMatch(css, /#view-operations\.view\s*\{\s*display:\s*grid/);
});

test("audio UI blocks microphone honestly when the browser context is not secure", async () => {
  const app = await fs.readFile(new URL("../public/command/app.js", import.meta.url), "utf8");
  assert.match(app, /window\.isSecureContext/);
  assert.match(app, /MICROFONO BLOQUEADO: requiere HTTPS/);
  assert.match(app, /audio-call-start/);
});

test("HTML, client build and service-worker cache advance together", async () => {
  const build = JSON.parse(await fs.readFile(new URL("../public/command/build.json", import.meta.url), "utf8"));
  const html = await fs.readFile(new URL("../public/command/index.html", import.meta.url), "utf8");
  const app = await fs.readFile(new URL("../public/command/app.js", import.meta.url), "utf8");
  const worker = await fs.readFile(new URL("../public/command/service-worker.js", import.meta.url), "utf8");
  assert.match(html, new RegExp(`app\\.js\\?v=${build.build}`));
  assert.match(app, new RegExp(`CLIENT_BUILD = "${build.build}"`));
  assert.match(worker, new RegExp(build.build));
  assert.match(html, /id="pwa-status-panel"/);
  assert.match(app, /createPwaLifecycleController/);
  assert.match(worker, /pwa-lifecycle\.js/);
});

test("GATE 13.1 keeps Android rotation unlocked and restores only safe shell context", async () => {
  const manifest = await fs.readFile(new URL("../../android/app/src/main/AndroidManifest.xml", import.meta.url), "utf8");
  const activity = await fs.readFile(new URL("../../android/app/src/main/java/com/trilynk/mobile/MainActivity.kt", import.meta.url), "utf8");
  const properties = await fs.readFile(new URL("../../android/gradle.properties", import.meta.url), "utf8");
  assert.match(manifest, /android:screenOrientation="unspecified"/);
  assert.doesNotMatch(manifest, /android:screenOrientation="(?:portrait|landscape|locked|nosensor)"/);
  assert.match(activity, /BoxWithConstraints/);
  assert.match(activity, /FieldLayoutPolicy/);
  assert.match(activity, /FieldLayoutPolicy\.resolve\(maxWidth\.value\.toInt\(\), maxHeight\.value\.toInt\(\)\)/);
  assert.match(activity, /rememberSaveable\(stateSaver = AppStateSaver\)/);
  assert.doesNotMatch(properties, /android\.defaults\.buildfeatures\.buildconfig/);
});

test("messaging shell exposes direct, group and room workflows with delivery state", async () => {
  const html = await fs.readFile(new URL("../public/command/index.html", import.meta.url), "utf8");
  const app = await fs.readFile(new URL("../public/command/app.js", import.meta.url), "utf8");
  assert.match(html, /id="conversation-list"/);
  assert.match(html, /data-conversation-type="DIRECT"/);
  assert.match(html, /data-conversation-type="GROUP"/);
  assert.match(html, /data-conversation-type="ROOM"/);
  assert.match(html, /id="message-delivery-strip"/);
  assert.match(app, /chatConversations/);
  assert.match(app, /recordMessageReceipt/);
  assert.match(html, /id="attachment-form"/);
  assert.match(html, /data-chat-kind="FILE"/);
  assert.match(html, /SHA-256 · REANUDABLE · SIN LoRa/);
  assert.match(app, /uploadSecureAttachment/);
  assert.match(app, /LOCAL_FILE_QUEUED/);
  assert.match(html, /data-message-pane-target="timeline"/);
  assert.match(html, /id="message-search-input"/);
  assert.match(html, /class="composer-dock"/);
  assert.match(html, /id="touch-keyboard"/);
  assert.match(app, /messageDeliveryPresentation/);
  assert.match(app, /saveCurrentMessageDraft/);
  assert.match(app, /CONFIRMADO EXTERNO/);
  assert.match(html, /ENTIDADES OPERATIVAS/);
  assert.doesNotMatch(html, /EQUIPO ALFA · PLAN/);
});

test("GATE 10 exposes honest voice notes and a lease-based signaling-only PTT floor", async () => {
  const html = await fs.readFile(new URL("../public/command/index.html", import.meta.url), "utf8");
  const app = await fs.readFile(new URL("../public/command/app.js", import.meta.url), "utf8");
  assert.match(html, /id="voice-note-recorder"/);
  assert.match(html, /id="voice-note-toggle"/);
  assert.match(html, /data-chat-kind="VOICE_NOTE"/);
  assert.match(html, /Solo señalizacion: PTT no transporta audio/i);
  assert.match(app, /navigator\.mediaDevices\.getUserMedia/);
  assert.match(app, /MediaRecorder/);
  assert.match(app, /released_before_grant/);
  assert.match(app, /VOICE_NOTE/);
  assert.match(app, /signaling-only/i);
  assert.match(app, /microphone_permission_timeout/);
});

test("GATE 11 exposes real WebRTC audio separately from signaling-only PTT", async () => {
  const html = await fs.readFile(new URL("../public/command/index.html", import.meta.url), "utf8");
  const app = await fs.readFile(new URL("../public/command/app.js", import.meta.url), "utf8");
  assert.match(html, /id="audio-call-start"/);
  assert.match(html, /id="audio-call-answer"/);
  assert.match(html, /id="audio-call-remote"/);
  assert.match(html, /Audio WebRTC real\. Señalización PTT separada/);
  assert.match(app, /new RTCPeerConnection\(\{ iceServers: \[\]/);
  assert.match(app, /DTLS-SRTP VALIDADO/);
  assert.match(app, /reconnectAttempts >= 3/);
});

test("communications console renders capability routes and PNT constraints without invented metrics", async () => {
  const html = await fs.readFile(new URL("../public/command/index.html", import.meta.url), "utf8");
  const app = await fs.readFile(new URL("../public/command/app.js", import.meta.url), "utf8");
  assert.match(html, /id="links-capability-matrix"/);
  assert.match(html, /id="links-pnt-state"/);
  assert.match(html, /id="links-pnt-uncertainty"/);
  assert.match(app, /communications-capability-router-v1|communicationsEvaluate/);
  assert.match(app, /SIN TELEMETRIA/);
  assert.doesNotMatch(app, /42 ms DEMO/);
  assert.doesNotMatch(app, /8\.4 Mbps DEMO/);
});

test("rotation resizes the existing map and GPS lifecycle cleans up its watcher", async () => {
  const shell = await fs.readFile(new URL("../public/command/responsive-shell.js", import.meta.url), "utf8");
  const mapRuntime = await fs.readFile(new URL("../public/command/offline-map.js", import.meta.url), "utf8");
  const app = await fs.readFile(new URL("../public/command/app.js", import.meta.url), "utf8");
  assert.match(shell, /orientationchange/);
  assert.match(shell, /ResizeObserver/);
  assert.match(shell, /visualViewport/);
  assert.match(shell, /requestAnimationFrame/);
  assert.match(shell, /resizeDelayMs/);
  assert.match(shell, /planToolsButton/);
  assert.match(mapRuntime, /map\?\.resize\(\)/);
  assert.match(mapRuntime, /map\.getCenter\(\)/);
  assert.match(mapRuntime, /map\.getZoom\(\)/);
  assert.match(app, /navigator\.geolocation\.watchPosition/);
  assert.match(app, /navigator\.geolocation\.clearWatch/);
  assert.match(app, /queueLocationAudit\("gps_activation_requested"/);
  assert.doesNotMatch(app, /await auditLocation\("gps_activation_requested"/);
  assert.match(app, /gps-signal-state/);
  assert.match(app, /gps-coverage-state/);
  assert.match(app, /Seguimiento suspendido por exploracion manual/);
  assert.match(app, /Rumbo GPS no disponible/);
  assert.match(app, /reintentando con precision equilibrada/);
  assert.match(app, /gps_acquisition_timeout/);
  assert.match(app, /isFreshGpsSample\(locationState\.current\)/);
  assert.match(app, /clearGpsAcquisitionTimers/);
});

test("compass lifecycle separates pending sensor, physical readings and demo mode", async () => {
  const app = await fs.readFile(new URL("../public/command/app.js", import.meta.url), "utf8");
  const html = await fs.readFile(new URL("../public/command/index.html", import.meta.url), "utf8");
  const worker = await fs.readFile(new URL("../public/command/service-worker.js", import.meta.url), "utf8");
  assert.match(app, /mode: "SENSOR_PENDING"/);
  assert.match(app, /mode: "SENSOR_REAL"/);
  assert.match(app, /pauseCompassForVisibility/);
  assert.match(app, /resumeCompassAfterVisibility/);
  assert.match(app, /currentCompassScreenAngle/);
  assert.match(app, /requestCompassCalibration/);
  assert.match(html, /id="compass-calibrate"/);
  assert.match(html, /id="compass-quality"/);
  assert.match(html, /id="compass-age"/);
  assert.match(worker, /compass-domain\.js/);
});

test("PNT confidence exposes deterministic provenance, age and uncertainty", async () => {
  const app = await fs.readFile(new URL("../public/command/app.js", import.meta.url), "utf8");
  const html = await fs.readFile(new URL("../public/command/index.html", import.meta.url), "utf8");
  const worker = await fs.readFile(new URL("../public/command/service-worker.js", import.meta.url), "utf8");
  assert.match(app, /evaluatePntConfidence/);
  assert.match(app, /estimateClockObservation/);
  assert.match(app, /pnt_confidence_transition/);
  assert.match(html, /id="pnt-score"/);
  assert.match(html, /id="pnt-uncertainty"/);
  assert.match(html, /REAL_UNVERIFIED/);
  assert.match(worker, /pnt-domain\.js/);
});
