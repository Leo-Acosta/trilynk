export const GPS_STATUS = Object.freeze({
  OFF: "OFF",
  REQUESTING_PERMISSION: "REQUESTING_PERMISSION",
  ACQUIRING: "ACQUIRING",
  TRACKING: "TRACKING",
  DEGRADED: "DEGRADED",
  STALE: "STALE",
  LOST: "LOST",
  DENIED: "DENIED",
  UNAVAILABLE: "UNAVAILABLE",
  INSECURE_CONTEXT: "INSECURE_CONTEXT",
  ERROR: "ERROR",
  SIMULATED: "SIMULATED"
});

export const CAMERA_MODE = Object.freeze({ LIBRE: "LIBRE", CENTRAR: "CENTRAR", SEGUIR: "SEGUIR", RUMBO_ARRIBA: "RUMBO_ARRIBA" });

export const GPS_THRESHOLDS = Object.freeze({
  staleAfterMs: 15_000,
  lostAfterMs: 45_000,
  degradedAccuracyMeters: 75,
  poorAccuracyMeters: 200,
  minimumMovementMeters: 3,
  implausibleSpeedMps: 100
});

export function gpsStatusAfterEvent(status, event) {
  const transitions = {
    ACTIVATE: GPS_STATUS.REQUESTING_PERMISSION,
    PERMISSION_GRANTED: GPS_STATUS.ACQUIRING,
    POSITION: GPS_STATUS.TRACKING,
    POSITION_DEGRADED: GPS_STATUS.DEGRADED,
    SAMPLE_STALE: GPS_STATUS.STALE,
    SIGNAL_LOST: GPS_STATUS.LOST,
    PERMISSION_DENIED: GPS_STATUS.DENIED,
    NOT_SUPPORTED: GPS_STATUS.UNAVAILABLE,
    INSECURE: GPS_STATUS.INSECURE_CONTEXT,
    FAILURE: GPS_STATUS.ERROR,
    STOP: GPS_STATUS.OFF,
    DEMO: GPS_STATUS.SIMULATED
  };
  return transitions[event] ?? status;
}

export function sampleAgeMs(sample, now = Date.now()) {
  const timestamp = Date.parse(sample?.timestamp ?? "");
  return Number.isFinite(timestamp) ? Math.max(0, now - timestamp) : Infinity;
}

export function isFreshGpsSample(sample, { now = Date.now(), staleAfterMs = 15_000 } = {}) {
  return sample?.source === "browser-gps" && sampleAgeMs(sample, now) <= staleAfterMs;
}

export function evaluateGpsHealth(sample, options = {}) {
  const thresholds = { ...GPS_THRESHOLDS, ...options };
  if (!sample) {
    return { status: GPS_STATUS.ACQUIRING, ageMs: Infinity, quality: "SIN MUESTRA", confidence: "NINGUNA" };
  }
  const ageMs = sampleAgeMs(sample, thresholds.now ?? Date.now());
  const accuracy = Number(sample.accuracy);
  if (ageMs > thresholds.lostAfterMs) {
    return { status: GPS_STATUS.LOST, ageMs, quality: "SIN SENAL", confidence: "NINGUNA" };
  }
  if (ageMs > thresholds.staleAfterMs) {
    return { status: GPS_STATUS.STALE, ageMs, quality: "OBSOLETA", confidence: "BAJA" };
  }
  if (!Number.isFinite(accuracy) || accuracy > thresholds.degradedAccuracyMeters) {
    return {
      status: GPS_STATUS.DEGRADED,
      ageMs,
      quality: Number.isFinite(accuracy) && accuracy > thresholds.poorAccuracyMeters ? "MUY BAJA" : "DEGRADADA",
      confidence: "BAJA"
    };
  }
  return {
    status: GPS_STATUS.TRACKING,
    ageMs,
    quality: accuracy <= 20 ? "ALTA" : "ACEPTABLE",
    confidence: accuracy <= 20 ? "ALTA" : "MEDIA"
  };
}

export function buildGpsObservation(position, previous = null, options = {}) {
  const coords = position?.coords ?? position ?? {};
  const timestampMs = Number(position?.timestamp ?? Date.parse(position?.timestamp ?? ""));
  const resolvedTimestampMs = Number.isFinite(timestampMs) ? timestampMs : (options.now ?? Date.now());
  const lat = Number(coords.latitude ?? coords.lat);
  const lon = Number(coords.longitude ?? coords.lon);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new Error("invalid GPS position");
  }
  const distanceMeters = previous ? haversineKm(Number(previous.lat), Number(previous.lon), lat, lon) * 1000 : 0;
  const previousTimestampMs = Date.parse(previous?.timestamp ?? "");
  const elapsedSeconds = Number.isFinite(previousTimestampMs) ? Math.max(0, (resolvedTimestampMs - previousTimestampMs) / 1000) : 0;
  const nativeSpeed = coords.speed == null ? NaN : Number(coords.speed);
  const computedSpeed = elapsedSeconds > 0 ? distanceMeters / elapsedSeconds : null;
  const speed = Number.isFinite(nativeSpeed) && nativeSpeed >= 0 ? nativeSpeed : computedSpeed;
  const nativeHeading = coords.heading == null ? NaN : Number(coords.heading);
  const heading = Number.isFinite(nativeHeading) && nativeHeading >= 0
    ? normalizeDegrees(nativeHeading)
    : previous && distanceMeters >= (options.minimumMovementMeters ?? GPS_THRESHOLDS.minimumMovementMeters)
      ? bearingDegrees(Number(previous.lat), Number(previous.lon), lat, lon)
      : null;
  const accuracy = Number(coords.accuracy);
  const suspect = Number.isFinite(speed) && speed > (options.implausibleSpeedMps ?? GPS_THRESHOLDS.implausibleSpeedMps);
  const observation = {
    lat,
    lon,
    accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null,
    altitude: coords.altitude != null && Number.isFinite(Number(coords.altitude)) ? Number(coords.altitude) : null,
    heading,
    speed: Number.isFinite(speed) && speed >= 0 ? speed : null,
    distanceMeters,
    moved: distanceMeters >= Math.max(options.minimumMovementMeters ?? GPS_THRESHOLDS.minimumMovementMeters, Math.min(25, accuracy || 0) / 2),
    timestamp: new Date(resolvedTimestampMs).toISOString(),
    source: "browser-gps",
    suspect
  };
  const health = evaluateGpsHealth(observation, { ...options, now: options.now ?? resolvedTimestampMs });
  return {
    ...observation,
    operationalStatus: suspect ? GPS_STATUS.DEGRADED : health.status,
    quality: suspect ? "SALTO IMPROBABLE" : health.quality,
    confidence: suspect ? "BAJA" : health.confidence
  };
}

export function evaluateCoverage(point, bounds) {
  if (!point || !bounds) return { status: "SIN COBERTURA CONFIGURADA", inside: null, distanceKm: null };
  const inside = pointInBounds(point, bounds);
  return {
    status: inside ? "DENTRO" : "FUERA",
    inside,
    distanceKm: inside ? 0 : distanceToBoundsKm(point, bounds)
  };
}

export function pointInBounds(point, bounds) {
  return Boolean(point && bounds
    && Number(point.lon) >= Number(bounds.west) && Number(point.lon) <= Number(bounds.east)
    && Number(point.lat) >= Number(bounds.south) && Number(point.lat) <= Number(bounds.north));
}

export function distanceToBoundsKm(point, bounds) {
  if (!point || !bounds || pointInBounds(point, bounds)) return 0;
  const lat = clamp(Number(point.lat), Number(bounds.south), Number(bounds.north));
  const lon = clamp(Number(point.lon), Number(bounds.west), Number(bounds.east));
  return haversineKm(Number(point.lat), Number(point.lon), lat, lon);
}

function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
function haversineKm(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371.0088 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bearingDegrees(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const y = Math.sin((lon2 - lon1) * rad) * Math.cos(lat2 * rad);
  const x = Math.cos(lat1 * rad) * Math.sin(lat2 * rad)
    - Math.sin(lat1 * rad) * Math.cos(lat2 * rad) * Math.cos((lon2 - lon1) * rad);
  return normalizeDegrees(Math.atan2(y, x) / rad);
}

function normalizeDegrees(value) {
  return ((Number(value) % 360) + 360) % 360;
}
