#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_OFFLINE_MAP_LAYERS, writeOfflineMapPreparation } from "../src/offline-map-planner.js";

const edgeRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mapsDir = path.join(edgeRoot, "data", "maps");

try {
  const request = parseArgs(process.argv.slice(2));
  const result = await writeOfflineMapPreparation({ mapsDir, request });
  console.log(JSON.stringify({
    ok: true,
    message: "Zona offline preparada. No se descargo ningun mapa pesado.",
    plan: result.plan,
    files: result.files
  }, null, 2));
} catch (error) {
  console.error(JSON.stringify({
    ok: false,
    error: error.message,
    usage: [
      "npm run maps:prepare -- --name sector-norte --center <REDACTED_COORDINATE>,<REDACTED_COORDINATE> --radius-km 10",
      "npm run maps:prepare -- --name sector-norte --bbox -58.50,-34.70,-58.25,-34.52 --max-zoom 14",
      `capas: ${DEFAULT_OFFLINE_MAP_LAYERS.join(",")}`
    ]
  }, null, 2));
  process.exitCode = 1;
}

function parseArgs(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    const next = args[index + 1];
    if (token === "--name") {
      options.name = next;
      index += 1;
    } else if (token === "--center") {
      const [lat, lon] = String(next ?? "").split(",").map(Number);
      options.center = { lat, lon };
      index += 1;
    } else if (token === "--radius-km") {
      options.radiusKm = Number(next);
      index += 1;
    } else if (token === "--bbox") {
      const [west, south, east, north] = String(next ?? "").split(",").map(Number);
      options.bbox = { west, south, east, north };
      index += 1;
    } else if (token === "--min-zoom") {
      options.minZoom = Number.parseInt(next, 10);
      index += 1;
    } else if (token === "--max-zoom") {
      options.maxZoom = Number.parseInt(next, 10);
      index += 1;
    } else if (token === "--layers") {
      options.layers = String(next ?? "").split(",");
      index += 1;
    } else if (token === "--help" || token === "-h") {
      throw new Error("prepare an offline map zone with --name and --center or --bbox");
    }
  }
  if (!options.name) options.name = "zona-operativa";
  if (!options.bbox && !options.center) {
    options.center = { lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE> };
    options.radiusKm = 10;
  }
  return options;
}
