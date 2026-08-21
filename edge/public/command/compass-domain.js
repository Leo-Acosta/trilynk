import { normalizeHeading, shortestHeadingDelta } from "./compass-math.js";

export const COMPASS_STATUS = Object.freeze({
  OFF: "OFF",
  REQUESTING_PERMISSION: "SOLICITANDO PERMISO",
  ACQUIRING: "ADQUIRIENDO",
  TRACKING: "ORIENTACION ACTIVA",
  CALIBRATION_REQUIRED: "CALIBRACION REQUERIDA",
  INTERFERENCE: "POSIBLE INTERFERENCIA",
  STALE: "LECTURA OBSOLETA",
  LOST: "SENSOR SIN LECTURA",
  DENIED: "PERMISO DENEGADO",
  UNAVAILABLE: "NO SOPORTADO",
  INSECURE_CONTEXT: "CONTEXTO INSEGURO",
  ERROR: "ERROR DE SENSOR",
  DEMO: "DEMO MANUAL"
});

export const COMPASS_THRESHOLDS = Object.freeze({
  staleMs: 3_000,
  lostMs: 10_000,
  goodAccuracyDeg: 20,
  interferenceAccuracyDeg: 45,
  interferenceSpreadDeg: 32,
  minimumSpreadSamples: 6,
  sampleWindow: 18
});

export function appendCompassSample(samples = [], reading, limit = COMPASS_THRESHOLDS.sampleWindow) {
  if (!Number.isFinite(reading?.heading) || !Number.isFinite(reading?.timestamp)) return samples.slice(-limit);
  return [...samples, {
    heading: normalizeHeading(reading.heading),
    timestamp: Number(reading.timestamp),
    accuracy: Number.isFinite(reading.accuracy) ? Number(reading.accuracy) : null,
    absolute: Boolean(reading.absolute)
  }].slice(-limit);
}

export function circularHeadingSpread(samples = []) {
  const headings = samples.map((sample) => normalizeHeading(sample.heading)).filter(Number.isFinite);
  if (headings.length < 2) return 0;
  const radians = headings.map((heading) => heading * Math.PI / 180);
  const mean = Math.atan2(
    radians.reduce((sum, value) => sum + Math.sin(value), 0),
    radians.reduce((sum, value) => sum + Math.cos(value), 0)
  ) * 180 / Math.PI;
  const center = normalizeHeading(mean);
  return Math.sqrt(headings.reduce((sum, heading) => {
    const delta = shortestHeadingDelta(center, heading);
    return sum + delta * delta;
  }, 0) / headings.length);
}

export function compassSampleAgeMs(sample, now = Date.now()) {
  if (!Number.isFinite(sample?.timestamp)) return Infinity;
  return Math.max(0, Number(now) - Number(sample.timestamp));
}

export function evaluateCompassHealth({ sample, samples = [], acquisitionStartedAt = null, now = Date.now(), thresholds = COMPASS_THRESHOLDS } = {}) {
  if (!sample || !Number.isFinite(sample.heading)) {
    const acquisitionAgeMs = Number.isFinite(acquisitionStartedAt) ? Math.max(0, Number(now) - Number(acquisitionStartedAt)) : 0;
    return {
      status: acquisitionAgeMs >= thresholds.lostMs ? COMPASS_STATUS.LOST : COMPASS_STATUS.ACQUIRING,
      quality: acquisitionAgeMs >= thresholds.lostMs ? "PERDIDA" : "SIN LECTURA",
      confidence: "NINGUNA",
      ageMs: acquisitionAgeMs,
      spreadDeg: 0
    };
  }
  const ageMs = compassSampleAgeMs(sample, now);
  const spreadDeg = circularHeadingSpread(samples);
  if (ageMs >= thresholds.lostMs) {
    return { status: COMPASS_STATUS.LOST, quality: "PERDIDA", confidence: "NINGUNA", ageMs, spreadDeg };
  }
  if (ageMs >= thresholds.staleMs) {
    return { status: COMPASS_STATUS.STALE, quality: "OBSOLETA", confidence: "BAJA", ageMs, spreadDeg };
  }
  const accuracy = Number.isFinite(sample.accuracy) ? Number(sample.accuracy) : null;
  const possibleInterference = accuracy != null && accuracy > thresholds.interferenceAccuracyDeg
    || samples.length >= thresholds.minimumSpreadSamples && spreadDeg > thresholds.interferenceSpreadDeg;
  if (possibleInterference) {
    return { status: COMPASS_STATUS.INTERFERENCE, quality: "INESTABLE", confidence: "BAJA", ageMs, spreadDeg };
  }
  if (!sample.absolute || sample.north === "RELATIVO" || accuracy != null && accuracy > thresholds.goodAccuracyDeg) {
    return { status: COMPASS_STATUS.CALIBRATION_REQUIRED, quality: "LIMITADA", confidence: "MEDIA", ageMs, spreadDeg };
  }
  return {
    status: COMPASS_STATUS.TRACKING,
    quality: accuracy == null ? "SIN PRECISION" : "BUENA",
    confidence: accuracy == null ? "MEDIA" : "ALTA",
    ageMs,
    spreadDeg
  };
}
