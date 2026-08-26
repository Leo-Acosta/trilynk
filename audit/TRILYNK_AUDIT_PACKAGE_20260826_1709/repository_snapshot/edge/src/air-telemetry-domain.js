import { normalizeOperationalEntity } from "./operational-entity-domain.js";

export const AIR_TELEMETRY_CONTRACT_VERSION = "air-telemetry-v1";
export const AIR_TELEMETRY_THRESHOLDS = Object.freeze({ liveMs: 15_000, staleMs: 60_000, futureToleranceMs: 30_000 });
export const AIR_SOURCE_TYPES = Object.freeze(["GPS", "COT", "MAVLINK", "SIMULATION", "DEMO", "OFFLINE"]);

export function normalizeAirTelemetry(input = {}, { now = Date.now() } = {}) {
  const source = String(input.source ?? (input.mode === "SIMULATED" ? "SIMULATION" : "OFFLINE")).toUpperCase();
  if (!AIR_SOURCE_TYPES.includes(source)) throw new Error("invalid_air_source");
  const observedAt = validTimestamp(input.observedAt ?? input.lastUpdatedAt, now);
  const ageMs = observedAt ? Math.max(0, now - Date.parse(observedAt)) : null;
  const connected = input.connected === true;
  let state = "OFFLINE";
  if (["SIMULATION", "DEMO"].includes(source)) state = "DEMO";
  else if (source !== "OFFLINE" && connected && ageMs != null && ageMs <= AIR_TELEMETRY_THRESHOLDS.liveMs) state = "LIVE";
  else if (source !== "OFFLINE" && connected && ageMs != null && ageMs <= AIR_TELEMETRY_THRESHOLDS.staleMs) state = "STALE";
  else if (source !== "OFFLINE") state = "LOST";

  const point = validPoint(input.point) ? {
    lat: round(input.point.lat, 6),
    lon: round(input.point.lon, 6),
    alt: finiteOrNull(input.point.alt)
  } : null;
  const operationalMapEligible = state === "LIVE" && ["GPS", "COT", "MAVLINK"].includes(source) && point != null;
  return {
    contractVersion: AIR_TELEMETRY_CONTRACT_VERSION,
    vehicleId: String(input.vehicleId ?? "").slice(0, 80),
    source,
    adapterId: String(input.adapterId ?? "unconfigured").slice(0, 100),
    protocol: String(input.protocol ?? "NONE").toUpperCase().slice(0, 40),
    mode: String(input.mode ?? (source === "SIMULATION" ? "SIMULATED" : "UNKNOWN")).toUpperCase().slice(0, 32),
    state,
    connected,
    armed: input.armed === true,
    point,
    accuracy: finiteOrNull(input.accuracy),
    heading: boundedOrNull(input.heading, 0, 360),
    speed: finiteOrNull(input.speed),
    verticalSpeed: finiteOrNull(input.verticalSpeed),
    batteryPercent: boundedOrNull(input.batteryPercent, 0, 100),
    observedAt,
    lastUpdatedAt: observedAt,
    ageMs,
    pnt: normalizePnt(input.pnt),
    link: normalizeLink(input.link),
    operationalMapEligible,
    degradationReason: state === "STALE"
      ? "telemetry_stale"
      : state === "LOST"
        ? "telemetry_lost"
        : state === "DEMO"
          ? "simulation_not_operational"
          : state === "OFFLINE"
            ? "source_offline"
            : null
  };
}

export function airEntityProjection(telemetry, { missionId = "mission-default", now = Date.now() } = {}) {
  const normalized = normalizeAirTelemetry(telemetry, { now });
  if (!normalized.point) return null;
  const entity = normalizeOperationalEntity({
    id: `air:${normalized.vehicleId || "unknown"}`,
    name: normalized.vehicleId || "Air sin identidad",
    type: "VEHICLE",
    source: normalized.source === "SIMULATION" || normalized.source === "DEMO" ? "SIMULATION" : normalized.source === "COT" ? "COT" : "GPS",
    missionId,
    lat: normalized.point.lat,
    lon: normalized.point.lon,
    accuracy: normalized.accuracy,
    observedAt: normalized.observedAt,
    heading: normalized.heading,
    speed: normalized.speed,
    transport: normalized.link.transport,
    status: normalized.state,
    evidence: { deviceId: normalized.adapterId },
    confidence: normalized.pnt
  }, { missionId, now });
  return { ...entity, operationalMapEligible: normalized.operationalMapEligible };
}

function validTimestamp(value, now) {
  if (!value) return null;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new Error("invalid_air_timestamp");
  if (parsed > now + AIR_TELEMETRY_THRESHOLDS.futureToleranceMs) throw new Error("air_timestamp_in_future");
  return new Date(parsed).toISOString();
}

function validPoint(point) {
  return point && Number.isFinite(Number(point.lat)) && Number.isFinite(Number(point.lon)) && Number(point.lat) >= -90 && Number(point.lat) <= 90 && Number(point.lon) >= -180 && Number(point.lon) <= 180;
}

function normalizePnt(value) {
  return {
    score: boundedOrNull(value?.score, 0, 100) ?? 0,
    label: String(value?.label ?? "NINGUNA").toUpperCase().slice(0, 20),
    pntStatus: String(value?.pntStatus ?? "UNVERIFIED").toUpperCase().slice(0, 32)
  };
}

function normalizeLink(value) {
  return {
    state: String(value?.state ?? "UNOBSERVED").toUpperCase().slice(0, 32),
    transport: String(value?.transport ?? "NONE").toUpperCase().slice(0, 32),
    lastConfirmedAt: value?.lastConfirmedAt ? new Date(value.lastConfirmedAt).toISOString() : null
  };
}

function boundedOrNull(value, min, max) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : null;
}

function finiteOrNull(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function round(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(Number(value) * factor) / factor;
}
