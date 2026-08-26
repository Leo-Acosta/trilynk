import assert from "node:assert/strict";
import test from "node:test";
import {
  appendWaypoint,
  moveWaypoint,
  removeWaypoint,
  reorderWaypoint,
  routeSegments,
  updateWaypoint,
  upsertCoverageZone
} from "../public/command/plan-editing.js";

const plan = {
  status: "VALIDATED",
  waypoints: [
    { id: "a", label: "Inicio", role: "START", lat: -34.6, lon: -58.38 },
    { id: "b", label: "Control", role: "CHECKPOINT", lat: -34.61, lon: -58.39 },
    { id: "c", label: "Final", role: "END", lat: -34.62, lon: -58.4 }
  ]
};

test("moves only the selected waypoint and returns plan to draft", () => {
  const result = moveWaypoint(plan, "b", { lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> });

  assert.equal(result.ok, true);
  assert.equal(result.plan.status, "DRAFT");
  assert.deepEqual(result.plan.waypoints[1], {
    id: "b",
    label: "Control",
    role: "CHECKPOINT",
    lat: <REDACTED_COORDINATE>,
    lon: <REDACTED_COORDINATE>
  });
  assert.deepEqual(plan.waypoints[1], { id: "b", label: "Control", role: "CHECKPOINT", lat: -34.61, lon: -58.39 });
});

test("rejects invalid movement and unknown waypoint", () => {
  assert.equal(moveWaypoint(plan, "missing", { lat: 0, lon: 0 }).error, "waypoint_not_found");
  assert.equal(moveWaypoint(plan, "a", { lat: 100, lon: 0 }).error, "invalid_coordinate");
});

test("removes selected waypoint but preserves minimum viable route", () => {
  const removed = removeWaypoint(plan, "b");
  const blocked = removeWaypoint({ waypoints: plan.waypoints.slice(0, 2) }, "a");

  assert.equal(removed.ok, true);
  assert.deepEqual(removed.plan.waypoints.map((point) => point.id), ["a", "c"]);
  assert.equal(blocked.error, "minimum_route_waypoints");
});

test("appends bounded unique waypoint with normalized coordinates", () => {
  const result = appendWaypoint(plan, {
    id: "d",
    label: "Reunion",
    role: "RALLY",
    lat: <REDACTED_COORDINATE>,
    lon: <REDACTED_COORDINATE>
  });

  assert.equal(result.ok, true);
  assert.deepEqual(result.plan.waypoints.at(-1), {
    id: "d",
    label: "Reunion",
    role: "RALLY",
    lat: -34.6,
    lon: -58.38
  });
  assert.equal(appendWaypoint(plan, { id: "a", lat: 0, lon: 0 }).error, "duplicate_waypoint_id");
});

test("edits and reorders only the selected waypoint", () => {
  const edited = updateWaypoint(plan, "b", { label: "Control Este", role: "RISK", lat: <REDACTED_COORDINATE> });
  const reordered = reorderWaypoint(edited.plan, "b", "up");

  assert.equal(edited.ok, true);
  assert.equal(edited.plan.waypoints[1].label, "Control Este");
  assert.equal(edited.plan.waypoints[1].lon, -58.39);
  assert.deepEqual(reordered.plan.waypoints.map((point) => point.id), ["b", "a", "c"]);
  assert.equal(reorderWaypoint(plan, "a", "up").error, "route_boundary");
});

test("creates bounded coverage centered on an operational point", () => {
  const result = upsertCoverageZone(plan, {
    id: "coverage-a",
    label: "Cobertura Alfa",
    center: plan.waypoints[0],
    radiusKm: 1.25,
    transport: "HALOW_IP"
  });

  assert.equal(result.ok, true);
  assert.deepEqual(result.plan.coverageZones[0], {
    id: "coverage-a",
    label: "Cobertura Alfa",
    center: { lat: -34.6, lon: -58.38 },
    radiusKm: 1.25,
    transport: "HALOW_IP"
  });
  assert.equal(upsertCoverageZone(plan, { id: "x", label: "X", center: { lat: 0, lon: 0 }, radiusKm: 0 }).error, "invalid_coverage_geometry");
});

test("reports route segment and cumulative measurements", () => {
  const segments = routeSegments(plan.waypoints);

  assert.equal(segments.length, 2);
  assert.equal(segments[0].fromId, "a");
  assert.equal(segments[1].toId, "c");
  assert.ok(segments[0].distanceKm > 0);
  assert.ok(segments[1].cumulativeKm > segments[0].cumulativeKm);
});
