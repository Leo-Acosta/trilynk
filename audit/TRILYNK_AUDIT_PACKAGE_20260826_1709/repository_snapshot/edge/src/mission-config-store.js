import fs from "node:fs/promises";
import path from "node:path";

const STATUS = ["DRAFT", "VALIDATED", "ACTIVE", "CLOSED"];

export class MissionConfigStore {
  constructor({ filePath = null, initialConfig = null } = {}) {
    this.filePath = filePath;
    this.config = normalizeConfig(initialConfig ?? defaultMissionConfig());
  }

  async init() {
    if (!this.filePath) return;
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      this.config = normalizeConfig(JSON.parse(await fs.readFile(this.filePath, "utf8")));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await this.save();
    }
  }

  get() {
    return clone(this.config);
  }

  async update(patch, { updatedBy = "system" } = {}) {
    if (this.config.status === "ACTIVE") {
      return { ok: false, error: "mission_active_requires_close_or_new_revision", config: this.get() };
    }
    if (this.config.status === "CLOSED") {
      return { ok: false, error: "mission_closed", config: this.get() };
    }
    const next = normalizeConfig(deepMerge(this.config, sanitizePatch(patch)));
    next.status = "DRAFT";
    next.validation = validateMission(next);
    next.updatedAt = now();
    next.updatedBy = updatedBy;
    next.validatedAt = null;
    next.validatedBy = null;
    next.activatedAt = null;
    next.activatedBy = null;
    this.config = next;
    await this.save();
    return { ok: true, config: this.get() };
  }

  async validate({ updatedBy = "system" } = {}) {
    const validation = validateMission(this.config);
    this.config = {
      ...this.config,
      status: validation.ok ? "VALIDATED" : "DRAFT",
      validation,
      updatedAt: now(),
      updatedBy,
      validatedAt: validation.ok ? now() : null,
      validatedBy: validation.ok ? updatedBy : null
    };
    await this.save();
    return { ok: validation.ok, config: this.get(), validation };
  }

  async activate({ updatedBy = "system" } = {}) {
    if (this.config.status !== "VALIDATED") {
      return { ok: false, error: "mission_must_be_validated", config: this.get() };
    }
    const validation = validateMission(this.config);
    if (!validation.ok) {
      this.config = { ...this.config, status: "DRAFT", validation, updatedAt: now(), updatedBy };
      await this.save();
      return { ok: false, error: "mission_validation_failed", config: this.get(), validation };
    }
    this.config = {
      ...this.config,
      status: "ACTIVE",
      validation,
      updatedAt: now(),
      updatedBy,
      activatedAt: now(),
      activatedBy: updatedBy
    };
    await this.save();
    return { ok: true, config: this.get() };
  }

  async close({ updatedBy = "system", reason = "" } = {}) {
    if (this.config.status !== "ACTIVE") {
      return { ok: false, error: "mission_not_active", config: this.get() };
    }
    this.config = {
      ...this.config,
      status: "CLOSED",
      closeReason: String(reason).slice(0, 240),
      closedAt: now(),
      closedBy: updatedBy,
      updatedAt: now(),
      updatedBy
    };
    await this.save();
    return { ok: true, config: this.get() };
  }

  async save() {
    if (!this.filePath) return;
    await fs.writeFile(this.filePath, JSON.stringify(this.config, null, 2));
  }
}

export function defaultMissionConfig() {
  return {
    version: 1,
    status: "DRAFT",
    identity: {
      name: "OPERACION CONDOR 01",
      code: "CONDOR-01",
      operationType: "BUSQUEDA Y ASISTENCIA",
      coordinator: "ADMIN 01",
      description: "Coordinacion y comunicaciones de campo"
    },
    timeZone: {
      startsAt: "2026-08-12T10:30:00-03:00",
      endsAt: "2026-08-12T18:00:00-03:00"
    },
    area: {
      label: "SECTOR NORTE - DEMO",
      center: { lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> },
      radiusKm: 3.2,
      mapBase: "TOPOGRAFICO DEMO - NO MAPLIBRE",
      gpsSource: "NAVEGADOR / DEMO, NO SENSOR FISICO"
    },
    teams: [
      { id: "alpha", name: "EQUIPO ALFA", role: "busqueda", members: 4, status: "READY" },
      { id: "bravo", name: "EQUIPO BRAVO", role: "apoyo", members: 4, status: "READY" },
      { id: "coord", name: "COORDINACION", role: "mando", members: 4, status: "READY" }
    ],
    networks: {
      primary: "HALOW_IP",
      backup: "LORA",
      backhaul: "5G_SATELLITE",
      policy: "AUTO_FAILOVER_CRITICAL_ONLY"
    },
    security: {
      mode: "LOCAL_ONLY",
      requireLocalAuth: true,
      requireCsrf: true,
      allowDemoSensors: true,
      allowRealHardware: false
    },
    validation: {
      ok: false,
      checks: {},
      warnings: ["mission_not_validated"],
      errors: []
    },
    updatedAt: now(),
    updatedBy: "system",
    validatedAt: null,
    validatedBy: null,
    activatedAt: null,
    activatedBy: null
  };
}

export function validateMission(config) {
  const checks = {
    identity: Boolean(config.identity.name && config.identity.code && config.identity.operationType),
    timeWindow: Date.parse(config.timeZone.startsAt) < Date.parse(config.timeZone.endsAt),
    area: validLat(config.area.center.lat) && validLon(config.area.center.lon) && config.area.radiusKm > 0,
    teams: Array.isArray(config.teams) && config.teams.length > 0 && config.teams.every((team) => team.name && team.members > 0),
    networks: Boolean(config.networks.primary && config.networks.backup),
    security: config.security.requireLocalAuth === true && config.security.requireCsrf === true
  };
  const errors = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([name]) => `invalid_${name}`);
  const warnings = [];
  if (config.security.allowDemoSensors) warnings.push("demo_sensors_enabled");
  if (!config.security.allowRealHardware) warnings.push("real_hardware_blocked");
  return { ok: errors.length === 0, checks, warnings, errors, checkedAt: now() };
}

function normalizeConfig(input) {
  const base = defaultMissionConfig();
  const merged = deepMerge(base, sanitizePatch(input));
  merged.status = STATUS.includes(merged.status) ? merged.status : "DRAFT";
  merged.area.center.lat = Number(merged.area.center.lat);
  merged.area.center.lon = Number(merged.area.center.lon);
  merged.area.radiusKm = Number(merged.area.radiusKm);
  merged.teams = Array.isArray(merged.teams) ? merged.teams.map(normalizeTeam).slice(0, 24) : base.teams;
  merged.validation = validateMission(merged);
  return merged;
}

function normalizeTeam(team) {
  return {
    id: String(team.id ?? team.name ?? "team").slice(0, 40),
    name: String(team.name ?? "EQUIPO").slice(0, 80),
    role: String(team.role ?? "operacion").slice(0, 40),
    members: clampInt(team.members, 1, 99),
    status: String(team.status ?? "READY").slice(0, 24)
  };
}

function sanitizePatch(value) {
  if (Array.isArray(value)) return value.map(sanitizePatch);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !["__proto__", "constructor", "prototype"].includes(key))
      .map(([key, entry]) => [key, sanitizePatch(entry)])
  );
}

function deepMerge(left, right) {
  if (Array.isArray(right)) return right.map(sanitizePatch);
  if (!right || typeof right !== "object") return right ?? left;
  const output = { ...left };
  for (const [key, value] of Object.entries(right)) {
    output[key] = left?.[key] && typeof left[key] === "object" && !Array.isArray(left[key])
      ? deepMerge(left[key], value)
      : sanitizePatch(value);
  }
  return output;
}

function validLat(value) {
  return Number.isFinite(value) && value >= -90 && value <= 90;
}

function validLon(value) {
  return Number.isFinite(value) && value >= -180 && value <= 180;
}

function clampInt(value, min, max) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return min;
  return Math.min(max, Math.max(min, parsed));
}

function now() {
  return new Date().toISOString();
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
