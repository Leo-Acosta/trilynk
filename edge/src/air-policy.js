export const AIR_MODE = Object.freeze({
  SIMULATED: "SIMULATED"
});

export const AIR_COMMAND = Object.freeze({
  REQUEST_STATUS: "REQUEST_STATUS",
  SET_SIMULATED_POSITION: "SET_SIMULATED_POSITION",
  RETURN_TO_HOME_SIMULATED: "RETURN_TO_HOME_SIMULATED"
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
  return { ok: true };
}

export function isInsideGeofence(point, geofence) {
  return point.lat >= geofence.southWest.lat &&
    point.lat <= geofence.northEast.lat &&
    point.lon >= geofence.southWest.lon &&
    point.lon <= geofence.northEast.lon;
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
