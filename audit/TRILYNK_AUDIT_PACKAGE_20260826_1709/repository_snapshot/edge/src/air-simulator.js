import { AIR_COMMAND, AIR_MODE, AIR_OPERATION_POLICY, evaluateAirReadiness, validateAirCommand } from "./air-policy.js";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { airEntityProjection, normalizeAirTelemetry } from "./air-telemetry-domain.js";

export const DEFAULT_GEOFENCE = Object.freeze({
  id: "ba-training-box",
  southWest: { lat: -34.75, lon: -58.55 },
  northEast: { lat: -34.45, lon: -58.25 }
});

export class AirSimulator {
  constructor({
    vehicleId = "trilynk-air-sim-1",
    geofence = DEFAULT_GEOFENCE,
    home = { lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE>, alt: 30 },
    filePath = null
  } = {}) {
    this.vehicleId = vehicleId;
    this.geofence = geofence;
    this.home = home;
    this.filePath = filePath;
    this.telemetry = {
      vehicleId,
      mode: AIR_MODE.SIMULATED,
      source: "SIMULATION",
      adapterId: "trilynk-air-simulator-v1",
      protocol: "NONE",
      connected: true,
      armed: false,
      point: home,
      accuracy: null,
      heading: null,
      speed: null,
      verticalSpeed: null,
      batteryPercent: 100,
      pnt: { score: 0, label: "NINGUNA", pntStatus: "SIMULATED" },
      link: { state: "SIMULATED", transport: "LOCAL", lastConfirmedAt: null },
      lastUpdatedAt: new Date().toISOString()
    };
    this.track = [trackPoint(this.telemetry)];
    this.audit = [];
  }

  async init() {
    if (!this.filePath) return;
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      const stored = JSON.parse(await fs.readFile(this.filePath, "utf8"));
      this.telemetry = stored.telemetry ?? this.telemetry;
      this.track = Array.isArray(stored.track) ? stored.track.slice(-120) : [trackPoint(this.telemetry)];
      this.audit = Array.isArray(stored.audit) ? stored.audit : [];
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      this.persist();
    }
  }

  status() {
    const telemetry = this.currentTelemetry();
    return {
      vehicleId: this.vehicleId,
      mode: AIR_MODE.SIMULATED,
      realHardwareConnected: false,
      allowedCommands: Object.values(AIR_COMMAND),
      policy: AIR_OPERATION_POLICY,
      readiness: evaluateAirReadiness({
        telemetry,
        geofence: this.geofence,
        policy: AIR_OPERATION_POLICY
      }),
      geofence: this.geofence,
      telemetryState: telemetry.state,
      entityProjection: airEntityProjection(telemetry),
      adapters: [{ id: "trilynk-air-simulator-v1", vendor: "GENERIC", source: "SIMULATION", state: "DEMO", authorizedForRealControl: false }]
    };
  }

  currentTelemetry() {
    return { ...normalizeAirTelemetry(this.telemetry), track: [...this.track] };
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
      this.track = [...this.track, trackPoint(this.telemetry)].slice(-120);
    }
    if (command.type === AIR_COMMAND.SET_SIMULATED_LINK) {
      this.telemetry = {
        ...this.telemetry,
        connected: command.connected,
        link: { ...this.telemetry.link, state: command.connected ? "SIMULATED" : "LOST" },
        lastUpdatedAt: now
      };
    }
    if (command.type === AIR_COMMAND.RETURN_TO_HOME_SIMULATED) {
      this.telemetry = {
        ...this.telemetry,
        point: this.home,
        lastUpdatedAt: now
      };
      this.track = [...this.track, trackPoint(this.telemetry)].slice(-120);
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
      track: [...this.track],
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

function trackPoint(telemetry) {
  return {
    lat: telemetry.point?.lat ?? null,
    lon: telemetry.point?.lon ?? null,
    alt: telemetry.point?.alt ?? null,
    observedAt: telemetry.lastUpdatedAt,
    source: telemetry.source ?? "SIMULATION",
    state: "DEMO"
  };
}
