export const GPS_STATUS = Object.freeze({
  OFF: "OFF",
  REQUESTING_PERMISSION: "REQUESTING_PERMISSION",
  ACQUIRING: "ACQUIRING",
  TRACKING: "TRACKING",
  STALE: "STALE",
  DENIED: "DENIED",
  UNAVAILABLE: "UNAVAILABLE",
  INSECURE_CONTEXT: "INSECURE_CONTEXT",
  ERROR: "ERROR",
  SIMULATED: "SIMULATED"
});

export const CAMERA_MODE = Object.freeze({ LIBRE: "LIBRE", CENTRAR: "CENTRAR", SEGUIR: "SEGUIR", RUMBO_ARRIBA: "RUMBO_ARRIBA" });

export function gpsStatusAfterEvent(status, event) {
  const transitions = {
    ACTIVATE: GPS_STATUS.REQUESTING_PERMISSION,
    PERMISSION_GRANTED: GPS_STATUS.ACQUIRING,
    POSITION: GPS_STATUS.TRACKING,
    SAMPLE_STALE: GPS_STATUS.STALE,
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
