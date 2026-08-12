import { AIR_COMMAND, AIR_MODE, validateAirCommand } from "./air-policy.js";

export const DEFAULT_GEOFENCE = Object.freeze({
  id: "ba-training-box",
  southWest: { lat: -34.75, lon: -58.55 },
  northEast: { lat: -34.45, lon: -58.25 }
});

export class AirSimulator {
  constructor({
    vehicleId = "trilynk-air-sim-1",
    geofence = DEFAULT_GEOFENCE,
    home = { lat: -34.6037, lon: -58.3816, alt: 30 }
  } = {}) {
    this.vehicleId = vehicleId;
    this.geofence = geofence;
    this.home = home;
    this.telemetry = {
      vehicleId,
      mode: AIR_MODE.SIMULATED,
      connected: true,
      armed: false,
      point: home,
      batteryPercent: 100,
      lastUpdatedAt: new Date().toISOString()
    };
    this.audit = [];
  }

  status() {
    return {
      vehicleId: this.vehicleId,
      mode: AIR_MODE.SIMULATED,
      realHardwareConnected: false,
      allowedCommands: Object.values(AIR_COMMAND),
      geofence: this.geofence
    };
  }

  currentTelemetry() {
    return this.telemetry;
  }

  handleCommand(command, now = new Date().toISOString()) {
    const validation = validateAirCommand(command, this.geofence);
    const auditEntry = {
      id: `air-audit-${this.audit.length + 1}`,
      commandType: command?.type ?? "UNKNOWN",
      accepted: validation.ok,
      reason: validation.ok ? null : validation.reason,
      at: now
    };
    this.audit.push(auditEntry);
    if (!validation.ok) {
      return { accepted: false, auditEntry, telemetry: this.telemetry };
    }
    if (command.type === AIR_COMMAND.SET_SIMULATED_POSITION) {
      this.telemetry = {
        ...this.telemetry,
        point: {
          lat: round(command.point.lat),
          lon: round(command.point.lon),
          alt: command.point.alt ?? this.telemetry.point.alt
        },
        batteryPercent: Math.max(0, this.telemetry.batteryPercent - 1),
        lastUpdatedAt: now
      };
    }
    if (command.type === AIR_COMMAND.RETURN_TO_HOME_SIMULATED) {
      this.telemetry = {
        ...this.telemetry,
        point: this.home,
        lastUpdatedAt: now
      };
    }
    return { accepted: true, auditEntry, telemetry: this.telemetry };
  }

  auditLog() {
    return [...this.audit];
  }
}

function round(value) {
  return Math.round(value * 100000) / 100000;
}
