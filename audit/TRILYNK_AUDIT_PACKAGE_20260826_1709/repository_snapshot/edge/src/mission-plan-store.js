import fs from "node:fs/promises";
import path from "node:path";
import { nowIso } from "./domain.js";

const STATUS = ["DRAFT", "VALIDATED", "PUBLISHED"];

export class MissionPlanStore {
  constructor({ filePath = null, initialPlan = null } = {}) {
    this.filePath = filePath;
    this.plan = normalizePlan(migrateLegacyDemoPlan(initialPlan ?? defaultMissionPlan()));
  }

  async init() {
    if (!this.filePath) return;
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      const stored = JSON.parse(await fs.readFile(this.filePath, "utf8"));
      const migrated = migrateLegacyDemoPlan(stored);
      this.plan = normalizePlan(migrated);
      if (migrated !== stored) await this.save();
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await this.save();
    }
  }

  get() {
    return clone(this.plan);
  }

  async update(patch, { updatedBy = "system" } = {}) {
    const next = normalizePlan(deepMerge(this.plan, sanitizePatch(patch)));
    next.revision = this.plan.revision + 1;
    next.status = "DRAFT";
    next.validation = validatePlan(next);
    next.updatedAt = nowIso();
    next.updatedBy = updatedBy;
    next.publishedAt = null;
    next.publishedBy = null;
    next.lastCotUid = null;
    this.plan = next;
    await this.save();
    return { ok: true, plan: this.get() };
  }

  async validate({ updatedBy = "system" } = {}) {
    const validation = validatePlan(this.plan);
    this.plan = {
      ...this.plan,
      status: validation.ok ? "VALIDATED" : "DRAFT",
      validation,
      updatedAt: nowIso(),
      updatedBy
    };
    await this.save();
    return { ok: validation.ok, plan: this.get(), validation };
  }

  async markPublished({ uid, updatedBy = "system" } = {}) {
    this.plan = {
      ...this.plan,
      status: "PUBLISHED",
      lastCotUid: uid,
      publishedAt: nowIso(),
      publishedBy: updatedBy,
      updatedAt: nowIso(),
      updatedBy
    };
    await this.save();
    return { ok: true, plan: this.get() };
  }

  async save() {
    if (!this.filePath) return;
    await fs.writeFile(this.filePath, JSON.stringify(this.plan, null, 2));
  }
}

export function defaultMissionPlan() {
  return {
    version: 2,
    revision: 1,
    id: "unconfigured-plan",
    status: "DRAFT",
    name: "SIN PLAN",
    description: "",
    metrics: {
      distanceKm: 0,
      estimatedMinutes: null,
      elevationGainM: 0,
      elevationSource: "NOT_AVAILABLE",
      risk: "NO_EVALUADO"
    },
    waypoints: [],
    coverageZones: [],
    validation: { ok: false, checks: {}, warnings: ["plan_not_validated"], errors: [] },
    lastCotUid: null,
    updatedAt: nowIso(),
    updatedBy: "system",
    publishedAt: null,
    publishedBy: null
  };
}

const LEGACY_DEMO_WAYPOINTS = Object.freeze([
  ["wp-1", "Inicio ruta norte", <REDACTED_COORDINATE>, <REDACTED_COORDINATE>, "START"],
  ["wp-2", "Mirador alto", <REDACTED_COORDINATE>, <REDACTED_COORDINATE>, "CHECKPOINT"],
  ["wp-3", "Ingreso quebrada", <REDACTED_COORDINATE>, <REDACTED_COORDINATE>, "RISK"],
  ["wp-4", "Extraccion", <REDACTED_COORDINATE>, <REDACTED_COORDINATE>, "END"]
]);

export function migrateLegacyDemoPlan(input) {
  if (!isLegacyDemoPlan(input)) return input;
  return {
    ...defaultMissionPlan(),
    revision: Math.max(1, Number.parseInt(input.revision ?? 1, 10) || 1),
    updatedAt: nowIso(),
    updatedBy: "system:gate-15.2-legacy-demo-removed"
  };
}

export function isLegacyDemoPlan(input) {
  const points = Array.isArray(input?.waypoints) ? input.waypoints : [];
  const zones = Array.isArray(input?.coverageZones) ? input.coverageZones : [];
  if (input?.id !== "route-north" || input?.name !== "RUTA NORTE" || input?.updatedBy !== "system") return false;
  if (points.length !== LEGACY_DEMO_WAYPOINTS.length) return false;
  if (zones.length !== 1 || zones[0]?.id !== "coverage-north") return false;
  return points.every((point, index) => {
    const [id, label, lat, lon, role] = LEGACY_DEMO_WAYPOINTS[index];
    return point?.id === id
      && point?.label === label
      && Number(point?.lat) === lat
      && Number(point?.lon) === lon
      && point?.role === role;
  });
}

export function validatePlan(plan) {
  const waypoints = Array.isArray(plan.waypoints) ? plan.waypoints : [];
  const waypointIds = waypoints.map((point) => point.id);
  const checks = {
    identity: Boolean(plan.id && plan.name),
    waypoints: waypoints.length >= 2 && waypoints.every(validWaypoint),
    waypointIds: waypointIds.length === new Set(waypointIds).size,
    routeRoles: waypoints.some((point) => point.role === "START") && waypoints.some((point) => point.role === "END"),
    coverage: Array.isArray(plan.coverageZones) && plan.coverageZones.every(validCoverage),
    metrics: Number.isFinite(plan.metrics.distanceKm) && plan.metrics.distanceKm > 0
  };
  const errors = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([name]) => `invalid_${name}`);
  const warnings = [];
  if (!plan.coverageZones.length) warnings.push("coverage_not_configured");
  if (plan.status !== "PUBLISHED") warnings.push("cot_not_published");
  return { ok: errors.length === 0, checks, warnings, errors, checkedAt: nowIso() };
}

export function planToCot(plan, { missionCode = "TRILYNK", actor = "system", time = nowIso() } = {}) {
  const validation = validatePlan(plan);
  if (!validation.ok) {
    return { ok: false, error: "plan_validation_failed", validation };
  }
  const uid = `trilynk-plan-${sanitizeUid(missionCode)}-${sanitizeUid(plan.id)}-${Date.parse(time)}`;
  const first = plan.waypoints[0];
  const stale = new Date(Date.parse(time) + 6 * 60 * 60 * 1000).toISOString();
  const detail = [
    `<contact callsign="${escapeXml(plan.name)}"/>`,
    `<remarks>${escapeXml(plan.description)} / publishedBy=${escapeXml(actor)}</remarks>`,
    `<__route distanceKm="${plan.metrics.distanceKm}" risk="${escapeXml(plan.metrics.risk)}">`,
    ...plan.waypoints.map((point, index) => `<point index="${index + 1}" id="${escapeXml(point.id)}" label="${escapeXml(point.label)}" lat="${point.lat}" lon="${point.lon}" role="${escapeXml(point.role)}"/>`),
    `</__route>`
  ].join("");
  const cot = `<event version="2.0" uid="${uid}" type="b-m-p-s-p-loc" time="${time}" start="${time}" stale="${stale}" how="m-g"><point lat="${first.lat}" lon="${first.lon}" hae="0" ce="25" le="25"/><detail>${detail}</detail></event>`;
  return { ok: true, uid, cot };
}

function normalizePlan(input) {
  const base = defaultMissionPlan();
  const merged = deepMerge(base, sanitizePatch(input));
  merged.status = STATUS.includes(merged.status) ? merged.status : "DRAFT";
  merged.revision = Math.max(1, Number.parseInt(merged.revision ?? base.revision, 10) || 1);
  merged.id = String(merged.id ?? base.id).slice(0, 60);
  merged.name = String(merged.name ?? base.name).slice(0, 80);
  merged.description = String(merged.description ?? "").slice(0, 240);
  merged.metrics = {
    distanceKm: numberOr(base.metrics.distanceKm, merged.metrics?.distanceKm),
    estimatedMinutes: positiveIntegerOrNull(merged.metrics?.estimatedMinutes),
    elevationGainM: Math.max(0, Number.parseInt(merged.metrics?.elevationGainM ?? base.metrics.elevationGainM, 10)),
    elevationSource: String(merged.metrics?.elevationSource ?? base.metrics.elevationSource).slice(0, 24),
    risk: String(merged.metrics?.risk ?? base.metrics.risk).slice(0, 24)
  };
  merged.waypoints = Array.isArray(merged.waypoints) ? merged.waypoints.map(normalizeWaypoint).slice(0, 64) : base.waypoints;
  merged.coverageZones = Array.isArray(merged.coverageZones) ? merged.coverageZones.map(normalizeCoverage).slice(0, 16) : base.coverageZones;
  const routeDistance = routeDistanceKm(merged.waypoints);
  merged.metrics.distanceKm = routeDistance;
  merged.metrics.estimatedMinutes = routeDistance > 0 ? Math.max(1, Math.round((routeDistance / 4) * 60)) : null;
  merged.validation = validatePlan(merged);
  return merged;
}

function normalizeWaypoint(point) {
  return {
    id: String(point.id ?? point.label ?? "wp").slice(0, 50),
    label: String(point.label ?? "Punto").slice(0, 80),
    lat: round(Number(point.lat)),
    lon: round(Number(point.lon)),
    role: String(point.role ?? "CHECKPOINT").slice(0, 30)
  };
}

function normalizeCoverage(zone) {
  return {
    id: String(zone.id ?? zone.label ?? "coverage").slice(0, 50),
    label: String(zone.label ?? "Cobertura").slice(0, 80),
    center: {
      lat: round(Number(zone.center?.lat)),
      lon: round(Number(zone.center?.lon))
    },
    radiusKm: numberOr(1, zone.radiusKm),
    transport: String(zone.transport ?? "HALOW_IP").slice(0, 40)
  };
}

function validWaypoint(point) {
  return Boolean(point.label) && validLat(point.lat) && validLon(point.lon);
}

function validCoverage(zone) {
  return validLat(zone.center.lat) && validLon(zone.center.lon) && zone.radiusKm > 0;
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

function numberOr(fallback, value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function positiveIntegerOrNull(value) {
  if (value == null || value === "") return null;
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function round(value) {
  return Math.round(value * 100000) / 100000;
}

export function routeDistanceKm(points = []) {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    total += haversineKm(points[index - 1], points[index]);
  }
  return Math.round(total * 100) / 100;
}

function haversineKm(left, right) {
  if (!validWaypoint(left) || !validWaypoint(right)) return 0;
  const radiusKm = 6371.0088;
  const toRadians = (value) => Number(value) * Math.PI / 180;
  const leftLat = toRadians(left.lat);
  const rightLat = toRadians(right.lat);
  const deltaLat = rightLat - leftLat;
  const deltaLon = toRadians(right.lon) - toRadians(left.lon);
  const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(leftLat) * Math.cos(rightLat) * Math.sin(deltaLon / 2) ** 2;
  return 2 * radiusKm * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function sanitizeUid(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "mission";
}

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("\"", "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
