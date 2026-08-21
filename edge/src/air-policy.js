export const AIR_MODE = Object.freeze({
  SIMULATED: "SIMULATED"
});

export const AIR_COMMAND = Object.freeze({
  REQUEST_STATUS: "REQUEST_STATUS",
  SET_SIMULATED_POSITION: "SET_SIMULATED_POSITION",
  SET_SIMULATED_LINK: "SET_SIMULATED_LINK",
  RETURN_TO_HOME_SIMULATED: "RETURN_TO_HOME_SIMULATED"
});

export const AIR_OPERATION_POLICY = Object.freeze({
  mode: AIR_MODE.SIMULATED,
  realHardwareAllowed: false,
  commandPlane: "SIMULATION_ONLY",
  allowedCommands: Object.values(AIR_COMMAND),
  requiredProtections: ["LOCAL_SESSION", "CSRF", "ROLE_AIR_COMMAND", "GEOFENCE"],
  blockedCommandFamilies: [
    "REAL_FLIGHT_CONTROL",
    "PAYLOAD_RELEASE",
    "TARGETING",
    "AUTONOMOUS_OFFENSIVE_ACTION"
  ],
  linkPolicy: {
    controlPrimary: "HALOW_IP",
    fallback: "LORA_POSITION_SOS_ONLY",
    video: "SIGNALING_ONLY",
    loraMedia: false
  },
  batteryModel: {
    source: "SIMULATED_ESTIMATE",
    fullFlightMinutes: 32,
    reservePercent: 20,
    criticalPercent: 12
  },
  operatorNotice: "Air controls are simulated only until trusted hardware integration is explicitly configured."
});

export const AIR_READINESS = Object.freeze({
  READY_SIMULATED: "READY_SIMULATED",
  DEGRADED: "DEGRADED",
  BLOCKED: "BLOCKED"
});

const FORBIDDEN_COMMANDS = new Set([
  "ARM",
  "TAKEOFF",
  "LAND_REAL",
  "SET_MISSION",
  "PAYLOAD_RELEASE",
  "WEAPON_RELEASE",
  "TARGET_IDENTIFICATION",
  "FACIAL_RECOGNITION",
  "AUTONOMOUS_OFFENSIVE_ACTION"
]);

export function validateAirCommand(command, geofence) {
  if (!command || command.mode !== AIR_MODE.SIMULATED) {
    return { ok: false, reason: "only_simulated_mode_allowed" };
  }
  if (FORBIDDEN_COMMANDS.has(command.type)) {
    return { ok: false, reason: "forbidden_air_command" };
  }
  if (!Object.values(AIR_COMMAND).includes(command.type)) {
    return { ok: false, reason: "unsupported_air_command" };
  }
  if (command.type === AIR_COMMAND.SET_SIMULATED_POSITION) {
    if (!isPoint(command.point)) {
      return { ok: false, reason: "invalid_simulated_position" };
    }
    if (!isInsideGeofence(command.point, geofence)) {
      return { ok: false, reason: "outside_geofence" };
    }
  }
  if (command.type === AIR_COMMAND.SET_SIMULATED_LINK && typeof command.connected !== "boolean") {
    return { ok: false, reason: "invalid_simulated_link_state" };
  }
  return { ok: true };
}

export function isInsideGeofence(point, geofence) {
  return point.lat >= geofence.southWest.lat &&
    point.lat <= geofence.northEast.lat &&
    point.lon >= geofence.southWest.lon &&
    point.lon <= geofence.northEast.lon;
}

export function evaluateAirReadiness({ telemetry, geofence, policy = AIR_OPERATION_POLICY } = {}) {
  const endurance = estimateAirEndurance({
    batteryPercent: telemetry?.batteryPercent,
    model: policy.batteryModel
  });
  const checks = {
    simulationOnly: policy.commandPlane === "SIMULATION_ONLY" && policy.realHardwareAllowed === false,
    telemetryConnected: telemetry?.connected === true,
    pointValid: isPoint(telemetry?.point),
    insideGeofence: isPoint(telemetry?.point) && isInsideGeofence(telemetry.point, geofence),
    batteryOk: endurance.reserveState !== "CRITICAL" && endurance.reserveState !== "UNKNOWN",
    hardwareLocked: policy.realHardwareAllowed === false
  };
  const reasons = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([name]) => name);
  let status = AIR_READINESS.READY_SIMULATED;
  if (!checks.simulationOnly || !checks.hardwareLocked || !checks.pointValid || !checks.insideGeofence) {
    status = AIR_READINESS.BLOCKED;
  } else if (!checks.telemetryConnected || !checks.batteryOk) {
    status = AIR_READINESS.DEGRADED;
  }
  return {
    status,
    checks,
    reasons,
    endurance,
    recommendedAction: readinessAction(status, reasons)
  };
}

export function estimateAirEndurance({ batteryPercent, model = AIR_OPERATION_POLICY.batteryModel } = {}) {
  if (typeof batteryPercent !== "number" || Number.isNaN(batteryPercent)) {
    return {
      source: model.source,
      reserveState: "UNKNOWN",
      remainingSecondsToReserve: null,
      totalRemainingSeconds: null,
      usablePercent: null,
      reservePercent: model.reservePercent,
      criticalPercent: model.criticalPercent
    };
  }
  const clampedBattery = Math.min(100, Math.max(0, batteryPercent));
  const secondsPerPercent = (model.fullFlightMinutes * 60) / 100;
  const usablePercent = Math.max(0, clampedBattery - model.reservePercent);
  const remainingSecondsToReserve = Math.round(usablePercent * secondsPerPercent);
  const totalRemainingSeconds = Math.round(clampedBattery * secondsPerPercent);
  const reserveState = clampedBattery <= model.criticalPercent
    ? "CRITICAL"
    : clampedBattery <= model.reservePercent
      ? "RESERVE"
      : "NOMINAL";
  return {
    source: model.source,
    reserveState,
    remainingSecondsToReserve,
    totalRemainingSeconds,
    usablePercent,
    reservePercent: model.reservePercent,
    criticalPercent: model.criticalPercent
  };
}

function readinessAction(status, reasons) {
  if (status === AIR_READINESS.READY_SIMULATED) {
    return "simulated_commands_allowed";
  }
  if (reasons.includes("batteryOk")) {
    return "return_to_home_simulated";
  }
  if (reasons.includes("insideGeofence")) {
    return "block_command_outside_geofence";
  }
  return "review_air_console";
}

function isPoint(point) {
  return point &&
    typeof point.lat === "number" &&
    typeof point.lon === "number" &&
    point.lat >= -90 &&
    point.lat <= 90 &&
    point.lon >= -180 &&
    point.lon <= 180;
}
