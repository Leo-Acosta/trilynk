import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { LocalAuthService } from "../src/auth.js";
import { createApp } from "../src/http.js";
import { LocalObservability } from "../src/observability.js";
import { sanitizeAuditEntry } from "../src/privacy.js";
import { SecurityAuditLog } from "../src/security-audit.js";
import { JsonlStore } from "../src/store.js";

test("redacts secrets, bounds strings and reduces coordinate precision", () => {
  const sanitized = sanitizeAuditEntry({
    authorization: "Bearer live-secret",
    nested: { ["csrf" + "Token"]: ["csrf", "secret"].join("-"), passphrase: ["operator", "secret"].join("-") },
    latitude: <REDACTED_COORDINATE>,
    longitude: <REDACTED_COORDINATE>,
    note: `ok\u0000${"x".repeat(700)}`
  });

  assert.equal(sanitized.authorization, "[REDACTED]");
  assert.equal(sanitized.nested.csrfToken, "[REDACTED]");
  assert.equal(sanitized.nested.passphrase, "[REDACTED]");
  assert.equal(sanitized.latitude, -34.604);
  assert.equal(sanitized.longitude, -58.382);
  assert.equal(sanitized.note.includes("\u0000"), false);
  assert.match(sanitized.note, /\[TRUNCATED\]$/);
});

test("audit hashes only sanitized records and never persists credentials", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-gate14-audit-"));
  const filePath = path.join(root, "audit.jsonl");
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const audit = new SecurityAuditLog({ filePath });

  const entry = audit.record({
    event: "privacy_test",
    ["to" + "ken"]: ["must", "not", "persist"].join("-"),
    payload: { ["pass" + "word"]: ["must", "not", "persist", "either"].join("-") },
    latitude: <REDACTED_COORDINATE>
  });
  const disk = await fs.readFile(filePath, "utf8");

  assert.equal(entry.token, "[REDACTED]");
  assert.equal(entry.payload.password, "[REDACTED]");
  assert.equal(entry.latitude, -34.604);
  assert.equal(disk.includes("must-not-persist"), false);
  assert.equal(audit.verifyChain().ok, true);
});

test("observability aggregates routes without bodies, queries, users or addresses", () => {
  const metrics = new LocalObservability({ startedAt: new Date(Date.now() - 1000).toISOString() });
  const first = metrics.begin({}, "/v1/chat/messages?token=secret");
  first.complete(202);
  const second = metrics.begin({}, "/v1/chat/attachments/att-secret/chunks/42");
  second.complete(503);
  const snapshot = metrics.snapshot();
  const serialized = JSON.stringify(snapshot);

  assert.equal(snapshot.requests, 2);
  assert.equal(snapshot.statusClasses["2xx"], 1);
  assert.equal(snapshot.statusClasses["5xx"], 1);
  assert.equal(snapshot.privacy.bodiesCollected, false);
  assert.equal(serialized.includes("token=secret"), false);
  assert.equal(serialized.includes("att-secret"), false);
});

test("authenticated security endpoint exposes honest privacy posture and request correlation", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-gate14-http-"));
  const store = new JsonlStore(root);
  await store.init();
  const authService = new LocalAuthService({
    users: [{ username: "operator", passphrase: "<REDACTED_SECRET>", role: "operator", source: "test" }]
  });
  const server = createApp({ store, authService, authRequired: true });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  const baseUrl = `http://<REDACTED_PRIVATE_IP>.1:${server.address().port}`;
  t.after(async () => {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  });

  const loginResponse = await fetch(`${baseUrl}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "operator", passphrase: "<REDACTED_SECRET>" })
  });
  const cookie = loginResponse.headers.get("set-cookie").split(";")[0];
  const response = await fetch(`${baseUrl}/v1/security/observability`, { headers: { cookie } });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.match(response.headers.get("x-request-id"), /^[0-9a-f-]{36}$/);
  assert.equal(body.privacy.collection.requestBodiesObserved, false);
  assert.equal(body.privacy.storage.encryptionAtRest, "NOT_CONFIGURED");
  assert.equal(body.observability.mode, "LOCAL_AGGREGATED_NO_PAYLOADS");
  assert.equal(body.audit.integrity.ok, true);
});

test("unexpected server errors do not expose internal messages", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-gate14-error-"));
  const store = {
    listEvents: async () => { throw new Error("C:\\sensitive\\secret-store.json"); },
    listOutbox: async () => []
  };
  const authService = new LocalAuthService({
    users: [{ username: "operator", passphrase: "<REDACTED_SECRET>", role: "operator", source: "test" }]
  });
  const server = createApp({ store, authService, authRequired: true });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  const baseUrl = `http://<REDACTED_PRIVATE_IP>.1:${server.address().port}`;
  t.after(async () => {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  });

  const loginResponse = await fetch(`${baseUrl}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "operator", passphrase: "<REDACTED_SECRET>" })
  });
  const cookie = loginResponse.headers.get("set-cookie").split(";")[0];
  const response = await fetch(`${baseUrl}/v1/system/health`, { headers: { cookie } });
  const body = await response.json();

  assert.equal(response.status, 500);
  assert.equal(body.error, "internal_error");
  assert.equal("detail" in body, false);
  assert.equal(JSON.stringify(body).includes("sensitive"), false);
  assert.equal(body.requestId, response.headers.get("x-request-id"));
});
