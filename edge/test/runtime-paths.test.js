import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { config } from "../src/config.js";

test("runtime map and export paths are anchored to the edge data directory", () => {
  assert.equal(path.isAbsolute(config.dataDir), true);
  assert.equal(path.resolve(config.mapsDir), path.join(path.resolve(config.dataDir), "maps"));
  assert.equal(path.resolve(config.operationExportDir), path.join(path.resolve(config.dataDir), "exports"));
});

test("server passes deterministic runtime paths into the HTTP application", async () => {
  const source = await import("node:fs/promises").then((fs) => fs.readFile(new URL("../src/server.js", import.meta.url), "utf8"));
  const httpSource = await import("node:fs/promises").then((fs) => fs.readFile(new URL("../src/http.js", import.meta.url), "utf8"));
  assert.match(source, /mapsDir:\s*config\.mapsDir/);
  assert.match(source, /operationExportDir:\s*config\.operationExportDir/);
  assert.match(httpSource, /const EDGE_NODE_MODULES = path\.join\(EDGE_ROOT, "node_modules"\)/);
  assert.doesNotMatch(httpSource, /path\.resolve\("node_modules\/maplibre-gl/);
});
