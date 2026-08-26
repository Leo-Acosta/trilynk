#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const edgeRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mapsDir = path.join(edgeRoot, "data", "maps");
const fileName = "buenos-aires-argentina-10km.operational.geojson";
const filePath = path.join(mapsDir, fileName);
const manifestPath = path.join(mapsDir, "maps-manifest.json");

const features = [
  polygon("AREA OPERATIVA 10 KM", "mission_boundaries", [
    [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>],
    [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>],
    [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>],
    [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>],
    [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>]
  ]),
  line("Av. 9 de Julio", "roads", [[<REDACTED_COORDINATE>, <REDACTED_COORDINATE>], [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>], [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>]]),
  line("Av. Corrientes", "roads", [[<REDACTED_COORDINATE>, <REDACTED_COORDINATE>], [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>], [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>]]),
  line("Av. Santa Fe", "roads", [[<REDACTED_COORDINATE>, <REDACTED_COORDINATE>], [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>], [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>]]),
  line("Autopista 25 de Mayo", "major_roads", [[<REDACTED_COORDINATE>, <REDACTED_COORDINATE>], [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>], [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>], [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>]]),
  line("Av. Libertador", "major_roads", [[<REDACTED_COORDINATE>, <REDACTED_COORDINATE>], [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>], [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>], [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>]]),
  line("Riachuelo", "water", [[<REDACTED_COORDINATE>, <REDACTED_COORDINATE>], [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>], [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>], [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>]]),
  polygon("Reserva Ecologica Costanera Sur", "parks", [
    [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>],
    [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>],
    [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>],
    [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>],
    [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>],
    [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>]
  ]),
  polygon("Bosques de Palermo", "parks", [
    [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>],
    [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>],
    [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>],
    [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>],
    [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>]
  ]),
  point("Obelisco", "poi", <REDACTED_COORDINATE>, <REDACTED_COORDINATE>),
  point("Casa Rosada", "poi", <REDACTED_COORDINATE>, <REDACTED_COORDINATE>),
  point("Congreso de la Nacion", "poi", <REDACTED_COORDINATE>, <REDACTED_COORDINATE>),
  point("Hospital Argerich", "hospitals", <REDACTED_COORDINATE>, <REDACTED_COORDINATE>),
  point("Hospital Fernandez", "hospitals", <REDACTED_COORDINATE>, <REDACTED_COORDINATE>),
  point("Hospital Ramos Mejia", "hospitals", <REDACTED_COORDINATE>, <REDACTED_COORDINATE>),
  point("Hospital Italiano", "hospitals", <REDACTED_COORDINATE>, <REDACTED_COORDINATE>),
  point("Puerto Madero", "poi", <REDACTED_COORDINATE>, <REDACTED_COORDINATE>),
  point("Retiro", "poi", <REDACTED_COORDINATE>, <REDACTED_COORDINATE>),
  point("Plaza de Mayo", "parks", <REDACTED_COORDINATE>, <REDACTED_COORDINATE>),
  point("Parque Centenario", "parks", <REDACTED_COORDINATE>, <REDACTED_COORDINATE>),
  point("Centro operativo TRILYNK", "operator_position", <REDACTED_COORDINATE>, <REDACTED_COORDINATE>)
];

await fs.mkdir(mapsDir, { recursive: true });
await fs.writeFile(filePath, `${JSON.stringify({
  type: "FeatureCollection",
  name: "Buenos Aires Argentina 10km operational layer",
  generatedAt: new Date().toISOString(),
  source: "TRILYNK curated operational layer; replace with OSM/PMTiles for full offline cartography",
  features
}, null, 2)}\n`);

const manifest = await readManifest();
manifest.operationalGeoJson = fileName;
manifest.updatedAt = new Date().toISOString();
manifest.notes = "Capa GeoJSON operativa local activa. PMTiles real pendiente.";
await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

console.log(JSON.stringify({ ok: true, filePath, manifestPath, features: features.length }, null, 2));

function point(name, layer, lon, lat) {
  return {
    type: "Feature",
    properties: { name, layer },
    geometry: { type: "Point", coordinates: [lon, lat] }
  };
}

function line(name, layer, coordinates) {
  return {
    type: "Feature",
    properties: { name, layer },
    geometry: { type: "LineString", coordinates }
  };
}

function polygon(name, layer, ring) {
  return {
    type: "Feature",
    properties: { name, layer },
    geometry: { type: "Polygon", coordinates: [ring] }
  };
}

async function readManifest() {
  try {
    return JSON.parse(await fs.readFile(manifestPath, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return { version: 1, name: "TRILYNK offline maps", projection: "WGS84" };
    throw error;
  }
}
