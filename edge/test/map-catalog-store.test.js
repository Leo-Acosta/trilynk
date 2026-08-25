import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { activateMapPackage, readMapSelection, rollbackMapPackage, validateServerMapCatalog, verifyMapPackage } from "../src/map-catalog-store.js";

test("activates only a verified PMTiles package with matching size and hash", async (t) => {
  const mapsDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-map-catalog-"));
  t.after(() => fs.rm(mapsDir, { recursive: true, force: true }));
  const archive = Buffer.concat([Buffer.from("PMTiles", "ascii"), Buffer.from([3]), Buffer.alloc(24)]);
  const sha256 = createHash("sha256").update(archive).digest("hex");
  const catalog = {
    version: 1,
    activeId: "fallback",
    packages: [{
      id: "fallback", name: "Fallback", file: "fallback.pmtiles", format: "pmtiles",
      bounds: [-59, -35, -58, -34], center: [-58.5, -34.5], minZoom: 0, maxZoom: 16,
      sizeBytes: archive.length, sha256, layers: [], source: "test", license: "test",
      generatedAt: new Date(0).toISOString(), version: "1", status: "verified", fallback: true
    }]
  };
  await fs.writeFile(path.join(mapsDir, "fallback.pmtiles"), archive);
  await fs.writeFile(path.join(mapsDir, "catalog.json"), JSON.stringify(catalog));

  assert.equal(validateServerMapCatalog(catalog), true);
  const result = await activateMapPackage({ mapsDir, packageId: "fallback" });
  const selection = await readMapSelection(mapsDir, catalog);
  assert.equal(result.ok, true);
  assert.deepEqual(selection, { activeId: "fallback", source: "persisted" });
});

test("rejects package activation when archive integrity differs", async (t) => {
  const mapsDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-map-catalog-bad-"));
  t.after(() => fs.rm(mapsDir, { recursive: true, force: true }));
  const archive = Buffer.concat([Buffer.from("PMTiles", "ascii"), Buffer.from([3]), Buffer.alloc(8)]);
  const catalog = {
    version: 1,
    packages: [{
      id: "bad", file: "bad.pmtiles", format: "pmtiles", bounds: [-59, -35, -58, -34],
      sizeBytes: archive.length, sha256: "0".repeat(64), status: "verified"
    }]
  };
  await fs.writeFile(path.join(mapsDir, "bad.pmtiles"), archive);
  await fs.writeFile(path.join(mapsDir, "catalog.json"), JSON.stringify(catalog));
  await assert.rejects(() => activateMapPackage({ mapsDir, packageId: "bad" }), /map_package_hash_mismatch/);
});

test("verifies a package explicitly and rolls back to the previous verified package", async (t) => {
  const mapsDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-map-catalog-rollback-"));
  t.after(() => fs.rm(mapsDir, { recursive: true, force: true }));
  const first = Buffer.concat([Buffer.from("PMTiles", "ascii"), Buffer.from([3]), Buffer.alloc(16, 1)]);
  const second = Buffer.concat([Buffer.from("PMTiles", "ascii"), Buffer.from([3]), Buffer.alloc(16, 2)]);
  const entry = (id, archive) => ({
    id, name: id, file: `${id}.pmtiles`, format: "pmtiles",
    bounds: [-59, -35, -58, -34], center: [-58.5, -34.5], minZoom: 0, maxZoom: 16,
    sizeBytes: archive.length, sha256: createHash("sha256").update(archive).digest("hex"),
    layers: [], source: "test", license: "test", generatedAt: new Date(0).toISOString(),
    version: "1", status: "verified"
  });
  const catalog = { version: 1, activeId: "map-a", packages: [entry("map-a", first), entry("map-b", second)] };
  await fs.writeFile(path.join(mapsDir, "map-a.pmtiles"), first);
  await fs.writeFile(path.join(mapsDir, "map-b.pmtiles"), second);
  await fs.writeFile(path.join(mapsDir, "catalog.json"), JSON.stringify(catalog));

  const verified = await verifyMapPackage({ mapsDir, packageId: "map-b" });
  assert.equal(verified.ok, true);
  assert.equal(verified.sizeBytes, second.length);
  await activateMapPackage({ mapsDir, packageId: "map-a" });
  await activateMapPackage({ mapsDir, packageId: "map-b" });
  assert.equal((await readMapSelection(mapsDir, catalog)).activeId, "map-b");
  const rollback = await rollbackMapPackage({ mapsDir });
  assert.equal(rollback.selection.activeId, "map-a");
  assert.equal((await readMapSelection(mapsDir, catalog)).activeId, "map-a");
});
