import assert from "node:assert/strict";
import test from "node:test";
import {
  MAP_PREPARATION_STATES,
  createMapWorkspace,
  loadMapWorkspace,
  saveMapWorkspace,
  transitionMapPreparation,
  workspacePreparationRequest
} from "../public/command/map-workspace.js";

test("normalizes shared camera, layers and numeric BBox safely", () => {
  const workspace = createMapWorkspace({
    camera: { center: [-58.4, -34.6], zoom: 17, bearing: 20, pitch: 15 },
    layers: { roads: true, poi: false },
    zone: { mode: "BBOX", bbox: ["-58.5", "-34.7", "-58.2", "-34.5"] }
  });
  assert.deepEqual(workspace.camera.center, [-58.4, -34.6]);
  assert.equal(workspace.camera.zoom, 17);
  assert.deepEqual(workspace.zone.bbox, [-58.5, -34.7, -58.2, -34.5]);
  assert.equal(workspace.layers.poi, false);
});

test("builds bounded preparation requests for radius, view and polygon zones", () => {
  const radius = workspacePreparationRequest(createMapWorkspace({
    zone: { mode: "RADIUS", center: { lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> }, radiusKm: 12 }
  }));
  assert.deepEqual(radius.center, { lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> });
  assert.equal(radius.radiusKm, 12);

  const view = workspacePreparationRequest(createMapWorkspace({ zone: { mode: "VIEW" } }), [-58.5, -34.7, -58.2, -34.5]);
  assert.deepEqual(view.bbox, [-58.5, -34.7, -58.2, -34.5]);

  const polygon = workspacePreparationRequest(createMapWorkspace({
    zone: { mode: "POLYGON", polygon: [[-58.5, -34.7], [-58.2, -34.7], [-58.3, -34.5]] }
  }));
  assert.deepEqual(polygon.bbox, [-58.5, -34.7, -58.2, -34.5]);
});

test("tracks preparation lifecycle and recovers malformed persisted state", () => {
  let workspace = createMapWorkspace();
  workspace = transitionMapPreparation(workspace, MAP_PREPARATION_STATES.CALCULANDO);
  assert.equal(workspace.preparation.progress, 15);
  workspace = transitionMapPreparation(workspace, MAP_PREPARATION_STATES.VERIFICANDO, {
    progress: 90,
    bytesProcessed: 2048,
    totalBytes: 4096,
    tilesProcessed: 12,
    totalTiles: 24,
    availableBytes: 8192
  });
  assert.equal(workspace.preparation.progress, 90);
  assert.equal(workspace.preparation.bytesProcessed, 2048);
  assert.equal(workspace.preparation.totalTiles, 24);
  assert.equal(workspace.preparation.availableBytes, 8192);
  assert.ok(workspace.preparation.startedAt);
  workspace = transitionMapPreparation(workspace, MAP_PREPARATION_STATES.ERROR, { error: "archive unavailable" });
  assert.equal(workspace.preparation.error, "archive unavailable");

  const values = new Map();
  const storage = { setItem: (key, value) => values.set(key, value), getItem: (key) => values.get(key) };
  saveMapWorkspace(storage, "workspace", workspace);
  assert.equal(loadMapWorkspace(storage, "workspace").preparation.state, MAP_PREPARATION_STATES.ERROR);
  values.set("workspace", "{not-json");
  assert.equal(loadMapWorkspace(storage, "workspace").preparation.state, MAP_PREPARATION_STATES.PENDIENTE);
});
