import assert from "node:assert/strict";
import fs from "node:fs/promises";
import test from "node:test";
import {
  cartographyDensitySettings,
  describeCartographicFeature,
  matchesCartographyQuery,
  verifiedFeatureName
} from "../public/command/cartography-domain.js";

test("GATE 9.2 resolves Spanish names before source names and technical refs", () => {
  assert.equal(verifiedFeatureName({ "name:es": "Avenida de Mayo", name: "May Avenue", ref: "RN-1" }), "Avenida de Mayo");
  assert.equal(verifiedFeatureName({ name: "Plaza Irlanda", ref: "POI-1" }), "Plaza Irlanda");
  assert.equal(verifiedFeatureName({ ref: "RN-7" }), "RN-7");
  assert.equal(verifiedFeatureName({}), "");
});

test("GATE 9.2 search is accent-insensitive and only uses verified source fields", () => {
  assert.equal(matchesCartographyQuery({ "name:es": "Estacion Constitucion" }, "constitución"), true);
  assert.equal(matchesCartographyQuery({ name: "Hospital General" }, "hospital"), true);
  assert.equal(matchesCartographyQuery({ kind: "hospital" }, "hospital"), false);
});

test("GATE 9.2 feature descriptions preserve provenance and reject anonymous symbols", () => {
  const named = describeCartographicFeature({
    properties: { name: "Hospital Fernandez", kind: "hospital" },
    sourceLayer: "pois",
    layerId: "pois-hospitals"
  });
  assert.equal(named.verified, true);
  assert.equal(named.kindLabel, "Hospital");
  assert.equal(named.provenance, "OpenStreetMap / Protomaps PMTiles");
  assert.equal(describeCartographicFeature({ properties: { kind: "hospital" }, sourceLayer: "pois" }).verified, false);
});

test("GATE 9.2 label density has deterministic field behavior", () => {
  assert.deepEqual(cartographyDensitySettings("BAJA"), {
    density: "BAJA",
    textPadding: 10,
    showMinorRoadLabels: false,
    showPathLabels: false,
    showPoiLabels: false
  });
  assert.equal(cartographyDensitySettings("ALTA").showPathLabels, true);
  assert.equal(cartographyDensitySettings("UNKNOWN").density, "MEDIA");
});

test("GATE 9.2 packages map labels, controls, local fonts and sprites", async () => {
  const offlineMap = await fs.readFile(new URL("../public/command/offline-map.js", import.meta.url), "utf8");
  const html = await fs.readFile(new URL("../public/command/index.html", import.meta.url), "utf8");
  const worker = await fs.readFile(new URL("../public/command/service-worker.js", import.meta.url), "utf8");
  assert.match(offlineMap, /maps\/assets\/fonts\/\{fontstack\}\/\{range\}\.pbf/);
  assert.match(offlineMap, /maps\/assets\/sprites\/trilynk-dark/);
  assert.match(offlineMap, /\["get", "name:es"\].*\["get", "name"\].*\["get", "ref"\]/);
  assert.match(offlineMap, /hasVerifiedName/);
  assert.match(html, /id="cartography-search-form"/);
  assert.match(html, /data-cartography-layer="roads"/);
  assert.match(html, /id="cartography-feature-detail"/);
  assert.match(worker, /maps\/assets/);

  const assets = [
    "../public/maps/assets/fonts/Noto Sans Regular/0-255.pbf",
    "../public/maps/assets/fonts/Noto Sans Regular/256-511.pbf",
    "../public/maps/assets/fonts/Noto Sans Medium/0-255.pbf",
    "../public/maps/assets/fonts/Noto Sans Medium/256-511.pbf",
    "../public/maps/assets/sprites/trilynk-dark.json",
    "../public/maps/assets/sprites/trilynk-dark.png"
  ];
  for (const asset of assets) {
    const stat = await fs.stat(new URL(asset, import.meta.url));
    assert.ok(stat.size > 0, `${asset} must not be empty`);
  }
});
