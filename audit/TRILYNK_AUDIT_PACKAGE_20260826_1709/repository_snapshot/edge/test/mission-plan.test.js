import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { LocalAuthService } from "../src/auth.js";
import { createApp } from "../src/http.js";
import { MissionConfigStore } from "../src/mission-config-store.js";
import {
  isLegacyDemoPlan,
  migrateLegacyDemoPlan,
  MissionPlanStore,
  planToCot,
  routeDistanceKm,
  validatePlan
} from "../src/mission-plan-store.js";
import { SecurityAuditLog } from "../src/security-audit.js";
import { SecurityControlState } from "../src/security-control.js";
import { JsonlStore } from "../src/store.js";

test("plan domain creates valid CoT route event", () => {
  const result = planToCot(validMissionPlan(), {
    missionCode: "CONDOR-01",
    actor: "supervisor",
    time: "2026-08-12T15:00:00.000Z"
  });

  assert.equal(result.ok, true);
  assert.match(result.uid, /^trilynk-plan-condor-01-route-test-/);
  assert.match(result.cot, /<event\b/);
  assert.match(result.cot, /<__route/);
});

test("plan validation requires unique waypoint ids and explicit route boundaries", () => {
  const plan = validMissionPlan();
  const duplicate = structuredClone(plan);
  duplicate.waypoints[1].id = duplicate.waypoints[0].id;
  const withoutEnd = structuredClone(plan);
  withoutEnd.waypoints.at(-1).role = "CHECKPOINT";

  assert.equal(validatePlan(duplicate).checks.waypointIds, false);
  assert.equal(validatePlan(withoutEnd).checks.routeRoles, false);
});

test("plan derives route distance server-side instead of trusting client metrics", async () => {
  const store = new MissionPlanStore();
  const waypoints = [
    { id: "a", label: "A", lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE>, role: "START" },
    { id: "b", label: "B", lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE>, role: "END" }
  ];
  const result = await store.update({ waypoints, metrics: { distanceKm: 9999, estimatedMinutes: 1 } });

  assert.equal(result.plan.revision, 2);
  assert.equal(result.plan.metrics.distanceKm, routeDistanceKm(waypoints));
  assert.notEqual(result.plan.metrics.distanceKm, 9999);
  assert.ok(result.plan.metrics.estimatedMinutes > 1);
});

test("mission plan persists validates and publishes CoT", async (t) => {
  const { baseUrl, dataDir, store, close } = await startPlanServer(t);
  const supervisor = await loginAs(baseUrl, "supervisor", "supervisor-pass");
  const updated = await fetch(`${baseUrl}/v1/mission/plan`, {
    method: "PATCH",
    headers: jsonHeaders(supervisor),
    body: JSON.stringify({ ...validMissionPlan(), name: "RUTA SUR", metrics: { distanceKm: 5.1 } })
  });
  const validated = await fetch(`${baseUrl}/v1/mission/plan/validate`, {
    method: "POST",
    headers: jsonHeaders(supervisor),
    body: "{}"
  });
  const published = await fetch(`${baseUrl}/v1/mission/plan/publish-cot`, {
    method: "POST",
    headers: jsonHeaders(supervisor),
    body: "{}"
  });
  const publishedBody = await published.json();
  await close();

  const restored = new MissionPlanStore({ filePath: path.join(dataDir, "mission", "plan.json") });
  await restored.init();

  assert.equal(updated.status, 200);
  assert.equal(validated.status, 200);
  assert.equal(published.status, 202);
  assert.equal(restored.get().status, "PUBLISHED");
  assert.equal(restored.get().name, "RUTA SUR");
  assert.equal(restored.get().revision, 2);
  assert.equal((await store.listEvents()).length, 1);
  assert.equal((await store.listOutbox()).length, 1);
  assert.equal(publishedBody.receipt.accepted, true);
});

test("plan must validate before publication", async (t) => {
  const { baseUrl, close } = await startPlanServer(t);
  const admin = await loginAs(baseUrl, "admin", "admin-pass");
  const response = await fetch(`${baseUrl}/v1/mission/plan/publish-cot`, {
    method: "POST",
    headers: jsonHeaders(admin),
    body: "{}"
  });
  const body = await response.json();

  assert.equal(response.status, 409);
  assert.equal(body.error, "plan_must_be_validated");
  await close();
});

test("operator can view but cannot publish plan", async (t) => {
  const { baseUrl, close } = await startPlanServer(t);
  const operator = await loginAs(baseUrl, "operator", "operator-pass");
  const view = await fetch(`${baseUrl}/v1/mission/plan`, { headers: { cookie: operator.cookie } });
  const publish = await fetch(`${baseUrl}/v1/mission/plan/publish-cot`, {
    method: "POST",
    headers: jsonHeaders(operator),
    body: "{}"
  });

  assert.equal(view.status, 200);
  assert.equal(publish.status, 403);
  await close();
});

test("mission report includes mission plan", async (t) => {
  const { baseUrl, close } = await startPlanServer(t);
  const supervisor = await loginAs(baseUrl, "supervisor", "supervisor-pass");
  const response = await fetch(`${baseUrl}/v1/reports/mission`, {
    headers: { cookie: supervisor.cookie }
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.missionPlan.name, "SIN PLAN");
  await close();
});

test("new installations start without inherited demo nodes or coverage", () => {
  const plan = new MissionPlanStore().get();

  assert.equal(plan.name, "SIN PLAN");
  assert.deepEqual(plan.waypoints, []);
  assert.deepEqual(plan.coverageZones, []);
  assert.equal(plan.metrics.distanceKm, 0);
  assert.equal(plan.metrics.estimatedMinutes, null);
  assert.equal(plan.validation.ok, false);
  assert.ok(plan.validation.errors.includes("invalid_waypoints"));
});

test("GATE 15.2 migrates only the exact legacy demo fixture", () => {
  const legacy = legacyDemoPlan();
  assert.equal(isLegacyDemoPlan(legacy), true);
  const migrated = migrateLegacyDemoPlan(legacy);
  assert.equal(migrated.name, "SIN PLAN");
  assert.deepEqual(migrated.waypoints, []);
  assert.deepEqual(migrated.coverageZones, []);
  assert.match(migrated.updatedBy, /gate-15\.2/);

  const operatorPlan = { ...legacy, updatedBy: "admin", name: "RUTA OPERATIVA" };
  assert.equal(isLegacyDemoPlan(operatorPlan), false);
  assert.equal(migrateLegacyDemoPlan(operatorPlan), operatorPlan);
});

test("persisted legacy demo is removed once and remains empty after restart", async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-plan-migration-"));
  const filePath = path.join(dataDir, "mission", "plan.json");
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(legacyDemoPlan()));
  t.after(() => fs.rm(dataDir, { recursive: true, force: true }));

  const migrated = new MissionPlanStore({ filePath });
  await migrated.init();
  const restored = new MissionPlanStore({ filePath });
  await restored.init();

  assert.deepEqual(migrated.get().waypoints, []);
  assert.deepEqual(restored.get().waypoints, []);
  assert.equal(restored.get().updatedBy, "system:gate-15.2-legacy-demo-removed");
});

function validMissionPlan() {
  return {
    version: 2,
    revision: 1,
    id: "route-test",
    status: "DRAFT",
    name: "RUTA DE PRUEBA",
    description: "Ruta explicita de prueba",
    metrics: { distanceKm: 1.11, estimatedMinutes: 17, elevationGainM: 0, elevationSource: "NOT_AVAILABLE", risk: "BAJO" },
    waypoints: [
      { id: "test-start", label: "Inicio", lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE>, role: "START" },
      { id: "test-end", label: "Final", lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE>, role: "END" }
    ],
    coverageZones: [],
    updatedAt: "2026-08-12T15:00:00.000Z",
    updatedBy: "test"
  };
}

function legacyDemoPlan() {
  return {
    version: 1,
    revision: 1,
    id: "route-north",
    status: "DRAFT",
    name: "RUTA NORTE",
    description: "Ruta local de campo con punto de reunion y cobertura LoRa/IP.",
    metrics: { distanceKm: 8.6, estimatedMinutes: 130, elevationGainM: 420, risk: "MEDIO" },
    waypoints: [
      { id: "wp-1", label: "Inicio ruta norte", lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE>, role: "START" },
      { id: "wp-2", label: "Mirador alto", lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE>, role: "CHECKPOINT" },
      { id: "wp-3", label: "Ingreso quebrada", lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE>, role: "RISK" },
      { id: "wp-4", label: "Extraccion", lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE>, role: "END" }
    ],
    coverageZones: [{
      id: "coverage-north",
      label: "ZONA DE COBERTURA",
      center: { lat: <REDACTED_COORDINATE>, lon: -58.382 },
      radiusKm: 1.2,
      transport: "HALOW_IP"
    }],
    updatedAt: "2026-08-13T19:10:29.426Z",
    updatedBy: "system"
  };
}

async function startPlanServer(t) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-mission-plan-"));
  const store = new JsonlStore(dataDir);
  await store.init();
  const missionConfigStore = new MissionConfigStore({ filePath: path.join(dataDir, "mission", "config.json") });
  await missionConfigStore.init();
  const missionPlanStore = new MissionPlanStore({ filePath: path.join(dataDir, "mission", "plan.json") });
  await missionPlanStore.init();
  const server = createApp({
    store,
    maxBodyBytes: 32 * 1024,
    authRequired: true,
    missionConfigStore,
    missionPlanStore,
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
    store,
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
