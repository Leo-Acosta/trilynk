import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { LocalAuthService } from "../src/auth.js";
import { DeploymentDrillStore } from "../src/deployment-drill-store.js";
import { createApp } from "../src/http.js";
import { JsonlStore } from "../src/store.js";

test("deployment drill persists and rejects simulated physical evidence", async (t) => {
  const root = await temporaryRoot(t);
  const filePath = path.join(root, "drill.json");
  const drill = new DeploymentDrillStore({ filePath });
  await drill.init();
  await drill.start({ actor: "supervisor", label: "Tablet Alfa" });

  const automated = await drill.record("tablet-gps", {
    status: "PASS",
    source: "AUTOMATED",
    note: "Lectura automatizada",
    evidence: physicalEvidence({ gpsMode: "GPS_REAL", accuracy: 8 })
  }, "supervisor");
  const demo = await drill.record("tablet-gps", {
    status: "PASS",
    source: "PHYSICAL",
    note: "Lectura observada en campo",
    evidence: physicalEvidence({ gpsMode: "DEMO", accuracy: 8 })
  }, "supervisor");
  const physical = await drill.record("tablet-gps", {
    status: "PASS",
    source: "PHYSICAL",
    note: "Lectura observada en campo",
    evidence: physicalEvidence({ gpsMode: "GPS_REAL", accuracy: 8, latitude: <REDACTED_COORDINATE>, longitude: <REDACTED_COORDINATE> })
  }, "supervisor");

  assert.equal(automated.error, "real_evidence_required");
  assert.equal(demo.error, "real_gps_evidence_required");
  assert.equal(physical.ok, true);

  const restored = new DeploymentDrillStore({ filePath });
  await restored.init();
  assert.equal(restored.get().label, "Tablet Alfa");
  assert.equal(restored.get().steps.find((entry) => entry.id === "tablet-gps").evidence.accuracy, 8);
});

test("deployment drill requires real compass and authenticated TAK receipt", async () => {
  const drill = new DeploymentDrillStore();
  await drill.start({ actor: "admin" });

  const demoCompass = await drill.record("tablet-compass", {
    status: "PASS",
    source: "PHYSICAL",
    note: "Giro observado en dispositivo",
    evidence: physicalEvidence({ compassMode: "DEMO_MANUAL", heading: 90 })
  }, "admin");
  const realCompass = await drill.record("tablet-compass", {
    status: "PASS",
    source: "PHYSICAL",
    note: "Giro observado en dispositivo",
    evidence: physicalEvidence({ compassMode: "SENSOR_REAL", heading: 90 })
  }, "admin");
  const missingReceipt = await drill.record("tak-receipt", {
    status: "PASS",
    source: "EXTERNAL",
    note: "Central contactado sin recibo",
    evidence: physicalEvidence({ centralMode: "CENTRAL_READY", receiptId: "", idempotencyKey: "" })
  }, "admin");
  const receipt = await drill.record("tak-receipt", {
    status: "PASS",
    source: "EXTERNAL",
    note: "Recibo confirmado por central autorizado",
    evidence: physicalEvidence({ centralMode: "CENTRAL_READY", receiptId: "receipt-01", idempotencyKey: "event-01" })
  }, "admin");

  assert.equal(demoCompass.error, "real_compass_evidence_required");
  assert.equal(realCompass.ok, true);
  assert.equal(missingReceipt.error, "authorized_tak_receipt_required");
  assert.equal(receipt.ok, true);
});

test("deployment drill cannot close with incomplete gates", async () => {
  const drill = new DeploymentDrillStore();
  await drill.start({ actor: "admin" });
  const result = await drill.complete("admin");
  assert.equal(result.error, "deployment_drill_incomplete");
  assert.equal(result.summary.pass, 0);
  assert.equal(result.summary.total, 16);
});

test("deployment drill HTTP automatic gate passes baseline and leaves physical gates pending", async (t) => {
  const root = await temporaryRoot(t);
  const mapsDir = path.join(root, "maps");
  await fs.mkdir(mapsDir, { recursive: true });
  await fs.writeFile(path.join(mapsDir, "field.pmtiles"), "test", "utf8");
  await fs.writeFile(path.join(mapsDir, "maps-manifest.json"), JSON.stringify({ activeMap: "field.pmtiles" }), "utf8");
  const queue = new JsonlStore(path.join(root, "queue"));
  await queue.init();
  const deploymentDrillStore = new DeploymentDrillStore({ filePath: path.join(root, "drill.json") });
  await deploymentDrillStore.init();
  const server = createApp({ store: queue, mapsDir, deploymentDrillStore });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://<REDACTED_PRIVATE_IP>.1:${server.address().port}`;

  const response = await fetch(`${baseUrl}/v1/deployment-drill/automatic`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}"
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.drill.steps.find((entry) => entry.id === "core-baseline").status, "PASS");
  assert.equal(body.drill.steps.find((entry) => entry.id === "tablet-gps").status, "PENDING");
  assert.equal(body.drill.steps.find((entry) => entry.id === "tak-receipt").status, "PENDING");
  assert.equal(body.drill.summary.pass, 1);
});

test("deployment drill physical evidence requires supervisor role and CSRF", async (t) => {
  const root = await temporaryRoot(t);
  const queue = new JsonlStore(path.join(root, "queue"));
  await queue.init();
  const authService = new LocalAuthService({ users: [
    { username: "operator", passphrase: "<REDACTED_SECRET>", role: "operator" },
    { username: "supervisor", passphrase: "<REDACTED_SECRET>", role: "supervisor" }
  ] });
  const server = createApp({ store: queue, authRequired: true, authService });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://<REDACTED_PRIVATE_IP>.1:${server.address().port}`;
  const operator = await login(baseUrl, "operator", "operator-pass");
  const supervisor = await login(baseUrl, "supervisor", "supervisor-pass");
  const payload = JSON.stringify({ status: "FAIL", note: "Sensor sin lectura", source: "PHYSICAL" });

  const forbiddenRole = await fetch(`${baseUrl}/v1/deployment-drill/steps/tablet-gps`, {
    method: "PATCH",
    headers: authHeaders(operator),
    body: payload
  });
  const missingCsrf = await fetch(`${baseUrl}/v1/deployment-drill/steps/tablet-gps`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: supervisor.cookie },
    body: payload
  });
  const accepted = await fetch(`${baseUrl}/v1/deployment-drill/steps/tablet-gps`, {
    method: "PATCH",
    headers: authHeaders(supervisor),
    body: payload
  });

  assert.equal(forbiddenRole.status, 403);
  assert.equal(missingCsrf.status, 403);
  assert.equal(accepted.status, 200);
});

async function temporaryRoot(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-drill-"));
  t.after(async () => fs.rm(root, { recursive: true, force: true }));
  return root;
}

async function login(baseUrl, username, passphrase) {
  const response = await fetch(`${baseUrl}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, passphrase })
  });
  const body = await response.json();
  return { cookie: response.headers.get("set-cookie").split(";")[0], csrfToken: body.session.csrfToken };
}

function authHeaders(session) {
  return { "content-type": "application/json", cookie: session.cookie, "x-csrf-token": session.csrfToken };
}

function physicalEvidence(overrides = {}) {
  return {
    capturedAt: new Date().toISOString(), secureContext: true, deviceClass: "TABLET", viewport: "1280x800",
    orientation: "landscape-primary", observedOrientations: "portrait-primary,landscape-primary",
    gpsMode: "GPS_REAL", accuracy: 8, compassMode: "SENSOR_REAL", heading: 90,
    suspendObserved: true, resumeObserved: true, durableStateRestored: true,
    audioMode: "REAL", bidirectional: true, peerCount: 2, deviceCount: 3, localCoreReachable: true,
    wanOfflineObserved: true, queuedOperations: 2, recovered: true, duplicates: 0, lost: 0,
    centralMode: "LOCAL_ONLY", ...overrides
  };
}
