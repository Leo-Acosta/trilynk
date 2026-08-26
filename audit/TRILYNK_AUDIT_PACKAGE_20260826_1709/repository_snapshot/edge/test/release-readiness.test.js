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
  buildIdentity: true,
  localApi: true,
  offlineMap: true,
  auditChain: true,
  outboxReadable: true,
  verifiedExport: false,
  fieldValidation: false,
  centralLink: false,
  releaseSignature: false,
  releaseContext: { build: "gate-16-test", map: "field.pmtiles" }
};

test("development readiness passes local checks while production remains blocked", () => {
  const development = evaluateReleaseReadiness({ channel: "development", facts: healthyLocalFacts });
  const production = evaluateReleaseReadiness({ channel: "production", facts: healthyLocalFacts });

  assert.equal(development.status, "READY");
  assert.equal(development.decision, "GO");
  assert.equal(development.scope, "LOCAL_DEVELOPMENT");
  assert.equal(development.score, 100);
  assert.equal(production.status, "BLOCKED");
  assert.equal(production.decision, "NO_GO");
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

test("sealed preflight rejects tampering, expiry, channel races and changed evidence", async () => {
  const store = new ReleaseReadinessStore();
  const generatedAt = "2026-08-24T12:00:00.000Z";
  const report = await store.recordPreflight(evaluateReleaseReadiness({ channel: "development", facts: healthyLocalFacts, generatedAt }), "admin");
  const now = Date.parse(generatedAt) + 60_000;

  assert.equal(store.validatePreflight(report, { channel: "development", currentReport: evaluateReleaseReadiness({ channel: "development", facts: healthyLocalFacts, generatedAt }), now }).ok, true);
  assert.equal(store.validatePreflight({ ...report, actor: "forged" }, { channel: "development", now }).error, "release_preflight_integrity_failed");
  assert.equal(store.validatePreflight(report, { channel: "pilot", now }).error, "release_channel_mismatch");
  assert.equal(store.validatePreflight(report, { channel: "development", now: Date.parse(report.expiresAt) }).error, "release_preflight_expired");

  const changedFacts = { ...healthyLocalFacts, offlineMap: false };
  const changed = evaluateReleaseReadiness({ channel: "development", facts: changedFacts, generatedAt });
  assert.equal(store.validatePreflight(report, { channel: "development", currentReport: changed, now }).error, "release_evidence_changed");

  const changedContext = evaluateReleaseReadiness({
    channel: "development",
    facts: { ...healthyLocalFacts, releaseContext: { ...healthyLocalFacts.releaseContext, build: "gate-16-next" } },
    generatedAt
  });
  assert.equal(store.validatePreflight(report, { channel: "development", currentReport: changedContext, now }).error, "release_context_changed");
});

test("candidate creation is idempotent for one sealed preflight", async () => {
  const store = new ReleaseReadinessStore();
  const report = await store.recordPreflight(evaluateReleaseReadiness({ channel: "development", facts: healthyLocalFacts }), "admin");
  const currentReport = evaluateReleaseReadiness({ channel: "development", facts: healthyLocalFacts });
  const first = await store.createCandidate(report, "admin", { channel: "development", currentReport });
  const second = await store.createCandidate(report, "admin", { channel: "development", currentReport });

  assert.equal(first.ok, true);
  assert.equal(first.candidate.declaration, "Candidato local; no apto para despliegue de campo");
  assert.equal(second.reused, true);
  assert.equal(second.candidate.id, first.candidate.id);
  assert.equal(store.get().candidates.length, 1);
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
    { username: "supervisor", passphrase: "<REDACTED_SECRET>", role: "supervisor" },
    { username: "admin", passphrase: "<REDACTED_SECRET>", role: "admin" }
  ] });
  const server = createApp({ store: queue, mapsDir, authRequired: true, authService, operationExportDir: path.join(root, "exports") });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://<REDACTED_PRIVATE_IP>.1:${server.address().port}`;
  const supervisor = await login(baseUrl, "supervisor", "supervisor-pass");
  const admin = await login(baseUrl, "admin", "admin-pass");

  const missingCsrf = await fetch(`${baseUrl}/v1/release/preflight`, { method: "POST", headers: { "content-type": "application/json", cookie: supervisor.cookie }, body: "{}" });
  const accepted = await fetch(`${baseUrl}/v1/release/preflight`, { method: "POST", headers: authHeaders(supervisor), body: JSON.stringify({ channel: "development" }) });
  const acceptedBody = await accepted.json();
  const forbidden = await fetch(`${baseUrl}/v1/release/candidates`, { method: "POST", headers: authHeaders(supervisor), body: "{}" });
  const candidate = await fetch(`${baseUrl}/v1/release/candidates`, {
    method: "POST",
    headers: authHeaders(admin),
    body: JSON.stringify({ channel: "development", preflightId: acceptedBody.report.id })
  });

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
