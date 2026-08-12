import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { LocalAuthService } from "../src/auth.js";
import { createApp } from "../src/http.js";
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
      body: JSON.stringify({ username: "operator", passphrase: "wrong-local-key" })
    });
  }
  const response = await fetch(`${baseUrl}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "operator", passphrase: "operator-pass" })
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
    body: JSON.stringify({ passphrase: "operator-pass-rotated" })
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

async function startAuthServer(t, authOptions = {}) {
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
        { username: "operator", passphrase: "operator-pass", role: "operator" },
        { username: "supervisor", passphrase: "supervisor-pass", role: "supervisor" },
        { username: "admin", passphrase: "admin-pass", role: "admin" }
      ]
    }),
    securityAudit: new SecurityAuditLog(),
    securityControl: new SecurityControlState()
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  t.after(async () => {
    await fs.rm(dataDir, { recursive: true, force: true });
  });
  return {
    baseUrl,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}
