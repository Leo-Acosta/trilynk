import assert from "node:assert/strict";
import test from "node:test";
import {
  AIR_COMMAND,
  AIR_MODE,
  AIR_OPERATION_POLICY,
  AIR_READINESS,
  estimateAirEndurance,
  evaluateAirReadiness,
  validateAirCommand
} from "../src/air-policy.js";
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

test("defines hardened simulated air operation policy", () => {
  assert.equal(AIR_OPERATION_POLICY.realHardwareAllowed, false);
  assert.equal(AIR_OPERATION_POLICY.commandPlane, "SIMULATION_ONLY");
  assert.ok(AIR_OPERATION_POLICY.allowedCommands.includes(AIR_COMMAND.RETURN_TO_HOME_SIMULATED));
  assert.ok(AIR_OPERATION_POLICY.requiredProtections.includes("GEOFENCE"));
  assert.ok(AIR_OPERATION_POLICY.blockedCommandFamilies.includes("TARGETING"));
  assert.equal(AIR_OPERATION_POLICY.linkPolicy.loraMedia, false);
});

test("evaluates simulated air readiness inside geofence", () => {
  const result = evaluateAirReadiness({
    geofence: DEFAULT_GEOFENCE,
    telemetry: {
      connected: true,
      batteryPercent: 80,
      point: { lat: -34.6, lon: -58.4, alt: 40 }
    }
  });

  assert.equal(result.status, AIR_READINESS.READY_SIMULATED);
  assert.equal(result.endurance.reserveState, "NOMINAL");
  assert.equal(result.endurance.remainingSecondsToReserve, 1152);
  assert.equal(result.recommendedAction, "simulated_commands_allowed");
});

test("estimates air time to reserve from simulated battery model", () => {
  const result = estimateAirEndurance({ batteryPercent: 50 });

  assert.equal(result.source, "SIMULATED_ESTIMATE");
  assert.equal(result.reserveState, "NOMINAL");
  assert.equal(result.reservePercent, 20);
  assert.equal(result.remainingSecondsToReserve, 576);
  assert.equal(result.totalRemainingSeconds, 960);
});

test("blocks air readiness outside geofence", () => {
  const result = evaluateAirReadiness({
    geofence: DEFAULT_GEOFENCE,
    telemetry: {
      connected: true,
      batteryPercent: 80,
      point: { lat: -35.0, lon: -59.0, alt: 40 }
    }
  });

  assert.equal(result.status, AIR_READINESS.BLOCKED);
  assert.ok(result.reasons.includes("insideGeofence"));
});
