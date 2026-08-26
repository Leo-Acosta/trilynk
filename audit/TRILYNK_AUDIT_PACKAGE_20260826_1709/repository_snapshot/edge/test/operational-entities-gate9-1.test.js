import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "../src/http.js";
import {
  evaluateOperationalEntityState,
  normalizeOperationalEntity,
  planEntitiesFromMissionPlan
} from "../src/operational-entity-domain.js";
import { OperationalEntityStore } from "../src/operational-entity-store.js";
import { SecurityAuditLog } from "../src/security-audit.js";
import { JsonlStore } from "../src/store.js";

const NOW = Date.parse("2026-08-20T15:00:00.000Z");

function gpsEntity(overrides = {}) {
  return {
    id: "operator:alpha-1",
    name: "Operador Alpha 1",
    type: "OPERATOR",
    source: "GPS",
    missionId: "CONDOR-01",
    lat: <REDACTED_COORDINATE>,
    lon: <REDACTED_COORDINATE>,
    accuracy: 8,
    observedAt: new Date(NOW).toISOString(),
    observationId: "gps-alpha-0001",
    confidence: { score: 91, label: "ALTA", pntStatus: "TRUSTED" },
    ...overrides
  };
}

test("GATE 9.1 transitions verified telemetry from LIVE to STALE and LOST", () => {
  const entity = normalizeOperationalEntity(gpsEntity(), { now: NOW });
  assert.equal(entity.status, "LIVE");
  assert.equal(evaluateOperationalEntityState(entity, { now: NOW + 30_001 }), "STALE");
  assert.equal(evaluateOperationalEntityState(entity, { now: NOW + 120_001 }), "LOST");
});

test("GATE 9.1 rejects future timestamps and GPS without precision", () => {
  assert.throws(
    () => normalizeOperationalEntity(gpsEntity({ observedAt: new Date(NOW + 30_001).toISOString() }), { now: NOW }),
    /entity_timestamp_in_future/
  );
  assert.throws(
    () => normalizeOperationalEntity(gpsEntity({ accuracy: null }), { now: NOW }),
    /gps_entity_accuracy_required/
  );
});

test("GATE 9.1 stores observations idempotently and survives restart", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-entities-"));
  const filePath = path.join(root, "entities.json");
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const store = new OperationalEntityStore({ filePath });
  await store.init();
  const first = store.upsert(gpsEntity(), { now: NOW, actor: "alpha-1", missionId: "CONDOR-01" });
  const replay = store.upsert(gpsEntity(), { now: NOW + 1_000, actor: "alpha-1", missionId: "CONDOR-01" });
  assert.equal(first.duplicate, false);
  assert.equal(replay.duplicate, true);
  assert.equal(replay.entity.revision, 1);

  const restored = new OperationalEntityStore({ filePath });
  await restored.init();
  const snapshot = restored.snapshot({ missionId: "CONDOR-01", now: NOW + 2_000 });
  assert.equal(snapshot.entities.length, 1);
  assert.equal(snapshot.entities[0].history.length, 1);
  assert.equal(snapshot.entities[0].source, "GPS");
});

test("GATE 9.1 isolates entities between missions", () => {
  const store = new OperationalEntityStore();
  store.upsert(gpsEntity(), { now: NOW, missionId: "CONDOR-01" });
  store.upsert(gpsEntity({ id: "operator:bravo-1", observationId: "gps-bravo-0001", missionId: "SUR-02" }), { now: NOW, missionId: "SUR-02" });
  assert.deepEqual(store.snapshot({ missionId: "CONDOR-01", now: NOW }).entities.map((entity) => entity.id), ["operator:alpha-1"]);
  assert.deepEqual(store.snapshot({ missionId: "SUR-02", now: NOW }).entities.map((entity) => entity.id), ["operator:bravo-1"]);
});

test("GATE 9.1 exposes plan points only as PLAN, never as live telemetry", () => {
  const entities = planEntitiesFromMissionPlan({
    id: "route-north",
    revision: 2,
    updatedAt: new Date(NOW).toISOString(),
    updatedBy: "planner",
    waypoints: [{ id: "wp-1", label: "Inicio", role: "START", lat: -34.6, lon: -58.38 }]
  }, "CONDOR-01");
  assert.equal(entities[0].type, "WAYPOINT");
  assert.equal(entities[0].source, "PLAN");
  assert.equal(entities[0].status, "PLAN");
  assert.equal(entities[0].confidence.score, 0);
});

test("GATE 9.1 removes inherited fake telemetry from the operational map", async () => {
  const html = await fs.readFile(new URL("../public/command/index.html", import.meta.url), "utf8");
  const app = await fs.readFile(new URL("../public/command/app.js", import.meta.url), "utf8");
  const runtime = await fs.readFile(new URL("../public/command/offline-map.js", import.meta.url), "utf8");
  assert.doesNotMatch(html, /EQUIPO ALFA · PLAN|EQUIPO BRAVO · PLAN|RELAY SIERRA · PLAN/);
  assert.doesNotMatch(html, /class="route-node node-[abc]"/);
  assert.match(html, /ENTIDADES OPERATIVAS/);
  assert.match(app, /\/v1\/mission\/entities\?includePlan=true/);
  assert.match(runtime, /operational-entity-marker/);
});

test("the authenticated operator has one map representation while PMTiles is active", async () => {
  const app = await fs.readFile(new URL("../public/command/app.js", import.meta.url), "utf8");
  assert.match(app, /const localOperatorId = currentSession && locationState\.current/);
  assert.match(app, /if \(localOperatorId && entity\.id === localOperatorId\) return false/);
  assert.match(app, /if \(offlineMap\.isActive\(\)\) \{[\s\S]*?marker\.classList\.add\("is-hidden"\);[\s\S]*?accuracy\.classList\.add\("is-hidden"\);/);
});

test("GATE 9.1 HTTP persists and audits entities while demo GPS stays non-telemetric", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-entities-http-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const queue = new JsonlStore(path.join(root, "queue"));
  await queue.init();
  const entityStore = new OperationalEntityStore({ filePath: path.join(root, "entities.json") });
  await entityStore.init();
  const audit = new SecurityAuditLog();
  const server = createApp({ store: queue, operationalEntityStore: entityStore, securityAudit: audit });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://<REDACTED_PRIVATE_IP>.1:${server.address().port}`;

  const createdResponse = await fetch(`${base}/v1/mission/entities`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(gpsEntity({ observedAt: new Date().toISOString(), observationId: "gps-http-0001" }))
  });
  assert.equal(createdResponse.status, 201);
  assert.equal((await createdResponse.json()).entity.status, "LIVE");

  const demoResponse = await fetch(`${base}/v1/location/records`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ source: "demo", lat: -34.61, lon: -58.39, accuracy: 5, timestamp: new Date().toISOString() })
  });
  assert.equal(demoResponse.status, 202);
  assert.equal((await demoResponse.json()).entity, null);

  const listed = await (await fetch(`${base}/v1/mission/entities?missionId=CONDOR-01`)).json();
  assert.equal(listed.entities.length, 1);
  assert.equal(listed.entities[0].id, "operator:alpha-1");
  assert.equal(audit.list().some((entry) => entry.event === "operational_entity_created"), true);
  assert.equal(audit.list().some((entry) => entry.event === "gps_demo_recorded"), true);
});
