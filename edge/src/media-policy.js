export const MEDIA_KIND = Object.freeze({
  PTT_AUDIO: "PTT_AUDIO",
  VIDEO_CALL: "VIDEO_CALL",
  DRONE_VIDEO: "DRONE_VIDEO"
});

export const MEDIA_SESSION_STATUS = Object.freeze({
  REQUESTED: "REQUESTED",
  ACTIVE: "ACTIVE",
  ENDED: "ENDED",
  REJECTED: "REJECTED"
});

export const VIDEO_SOURCE_STATES = Object.freeze([
  "REAL",
  "SIMULATED",
  "DEMO",
  "PLAN",
  "STALE",
  "LOST",
  "OFFLINE"
]);

export const VIDEO_SOURCE_THRESHOLDS = Object.freeze({ staleMs: 15_000, lostMs: 60_000 });

export const VIDEO_TRANSPORT_POLICY = Object.freeze({
  mode: "SIGNALING_ONLY",
  primaryTransport: "HALOW_IP",
  backupTransport: "LORA_CONTROL_ONLY",
  allowedMediaTransports: ["HALOW_IP", "BACKHAUL"],
  disallowedMediaTransports: ["LORA"],
  loraFallback: ["SOS", "TEXT", "POSITION", "ACK"],
  safeDegradation: [
    "FREEZE_LAST_FRAME",
    "STOP_MEDIA_PLANE",
    "KEEP_LORA_CRITICAL_MESSAGES",
    "LOG_LOCAL_EVENT"
  ],
  mediaPlaneActive: false,
  operatorNotice: "LoRa is control fallback only; video requires an IP transport."
});

export function buildVideoSourceStatus(input = {}, { now = Date.now() } = {}) {
  const sourceType = String(input.sourceType ?? "OFFLINE").toUpperCase();
  if (!VIDEO_SOURCE_STATES.includes(sourceType)) throw new Error("invalid_video_source_type");
  const observedAt = input.observedAt ? new Date(input.observedAt).toISOString() : null;
  const ageMs = observedAt ? Math.max(0, now - Date.parse(observedAt)) : null;
  let state = sourceType;
  if (sourceType === "REAL") {
    if (input.connected !== true || ageMs == null || ageMs > VIDEO_SOURCE_THRESHOLDS.lostMs) state = "LOST";
    else if (ageMs > VIDEO_SOURCE_THRESHOLDS.staleMs) state = "STALE";
  }
  const realMetrics = sourceType === "REAL" && state === "REAL";
  return {
    contractVersion: "video-source-v1",
    id: String(input.id ?? "").slice(0, 80),
    identity: String(input.identity ?? "Fuente sin identidad").slice(0, 100),
    sourceType,
    state,
    origin: String(input.origin ?? "NONE").slice(0, 100),
    protocol: String(input.protocol ?? "NONE").toUpperCase().slice(0, 40),
    observedAt,
    ageMs,
    transport: String(input.transport ?? "NONE").toUpperCase().slice(0, 40),
    encrypted: realMetrics ? input.encrypted === true : null,
    localRecording: input.localRecording === true ? "ACTIVE" : "OFF",
    resolution: realMetrics ? nullableText(input.resolution, 24) : null,
    latencyMs: realMetrics ? finiteOrNull(input.latencyMs) : null,
    bitrateKbps: realMetrics ? finiteOrNull(input.bitrateKbps) : null,
    packetLossPercent: realMetrics ? finiteOrNull(input.packetLossPercent) : null,
    cameraEntityId: nullableText(input.cameraEntityId, 80),
    mapEligible: realMetrics && Boolean(input.cameraEntityId),
    degradationReason: state === "STALE"
      ? "telemetry_stale"
      : state === "LOST"
        ? "source_lost"
        : sourceType === "DEMO" || sourceType === "SIMULATED"
          ? "non_operational_source"
          : sourceType === "OFFLINE"
            ? "source_offline"
            : null
  };
}

export function defaultVideoSources() {
  return [buildVideoSourceStatus({
    id: "video-demo-local",
    identity: "Fuente sintetica local",
    sourceType: "DEMO",
    origin: "TRILYNK_TEST_FIXTURE",
    protocol: "NONE",
    transport: "LOCAL",
    connected: true,
    localRecording: false
  })];
}

export function validateMediaRequest(request) {
  if (!Object.values(MEDIA_KIND).includes(request.kind)) {
    return { ok: false, reason: "unsupported_media_kind" };
  }
  if (!request.operatorId || request.operatorId.length > 64) {
    return { ok: false, reason: "invalid_operator_id" };
  }
  if (request.transportType === "LORA") {
    return { ok: false, reason: "media_not_allowed_over_lora" };
  }
  if (!["HALOW_IP", "BACKHAUL"].includes(request.transportType)) {
    return { ok: false, reason: "media_requires_ip_transport" };
  }
  if (request.kind === MEDIA_KIND.DRONE_VIDEO) {
    return { ok: false, reason: "media_kind_not_implemented_in_phase_7" };
  }
  return { ok: true };
}

export function createMediaSession(request, now = new Date().toISOString()) {
  const validation = validateMediaRequest(request);
  const base = {
    id: `media-${cryptoRandomId()}`,
    kind: request.kind,
    operatorId: request.operatorId,
    transportType: request.transportType,
    createdAt: now,
    updatedAt: now
  };
  if (!validation.ok) {
    return {
      ...base,
      status: MEDIA_SESSION_STATUS.REJECTED,
      rejectReason: validation.reason
    };
  }
  return {
    ...base,
    status: MEDIA_SESSION_STATUS.REQUESTED,
    codec: request.kind === MEDIA_KIND.PTT_AUDIO ? "opus-placeholder" : "video-signaling-placeholder",
    encrypted: false,
    mediaPlane: "not-started"
  };
}

export function activateSession(session, now = new Date().toISOString()) {
  if (session.status !== MEDIA_SESSION_STATUS.REQUESTED) {
    throw new Error("only requested sessions can be activated");
  }
  return {
    ...session,
    status: MEDIA_SESSION_STATUS.ACTIVE,
    updatedAt: now
  };
}

export function endSession(session, now = new Date().toISOString()) {
  if (![MEDIA_SESSION_STATUS.REQUESTED, MEDIA_SESSION_STATUS.ACTIVE].includes(session.status)) {
    throw new Error("session cannot be ended from current state");
  }
  return {
    ...session,
    status: MEDIA_SESSION_STATUS.ENDED,
    updatedAt: now
  };
}

function cryptoRandomId() {
  return crypto.randomUUID();
}

function finiteOrNull(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function nullableText(value, max) {
  const normalized = String(value ?? "").trim();
  return normalized ? normalized.slice(0, max) : null;
}
import crypto from "node:crypto";
