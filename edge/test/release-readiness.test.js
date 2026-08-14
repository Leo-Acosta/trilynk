import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { LocalAuthService } from "../src/auth.js";
import { createApp } from "../src/http.js";
import {
  ReleaseReadinessStore,
  createRecoverySnapshot,
  evaluateReleaseReadiness,
  verifyRecoverySnapshot
} from "../src/release-readiness.js";
import { JsonlStore } from "../src/store.js";

const healthyLocalFacts = {
  localApi: true,
  offlineMap: true,
  auditChain: true,
  outboxReadable: true,
  verifiedExport: false,
  fieldValidation: false,
  centralLink: false,
  releaseSignature: false
};

test("development readiness passes local checks while production remains blocked", () => {
  const development = evaluateReleaseReadiness({ channel: "development", facts: healthyLocalFacts });
  const production = evaluateReleaseReadiness({ channel: "production", facts: healthyLocalFacts });

  assert.equal(development.status, "READY");
  assert.equal(development.score, 100);
  assert.equal(production.status, "BLOCKED");
  assert.deepEqual(production.blockers.map((entry) => entry.id), ["verified-export", "field-validation", "central-link", "release-signature"]);
});

test("release store persists preflights and refuses a blocked candidate", async (t) => {
  const root = await temporaryRoot(t);
  const filePath = path.join(root, "release.json");
  const store = new ReleaseReadinessStore({ filePath });
  await store.init();
  const report = await store.recordPreflight(evaluateReleaseReadiness({ channel: "pilot", facts: healthyLocalFacts }), "admin");

  assert.equal((await store.createCandidate(report, "admin")).error, "release_preflight_blocked");
  const restored = new ReleaseReadinessStore({ filePath });
  await restored.init();
  assert.equal(restored.get().latest.id, report.id);
});

test("recovery snapshot verifies and detects tampering without credentials", async (t) => {
  const root = await temporaryRoot(t);
  const created = await createRecoverySnapshot({ directory: root, actor: "supervisor", payload: { mission: { id: "condor-01" } } });
  const verified = await verifyRecoverySnapshot({ directory: root, packageName: created.manifest.packageName });
  assert.equal(verified.ok, true);
  assert.deepEqual(created.manifest.excluded, ["operator credentials", "private keys", "client certificates"]);

  await fs.appendFile(created.packagePath, "tampered", "utf8");
  assert.equal((await verifyRecoverySnapshot({ directory: root, packageName: created.manifest.packageName })).ok, false);
});

test("HTTP preflight is CSRF protected and candidate creation is admin only", async (t) => {
  const root = await temporaryRoot(t);
  const mapsDir = path.join(root, "maps");
  await fs.mkdir(mapsDir, { recursive: true });
  await fs.writeFile(path.join(mapsDir, "field.pmtiles"), "test", "utf8");
  await fs.writeFile(path.join(mapsDir, "maps-manifest.json"), JSON.stringify({ activeMap: "field.pmtiles" }), "utf8");
  const queue = new JsonlStore(path.join(root, "queue"));
  await queue.init();
  const authService = new LocalAuthService({ users: [
    { username: "supervisor", passphrase: "supervisor-pass", role: "supervisor" },
    { username: "admin", passphrase: "admin-pass", role: "admin" }
  ] });
  const server = createApp({ store: queue, mapsDir, authRequired: true, authService, operationExportDir: path.join(root, "exports") });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const supervisor = await login(baseUrl, "supervisor", "supervisor-pass");
  const admin = await login(baseUrl, "admin", "admin-pass");

  const missingCsrf = await fetch(`${baseUrl}/v1/release/preflight`, { method: "POST", headers: { "content-type": "application/json", cookie: supervisor.cookie }, body: "{}" });
  const accepted = await fetch(`${baseUrl}/v1/release/preflight`, { method: "POST", headers: authHeaders(supervisor), body: JSON.stringify({ channel: "development" }) });
  const forbidden = await fetch(`${baseUrl}/v1/release/candidates`, { method: "POST", headers: authHeaders(supervisor), body: "{}" });
  const candidate = await fetch(`${baseUrl}/v1/release/candidates`, { method: "POST", headers: authHeaders(admin), body: "{}" });

  assert.equal(missingCsrf.status, 403);
  assert.equal(accepted.status, 200);
  assert.equal(forbidden.status, 403);
  assert.equal(candidate.status, 201);
});

async function temporaryRoot(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-release-ready-"));
  t.after(async () => fs.rm(root, { recursive: true, force: true }));
  return root;
}

async function login(baseUrl, username, passphrase) {
  const response = await fetch(`${baseUrl}/v1/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, passphrase }) });
  const body = await response.json();
  return { cookie: response.headers.get("set-cookie").split(";")[0], csrfToken: body.session.csrfToken };
}

function authHeaders(session) {
  return { "content-type": "application/json", cookie: session.cookie, "x-csrf-token": session.csrfToken };
}
