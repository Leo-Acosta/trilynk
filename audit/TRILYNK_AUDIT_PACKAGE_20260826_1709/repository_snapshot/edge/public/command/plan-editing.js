const MAX_WAYPOINTS = 64;
const MIN_ROUTE_WAYPOINTS = 2;
const MAX_COVERAGE_ZONES = 16;

export function moveWaypoint(plan, waypointId, coordinate) {
  const draft = clonePlan(plan);
  const points = Array.isArray(draft.waypoints) ? draft.waypoints : [];
  const index = points.findIndex((point) => point.id === waypointId);
  const normalized = normalizeCoordinate(coordinate);
  if (index < 0) return { ok: false, error: "waypoint_not_found", plan: draft };
  if (!normalized) return { ok: false, error: "invalid_coordinate", plan: draft };
  points[index] = { ...points[index], ...normalized };
  draft.waypoints = points;
  draft.status = "DRAFT";
  return { ok: true, plan: draft, index };
}

export function removeWaypoint(plan, waypointId) {
  const draft = clonePlan(plan);
  const points = Array.isArray(draft.waypoints) ? draft.waypoints : [];
  const index = points.findIndex((point) => point.id === waypointId);
  if (index < 0) return { ok: false, error: "waypoint_not_found", plan: draft };
  if (points.length <= MIN_ROUTE_WAYPOINTS) {
    return { ok: false, error: "minimum_route_waypoints", plan: draft };
  }
  points.splice(index, 1);
  draft.waypoints = points;
  draft.status = "DRAFT";
  return { ok: true, plan: draft, index };
}

export function appendWaypoint(plan, waypoint) {
  const draft = clonePlan(plan);
  const points = Array.isArray(draft.waypoints) ? draft.waypoints : [];
  const normalized = normalizeCoordinate(waypoint);
  if (!normalized) return { ok: false, error: "invalid_coordinate", plan: draft };
  if (points.length >= MAX_WAYPOINTS) return { ok: false, error: "waypoint_limit", plan: draft };
  if (!waypoint?.id || points.some((point) => point.id === waypoint.id)) {
    return { ok: false, error: "duplicate_waypoint_id", plan: draft };
  }
  points.push({
    id: String(waypoint.id).slice(0, 50),
    label: String(waypoint.label || `Punto ${points.length + 1}`).slice(0, 80),
    role: String(waypoint.role || "CHECKPOINT").slice(0, 30),
    ...normalized
  });
  draft.waypoints = points;
  draft.status = "DRAFT";
  return { ok: true, plan: draft, index: points.length - 1 };
}

export function updateWaypoint(plan, waypointId, patch) {
  const draft = clonePlan(plan);
  const points = Array.isArray(draft.waypoints) ? draft.waypoints : [];
  const index = points.findIndex((point) => point.id === waypointId);
  if (index < 0) return { ok: false, error: "waypoint_not_found", plan: draft };
  const coordinate = normalizeCoordinate({
    lat: patch?.lat ?? points[index].lat,
    lon: patch?.lon ?? points[index].lon
  });
  const label = String(patch?.label ?? points[index].label).trim().slice(0, 80);
  const role = String(patch?.role ?? points[index].role).trim().slice(0, 30);
  if (!coordinate) return { ok: false, error: "invalid_coordinate", plan: draft };
  if (!label) return { ok: false, error: "invalid_label", plan: draft };
  if (!role) return { ok: false, error: "invalid_role", plan: draft };
  points[index] = { ...points[index], label, role, ...coordinate };
  draft.waypoints = points;
  draft.status = "DRAFT";
  return { ok: true, plan: draft, index };
}

export function reorderWaypoint(plan, waypointId, direction) {
  const draft = clonePlan(plan);
  const points = Array.isArray(draft.waypoints) ? draft.waypoints : [];
  const index = points.findIndex((point) => point.id === waypointId);
  if (index < 0) return { ok: false, error: "waypoint_not_found", plan: draft };
  const target = direction === "up" ? index - 1 : direction === "down" ? index + 1 : -1;
  if (target < 0 || target >= points.length) return { ok: false, error: "route_boundary", plan: draft };
  [points[index], points[target]] = [points[target], points[index]];
  draft.waypoints = points;
  draft.status = "DRAFT";
  return { ok: true, plan: draft, index: target };
}

export function upsertCoverageZone(plan, zone) {
  const draft = clonePlan(plan);
  const zones = Array.isArray(draft.coverageZones) ? draft.coverageZones : [];
  const coordinate = normalizeCoordinate(zone?.center);
  const radiusKm = Number(zone?.radiusKm);
  const id = String(zone?.id ?? "").trim().slice(0, 50);
  const label = String(zone?.label ?? "").trim().slice(0, 80);
  if (!id || !label) return { ok: false, error: "invalid_coverage_identity", plan: draft };
  if (!coordinate || !Number.isFinite(radiusKm) || radiusKm <= 0 || radiusKm > 100) {
    return { ok: false, error: "invalid_coverage_geometry", plan: draft };
  }
  const index = zones.findIndex((candidate) => candidate.id === id);
  if (index < 0 && zones.length >= MAX_COVERAGE_ZONES) {
    return { ok: false, error: "coverage_limit", plan: draft };
  }
  const normalized = {
    id,
    label,
    center: coordinate,
    radiusKm: Math.round(radiusKm * 100) / 100,
    transport: String(zone?.transport || "HALOW_IP").slice(0, 40)
  };
  if (index < 0) zones.push(normalized);
  else zones[index] = normalized;
  draft.coverageZones = zones;
  draft.status = "DRAFT";
  return { ok: true, plan: draft, index: index < 0 ? zones.length - 1 : index };
}

export function routeSegments(points = []) {
  const segments = [];
  let cumulativeKm = 0;
  for (let index = 1; index < points.length; index += 1) {
    const distanceKm = haversineKm(points[index - 1], points[index]);
    cumulativeKm += distanceKm;
    segments.push({
      index,
      fromId: points[index - 1].id,
      toId: points[index].id,
      distanceKm: Math.round(distanceKm * 100) / 100,
      cumulativeKm: Math.round(cumulativeKm * 100) / 100
    });
  }
  return segments;
}

function normalizeCoordinate(coordinate) {
  const lat = Number(coordinate?.lat);
  const lon = Number(coordinate?.lon);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return null;
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) return null;
  return {
    lat: Math.round(lat * 100000) / 100000,
    lon: Math.round(lon * 100000) / 100000
  };
}

function clonePlan(plan) {
  return structuredClone(plan && typeof plan === "object" ? plan : {});
}

function haversineKm(left, right) {
  const leftCoordinate = normalizeCoordinate(left);
  const rightCoordinate = normalizeCoordinate(right);
  if (!leftCoordinate || !rightCoordinate) return 0;
  const radiusKm = 6371.0088;
  const toRadians = (value) => value * Math.PI / 180;
  const leftLat = toRadians(leftCoordinate.lat);
  const rightLat = toRadians(rightCoordinate.lat);
  const deltaLat = rightLat - leftLat;
  const deltaLon = toRadians(rightCoordinate.lon) - toRadians(leftCoordinate.lon);
  const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(leftLat) * Math.cos(rightLat) * Math.sin(deltaLon / 2) ** 2;
  return 2 * radiusKm * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
