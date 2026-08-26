export const COMMUNICATIONS_POLICY_VERSION = "communications-capability-router-v1";

export const PAYLOAD_KIND = Object.freeze({
  SOS: "SOS",
  POSITION: "POSITION",
  TEXT: "TEXT",
  COT: "COT",
  FILE: "FILE",
  AUDIO_PTT: "AUDIO_PTT",
  VIDEO: "VIDEO",
  DRONE_CONTROL: "DRONE_CONTROL"
});

const PAYLOAD_ORDER = Object.freeze(Object.values(PAYLOAD_KIND));

export function evaluateCommunicationsArchitecture({
  ipStatus,
  loraStatus,
  mediaStatus,
  backhaulConfigured = false,
  pnt,
  now = Date.now()
} = {}) {
  const transports = buildTransports({ ipStatus, loraStatus, mediaStatus, backhaulConfigured, now });
  const routes = Object.fromEntries(PAYLOAD_ORDER.map((payload) => [
    payload,
    decidePayloadRoute(payload, transports, normalizePnt(pnt))
  ]));
  const pntObservation = normalizePnt(pnt);
  const operational = Object.values(routes).filter((route) => route.status !== "BLOCKED").length;
  const blocked = PAYLOAD_ORDER.length - operational;
  const physicalLinks = transports.filter((transport) => transport.validationState === "REAL_VALIDATED" && transport.available).length;
  const simulatedLinks = transports.filter((transport) => transport.validationState === "SIMULATED" && transport.available).length;
  const observedAt = new Date(now).toISOString();

  return {
    policyVersion: COMMUNICATIONS_POLICY_VERSION,
    observedAt,
    validUntil: new Date(now + 15_000).toISOString(),
    status: physicalLinks > 0 ? "OPERATIONAL" : simulatedLinks > 0 ? "SIMULATED" : "UNAVAILABLE",
    validationState: physicalLinks > 0 ? "REAL_VALIDATED" : simulatedLinks > 0 ? "SIMULATED" : "NOT_CONFIGURED",
    pnt: pntObservation,
    transports,
    routes,
    summary: {
      payloads: PAYLOAD_ORDER.length,
      operational,
      blocked,
      physicalLinks,
      simulatedLinks,
      unknownMetrics: transports.reduce((total, transport) => total + Object.values(transport.metrics).filter((value) => value == null).length, 0)
    },
    limitations: unique([
      physicalLinks === 0 && "no_physical_link_validated",
      !backhaulConfigured && "backhaul_not_configured",
      pntObservation.validationState !== "REAL_VALIDATED" && "pnt_not_physically_validated",
      "latency_capacity_signal_unknown_without_hardware_telemetry"
    ].filter(Boolean))
  };
}

export function communicationsDecisionKey(assessment) {
  return [
    assessment?.status,
    assessment?.pnt?.status,
    ...PAYLOAD_ORDER.map((payload) => `${payload}:${assessment?.routes?.[payload]?.status}:${assessment?.routes?.[payload]?.primary ?? "NONE"}`)
  ].join("|");
}

function buildTransports({ ipStatus, loraStatus, mediaStatus, backhaulConfigured, now }) {
  const ipAvailable = isReportedAvailable(ipStatus?.status);
  const loraAvailable = isReportedAvailable(loraStatus?.status);
  return [
    {
      id: "HALOW_IP",
      label: "HaLow/IP",
      configured: true,
      available: ipAvailable,
      state: ipAvailable ? "AVAILABLE_SIMULATED" : "UNAVAILABLE",
      validationState: "SIMULATED",
      provenance: ipStatus?.transportId ?? "edge-http-local",
      observedAt: observedAt(ipStatus, now),
      metrics: unknownMetrics(),
      capabilities: capabilitySet(["SOS", "POSITION", "TEXT", "COT", "FILE", "AUDIO_PTT", "VIDEO"]),
      limits: { mediaPlane: mediaStatus?.mediaPlaneActive === true ? "ACTIVE" : "SIGNALING_ONLY" }
    },
    {
      id: "LORA",
      label: "LoRa",
      configured: true,
      available: loraAvailable,
      state: loraAvailable ? "AVAILABLE_SIMULATED" : "UNAVAILABLE",
      validationState: "SIMULATED",
      provenance: loraStatus?.transportId ?? "lora-simulated",
      observedAt: observedAt(loraStatus, now),
      metrics: unknownMetrics(),
      capabilities: capabilitySet(["SOS", "POSITION", "TEXT"]),
      limits: {
        maxPayloadBytes: finiteOrNull(loraStatus?.maxPayloadBytes),
        textMode: "BRIEF",
        positionMode: "REDUCED",
        forbidden: ["FILE", "AUDIO_PTT", "VIDEO", "DRONE_CONTROL"]
      }
    },
    {
      id: "BACKHAUL_IP",
      label: "Backhaul IP",
      configured: Boolean(backhaulConfigured),
      available: false,
      state: backhaulConfigured ? "CONFIGURED_UNOBSERVED" : "NOT_CONFIGURED",
      validationState: backhaulConfigured ? "REAL_UNVERIFIED" : "NOT_CONFIGURED",
      provenance: backhaulConfigured ? "tak-gateway-configuration" : "none",
      observedAt: null,
      metrics: unknownMetrics(),
      capabilities: capabilitySet(backhaulConfigured ? ["SOS", "POSITION", "TEXT", "COT", "FILE", "AUDIO_PTT", "VIDEO"] : []),
      limits: { requiresAuthenticatedGateway: true }
    }
  ];
}

function decidePayloadRoute(payload, transports, pnt) {
  if (payload === PAYLOAD_KIND.DRONE_CONTROL) {
    return blocked(payload, "control_not_enabled_in_current_cycle");
  }
  if ([PAYLOAD_KIND.POSITION, PAYLOAD_KIND.COT].includes(payload) && ["unavailable", "conflicting"].includes(pnt.status)) {
    return blocked(payload, `pnt_${pnt.status}`);
  }

  const priority = routePriority(payload);
  const candidates = priority
    .map((id) => transports.find((transport) => transport.id === id))
    .filter((transport) => transport?.capabilities?.[payload] === true);
  const selected = candidates.find((transport) => transport.available);
  if (!selected) {
    return {
      payload,
      status: payload === PAYLOAD_KIND.VIDEO ? "BLOCKED" : "OUTBOX",
      primary: null,
      fallback: candidates.map((transport) => transport.id),
      semanticMode: payload === PAYLOAD_KIND.VIDEO ? "IMPOSSIBLE" : "DURABLE_OUTBOX",
      reasons: candidates.length ? ["no_observed_transport_available"] : ["capability_not_supported"],
      limitations: []
    };
  }

  const pntDependent = [PAYLOAD_KIND.SOS, PAYLOAD_KIND.POSITION, PAYLOAD_KIND.COT].includes(payload);
  const pntDegraded = pntDependent && ["degraded", "stale", "simulated", "unavailable", "conflicting"].includes(pnt.status);
  const semanticMode = semanticModeFor(payload, selected.id, pnt);
  return {
    payload,
    status: pntDegraded || selected.validationState !== "REAL_VALIDATED" ? "DEGRADED" : "READY",
    primary: selected.id,
    fallback: candidates.filter((transport) => transport.id !== selected.id).map((transport) => transport.id),
    semanticMode,
    reasons: unique([
      selected.validationState === "SIMULATED" && "transport_simulated",
      pntDegraded && `pnt_${pnt.status}`,
      selected.id === "LORA" && "lora_reduced_payload"
    ].filter(Boolean)),
    limitations: selected.id === "LORA" ? ["max_180_bytes", "no_media", "no_files", "no_control"] : []
  };
}

function routePriority(payload) {
  if ([PAYLOAD_KIND.SOS, PAYLOAD_KIND.POSITION, PAYLOAD_KIND.TEXT].includes(payload)) {
    return ["HALOW_IP", "BACKHAUL_IP", "LORA"];
  }
  return ["HALOW_IP", "BACKHAUL_IP"];
}

function semanticModeFor(payload, transportId, pnt) {
  if (transportId === "LORA") {
    if (payload === PAYLOAD_KIND.SOS) return pnt.status === "unavailable" ? "SOS_MINIMAL_WITHOUT_POSITION" : "SOS_MINIMAL";
    if (payload === PAYLOAD_KIND.POSITION) return "POSITION_REDUCED";
    return "TEXT_BRIEF";
  }
  if (payload === PAYLOAD_KIND.SOS && pnt.status === "unavailable") return "SOS_WITHOUT_POSITION";
  if ([PAYLOAD_KIND.POSITION, PAYLOAD_KIND.COT].includes(payload) && ["degraded", "stale", "simulated"].includes(pnt.status)) return "POSITION_WITH_PNT_WARNING";
  return "FULL";
}

function normalizePnt(pnt) {
  const status = String(pnt?.status ?? "unavailable").toLowerCase();
  return {
    status: ["trusted", "degraded", "stale", "conflicting", "unavailable", "simulated"].includes(status) ? status : "unavailable",
    score: finiteOrNull(pnt?.score),
    confidence: String(pnt?.confidence ?? "NINGUNA").slice(0, 20),
    validationState: String(pnt?.validationState ?? "REAL_UNVERIFIED").slice(0, 30),
    assessedAt: validIsoOrNull(pnt?.assessedAt),
    positionAvailable: pnt?.position?.available === true || pnt?.positionAvailable === true,
    positionStale: pnt?.position?.stale === true || pnt?.positionStale === true,
    horizontalUncertaintyMeters: finiteOrNull(pnt?.uncertainty?.horizontalMeters ?? pnt?.horizontalUncertaintyMeters)
  };
}

function blocked(payload, reason) {
  return { payload, status: "BLOCKED", primary: null, fallback: [], semanticMode: "IMPOSSIBLE", reasons: [reason], limitations: [] };
}

function capabilitySet(enabled) {
  return Object.fromEntries(PAYLOAD_ORDER.map((payload) => [payload, enabled.includes(payload)]));
}

function unknownMetrics() {
  return { latencyMs: null, capacityMbps: null, rssiDbm: null, snrDb: null, packetLossPercent: null };
}

function observedAt(status, now) {
  return validIsoOrNull(status?.observedAt) ?? new Date(now).toISOString();
}

function validIsoOrNull(value) {
  const parsed = Date.parse(value ?? "");
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function finiteOrNull(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function isReportedAvailable(value) {
  return ["CONNECTED", "AVAILABLE"].includes(String(value ?? "").toUpperCase());
}

function unique(values) {
  return [...new Set(values)];
}
