import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { LocalAuthService } from "../src/auth.js";
import { createApp } from "../src/http.js";
import { MissionConfigStore } from "../src/mission-config-store.js";
import { SecurityAuditLog } from "../src/security-audit.js";
import { SecurityControlState } from "../src/security-control.js";
import { JsonlStore } from "../src/store.js";

test("mission config persists draft validates and activates", async (t) => {
  const { baseUrl, close, dataDir } = await startMissionServer(t);
  const supervisor = await loginAs(baseUrl, "supervisor", "supervisor-pass");
  const updated = await fetch(`${baseUrl}/v1/mission/config`, {
    method: "PATCH",
    headers: jsonHeaders(supervisor),
    body: JSON.stringify({
      identity: { name: "OPERACION AGUILA", code: "AGUILA-01" },
      area: { center: { lat: -34.61, lon: -58.39 }, radiusKm: 4.5 }
    })
  });
  const validated = await fetch(`${baseUrl}/v1/mission/config/validate`, {
    method: "POST",
    headers: jsonHeaders(supervisor),
    body: "{}"
  });
  const activated = await fetch(`${baseUrl}/v1/mission/config/activate`, {
    method: "POST",
    headers: jsonHeaders(supervisor),
    body: "{}"
  });
  await close();

  const restored = new MissionConfigStore({ filePath: path.join(dataDir, "mission", "config.json") });
  await restored.init();

  assert.equal(updated.status, 200);
  assert.equal(validated.status, 200);
  assert.equal(activated.status, 200);
  assert.equal(restored.get().identity.code, "AGUILA-01");
  assert.equal(restored.get().status, "ACTIVE");
});

test("operator can view but cannot configure mission", async (t) => {
  const { baseUrl, close } = await startMissionServer(t);
  const operator = await loginAs(baseUrl, "operator", "operator-pass");
  const view = await fetch(`${baseUrl}/v1/mission/config`, { headers: { cookie: operator.cookie } });
  const update = await fetch(`${baseUrl}/v1/mission/config`, {
    method: "PATCH",
    headers: jsonHeaders(operator),
    body: JSON.stringify({ identity: { code: "DENIED" } })
  });

  assert.equal(view.status, 200);
  assert.equal(update.status, 403);
  await close();
});

test("mission must validate before activation", async (t) => {
  const { baseUrl, close } = await startMissionServer(t);
  const admin = await loginAs(baseUrl, "admin", "admin-pass");
  const response = await fetch(`${baseUrl}/v1/mission/config/activate`, {
    method: "POST",
    headers: jsonHeaders(admin),
    body: "{}"
  });
  const body = await response.json();

  assert.equal(response.status, 409);
  assert.equal(body.error, "mission_must_be_validated");
  await close();
});

test("mission report includes mission config", async (t) => {
  const { baseUrl, close } = await startMissionServer(t);
  const supervisor = await loginAs(baseUrl, "supervisor", "supervisor-pass");
  const response = await fetch(`${baseUrl}/v1/reports/mission`, {
    headers: { cookie: supervisor.cookie }
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.missionConfig.identity.code, "CONDOR-01");
  assert.equal(body.missionConfig.status, "DRAFT");
  await close();
});

async function startMissionServer(t) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-mission-config-"));
  const store = new JsonlStore(dataDir);
  await store.init();
  const missionConfigStore = new MissionConfigStore({ filePath: path.join(dataDir, "mission", "config.json") });
  await missionConfigStore.init();
  const server = createApp({
    store,
    maxBodyBytes: 32 * 1024,
    authRequired: true,
    missionConfigStore,
    authService: new LocalAuthService({
      users: [
        { username: "operator", passphrase: "<REDACTED_SECRET>", role: "operator" },
        { username: "supervisor", passphrase: "<REDACTED_SECRET>", role: "supervisor" },
        { username: "admin", passphrase: "<REDACTED_SECRET>", role: "admin" }
      ]
    }),
    securityAudit: new SecurityAuditLog(),
    securityControl: new SecurityControlState()
  });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  const address = server.address();
  const baseUrl = `http://<REDACTED_PRIVATE_IP>.1:${address.port}`;
  t.after(async () => {
    await fs.rm(dataDir, { recursive: true, force: true });
  });
  return {
    baseUrl,
    dataDir,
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
    "x-csrf-token": login.csrfToken,
    cookie: login.cookie
  };
}
