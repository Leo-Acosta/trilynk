import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { LocalAuthService } from "../src/auth.js";
import { createApp } from "../src/http.js";
import { InMemoryMissionStore } from "../src/mission-store.js";
import { SecurityAuditLog } from "../src/security-audit.js";
import { SecurityControlState } from "../src/security-control.js";
import { JsonlStore } from "../src/store.js";

test("requires a local session before API access", async (t) => {
  const { baseUrl, close } = await startAuthServer(t);
  const response = await fetch(`${baseUrl}/v1/chat/messages`);

  assert.equal(response.status, 401);
  await close();
});

test("login opens a temporary session and requires CSRF for changes", async (t) => {
  const { baseUrl, close } = await startAuthServer(t);
  const login = await loginAs(baseUrl, "operator", "operator-pass");

  const listed = await fetch(`${baseUrl}/v1/chat/messages`, {
    headers: { cookie: login.cookie }
  });
  const blocked = await fetch(`${baseUrl}/v1/chat/messages`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: login.cookie
    },
    body: JSON.stringify({
      sender: "operator",
      text: "Sin CSRF",
      channel: "mission"
    })
  });
  const accepted = await fetch(`${baseUrl}/v1/chat/messages`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": login.csrfToken,
      cookie: login.cookie
    },
    body: JSON.stringify({
      sender: "operator",
      text: "Con CSRF",
      channel: "mission"
    })
  });

  assert.equal(listed.status, 200);
  assert.equal(blocked.status, 403);
  assert.equal(accepted.status, 202);
  await close();
});

test("operator role cannot run Air commands", async (t) => {
  const { baseUrl, close } = await startAuthServer(t);
  const login = await loginAs(baseUrl, "operator", "operator-pass");
  const response = await fetch(`${baseUrl}/v1/air/commands`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": login.csrfToken,
      cookie: login.cookie
    },
    body: JSON.stringify({
      type: "RETURN_TO_HOME_SIMULATED",
      mode: "SIMULATED"
    })
  });

  assert.equal(response.status, 403);
  await close();
});

test("sessions expire locally", async (t) => {
  const { baseUrl, close } = await startAuthServer(t, { sessionTtlMs: 5 });
  const login = await loginAs(baseUrl, "admin", "admin-pass");

  await new Promise((resolve) => setTimeout(resolve, 25));
  const response = await fetch(`${baseUrl}/v1/auth/session`, {
    headers: { cookie: login.cookie }
  });

  assert.equal(response.status, 401);
  await close();
});

test("locks an operator after repeated failed logins", async (t) => {
  const { baseUrl, close } = await startAuthServer(t);
  for (let index = 0; index < 5; index += 1) {
    await fetch(`${baseUrl}/v1/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "operator", passphrase: "<REDACTED_SECRET>" })
    });
  }
  const response = await fetch(`${baseUrl}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "operator", passphrase: "<REDACTED_SECRET>" })
  });
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(body.error, "operator_locked");
  await close();
});

test("admin can rotate local operator passphrase", async (t) => {
  const { baseUrl, close } = await startAuthServer(t);
  const admin = await loginAs(baseUrl, "admin", "admin-pass");
  const changed = await fetch(`${baseUrl}/v1/security/operators/operator/passphrase`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": admin.csrfToken,
      cookie: admin.cookie
    },
    body: JSON.stringify({ passphrase: "<REDACTED_SECRET>" })
  });
  const login = await loginAs(baseUrl, "operator", "operator-pass-rotated");

  assert.equal(changed.status, 200);
  assert.ok(login.csrfToken);
  await close();
});

test("locked down mission allows emergency and GPS only", async (t) => {
  const { baseUrl, close } = await startAuthServer(t);
  const admin = await loginAs(baseUrl, "admin", "admin-pass");
  await fetch(`${baseUrl}/v1/security/mission-mode`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": admin.csrfToken,
      cookie: admin.cookie
    },
    body: JSON.stringify({ mode: "LOCKED_DOWN", reason: "test lockdown" })
  });

  const blockedChat = await fetch(`${baseUrl}/v1/chat/messages`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": admin.csrfToken,
      cookie: admin.cookie
    },
    body: JSON.stringify({ sender: "admin", text: "blocked", channel: "mission" })
  });
  const gps = await fetch(`${baseUrl}/v1/mission/records`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": admin.csrfToken,
      cookie: admin.cookie
    },
    body: JSON.stringify({ label: "gps", type: "GPS", lat: -34.6, lon: -58.3 })
  });
  const sos = await fetch(`${baseUrl}/v1/lora/send`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": admin.csrfToken,
      cookie: admin.cookie
    },
    body: JSON.stringify({
      envelope: { priority: "P0_EMERGENCY", contentType: "text/plain", payload: "SOS" },
      message: { kind: "SOS", id: "sos-test", ts: new Date().toISOString(), lat: -34.6, lon: -58.3, text: "SOS" }
    })
  });

  assert.equal(blockedChat.status, 423);
  assert.equal(gps.status, 202);
  assert.equal(sos.status, 202);
  await close();
});

test("supervisor can export mission report", async (t) => {
  const { baseUrl, close } = await startAuthServer(t);
  const supervisor = await loginAs(baseUrl, "supervisor", "supervisor-pass");
  const response = await fetch(`${baseUrl}/v1/reports/mission`, {
    headers: { cookie: supervisor.cookie }
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.generatedBy, "supervisor");
  assert.ok(body.security.auditIntegrity.ok);
  await close();
});

test("supervisor can inspect filter and export security audit", async (t) => {
  const { baseUrl, close } = await startAuthServer(t);
  const supervisor = await loginAs(baseUrl, "supervisor", "supervisor-pass");
  await fetch(`${baseUrl}/v1/chat/messages`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: supervisor.cookie
    },
    body: JSON.stringify({ sender: "supervisor", text: "blocked csrf", channel: "mission" })
  });
  const audit = await fetch(`${baseUrl}/v1/security/audit?severity=CRITICAL`, {
    headers: { cookie: supervisor.cookie }
  });
  const exported = await fetch(`${baseUrl}/v1/security/audit/export`, {
    headers: { cookie: supervisor.cookie }
  });
  const auditBody = await audit.json();
  const exportBody = await exported.json();

  assert.equal(audit.status, 200);
  assert.equal(auditBody.integrity.ok, true);
  assert.ok(auditBody.summary.critical >= 1);
  assert.ok(auditBody.entries.every((entry) => entry.severity === "CRITICAL"));
  assert.equal(exported.status, 200);
  assert.equal(exported.headers.get("content-disposition").includes("attachment"), true);
  assert.equal(exportBody.product, "TRILYNK Security Audit Export");
  assert.equal(exportBody.integrity.ok, true);
  await close();
});

test("operator can inspect consolidated system health", async (t) => {
  const { baseUrl, close } = await startAuthServer(t);
  const operator = await loginAs(baseUrl, "operator", "operator-pass");
  const response = await fetch(`${baseUrl}/v1/system/health`, {
    headers: { cookie: operator.cookie }
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.api.status, "OK");
  assert.equal(body.storage.ok, true);
  assert.equal(body.audit.integrity.ok, true);
  assert.equal(body.firewall.mode, "LOCAL_ONLY");
  assert.equal(body.session.username, "operator");
  assert.ok(["READY", "DEGRADED", "LOCKED"].includes(body.readiness.status));
  assert.ok(body.readiness.checks.length >= 6);
  await close();
});

test("operator can inspect offline map status", async (t) => {
  const mapsDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-maps-"));
  await fs.writeFile(path.join(mapsDir, "sector-norte.pmtiles"), "placeholder", "utf8");
  await fs.writeFile(path.join(mapsDir, "maps-manifest.json"), JSON.stringify({
    name: "Sector norte",
    activeMap: "sector-norte.pmtiles",
    projection: "WGS84"
  }), "utf8");
  const { baseUrl, close } = await startAuthServer(t, {}, { mapsDir });
  const operator = await loginAs(baseUrl, "operator", "operator-pass");
  const response = await fetch(`${baseUrl}/v1/maps/status`, {
    headers: { cookie: operator.cookie }
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.offlineReady, true);
  assert.equal(body.mode, "OFFLINE_OPERATIONAL");
  assert.equal(body.activeMap.name, "sector-norte.pmtiles");
  assert.equal(body.manifestStatus, "LOADED");
  await close();
  await fs.rm(mapsDir, { recursive: true, force: true });
});

test("admin verifies, activates and rolls back catalog packages with CSRF and audit", async (t) => {
  const mapsDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-map-activate-"));
  const archive = Buffer.concat([Buffer.from("PMTiles", "ascii"), Buffer.from([3]), Buffer.alloc(24)]);
  const alternateArchive = Buffer.concat([Buffer.from("PMTiles", "ascii"), Buffer.from([3]), Buffer.alloc(32, 7)]);
  const sha256 = createHash("sha256").update(archive).digest("hex");
  const alternateSha256 = createHash("sha256").update(alternateArchive).digest("hex");
  await fs.writeFile(path.join(mapsDir, "fallback.pmtiles"), archive);
  await fs.writeFile(path.join(mapsDir, "alternate.pmtiles"), alternateArchive);
  await fs.writeFile(path.join(mapsDir, "catalog.json"), JSON.stringify({
    version: 1,
    activeId: "fallback",
    packages: [{
      id: "fallback",
      name: "Fallback verificado",
      file: "fallback.pmtiles",
      format: "pmtiles",
      bounds: [-59, -35, -58, -34],
      center: [-58.5, -34.5],
      minZoom: 0,
      maxZoom: 16,
      sizeBytes: archive.length,
      sha256,
      layers: ["base", "roads"],
      source: "test",
      license: "test",
      generatedAt: new Date(0).toISOString(),
      version: "1",
      status: "verified",
      fallback: true
    }, {
      id: "alternate",
      name: "Alternativo verificado",
      file: "alternate.pmtiles",
      format: "pmtiles",
      bounds: [-59, -35, -58, -34],
      center: [-58.5, -34.5],
      minZoom: 0,
      maxZoom: 16,
      sizeBytes: alternateArchive.length,
      sha256: alternateSha256,
      layers: ["base", "roads"],
      source: "test",
      license: "test",
      generatedAt: new Date(0).toISOString(),
      version: "2",
      status: "verified",
      fallback: false
    }]
  }));
  const securityAudit = new SecurityAuditLog();
  const { baseUrl, close } = await startAuthServer(t, {}, { mapsDir, securityAudit });
  t.after(close);
  const admin = await loginAs(baseUrl, "admin", "admin-pass");

  const rejectedWithoutCsrf = await fetch(`${baseUrl}/v1/maps/activate`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: admin.cookie },
    body: JSON.stringify({ packageId: "fallback" })
  });
  const verified = await fetch(`${baseUrl}/v1/maps/verify`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": admin.csrfToken,
      cookie: admin.cookie
    },
    body: JSON.stringify({ packageId: "alternate" })
  });
  const activated = await fetch(`${baseUrl}/v1/maps/activate`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": admin.csrfToken,
      cookie: admin.cookie
    },
    body: JSON.stringify({ packageId: "fallback" })
  });
  const activatedAlternate = await fetch(`${baseUrl}/v1/maps/activate`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": admin.csrfToken,
      cookie: admin.cookie
    },
    body: JSON.stringify({ packageId: "alternate" })
  });
  const rolledBack = await fetch(`${baseUrl}/v1/maps/rollback`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": admin.csrfToken,
      cookie: admin.cookie
    }
  });
  const status = await fetch(`${baseUrl}/v1/maps/status`, { headers: { cookie: admin.cookie } });
  const verifiedBody = await verified.json();
  const activatedBody = await activated.json();
  const activatedAlternateBody = await activatedAlternate.json();
  const rolledBackBody = await rolledBack.json();
  const statusBody = await status.json();

  assert.equal(rejectedWithoutCsrf.status, 403);
  assert.equal(verified.status, 200);
  assert.equal(verifiedBody.sha256, alternateSha256);
  assert.equal(activated.status, 200);
  assert.equal(activatedBody.package.id, "fallback");
  assert.equal(activatedAlternate.status, 200);
  assert.equal(activatedAlternateBody.package.id, "alternate");
  assert.equal(rolledBack.status, 200);
  assert.equal(rolledBackBody.package.id, "fallback");
  assert.equal(statusBody.selectedMapId, "fallback");
  assert.equal(statusBody.selectionStatus, "persisted");
  assert.equal(securityAudit.query({ event: "offline_map_package_verified", limit: 10 }).length, 1);
  assert.equal(securityAudit.query({ event: "offline_map_package_activated", limit: 10 }).length, 2);
  assert.equal(securityAudit.query({ event: "offline_map_package_rollback", limit: 10 }).length, 1);
  await fs.rm(mapsDir, { recursive: true, force: true });
});

test("serves pmtiles files with range and blocks unsafe map paths", async (t) => {
  const mapsDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-maps-"));
  await fs.writeFile(path.join(mapsDir, "sample.pmtiles"), Buffer.from("0123456789abcdef"));
  const { baseUrl, close } = await startAuthServer(t, {}, { mapsDir });
  const operator = await loginAs(baseUrl, "operator", "operator-pass");
  const ranged = await fetch(`${baseUrl}/v1/maps/files/sample.pmtiles`, {
    headers: {
      cookie: operator.cookie,
      range: "bytes=2-5"
    }
  });
  const blockedTraversal = await fetch(`${baseUrl}/v1/maps/files/${encodeURIComponent("../secret.pmtiles")}`, {
    headers: { cookie: operator.cookie }
  });
  const blockedType = await fetch(`${baseUrl}/v1/maps/files/sample.mbtiles`, {
    headers: { cookie: operator.cookie }
  });
  const invalidRange = await fetch(`${baseUrl}/v1/maps/files/sample.pmtiles`, {
    headers: { cookie: operator.cookie, range: "bytes=99-120" }
  });
  const malformedRange = await fetch(`${baseUrl}/v1/maps/files/sample.pmtiles`, {
    headers: { cookie: operator.cookie, range: "items=0-2" }
  });

  assert.equal(ranged.status, 206);
  assert.equal(ranged.headers.get("accept-ranges"), "bytes");
  assert.equal(ranged.headers.get("content-range"), "bytes 2-5/16");
  assert.equal(await ranged.text(), "2345");
  assert.equal(blockedTraversal.status, 400);
  assert.equal(blockedType.status, 415);
  assert.equal(invalidRange.status, 416);
  assert.equal(invalidRange.headers.get("content-range"), "bytes */16");
  assert.equal(malformedRange.status, 416);
  assert.equal(malformedRange.headers.get("content-range"), "bytes */16");
  await close();
  await fs.rm(mapsDir, { recursive: true, force: true });
});

test("exposes PMTiles technical diagnostics only to admin", async (t) => {
  const mapsDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-map-diagnostics-"));
  const header = Buffer.concat([Buffer.from("PMTiles", "ascii"), Buffer.from([3]), Buffer.alloc(24)]);
  await fs.writeFile(path.join(mapsDir, "sample.pmtiles"), header);
  await fs.writeFile(path.join(mapsDir, "maps-manifest.json"), JSON.stringify({
    activeMap: "sample.pmtiles",
    preparedMaps: []
  }));
  const { baseUrl, close } = await startAuthServer(t, {}, { mapsDir });
  const operator = await loginAs(baseUrl, "operator", "operator-pass");
  const admin = await loginAs(baseUrl, "admin", "admin-pass");
  const forbidden = await fetch(`${baseUrl}/v1/maps/diagnostics`, {
    headers: { cookie: operator.cookie }
  });
  const response = await fetch(`${baseUrl}/v1/maps/diagnostics`, {
    headers: { cookie: admin.cookie }
  });
  const body = await response.json();

  assert.equal(forbidden.status, 403);
  assert.equal(response.status, 200);
  assert.equal(body.access, "ADMIN_ONLY");
  assert.equal(body.archive.signature, "PMTiles");
  assert.equal(body.archive.version, 3);
  assert.equal(body.archive.headerValid, true);
  assert.equal(body.archive.rangeSupported, true);
  await close();
  await fs.rm(mapsDir, { recursive: true, force: true });
});

test("serves local map renderer vendor assets without CDN", async (t) => {
  const { baseUrl, close } = await startAuthServer(t);
  const css = await fetch(`${baseUrl}/vendor/maplibre/maplibre-gl.css`);
  const mapLibre = await fetch(`${baseUrl}/vendor/maplibre/maplibre-gl.mjs`);
  const mapLibreShared = await fetch(`${baseUrl}/vendor/maplibre/maplibre-gl-shared.mjs`);
  const mapLibreWorker = await fetch(`${baseUrl}/vendor/maplibre/maplibre-gl-worker.mjs`);
  const pmtiles = await fetch(`${baseUrl}/vendor/pmtiles/pmtiles.js`);

  assert.equal(css.status, 200);
  assert.match(css.headers.get("content-type"), /text\/css/);
  assert.equal(mapLibre.status, 200);
  assert.equal(mapLibreShared.status, 200);
  assert.equal(mapLibreWorker.status, 200);
  assert.equal(pmtiles.status, 200);
  assert.match(pmtiles.headers.get("content-type"), /text\/javascript/);
  await close();
});

test("operator can persist browser GPS records with audit", async (t) => {
  const missionStore = new InMemoryMissionStore();
  const securityAudit = new SecurityAuditLog();
  const { baseUrl, close } = await startAuthServer(t, {}, { missionStore, securityAudit });
  const operator = await loginAs(baseUrl, "operator", "operator-pass");
  const saved = await fetch(`${baseUrl}/v1/location/records`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": operator.csrfToken,
      cookie: operator.cookie
    },
    body: JSON.stringify({
      lat: <REDACTED_COORDINATE>,
      lon: <REDACTED_COORDINATE>,
      accuracy: 6.4,
      source: "browser-gps",
      timestamp: "2026-08-13T16:00:00.000Z"
    })
  });
  const status = await fetch(`${baseUrl}/v1/location/status`, {
    headers: { cookie: operator.cookie }
  });
  const savedBody = await saved.json();
  const statusBody = await status.json();

  assert.equal(saved.status, 202);
  assert.equal(savedBody.record.source, "browser-gps");
  assert.equal(status.status, 200);
  assert.equal(statusBody.status, "GPS_REAL_ACTIVE");
  assert.equal(securityAudit.query({ event: "gps_real_recorded", limit: 10 }).length, 1);
  await close();
});

test("operator GPS state transitions preserve provenance and quality in audit", async (t) => {
  const securityAudit = new SecurityAuditLog();
  const { baseUrl, close } = await startAuthServer(t, {}, { securityAudit });
  const operator = await loginAs(baseUrl, "operator", "operator-pass");
  const response = await fetch(`${baseUrl}/v1/location/audit`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": operator.csrfToken,
      cookie: operator.cookie
    },
    body: JSON.stringify({
      event: "gps_coverage_exited",
      mode: "TRACKING",
      previousMode: "DEGRADED",
      source: "browser-gps",
      permission: "GRANTED",
      observedAt: "2026-08-16T16:00:00.000Z",
      ageMs: 2300,
      lat: <REDACTED_COORDINATE>,
      lon: <REDACTED_COORDINATE>,
      accuracy: 11.5,
      quality: "ALTA",
      confidence: "ALTA",
      coverage: "FUERA",
      distanceKm: 3.12
    })
  });
  const entry = securityAudit.query({ event: "gps_coverage_exited", limit: 1 })[0];
  assert.equal(response.status, 202);
  assert.equal(entry.source, "browser-gps");
  assert.equal(entry.observedAt, "2026-08-16T16:00:00.000Z");
  assert.equal(entry.quality, "ALTA");
  assert.equal(entry.confidence, "ALTA");
  assert.equal(entry.coverage, "FUERA");
  assert.equal(entry.distanceKm, 3.12);
  await close();
});

test("supervisor prepares an offline map zone with CSRF and audit trail", async (t) => {
  const mapsDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-map-prepare-"));
  const securityAudit = new SecurityAuditLog();
  const { baseUrl, close } = await startAuthServer(t, {}, { mapsDir, securityAudit });
  const operator = await loginAs(baseUrl, "operator", "operator-pass");
  const supervisor = await loginAs(baseUrl, "supervisor", "supervisor-pass");

  const rejectedByRole = await fetch(`${baseUrl}/v1/maps/prepare`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": operator.csrfToken,
      cookie: operator.cookie
    },
    body: JSON.stringify({
      name: "Zona operador",
      center: { lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> },
      radiusKm: 8
    })
  });
  const accepted = await fetch(`${baseUrl}/v1/maps/prepare`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": supervisor.csrfToken,
      cookie: supervisor.cookie
    },
    body: JSON.stringify({
      name: "Zona supervisor",
      center: { lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> },
      radiusKm: 8,
      layers: ["base", "roads", "gps_records", "operator_position"]
    })
  });
  const status = await fetch(`${baseUrl}/v1/maps/status`, {
    headers: { cookie: supervisor.cookie }
  });
  const acceptedBody = await accepted.json();
  const statusBody = await status.json();

  assert.equal(rejectedByRole.status, 403);
  assert.equal(accepted.status, 202);
  assert.equal(acceptedBody.files.pmtilesExists, false);
  assert.equal(status.status, 200);
  assert.equal(statusBody.preparedMaps[0].fileName, "zona-supervisor.pmtiles");
  assert.equal(statusBody.offlineReady, false);
  assert.match(statusBody.warnings.join(" "), /ZONA OFFLINE PREPARADA/);
  assert.equal(securityAudit.query({ event: "offline_map_zone_prepared", limit: 10 }).length, 1);
  await close();
});

test("operator reads the Edge time reference and audits PNT transitions with provenance", async (t) => {
  const securityAudit = new SecurityAuditLog();
  const { baseUrl, close } = await startAuthServer(t, {}, { securityAudit });
  const operator = await loginAs(baseUrl, "operator", "operator-pass");
  const status = await fetch(`${baseUrl}/v1/pnt/status`, {
    headers: { cookie: operator.cookie }
  });
  const statusBody = await status.json();
  const audit = await fetch(`${baseUrl}/v1/pnt/audit`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": operator.csrfToken,
      cookie: operator.cookie
    },
    body: JSON.stringify({
      policyVersion: "pnt-confidence-v1",
      status: "degraded",
      score: 61,
      confidence: "MEDIA",
      validationState: "REAL_UNVERIFIED",
      assessedAt: "2026-08-20T18:00:00.000Z",
      positionSource: "browser-gps",
      navigationSource: "deviceorientationabsolute",
      timeSource: "edge-local-clock",
      positionAgeMs: 800,
      navigationAgeMs: 300,
      timeAgeMs: 100,
      horizontalUncertaintyMeters: 34,
      headingUncertaintyDegrees: 12,
      timeUncertaintyMs: 20,
      reasons: ["position_accuracy_34m"]
    })
  });
  const entry = securityAudit.query({ event: "pnt_confidence_transition", limit: 1 })[0];

  assert.equal(status.status, 200);
  assert.equal(statusBody.policyVersion, "pnt-confidence-v1");
  assert.equal(statusBody.timeSource, "edge-local-clock");
  assert.equal(statusBody.validationState, "REAL_UNVERIFIED");
  assert.equal(audit.status, 202);
  assert.equal(entry.score, 61);
  assert.equal(entry.positionSource, "browser-gps");
  assert.equal(entry.horizontalUncertaintyMeters, 34);
  assert.deepEqual(entry.reasons, ["position_accuracy_34m"]);
  await close();
});

test("security audit persists and verifies its hash chain", async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-audit-"));
  const auditFile = path.join(dataDir, "audit.jsonl");
  const audit = new SecurityAuditLog({ filePath: auditFile });
  audit.record({ event: "one" });
  audit.record({ event: "two" });
  const restored = new SecurityAuditLog({ filePath: auditFile });

  assert.deepEqual(restored.verifyChain().ok, true);
  assert.equal(restored.list().length, 2);
  await fs.rm(dataDir, { recursive: true, force: true });
});

async function loginAs(baseUrl, username, passphrase) {
  const response = await fetch(`${baseUrl}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, passphrase })
  });
  const body = await response.json();
  const cookie = response.headers.get("set-cookie").split(";")[0];

  assert.equal(response.status, 200);
  assert.ok(body.session.csrfToken);
  return { cookie, csrfToken: body.session.csrfToken };
}

async function startAuthServer(t, authOptions = {}, appOptions = {}) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-auth-"));
  const store = new JsonlStore(dataDir);
  await store.init();
  const server = createApp({
    store,
    maxBodyBytes: 32 * 1024,
    authRequired: true,
    authService: new LocalAuthService({
      ...authOptions,
      users: [
        { username: "operator", passphrase: "<REDACTED_SECRET>", role: "operator" },
        { username: "supervisor", passphrase: "<REDACTED_SECRET>", role: "supervisor" },
        { username: "admin", passphrase: "<REDACTED_SECRET>", role: "admin" }
      ]
    }),
    securityAudit: appOptions.securityAudit ?? new SecurityAuditLog(),
    securityControl: new SecurityControlState(),
    missionStore: appOptions.missionStore,
    mapsDir: appOptions.mapsDir
  });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  const address = server.address();
  const baseUrl = `http://<REDACTED_PRIVATE_IP>.1:${address.port}`;
  t.after(async () => {
    await fs.rm(dataDir, { recursive: true, force: true });
  });
  return {
    baseUrl,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}
