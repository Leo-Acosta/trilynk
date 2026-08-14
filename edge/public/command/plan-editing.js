const MAX_WAYPOINTS = 64;
const MIN_ROUTE_WAYPOINTS = 2;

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
