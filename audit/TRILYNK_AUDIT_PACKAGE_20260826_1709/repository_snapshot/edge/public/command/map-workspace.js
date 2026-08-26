export const MAP_PREPARATION_STATES = Object.freeze({
  PENDIENTE: "PENDIENTE",
  CALCULANDO: "CALCULANDO",
  PREPARANDO: "PREPARANDO",
  VERIFICANDO: "VERIFICANDO",
  LISTO: "LISTO",
  ERROR: "ERROR",
  CANCELADO: "CANCELADO"
});

const ALLOWED_ZONE_MODES = new Set(["VIEW", "RADIUS", "BBOX", "RECTANGLE", "POLYGON"]);

export function createMapWorkspace(initial = {}) {
  return normalizeMapWorkspace({
    version: 1,
    activePackageId: null,
    camera: { center: [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>], zoom: 11, bearing: 0, pitch: 0 },
    layers: { roads: true, places: true, poi: true, buildings: true, water: true, landuse: true, boundaries: true },
    labelDensity: "MEDIA",
    zone: { mode: "VIEW", center: { lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> }, radiusKm: 10, bbox: null, polygon: [] },
    preparation: {
      state: MAP_PREPARATION_STATES.PENDIENTE,
      progress: 0,
      error: null,
      startedAt: null,
      updatedAt: null,
      bytesProcessed: 0,
      totalBytes: 0,
      tilesProcessed: 0,
      totalTiles: 0,
      availableBytes: null
    },
    ...initial
  });
}

export function normalizeMapWorkspace(input = {}) {
  const camera = input.camera ?? {};
  const center = Array.isArray(camera.center) && camera.center.length === 2
    ? [bounded(camera.center[0], -180, 180, <REDACTED_COORDINATE>), bounded(camera.center[1], -90, 90, <REDACTED_COORDINATE>)]
    : [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>];
  const zone = input.zone ?? {};
  const preparation = input.preparation ?? {};
  const state = Object.values(MAP_PREPARATION_STATES).includes(preparation.state) ? preparation.state : MAP_PREPARATION_STATES.PENDIENTE;
  return {
    version: 1,
    activePackageId: typeof input.activePackageId === "string" ? input.activePackageId : null,
    camera: {
      center,
      zoom: bounded(camera.zoom, 0, 22, 11),
      bearing: bounded(camera.bearing, -360, 360, 0),
      pitch: bounded(camera.pitch, 0, 85, 0)
    },
    layers: Object.fromEntries(Object.entries(input.layers ?? {}).map(([key, value]) => [key, Boolean(value)])),
    labelDensity: ["BAJA", "MEDIA", "ALTA"].includes(input.labelDensity) ? input.labelDensity : "MEDIA",
    zone: {
      mode: ALLOWED_ZONE_MODES.has(zone.mode) ? zone.mode : "VIEW",
      center: { lat: bounded(zone.center?.lat, -90, 90, <REDACTED_COORDINATE>), lon: bounded(zone.center?.lon, -180, 180, <REDACTED_COORDINATE>) },
      radiusKm: bounded(zone.radiusKm, 0.1, 250, 10),
      bbox: validBbox(zone.bbox) ? zone.bbox.map(Number) : null,
      polygon: validPolygon(zone.polygon) ? zone.polygon.map(([lon, lat]) => [Number(lon), Number(lat)]) : []
    },
    preparation: {
      state,
      progress: Math.round(bounded(preparation.progress, 0, 100, 0)),
      error: typeof preparation.error === "string" ? preparation.error.slice(0, 180) : null,
      startedAt: validTimestamp(preparation.startedAt) ? preparation.startedAt : null,
      updatedAt: validTimestamp(preparation.updatedAt) ? preparation.updatedAt : null,
      bytesProcessed: nonNegative(preparation.bytesProcessed),
      totalBytes: nonNegative(preparation.totalBytes),
      tilesProcessed: nonNegative(preparation.tilesProcessed),
      totalTiles: nonNegative(preparation.totalTiles),
      availableBytes: preparation.availableBytes == null ? null : nonNegative(preparation.availableBytes)
    }
  };
}

export function transitionMapPreparation(workspace, state, details = {}) {
  if (!Object.values(MAP_PREPARATION_STATES).includes(state)) throw new Error("map_preparation_state_invalid");
  const current = createMapWorkspace(workspace);
  const now = new Date().toISOString();
  return createMapWorkspace({
    ...current,
    preparation: {
      ...current.preparation,
      ...details,
      state,
      progress: progressFor(state, details.progress),
      error: details.error ?? null,
      startedAt: details.startedAt ?? current.preparation.startedAt ?? now,
      updatedAt: now
    }
  });
}

export function workspacePreparationRequest(workspace, mapBounds = null) {
  const current = createMapWorkspace(workspace);
  const zone = current.zone;
  const polygonBbox = zone.mode === "POLYGON" ? boundsForPolygon(zone.polygon) : null;
  const bbox = ["BBOX", "RECTANGLE", "VIEW"].includes(zone.mode) ? (zone.bbox ?? mapBounds) : polygonBbox;
  if (bbox && validBbox(bbox)) return { bbox, name: `zona-${zone.mode.toLowerCase()}`, layers: enabledLayers(current.layers) };
  return { center: zone.center, radiusKm: zone.radiusKm, name: `zona-${zone.mode.toLowerCase()}`, layers: enabledLayers(current.layers) };
}

export function saveMapWorkspace(storage, key, workspace) {
  storage?.setItem?.(key, JSON.stringify(createMapWorkspace(workspace)));
}

export function loadMapWorkspace(storage, key) {
  try { return createMapWorkspace(JSON.parse(storage?.getItem?.(key) ?? "{}")); } catch { return createMapWorkspace(); }
}

function enabledLayers(layers) {
  const enabled = Object.entries(layers).filter(([, value]) => value).map(([key]) => key);
  return enabled.length ? enabled : ["base", "roads", "operator_position"];
}
function validBbox(value) { const numbers = Array.isArray(value) ? value.map(Number) : []; return numbers.length === 4 && numbers.every(Number.isFinite) && numbers[0] < numbers[2] && numbers[1] < numbers[3]; }
function validPolygon(value) { return Array.isArray(value) && value.length >= 3 && value.every((point) => Array.isArray(point) && point.length === 2 && point.map(Number).every(Number.isFinite)); }
function boundsForPolygon(points) {
  if (!validPolygon(points)) return null;
  const longitudes = points.map((point) => Number(point[0]));
  const latitudes = points.map((point) => Number(point[1]));
  return [Math.min(...longitudes), Math.min(...latitudes), Math.max(...longitudes), Math.max(...latitudes)];
}
function validTimestamp(value) { return typeof value === "string" && Number.isFinite(Date.parse(value)); }
function nonNegative(value) { const number = Number(value); return Number.isFinite(number) ? Math.max(0, number) : 0; }
function bounded(value, min, max, fallback) { const number = Number(value); return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback; }
function progressFor(state, supplied) {
  if (Number.isFinite(Number(supplied))) return Number(supplied);
  return { PENDIENTE: 0, CALCULANDO: 15, PREPARANDO: 45, VERIFICANDO: 80, LISTO: 100, ERROR: 0, CANCELADO: 0 }[state];
}
