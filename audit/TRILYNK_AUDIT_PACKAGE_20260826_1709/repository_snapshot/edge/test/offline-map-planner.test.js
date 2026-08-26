import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildOfflineMapPlan,
  writeOfflineMapPreparation
} from "../src/offline-map-planner.js";

test("builds a bounded PMTiles preparation plan from center and radius", () => {
  const plan = buildOfflineMapPlan({
    name: "Sector Norte",
    center: { lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> },
    radiusKm: 10,
    minZoom: 6,
    maxZoom: 14,
    layers: ["base", "roads", "water", "gps_records", "operator_position"]
  });

  assert.equal(plan.fileName, "sector-norte.pmtiles");
  assert.equal(plan.status, "PREPARED_NO_PMTILES_FILE");
  assert.equal(plan.operationOfflineAfterFileReady, true);
  assert.equal(plan.layers.includes("roads"), true);
  assert.equal(plan.estimated.riskLevel, "BAJO");
  assert.ok(plan.bbox.west < plan.bbox.east);
  assert.ok(plan.bbox.south < plan.bbox.north);
});

test("rejects invalid offline map coordinates and layers", () => {
  assert.throws(() => buildOfflineMapPlan({
    name: "Zona mala",
    center: { lat: -120, lon: -58 },
    radiusKm: 5
  }), /invalid map center/);

  assert.throws(() => buildOfflineMapPlan({
    name: "Zona mala",
    bbox: [-58, -34, -59, -33]
  }), /bounding box/);

  assert.throws(() => buildOfflineMapPlan({
    name: "Zona mala",
    center: { lat: -34, lon: -58 },
    radiusKm: 5,
    layers: ["base", "google"]
  }), /unsupported map layers/);
});

test("writes metadata and manifest without requiring a PMTiles file", async () => {
  const mapsDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-maps-"));
  const result = await writeOfflineMapPreparation({
    mapsDir,
    request: {
      name: "Operacion Prueba",
      bbox: { west: -58.5, south: -34.7, east: -58.2, north: -34.4 },
      layers: ["base", "roads", "waypoints"]
    }
  });
  const manifest = JSON.parse(await fs.readFile(path.join(mapsDir, "maps-manifest.json"), "utf8"));
  const metadata = JSON.parse(await fs.readFile(path.join(mapsDir, "operacion-prueba.metadata.json"), "utf8"));

  assert.equal(result.files.pmtilesExists, false);
  assert.equal(manifest.preparedMaps[0].fileName, "operacion-prueba.pmtiles");
  assert.equal(manifest.activeMap, null);
  assert.equal(metadata.output.pmtiles, "edge/data/maps/operacion-prueba.pmtiles");
});
