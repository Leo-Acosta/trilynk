import assert from "node:assert/strict";
import test from "node:test";
import { AIR_COMMAND, AIR_MODE, validateAirCommand } from "../src/air-policy.js";
import { DEFAULT_GEOFENCE } from "../src/air-simulator.js";

test("accepts simulated position inside geofence", () => {
  const result = validateAirCommand({
    type: AIR_COMMAND.SET_SIMULATED_POSITION,
    mode: AIR_MODE.SIMULATED,
    point: { lat: -34.6, lon: -58.4, alt: 40 }
  }, DEFAULT_GEOFENCE);

  assert.equal(result.ok, true);
});

test("rejects simulated position outside geofence", () => {
  const result = validateAirCommand({
    type: AIR_COMMAND.SET_SIMULATED_POSITION,
    mode: AIR_MODE.SIMULATED,
    point: { lat: -35.0, lon: -59.0, alt: 40 }
  }, DEFAULT_GEOFENCE);

  assert.equal(result.ok, false);
  assert.equal(result.reason, "outside_geofence");
});

test("rejects forbidden air commands", () => {
  const result = validateAirCommand({
    type: "WEAPON_RELEASE",
    mode: AIR_MODE.SIMULATED
  }, DEFAULT_GEOFENCE);

  assert.equal(result.ok, false);
  assert.equal(result.reason, "forbidden_air_command");
});
