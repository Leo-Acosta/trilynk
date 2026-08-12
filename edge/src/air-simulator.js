import { AIR_COMMAND, AIR_MODE, AIR_OPERATION_POLICY, evaluateAirReadiness, validateAirCommand } from "./air-policy.js";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";

export const DEFAULT_GEOFENCE = Object.freeze({
  id: "ba-training-box",
  southWest: { lat: -34.75, lon: -58.55 },
  northEast: { lat: -34.45, lon: -58.25 }
});

export class AirSimulator {
  constructor({
    vehicleId = "trilynk-air-sim-1",
    geofence = DEFAULT_GEOFENCE,
    home = { lat: -34.6037, lon: -58.3816, alt: 30 },
    filePath = null
  } = {}) {
    this.vehicleId = vehicleId;
    this.geofence = geofence;
    this.home = home;
    this.filePath = filePath;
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

  async init() {
    if (!this.filePath) return;
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      const stored = JSON.parse(await fs.readFile(this.filePath, "utf8"));
      this.telemetry = stored.telemetry ?? this.telemetry;
      this.audit = Array.isArray(stored.audit) ? stored.audit : [];
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      this.persist();
    }
  }

  status() {
    return {
      vehicleId: this.vehicleId,
      mode: AIR_MODE.SIMULATED,
      realHardwareConnected: false,
      allowedCommands: Object.values(AIR_COMMAND),
      policy: AIR_OPERATION_POLICY,
      readiness: evaluateAirReadiness({
        telemetry: this.telemetry,
        geofence: this.geofence,
        policy: AIR_OPERATION_POLICY
      }),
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
      at: now,
      before: this.telemetry,
      operator: command?.operatorId ?? "local",
      correlationId: command?.correlationId ?? `air-${Date.parse(now)}-${this.audit.length + 1}`
    };
    this.audit.push(auditEntry);
    if (!validation.ok) {
      this.persist();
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
    auditEntry.after = this.telemetry;
    this.persist();
    return { accepted: true, auditEntry, telemetry: this.telemetry };
  }

  auditLog() {
    return [...this.audit];
  }

  snapshot() {
    return {
      vehicleId: this.vehicleId,
      geofence: this.geofence,
      home: this.home,
      telemetry: this.telemetry,
      audit: this.auditLog()
    };
  }

  persist() {
    if (!this.filePath) return;
    fsSync.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fsSync.writeFileSync(this.filePath, JSON.stringify({
      version: 1,
      ...this.snapshot(),
      persistedAt: new Date().toISOString()
    }, null, 2));
  }
}

function round(value) {
  return Math.round(value * 100000) / 100000;
}
