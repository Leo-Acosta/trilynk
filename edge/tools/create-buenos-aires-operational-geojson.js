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
    [-58.490738, -34.693531],
    [-58.272462, -34.693531],
    [-58.272462, -34.513869],
    [-58.490738, -34.513869],
    [-58.490738, -34.693531]
  ]),
  line("Av. 9 de Julio", "roads", [[-58.3818, -34.5814], [-58.3816, -34.6037], [-58.3812, -34.6292]]),
  line("Av. Corrientes", "roads", [[-58.4472, -34.6037], [-58.3816, -34.6037], [-58.3642, -34.6032]]),
  line("Av. Santa Fe", "roads", [[-58.4352, -34.5783], [-58.4044, -34.5886], [-58.3757, -34.5967]]),
  line("Autopista 25 de Mayo", "major_roads", [[-58.4485, -34.6404], [-58.4219, -34.6304], [-58.3816, -34.6214], [-58.3544, -34.6185]]),
  line("Av. Libertador", "major_roads", [[-58.4434, -34.5478], [-58.4136, -34.5662], [-58.3897, -34.5832], [-58.3706, -34.5929]]),
  line("Riachuelo", "water", [[-58.4692, -34.6829], [-58.4305, -34.6651], [-58.3829, -34.6517], [-58.3312, -34.6412]]),
  polygon("Reserva Ecologica Costanera Sur", "parks", [
    [-58.3569, -34.5979],
    [-58.3379, -34.6034],
    [-58.3375, -34.6257],
    [-58.3555, -34.6262],
    [-58.3642, -34.6134],
    [-58.3569, -34.5979]
  ]),
  polygon("Bosques de Palermo", "parks", [
    [-58.4312, -34.5598],
    [-58.4059, -34.5598],
    [-58.4015, -34.5782],
    [-58.4257, -34.5835],
    [-58.4312, -34.5598]
  ]),
  point("Obelisco", "poi", -58.3816, -34.6037),
  point("Casa Rosada", "poi", -58.3702, -34.6081),
  point("Congreso de la Nacion", "poi", -58.3923, -34.6091),
  point("Hospital Argerich", "hospitals", -58.3655, -34.6287),
  point("Hospital Fernandez", "hospitals", -58.4069, -34.5823),
  point("Hospital Ramos Mejia", "hospitals", -58.4096, -34.6176),
  point("Hospital Italiano", "hospitals", -58.4272, -34.6065),
  point("Puerto Madero", "poi", -58.3638, -34.6118),
  point("Retiro", "poi", -58.3747, -34.5906),
  point("Plaza de Mayo", "parks", -58.3722, -34.6083),
  point("Parque Centenario", "parks", -58.4357, -34.6062),
  point("Centro operativo TRILYNK", "operator_position", -58.3816, -34.6037)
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
