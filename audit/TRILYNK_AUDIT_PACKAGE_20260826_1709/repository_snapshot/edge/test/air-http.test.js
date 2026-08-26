import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { AirSimulator } from "../src/air-simulator.js";
import { createApp } from "../src/http.js";
import { JsonlStore } from "../src/store.js";

test("reports simulated air status and telemetry", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const status = await fetch(`${baseUrl}/v1/air/status`);
  const telemetry = await fetch(`${baseUrl}/v1/air/telemetry`);
  const statusBody = await status.json();
  const telemetryBody = await telemetry.json();

  assert.equal(status.status, 200);
  assert.equal(statusBody.realHardwareConnected, false);
  assert.equal(statusBody.policy.commandPlane, "SIMULATION_ONLY");
  assert.equal(statusBody.policy.linkPolicy.fallback, "LORA_POSITION_SOS_ONLY");
  assert.ok(statusBody.policy.requiredProtections.includes("ROLE_AIR_COMMAND"));
  assert.equal(statusBody.readiness.status, "READY_SIMULATED");
  assert.equal(statusBody.readiness.checks.insideGeofence, true);
  assert.equal(statusBody.readiness.endurance.source, "SIMULATED_ESTIMATE");
  assert.equal(statusBody.readiness.endurance.reserveState, "NOMINAL");
  assert.equal(statusBody.readiness.endurance.reservePercent, 20);
  assert.equal(telemetryBody.telemetry.armed, false);
  assert.equal(telemetryBody.telemetry.mode, "SIMULATED");
  await close();
});

test("accepts simulated movement inside geofence", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/v1/air/commands`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      type: "SET_SIMULATED_POSITION",
      mode: "SIMULATED",
      point: { lat: -34.61, lon: -58.39, alt: 45 }
    })
  });
  const body = await response.json();

  assert.equal(response.status, 202);
  assert.equal(body.accepted, true);
  assert.equal(body.telemetry.point.lat, -34.61);
  await close();
});

test("rejects forbidden real-world command", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/v1/air/commands`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      type: "PAYLOAD_RELEASE",
      mode: "SIMULATED"
    })
  });
  const body = await response.json();

  assert.equal(response.status, 422);
  assert.equal(body.accepted, false);
  assert.equal(body.auditEntry.reason, "forbidden_air_command");
  await close();
});

test("records audit entries for air commands", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  await fetch(`${baseUrl}/v1/air/commands`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "REQUEST_STATUS", mode: "SIMULATED" })
  });
  const audit = await fetch(`${baseUrl}/v1/air/audit`);
  const body = await audit.json();

  assert.equal(body.audit.length, 1);
  assert.equal(body.audit[0].accepted, true);
  await close();
});

async function startTestServer(t) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-air-"));
  const store = new JsonlStore(dataDir);
  await store.init();
  const server = createApp({
    store,
    maxBodyBytes: 32 * 1024,
    airSimulator: new AirSimulator()
  });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  const address = server.address();
  const baseUrl = `http://<REDACTED_PRIVATE_IP>.1:${address.port}`;
  t.after(async () => {
    await fs.rm(dataDir, { recursive: true, force: true });
  });
  return {
    baseUrl,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}
