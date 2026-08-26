import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { FieldValidationStore } from "../src/field-validation-store.js";
import { createApp } from "../src/http.js";
import { JsonlStore } from "../src/store.js";
import { LocalAuthService } from "../src/auth.js";
import { SecurityAuditLog } from "../src/security-audit.js";

test("field campaign persists evidence and rejects fake physical automation", async (t) => {
  const root = await temporaryRoot(t);
  const filePath = path.join(root, "field.json");
  const store = new FieldValidationStore({ filePath });
  await store.init();
  await store.start({ actor: "supervisor", deviceLabel: "Tablet Alfa" });

  const rejected = await store.recordCheck("gps-physical", {
    status: "PASS",
    source: "AUTOMATED",
    note: "browser value"
  }, "supervisor");
  assert.equal(rejected.error, "real_evidence_required");

  const accepted = await store.recordCheck("gps-physical", {
    status: "PASS",
    source: "PHYSICAL",
    note: "Lectura comprobada al aire libre",
    evidence: physicalEvidence("gps-physical", { accuracy: 7, device: "tablet-01" })
  }, "supervisor");
  assert.equal(accepted.ok, true);

  const restored = new FieldValidationStore({ filePath });
  await restored.init();
  assert.equal(restored.get().deviceLabel, "Tablet Alfa");
  assert.equal(restored.get().checks.find((entry) => entry.id === "gps-physical").evidence.accuracy, 7);
});

test("campaign cannot close until every required check passes", async () => {
  const store = new FieldValidationStore();
  await store.start({ actor: "admin" });
  assert.equal((await store.complete("admin")).error, "field_validation_incomplete");

  for (const check of store.get().checks) {
    const result = await store.recordCheck(check.id, {
      status: "PASS",
      source: check.kind === "AUTOMATED" ? "AUTOMATED" : check.kind === "EXTERNAL" ? "EXTERNAL" : "PHYSICAL",
      note: "Evidencia verificada",
      evidence: check.kind === "AUTOMATED" ? { reference: check.id } : physicalEvidence(check.id)
    }, "admin");
    assert.equal(result.ok, true);
  }
  const completed = await store.complete("admin");
  assert.equal(completed.ok, true);
  assert.equal(completed.campaign.status, "COMPLETED");
  assert.equal(completed.campaign.summary.ready, true);
});

test("field HTTP automatic gate validates local services but leaves physical checks pending", async (t) => {
  const root = await temporaryRoot(t);
  const mapsDir = path.join(root, "maps");
  await fs.mkdir(mapsDir, { recursive: true });
  await fs.writeFile(path.join(mapsDir, "field.pmtiles"), "test", "utf8");
  await fs.writeFile(path.join(mapsDir, "maps-manifest.json"), JSON.stringify({ activeMap: "field.pmtiles" }), "utf8");
  const queue = new JsonlStore(path.join(root, "queue"));
  await queue.init();
  const fieldValidationStore = new FieldValidationStore({ filePath: path.join(root, "validation.json") });
  await fieldValidationStore.init();
  const server = createApp({ store: queue, mapsDir, fieldValidationStore });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://<REDACTED_PRIVATE_IP>.1:${server.address().port}`;

  const response = await fetch(`${baseUrl}/v1/field-validation/automatic`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}"
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.campaign.summary.pass, 4);
  assert.equal(body.campaign.summary.pending, 11);
  assert.equal(body.campaign.checks.find((entry) => entry.id === "offline-map").status, "PASS");
  assert.equal(body.campaign.checks.find((entry) => entry.id === "authorized-central").status, "PENDING");
});

test("field evidence PATCH requires supervisor role and CSRF", async (t) => {
  const root = await temporaryRoot(t);
  const queue = new JsonlStore(path.join(root, "queue"));
  await queue.init();
  const authService = new LocalAuthService({
    users: [
      { username: "operator", passphrase: "<REDACTED_SECRET>", role: "operator" },
      { username: "supervisor", passphrase: "<REDACTED_SECRET>", role: "supervisor" }
    ]
  });
  const server = createApp({ store: queue, authRequired: true, authService });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://<REDACTED_PRIVATE_IP>.1:${server.address().port}`;
  const operator = await login(baseUrl, "operator", "operator-pass");
  const supervisor = await login(baseUrl, "supervisor", "supervisor-pass");
  const payload = JSON.stringify({ status: "FAIL", note: "Sin lectura", source: "PHYSICAL" });

  const forbiddenRole = await fetch(`${baseUrl}/v1/field-validation/checks/gps-physical`, {
    method: "PATCH",
    headers: authHeaders(operator),
    body: payload
  });
  const missingCsrf = await fetch(`${baseUrl}/v1/field-validation/checks/gps-physical`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: supervisor.cookie },
    body: payload
  });
  const accepted = await fetch(`${baseUrl}/v1/field-validation/checks/gps-physical`, {
    method: "PATCH",
    headers: authHeaders(supervisor),
    body: payload
  });

  assert.equal(forbiddenRole.status, 403);
  assert.equal(missingCsrf.status, 403);
  assert.equal(accepted.status, 200);
});

test("audit verification supports a retained hash-chain window", () => {
  const audit = new SecurityAuditLog({ limit: 3 });
  for (let index = 0; index < 6; index += 1) audit.record({ event: "field_probe", index });

  const result = audit.verifyChain();
  assert.equal(audit.list().length, 3);
  assert.equal(result.ok, true);
  assert.notEqual(result.anchorHash, "GENESIS");
});

async function temporaryRoot(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-field-"));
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

function physicalEvidence(id, overrides = {}) {
  const evidence = {
    capturedAt: new Date().toISOString(), secureContext: true, deviceClass: id.startsWith("phone") ? "PHONE" : "TABLET",
    viewport: "1280x800", orientation: "landscape-primary", observedOrientations: "portrait-primary,landscape-primary",
    gpsMode: "GPS_REAL", accuracy: 8, compassMode: "SENSOR_REAL", heading: 90,
    suspendObserved: true, resumeObserved: true, durableStateRestored: true,
    audioMode: "REAL", bidirectional: true, peerCount: 2, deviceCount: 3, localCoreReachable: true,
    recovered: true, duplicates: 0, lost: 0, receiptId: "receipt-01", idempotencyKey: "event-01", centralMode: "CENTRAL_READY"
  };
  return { ...evidence, ...overrides };
}
