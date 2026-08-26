export const ENTITY_CONTRACT_VERSION = "operational-entity-v1";

export const ENTITY_TYPES = Object.freeze([
  "WAYPOINT",
  "CHECKPOINT",
  "TEAM",
  "RELAY",
  "OPERATOR",
  "VEHICLE",
  "SENSOR",
  "ASSET"
]);

export const ENTITY_SOURCES = Object.freeze(["GPS", "COT", "MANUAL", "PLAN", "SIMULATION"]);
export const ENTITY_STATES = Object.freeze(["LIVE", "STALE", "LOST", "PLAN", "DEMO", "OFFLINE"]);
export const ENTITY_THRESHOLDS = Object.freeze({ liveMs: 30_000, staleMs: 120_000, futureToleranceMs: 30_000 });

const ID_PATTERN = /^[a-z0-9][a-z0-9:._-]{2,79}$/i;

export function normalizeOperationalEntity(input = {}, {
  actor = "system",
  missionId = input.missionId,
  now = Date.now()
} = {}) {
  const id = text(input.id, 80);
  const name = text(input.name, 80);
  const type = enumValue(input.type, ENTITY_TYPES, "invalid_entity_type");
  const source = enumValue(input.source, ENTITY_SOURCES, "invalid_entity_source");
  const normalizedMissionId = text(missionId, 80);
  if (!ID_PATTERN.test(id)) throw new Error("invalid_entity_id");
  if (!name) throw new Error("entity_name_required");
  if (!normalizedMissionId) throw new Error("mission_id_required");

  const lat = coordinate(input.lat, -90, 90, "invalid_entity_latitude");
  const lon = coordinate(input.lon, -180, 180, "invalid_entity_longitude");
  const observedAt = timestamp(input.observedAt ?? input.timestamp, "entity_observed_at_required");
  const observedMs = Date.parse(observedAt);
  if (observedMs > now + ENTITY_THRESHOLDS.futureToleranceMs) throw new Error("entity_timestamp_in_future");
  const accuracy = optionalNumber(input.accuracy, 0, 100_000, "invalid_entity_accuracy", 1);
  if (source === "GPS" && accuracy == null) throw new Error("gps_entity_accuracy_required");

  const entity = {
    contractVersion: ENTITY_CONTRACT_VERSION,
    id,
    missionId: normalizedMissionId,
    name,
    type,
    source,
    lat,
    lon,
    accuracy,
    observedAt,
    confirmedAt: timestamp(input.confirmedAt ?? observedAt, "invalid_entity_confirmation"),
    heading: optionalNumber(input.heading, 0, 360, "invalid_entity_heading", 1),
    speed: optionalNumber(input.speed, 0, 1_000, "invalid_entity_speed", 2),
    confidence: normalizeConfidence(input.confidence),
    transport: text(input.transport ?? sourceTransport(source), 32).toUpperCase(),
    actor: text(actor, 80),
    observationId: text(input.observationId ?? input.idempotencyKey, 120),
    evidence: normalizeEvidence(input.evidence),
    requestedState: ENTITY_STATES.includes(String(input.status).toUpperCase())
      ? String(input.status).toUpperCase()
      : null
  };
  entity.status = evaluateOperationalEntityState(entity, { now });
  entity.ageMs = Math.max(0, now - observedMs);
  return entity;
}

export function evaluateOperationalEntityState(entity, { now = Date.now() } = {}) {
  if (entity.source === "PLAN" || entity.source === "MANUAL") return "PLAN";
  if (entity.source === "SIMULATION") return "DEMO";
  if (entity.requestedState === "OFFLINE") return "OFFLINE";
  const observedMs = Date.parse(entity.observedAt);
  if (!Number.isFinite(observedMs)) return "LOST";
  const ageMs = Math.max(0, now - observedMs);
  if (ageMs <= ENTITY_THRESHOLDS.liveMs) return "LIVE";
  if (ageMs <= ENTITY_THRESHOLDS.staleMs) return "STALE";
  return "LOST";
}

export function planEntitiesFromMissionPlan(plan, missionId) {
  return (plan?.waypoints ?? []).map((point) => ({
    contractVersion: ENTITY_CONTRACT_VERSION,
    id: `plan:${plan.id}:${point.id}`,
    missionId,
    name: point.label,
    type: point.role === "CHECKPOINT" || point.role === "RISK" ? "CHECKPOINT" : "WAYPOINT",
    source: "PLAN",
    status: "PLAN",
    lat: Number(point.lat),
    lon: Number(point.lon),
    accuracy: null,
    observedAt: plan.updatedAt,
    confirmedAt: null,
    heading: null,
    speed: null,
    confidence: { score: 0, label: "NINGUNA", pntStatus: "PLAN" },
    transport: "NONE",
    actor: plan.updatedBy ?? "system",
    ageMs: Math.max(0, Date.now() - Date.parse(plan.updatedAt)),
    revision: plan.revision,
    evidence: { planId: plan.id, role: point.role },
    history: []
  }));
}

function normalizeConfidence(value) {
  const source = value && typeof value === "object" ? value : {};
  const score = optionalNumber(source.score, 0, 100, "invalid_entity_confidence", 0) ?? 0;
  return {
    score,
    label: text(source.label ?? (score >= 80 ? "ALTA" : score >= 50 ? "MEDIA" : score > 0 ? "BAJA" : "NINGUNA"), 20).toUpperCase(),
    pntStatus: text(source.pntStatus ?? "REAL_UNVERIFIED", 32).toUpperCase()
  };
}

function normalizeEvidence(value) {
  const source = value && typeof value === "object" ? value : {};
  return {
    deviceId: text(source.deviceId, 100) || null,
    cotUid: text(source.cotUid, 160) || null,
    gatewayId: text(source.gatewayId, 100) || null,
    certificateFingerprint: text(source.certificateFingerprint, 128) || null,
    gatewayVerified: source.gatewayVerified === true,
    permission: text(source.permission, 40) || null
  };
}

function sourceTransport(source) {
  if (source === "COT") return "COT_TAK";
  if (source === "GPS") return "LOCAL";
  return "NONE";
}

function coordinate(value, min, max, error) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) throw new Error(error);
  return Math.round(number * 1_000_000) / 1_000_000;
}

function optionalNumber(value, min, max, error, decimals) {
  if (value == null || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) throw new Error(error);
  const factor = 10 ** decimals;
  return Math.round(number * factor) / factor;
}

function timestamp(value, error) {
  if (!value) throw new Error(error);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(error);
  return date.toISOString();
}

function enumValue(value, allowed, error) {
  const normalized = String(value ?? "").toUpperCase();
  if (!allowed.includes(normalized)) throw new Error(error);
  return normalized;
}

function text(value, max) {
  return String(value ?? "").trim().slice(0, max);
}
