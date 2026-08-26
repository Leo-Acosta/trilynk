const SOURCE_LABELS = {
  "browser-gps": "GPS NAVEGADOR",
  demo: "DEMO",
  manual: "MANUAL",
  unavailable: "NO DISPONIBLE"
};

export function isValidLatitude(value) {
  return Number.isFinite(Number(value)) && Number(value) >= -90 && Number(value) <= 90;
}

export function isValidLongitude(value) {
  return Number.isFinite(Number(value)) && Number(value) >= -180 && Number(value) <= 180;
}

export function normalizeCoordinate(value, decimals = 6) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    throw new Error("coordinate must be numeric");
  }
  const factor = 10 ** decimals;
  return Math.round(number * factor) / factor;
}

export function normalizeLocationRecord(input = {}) {
  const lat = normalizeCoordinate(input.lat);
  const lon = normalizeCoordinate(input.lon);
  if (!isValidLatitude(lat)) {
    throw new Error("invalid latitude");
  }
  if (!isValidLongitude(lon)) {
    throw new Error("invalid longitude");
  }
  const source = normalizeSource(input.source);
  const accuracy = normalizeAccuracy(input.accuracy);
  const timestamp = normalizeTimestamp(input.timestamp);
  return {
    label: String(input.label ?? (source === "browser-gps" ? "GPS operador" : "GPS demo")).slice(0, 80),
    type: "GPS",
    source,
    lat,
    lon,
    accuracy,
    timestamp,
    note: buildLocationNote({ source, accuracy, timestamp, permission: input.permission })
  };
}

export function summarizeLocationStatus(records = []) {
  const gpsRecords = records
    .filter((record) => record.type === "GPS")
    .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)));
  const latest = gpsRecords[0] ?? null;
  const source = latest?.source ?? "unavailable";
  return {
    status: source === "browser-gps" ? "GPS_REAL_ACTIVE" : source === "demo" ? "GPS_DEMO" : "GPS_NO_DISPONIBLE",
    source,
    sourceLabel: SOURCE_LABELS[source] ?? source.toUpperCase(),
    records: gpsRecords.length,
    latest
  };
}

function normalizeSource(source) {
  const value = String(source ?? "browser-gps").toLowerCase();
  if (["browser-gps", "demo", "manual"].includes(value)) return value;
  return "unavailable";
}

function normalizeAccuracy(value) {
  if (value == null || value === "") return null;
  const accuracy = Number(value);
  if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100000) {
    throw new Error("invalid accuracy");
  }
  return Math.round(accuracy * 10) / 10;
}

function normalizeTimestamp(value) {
  if (value == null || value === "") return new Date().toISOString();
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error("invalid timestamp");
  }
  return date.toISOString();
}

function buildLocationNote({ source, accuracy, timestamp, permission }) {
  const parts = [`fuente ${SOURCE_LABELS[source] ?? source}`];
  if (accuracy != null) parts.push(`precision ${Math.round(accuracy)} m`);
  if (permission) parts.push(`permiso ${String(permission).slice(0, 32)}`);
  parts.push(`ts ${timestamp}`);
  return parts.join(" / ");
}
