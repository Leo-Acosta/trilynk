import assert from "node:assert/strict";
import test from "node:test";
import { airEntityProjection, normalizeAirTelemetry } from "../src/air-telemetry-domain.js";

const observedAt = "2026-08-21T12:00:00.000Z";
const point = { lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE>, alt: 45 };

test("keeps simulated Air telemetry in DEMO and off the operational map", () => {
  const telemetry = normalizeAirTelemetry({
    vehicleId: "air-sim-1",
    source: "SIMULATION",
    adapterId: "test-fixture",
    connected: true,
    point,
    observedAt
  }, { now: Date.parse("2026-08-21T12:00:01.000Z") });
  const entity = airEntityProjection(telemetry, {
    missionId: "mission-1",
    now: Date.parse("2026-08-21T12:00:01.000Z")
  });
  assert.equal(telemetry.state, "DEMO");
  assert.equal(telemetry.operationalMapEligible, false);
  assert.equal(entity.status, "DEMO");
  assert.equal(entity.operationalMapEligible, false);
});

test("transitions authorized Air evidence LIVE to STALE and LOST", () => {
  const input = {
    vehicleId: "air-real-1",
    source: "MAVLINK",
    adapterId: "authorized-adapter-1",
    protocol: "MAVLINK2",
    connected: true,
    accuracy: 4,
    point,
    observedAt
  };
  assert.equal(normalizeAirTelemetry(input, { now: Date.parse("2026-08-21T12:00:05.000Z") }).state, "LIVE");
  assert.equal(normalizeAirTelemetry(input, { now: Date.parse("2026-08-21T12:00:30.000Z") }).state, "STALE");
  assert.equal(normalizeAirTelemetry(input, { now: Date.parse("2026-08-21T12:01:01.000Z") }).state, "LOST");
});

test("rejects future Air telemetry timestamps", () => {
  assert.throws(() => normalizeAirTelemetry({
    vehicleId: "air-real-1",
    source: "GPS",
    connected: true,
    point,
    observedAt: "2026-08-21T12:01:00.000Z"
  }, { now: Date.parse("2026-08-21T12:00:00.000Z") }), /air_timestamp_in_future/);
});
