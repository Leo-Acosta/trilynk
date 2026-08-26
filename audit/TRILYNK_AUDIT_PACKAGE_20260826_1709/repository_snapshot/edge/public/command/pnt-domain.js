const PNT_POLICY = Object.freeze({
  version: "pnt-confidence-v1",
  gpsStaleMs: 15_000,
  gpsLostMs: 45_000,
  compassStaleMs: 3_000,
  compassLostMs: 10_000,
  timeStaleMs: 30_000,
  timeLostMs: 90_000,
  clockConflictMs: 5_000,
  courseConflictDeg: 60,
  minimumCourseSpeedMps: 0.8,
  uncertaintyGrowthMps: 1.5
});

export const PNT_STATUS = Object.freeze({
  TRUSTED: "trusted",
  DEGRADED: "degraded",
  STALE: "stale",
  CONFLICTING: "conflicting",
  UNAVAILABLE: "unavailable",
  SIMULATED: "simulated"
});

export function evaluatePntConfidence({ gps, compass, time, now = Date.now(), policy = {} } = {}) {
  const rules = { ...PNT_POLICY, ...policy };
  const position = evaluatePosition(gps, now, rules);
  const navigation = evaluateNavigation(compass, gps, now, rules);
  const timing = evaluateTiming(time, now, rules);
  const reasons = [...position.reasons, ...navigation.reasons, ...timing.reasons];
  const limitations = [...position.limitations, ...navigation.limitations, ...timing.limitations];
  const courseConflict = detectCourseConflict(gps, compass, rules);
  if (courseConflict) reasons.unshift(`course_heading_conflict_${Math.round(courseConflict.deltaDeg)}deg`);

  let score = Math.round(position.score * 0.5 + navigation.score * 0.3 + timing.score * 0.2);
  let status = PNT_STATUS.TRUSTED;
  if (!position.available) {
    status = PNT_STATUS.UNAVAILABLE;
    score = Math.min(score, 20);
  } else if (position.simulated || navigation.simulated) {
    status = PNT_STATUS.SIMULATED;
    score = Math.min(score, 35);
  } else if (courseConflict || timing.conflicting) {
    status = PNT_STATUS.CONFLICTING;
    score = Math.min(score, 45);
  } else if (position.stale || navigation.stale || timing.stale) {
    status = PNT_STATUS.STALE;
    score = Math.min(score, 50);
  } else if (!navigation.available || !timing.available || position.degraded || navigation.degraded || timing.degraded) {
    status = PNT_STATUS.DEGRADED;
    score = Math.min(score, 65);
  }

  // Browser sensors remain unverified until the physical matrix in GATE 15 passes.
  score = Math.min(score, 85);
  const assessedAt = new Date(now).toISOString();
  return {
    policyVersion: rules.version,
    assessedAt,
    validUntil: new Date(now + Math.min(rules.compassStaleMs, 3_000)).toISOString(),
    status,
    score: clamp(score, 0, 100),
    confidence: confidenceBand(score),
    validationState: "REAL_UNVERIFIED",
    position,
    navigation,
    timing,
    uncertainty: {
      horizontalMeters: position.uncertaintyMeters,
      headingDegrees: navigation.uncertaintyDegrees,
      timeMilliseconds: timing.uncertaintyMs
    },
    reasons: unique(reasons).slice(0, 8),
    limitations: unique(["physical_validation_pending_gate_15", ...limitations]).slice(0, 8)
  };
}

export function estimateClockObservation({ serverObservedAt, clientRequestedAt, clientReceivedAt, source = "edge-local-clock" } = {}) {
  const serverMs = Date.parse(serverObservedAt ?? "");
  const requestedMs = Date.parse(clientRequestedAt ?? "");
  const receivedMs = Date.parse(clientReceivedAt ?? "");
  if (![serverMs, requestedMs, receivedMs].every(Number.isFinite) || receivedMs < requestedMs) return null;
  const roundTripMs = receivedMs - requestedMs;
  const midpointMs = requestedMs + roundTripMs / 2;
  return {
    source,
    observedAt: new Date(serverMs).toISOString(),
    receivedAt: new Date(receivedMs).toISOString(),
    roundTripMs,
    offsetMs: serverMs - midpointMs,
    uncertaintyMs: Math.max(1, Math.ceil(roundTripMs / 2))
  };
}

export function angularDifference(left, right) {
  if (!Number.isFinite(Number(left)) || !Number.isFinite(Number(right))) return null;
  return Math.abs((((Number(left) - Number(right)) + 540) % 360) - 180);
}

function evaluatePosition(gps, now, rules) {
  const sample = gps?.sample ?? null;
  const source = String(sample?.source ?? gps?.source ?? "none");
  const ageMs = observationAge(sample?.timestamp, now);
  const accuracy = finiteOrNull(sample?.accuracy);
  const simulated = source.includes("demo") || source.includes("simulat") || gps?.status === "SIMULATED";
  const available = Boolean(sample) && Number.isFinite(Number(sample?.lat)) && Number.isFinite(Number(sample?.lon));
  const stale = available && ageMs > rules.gpsStaleMs;
  const lost = !available || ageMs > rules.gpsLostMs;
  const degraded = available && (accuracy == null || accuracy > 75 || Boolean(sample?.suspect));
  let score = !available ? 0 : accuracy == null ? 45 : accuracy <= 20 ? 95 : accuracy <= 75 ? 78 : accuracy <= 200 ? 48 : 25;
  if (stale) score -= Math.min(45, Math.round((ageMs - rules.gpsStaleMs) / 1_000));
  if (lost) score = Math.min(score, 10);
  const growthSeconds = Number.isFinite(ageMs) ? Math.max(0, ageMs - rules.gpsStaleMs) / 1_000 : 0;
  const uncertaintyMeters = available
    ? Math.round((accuracy ?? 100) + growthSeconds * rules.uncertaintyGrowthMps)
    : null;
  return observationResult({
    score,
    source,
    observedAt: sample?.timestamp ?? null,
    ageMs,
    available,
    stale,
    degraded: degraded || lost,
    simulated,
    uncertaintyMeters,
    reasons: [
      !available && "position_unavailable",
      stale && "position_stale",
      lost && available && "position_signal_lost",
      degraded && `position_accuracy_${accuracy ?? "unknown"}m`,
      sample?.suspect && "position_implausible_jump"
    ],
    limitations: [simulated && "position_simulated", accuracy == null && "horizontal_accuracy_unknown"]
  });
}

function evaluateNavigation(compass, gps, now, rules) {
  const heading = finiteOrNull(compass?.heading);
  const source = String(compass?.source ?? "none");
  const observedAt = Number.isFinite(compass?.timestamp) ? new Date(compass.timestamp).toISOString() : compass?.observedAt ?? null;
  const ageMs = observationAge(observedAt, now);
  const accuracy = finiteOrNull(compass?.accuracy);
  const simulated = String(compass?.mode ?? "").includes("DEMO") || source.includes("manual");
  const available = heading != null;
  const stale = available && ageMs > rules.compassStaleMs;
  const lost = !available || ageMs > rules.compassLostMs;
  const absolute = compass?.absolute === true || compass?.north === "MAGNETICO" || compass?.north === "VERDADERO";
  const degraded = available && (!absolute || accuracy == null || accuracy > 20 || compass?.status !== "ORIENTACION ACTIVA");
  let score = !available ? 0 : !absolute ? 50 : accuracy == null ? 62 : accuracy <= 10 ? 95 : accuracy <= 20 ? 82 : accuracy <= 45 ? 48 : 25;
  if (stale) score -= Math.min(45, Math.round((ageMs - rules.compassStaleMs) / 250));
  if (lost) score = Math.min(score, 10);
  const course = validCourse(gps, rules);
  return observationResult({
    score,
    source,
    observedAt,
    ageMs,
    available,
    stale,
    degraded: degraded || lost,
    simulated,
    uncertaintyDegrees: available ? accuracy ?? (absolute ? 30 : 60) : null,
    heading,
    headingType: compass?.north ?? "PENDIENTE",
    course,
    reasons: [
      !available && "heading_unavailable",
      stale && "heading_stale",
      lost && available && "heading_signal_lost",
      available && !absolute && "heading_relative_only",
      available && accuracy == null && "heading_accuracy_unknown",
      available && accuracy > 20 && `heading_accuracy_${Math.round(accuracy)}deg`,
      course == null && "course_unavailable_without_motion"
    ],
    limitations: [simulated && "heading_simulated", compass?.north !== "VERDADERO" && "true_north_unavailable"]
  });
}

function evaluateTiming(time, now, rules) {
  const source = String(time?.source ?? "none");
  const observedAt = time?.observedAt ?? null;
  const receivedAt = time?.receivedAt ?? null;
  const ageMs = observationAge(receivedAt, now);
  const offsetMs = finiteOrNull(time?.offsetMs);
  const uncertaintyMs = finiteOrNull(time?.uncertaintyMs);
  const available = Boolean(observedAt && receivedAt && offsetMs != null && uncertaintyMs != null);
  const stale = available && ageMs > rules.timeStaleMs;
  const lost = !available || ageMs > rules.timeLostMs;
  const conflicting = available && Math.abs(offsetMs) > rules.clockConflictMs;
  const degraded = available && (uncertaintyMs > 1_000 || Math.abs(offsetMs) > 1_000);
  let score = !available ? 0 : uncertaintyMs <= 100 && Math.abs(offsetMs) <= 500 ? 95 : uncertaintyMs <= 500 && Math.abs(offsetMs) <= 1_000 ? 80 : 50;
  if (stale) score -= Math.min(35, Math.round((ageMs - rules.timeStaleMs) / 1_000));
  if (lost) score = Math.min(score, 10);
  if (conflicting) score = Math.min(score, 20);
  return observationResult({
    score,
    source,
    observedAt,
    ageMs,
    available,
    stale,
    degraded: degraded || lost,
    conflicting,
    simulated: false,
    offsetMs,
    uncertaintyMs,
    reasons: [
      !available && "time_source_unavailable",
      stale && "time_observation_stale",
      conflicting && `clock_offset_${Math.round(Math.abs(offsetMs))}ms`,
      degraded && `time_uncertainty_${Math.round(uncertaintyMs)}ms`
    ],
    limitations: [!available && "time_confidence_unknown"]
  });
}

function detectCourseConflict(gps, compass, rules) {
  const course = validCourse(gps, rules);
  const heading = finiteOrNull(compass?.heading);
  if (course == null || heading == null || compass?.status !== "ORIENTACION ACTIVA") return null;
  const deltaDeg = angularDifference(course, heading);
  return deltaDeg > rules.courseConflictDeg ? { course, heading, deltaDeg } : null;
}

function validCourse(gps, rules) {
  const sample = gps?.sample ?? {};
  const speed = finiteOrNull(sample.speed);
  const course = finiteOrNull(sample.heading);
  if (course == null || sample.moved !== true || speed == null || speed < rules.minimumCourseSpeedMps) return null;
  return ((course % 360) + 360) % 360;
}

function observationResult(value) {
  return {
    ...value,
    score: clamp(Math.round(value.score), 0, 100),
    ageMs: Number.isFinite(value.ageMs) ? Math.round(value.ageMs) : null,
    reasons: unique(value.reasons.filter(Boolean)),
    limitations: unique(value.limitations.filter(Boolean))
  };
}

function observationAge(value, now) {
  const timestamp = Date.parse(value ?? "");
  return Number.isFinite(timestamp) ? Math.max(0, Number(now) - timestamp) : Infinity;
}

function confidenceBand(score) {
  return score >= 80 ? "ALTA" : score >= 55 ? "MEDIA" : score >= 30 ? "BAJA" : "NINGUNA";
}

function finiteOrNull(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function unique(values) { return [...new Set(values)]; }
function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
