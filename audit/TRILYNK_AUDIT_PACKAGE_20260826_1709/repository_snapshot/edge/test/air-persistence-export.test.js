import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { AirSimulator } from "../src/air-simulator.js";
import { LocalAuthService } from "../src/auth.js";
import { createApp } from "../src/http.js";
import { MissionConfigStore } from "../src/mission-config-store.js";
import { MissionPlanStore } from "../src/mission-plan-store.js";
import { createOperationExport, verifyOperationExport } from "../src/operation-export.js";
import { SecurityAuditLog } from "../src/security-audit.js";
import { SecurityControlState } from "../src/security-control.js";
import { JsonlStore } from "../src/store.js";

test("air simulator persists telemetry and audit across restart", async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-air-persist-"));
  t.after(async () => fs.rm(dataDir, { recursive: true, force: true }));
  const airPath = path.join(dataDir, "operations", "air-state.json");
  const air = new AirSimulator({ filePath: airPath });
  await air.init();

  air.handleCommand({
    type: "SET_SIMULATED_POSITION",
    mode: "SIMULATED",
    point: { lat: -34.61, lon: -58.39, alt: 45 },
    operatorId: "supervisor"
  }, "2026-08-12T12:00:00.000Z");

  const restored = new AirSimulator({ filePath: airPath });
  await restored.init();

  assert.equal(restored.currentTelemetry().point.lat, -34.61);
  assert.equal(restored.auditLog().length, 1);
  assert.equal(restored.auditLog()[0].operator, "supervisor");
});

test("operation export creates verifiable signed package", async (t) => {
  const exportDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-op-export-"));
  t.after(async () => fs.rm(exportDir, { recursive: true, force: true }));
  const result = await createOperationExport({
    exportDir,
    generatedBy: "supervisor",
    missionConfig: { status: "ACTIVE" },
    missionPlan: { status: "PUBLISHED" },
    chat: [{ text: "ok" }],
    missionRecords: [],
    media: [],
    air: { telemetry: { vehicleId: "air" }, audit: [] },
    events: [],
    outbox: [],
    security: { auditIntegrity: { ok: true } },
    signingKey: "test-signing-key",
    createdAt: "2026-08-12T12:00:00.000Z"
  });
  const verified = await verifyOperationExport({
    packagePath: result.packagePath,
    manifest: result.manifest,
    signingKey: "test-signing-key"
  });

  assert.equal(verified.ok, true);
  assert.match(result.manifest.sha256, /^[a-f0-9]{64}$/);
  assert.equal(result.manifest.signature.algorithm, "HMAC-SHA256");
});

test("operation export endpoint requires report role and writes files", async (t) => {
  const { baseUrl, close, exportDir } = await startExportServer(t);
  const operator = await loginAs(baseUrl, "operator", "operator-pass");
  const supervisor = await loginAs(baseUrl, "supervisor", "supervisor-pass");
  const denied = await fetch(`${baseUrl}/v1/reports/operation-export`, {
    method: "POST",
    headers: jsonHeaders(operator),
    body: JSON.stringify({})
  });
  const accepted = await fetch(`${baseUrl}/v1/reports/operation-export`, {
    method: "POST",
    headers: jsonHeaders(supervisor),
    body: JSON.stringify({})
  });
  const body = await accepted.json();
  const blockedDelete = await fetch(`${baseUrl}/v1/reports/operation-export/files/${encodeURIComponent(body.manifest.packageName)}`, {
    method: "DELETE",
    headers: jsonHeaders(supervisor),
    body: JSON.stringify({ reason: "pre_verify_delete_attempt" })
  });
  const verified = await fetch(`${baseUrl}/v1/reports/operation-export/verify`, {
    method: "POST",
    headers: jsonHeaders(supervisor),
    body: JSON.stringify({
      packagePath: body.packagePath,
      manifest: body.manifest
    })
  });
  const verifyBody = await verified.json();
  const manifestResponse = await fetch(`${baseUrl}${body.manifestUrl}`, {
    headers: authHeaders(supervisor)
  });
  const packageResponse = await fetch(`${baseUrl}${body.packageUrl}`, {
    headers: authHeaders(supervisor)
  });
  const historyResponse = await fetch(`${baseUrl}/v1/reports/operation-export/history`, {
    headers: authHeaders(supervisor)
  });
  const verifyByName = await fetch(`${baseUrl}/v1/reports/operation-export/verify`, {
    method: "POST",
    headers: jsonHeaders(supervisor),
    body: JSON.stringify({
      packageName: body.manifest.packageName
    })
  });
  const invalidDownload = await fetch(`${baseUrl}/v1/reports/operation-export/files/..%2Fsecret.json`, {
    headers: authHeaders(supervisor)
  });
  const manifestBody = await manifestResponse.json();
  const packageBody = await packageResponse.json();
  const historyBody = await historyResponse.json();
  const verifyByNameBody = await verifyByName.json();
  const packageExists = await exists(body.packagePath);
  const manifestExists = await exists(body.manifestPath);
  const custodyExists = await exists(`${body.packagePath}.custody.json`);
  const deleted = await fetch(`${baseUrl}/v1/reports/operation-export/files/${encodeURIComponent(body.manifest.packageName)}`, {
    method: "DELETE",
    headers: jsonHeaders(supervisor),
    body: JSON.stringify({ reason: "test_cleanup_after_verification" })
  });
  const deletedBody = await deleted.json();
  const packageExistsAfterDelete = await exists(body.packagePath);
  const manifestExistsAfterDelete = await exists(body.manifestPath);
  const custodyExistsAfterDelete = await exists(`${body.packagePath}.custody.json`);

  assert.equal(denied.status, 403);
  assert.equal(accepted.status, 201);
  assert.equal(blockedDelete.status, 409);
  assert.equal(verified.status, 200);
  assert.equal(verifyBody.ok, true);
  assert.match(verifyBody.custodySeal, /^[a-f0-9]{64}$/);
  assert.equal(verifyByName.status, 200);
  assert.equal(verifyByNameBody.ok, true);
  assert.equal(manifestResponse.status, 200);
  assert.equal(packageResponse.status, 200);
  assert.equal(historyResponse.status, 200);
  assert.equal(packageResponse.headers.get("content-disposition").includes("attachment"), true);
  assert.equal(invalidDownload.status, 400);
  assert.equal(manifestBody.sha256, body.manifest.sha256);
  assert.equal(packageBody.product, "TRILYNK Operation Package");
  assert.equal(historyBody.exports.length, 1);
  assert.equal(historyBody.exports[0].packageName, body.manifest.packageName);
  assert.equal(historyBody.exports[0].custody.verified, true);
  assert.equal(historyBody.retention.pendingVerification, 0);
  assert.equal(packageExists, true);
  assert.equal(manifestExists, true);
  assert.equal(custodyExists, true);
  assert.equal(deleted.status, 200);
  assert.match(deletedBody.auditSeal, /^[a-f0-9]{64}$/);
  assert.equal(packageExistsAfterDelete, false);
  assert.equal(manifestExistsAfterDelete, false);
  assert.equal(custodyExistsAfterDelete, false);
  await close();
});

async function startExportServer(t) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-export-http-"));
  const exportDir = path.join(dataDir, "exports");
  const store = new JsonlStore(dataDir);
  await store.init();
  const missionConfigStore = new MissionConfigStore({ filePath: path.join(dataDir, "mission", "config.json") });
  const missionPlanStore = new MissionPlanStore({ filePath: path.join(dataDir, "mission", "plan.json") });
  const airSimulator = new AirSimulator({ filePath: path.join(dataDir, "operations", "air-state.json") });
  await missionConfigStore.init();
  await missionPlanStore.init();
  await airSimulator.init();
  const server = createApp({
    store,
    maxBodyBytes: 32 * 1024,
    authRequired: true,
    missionConfigStore,
    missionPlanStore,
    airSimulator,
    authService: new LocalAuthService({
      users: [
        { username: "operator", passphrase: "<REDACTED_SECRET>", role: "operator" },
        { username: "supervisor", passphrase: "<REDACTED_SECRET>", role: "supervisor" }
      ]
    }),
    securityAudit: new SecurityAuditLog(),
    securityControl: new SecurityControlState(),
    operationExportDir: exportDir
  });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  t.after(async () => fs.rm(dataDir, { recursive: true, force: true }));
  return {
    baseUrl: `http://<REDACTED_PRIVATE_IP>.1:${server.address().port}`,
    exportDir,
    close: () => new Promise((resolve) => {
      server.closeAllConnections?.();
      server.close(resolve);
    })
  };
}

async function loginAs(baseUrl, username, passphrase) {
  const response = await fetch(`${baseUrl}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, passphrase })
  });
  const body = await response.json();
  const cookie = response.headers.get("set-cookie").split(";")[0];
  return { cookie, csrfToken: body.session.csrfToken };
}

function jsonHeaders(login) {
  return {
    "content-type": "application/json",
    ...authHeaders(login)
  };
}

function authHeaders(login) {
  return {
    "x-csrf-token": login.csrfToken,
    cookie: login.cookie
  };
}

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}
