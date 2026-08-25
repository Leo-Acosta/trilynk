import fs from "node:fs/promises";
import path from "node:path";
import { isValidLatitude, isValidLongitude, normalizeCoordinate } from "./location-domain.js";

export const DEFAULT_OFFLINE_MAP_LAYERS = [
  "base",
  "roads",
  "water",
  "buildings",
  "poi",
  "boundaries",
  "mission_boundaries",
  "waypoints",
  "coverage_zones",
  "hazards",
  "sos",
  "gps_records",
  "mission_route",
  "operator_position"
];

const LAYER_LABELS = {
  base: "Mapa base",
  roads: "Caminos y rutas",
  relief: "Relieve / topografia",
  water: "Agua y rios",
  buildings: "Edificios / urbano",
  poi: "Puntos de referencia",
  boundaries: "Limites administrativos",
  mission_boundaries: "Limites operativos",
  waypoints: "Waypoints",
  coverage_zones: "Zonas de cobertura",
  hazards: "Zonas de riesgo",
  sos: "Puntos SOS",
  gps_records: "Registros GPS",
  mission_route: "Ruta de mision",
  operator_position: "Posicion del operador"
};

export function buildOfflineMapPlan(input = {}) {
  const name = normalizeName(input.name ?? "zona-operativa");
  const slug = slugify(name);
  const zoom = normalizeZoom(input.zoom ?? {
    min: input.minZoom ?? 6,
    max: input.maxZoom ?? 14
  });
  const bbox = input.bbox
    ? normalizeBbox(input.bbox)
    : bboxFromCenterRadius(input.center ?? { lat: input.lat, lon: input.lon }, input.radiusKm ?? 10);
  const center = centerFromBbox(bbox);
  const layers = normalizeLayers(input.layers);
  const areaKm2 = estimateAreaKm2(bbox);
  const approximateTileCount = estimateTileCount(bbox, zoom.min, zoom.max);
  const estimatedWeightMb = estimateWeightMb({ layers, tileCount: approximateTileCount });
  const riskLevel = riskFor({ areaKm2, tileCount: approximateTileCount, maxZoom: zoom.max });
  const warnings = buildWarnings({ input, areaKm2, tileCount: approximateTileCount, riskLevel, layers });

  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    name,
    slug,
    fileName: `${slug}.pmtiles`,
    status: "PREPARED_NO_PMTILES_FILE",
    operationOfflineAfterFileReady: true,
    bbox,
    center,
    radiusKm: input.radiusKm == null ? null : roundNumber(input.radiusKm, 2),
    zoom,
    layers,
    layerLabels: layers.map((id) => ({ id, label: LAYER_LABELS[id] })),
    estimated: {
      areaKm2: roundNumber(areaKm2, 2),
      approximateTileCount,
      weightRangeMb: estimatedWeightMb,
      riskLevel
    },
    sources: [
      {
        id: "protomaps-pmtiles-extract",
        label: "PMTiles preparado / Protomaps extract",
        requiresInternetToGenerate: true,
        worksOfflineAfterGeneration: true,
        notes: "Recomendado para empezar: genera un .pmtiles vectorial por bounding box."
      },
      {
        id: "osm-extract",
        label: "OpenStreetMap extract + tile pipeline",
        requiresInternetToGenerate: true,
        worksOfflineAfterGeneration: true,
        notes: "Mas flexible, pero requiere pipeline portable mas pesado."
      },
      {
        id: "mbtiles-convert",
        label: "MBTiles existente convertido a PMTiles",
        requiresInternetToGenerate: false,
        worksOfflineAfterGeneration: true,
        notes: "Util si ya tenes un MBTiles de la zona."
      }
    ],
    tools: [
      "pmtiles CLI portable o npx pmtiles",
      "MapLibre GL JS en TRILYNK Command",
      "Archivo .pmtiles ubicado en edge/data/maps"
    ],
    output: {
      directory: "edge/data/maps",
      pmtiles: `edge/data/maps/${slug}.pmtiles`,
      metadata: `edge/data/maps/${slug}.metadata.json`,
      manifest: "edge/data/maps/maps-manifest.json"
    },
    commands: buildSuggestedCommands({ slug, bbox, zoom })
  };
}

export async function writeOfflineMapPreparation({ mapsDir, request }) {
  const plan = buildOfflineMapPlan(request);
  const resolvedMapsDir = path.resolve(mapsDir);
  const metadataPath = path.join(resolvedMapsDir, `${plan.slug}.metadata.json`);
  const manifestPath = path.join(resolvedMapsDir, "maps-manifest.json");
  await fs.mkdir(resolvedMapsDir, { recursive: true });
  await fs.writeFile(metadataPath, `${JSON.stringify(plan, null, 2)}\n`);
  const manifest = await readManifest(manifestPath);
  const pmtilesPath = path.join(resolvedMapsDir, plan.fileName);
  const hasPmtiles = await exists(pmtilesPath);
  const storage = await storageStatus(resolvedMapsDir);
  const preparedMaps = [
    planManifestEntry(plan, hasPmtiles),
    ...(manifest.preparedMaps ?? []).filter((entry) => entry.slug !== plan.slug)
  ].slice(0, 20);
  const nextManifest = {
    version: 1,
    name: manifest.name ?? "TRILYNK offline maps",
    projection: manifest.projection ?? "WGS84",
    activeMap: hasPmtiles ? plan.fileName : manifest.activeMap ?? null,
    preparedMaps,
    updatedAt: new Date().toISOString(),
    notes: hasPmtiles
      ? "PMTiles detectado y registrado."
      : "Zona preparada. Falta colocar/generar el archivo .pmtiles indicado."
  };
  await fs.writeFile(manifestPath, `${JSON.stringify(nextManifest, null, 2)}\n`);
  return {
    ok: true,
    plan,
    manifest: nextManifest,
    files: {
      metadataPath,
      manifestPath,
      pmtilesPath,
      pmtilesExists: hasPmtiles
    },
    storage
  };
}

async function storageStatus(directory) {
  try {
    const stat = await fs.statfs(directory);
    return {
      availableBytes: Number(stat.bavail) * Number(stat.bsize),
      totalBytes: Number(stat.blocks) * Number(stat.bsize)
    };
  } catch {
    return { availableBytes: null, totalBytes: null };
  }
}

export async function listOfflineMapMetadata(mapsDir) {
  const resolved = path.resolve(mapsDir);
  let entries = [];
  try {
    entries = await fs.readdir(resolved, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  const metadata = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".metadata.json")) continue;
    try {
      const parsed = JSON.parse(await fs.readFile(path.join(resolved, entry.name), "utf8"));
      metadata.push({
        name: parsed.name,
        slug: parsed.slug,
        fileName: parsed.fileName,
        status: parsed.status,
        generatedAt: parsed.generatedAt,
        bbox: parsed.bbox,
        center: parsed.center,
        layers: parsed.layers ?? [],
        estimated: parsed.estimated,
        output: parsed.output
      });
    } catch {
      metadata.push({ name: entry.name, status: "METADATA_CORRUPT", layers: [] });
    }
  }
  return metadata.sort((left, right) => String(right.generatedAt).localeCompare(String(left.generatedAt)));
}

function normalizeName(name) {
  const value = String(name ?? "").trim().slice(0, 80);
  if (value.length < 3) throw new Error("map name must have at least 3 characters");
  return value;
}

function slugify(value) {
  const slug = String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  if (!slug) throw new Error("map name cannot produce a safe file name");
  return slug;
}

function normalizeZoom(zoom) {
  const min = Number.parseInt(zoom.min ?? zoom.minZoom ?? 6, 10);
  const max = Number.parseInt(zoom.max ?? zoom.maxZoom ?? 14, 10);
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max > 16 || min > max) {
    throw new Error("invalid zoom range");
  }
  return { min, max };
}

function normalizeBbox(bbox) {
  const source = Array.isArray(bbox)
    ? { west: bbox[0], south: bbox[1], east: bbox[2], north: bbox[3] }
    : bbox;
  const west = normalizeCoordinate(source.west);
  const south = normalizeCoordinate(source.south);
  const east = normalizeCoordinate(source.east);
  const north = normalizeCoordinate(source.north);
  if (!isValidLongitude(west) || !isValidLongitude(east) || !isValidLatitude(south) || !isValidLatitude(north)) {
    throw new Error("invalid bounding box coordinates");
  }
  if (west >= east || south >= north) {
    throw new Error("bounding box must be west,south,east,north");
  }
  return { west, south, east, north };
}

function bboxFromCenterRadius(center, radiusKm) {
  const lat = normalizeCoordinate(center.lat);
  const lon = normalizeCoordinate(center.lon);
  const radius = Number(radiusKm);
  if (!isValidLatitude(lat) || !isValidLongitude(lon)) throw new Error("invalid map center");
  if (!Number.isFinite(radius) || radius <= 0 || radius > 250) throw new Error("radiusKm must be between 0 and 250");
  const latDelta = radius / 111.32;
  const lonDelta = radius / (111.32 * Math.max(Math.cos((lat * Math.PI) / 180), 0.1));
  return normalizeBbox({
    west: clamp(lon - lonDelta, -180, 180),
    south: clamp(lat - latDelta, -90, 90),
    east: clamp(lon + lonDelta, -180, 180),
    north: clamp(lat + latDelta, -90, 90)
  });
}

function centerFromBbox(bbox) {
  return {
    lat: normalizeCoordinate((bbox.south + bbox.north) / 2),
    lon: normalizeCoordinate((bbox.west + bbox.east) / 2)
  };
}

function normalizeLayers(layers) {
  const requested = Array.isArray(layers)
    ? layers
    : typeof layers === "string"
      ? layers.split(",")
      : DEFAULT_OFFLINE_MAP_LAYERS;
  const normalized = requested.map((layer) => String(layer).trim()).filter(Boolean);
  const unsupported = normalized.filter((layer) => !LAYER_LABELS[layer]);
  if (unsupported.length > 0) {
    throw new Error(`unsupported map layers: ${unsupported.join(", ")}`);
  }
  return [...new Set(normalized)];
}

function estimateAreaKm2(bbox) {
  const latKm = (bbox.north - bbox.south) * 111.32;
  const midLat = ((bbox.north + bbox.south) / 2) * Math.PI / 180;
  const lonKm = (bbox.east - bbox.west) * 111.32 * Math.cos(midLat);
  return Math.abs(latKm * lonKm);
}

function estimateTileCount(bbox, minZoom, maxZoom) {
  let total = 0;
  for (let zoom = minZoom; zoom <= maxZoom; zoom += 1) {
    const westTile = lonToTileX(bbox.west, zoom);
    const eastTile = lonToTileX(bbox.east, zoom);
    const northTile = latToTileY(bbox.north, zoom);
    const southTile = latToTileY(bbox.south, zoom);
    total += (Math.abs(eastTile - westTile) + 1) * (Math.abs(southTile - northTile) + 1);
  }
  return total;
}

function estimateWeightMb({ layers, tileCount }) {
  const layerFactor = 0.55 + (layers.length * 0.08);
  const low = Math.max(1, Math.round(tileCount * layerFactor * 0.012));
  const high = Math.max(low + 1, Math.round(tileCount * layerFactor * 0.04));
  return `${low}-${high} MB`;
}

function riskFor({ areaKm2, tileCount, maxZoom }) {
  if (areaKm2 > 6000 || tileCount > 250000 || maxZoom > 15) return "ALTO";
  if (areaKm2 > 1200 || tileCount > 60000 || maxZoom > 14) return "MEDIO";
  return "BAJO";
}

function buildWarnings({ input, areaKm2, tileCount, riskLevel, layers }) {
  const warnings = ["NO SE DESCARGO NI GENERO PMTILES PESADO"];
  if (!input.bbox && input.radiusKm == null) warnings.push("RADIO DEFAULT 10 KM APLICADO");
  if (riskLevel !== "BAJO") warnings.push(`AREA/TILES ${riskLevel}: confirme antes de descargar`);
  if (areaKm2 > 6000) warnings.push("AREA MUY GRANDE: considere dividir por sectores");
  if (tileCount > 250000) warnings.push("MUCHOS TILES: puede generar archivo grande");
  if (layers.includes("relief")) warnings.push("RELIEVE PUEDE REQUERIR FUENTE ADICIONAL");
  return warnings;
}

function buildSuggestedCommands({ slug, bbox, zoom }) {
  const bboxArg = `${bbox.west},${bbox.south},${bbox.east},${bbox.north}`;
  return {
    prepareOnly: `npm run maps:prepare -- --name "${slug}" --bbox ${bboxArg} --min-zoom ${zoom.min} --max-zoom ${zoom.max}`,
    futurePmtilesExtract: `pmtiles extract <fuente-global.pmtiles> edge/data/maps/${slug}.pmtiles --bbox=${bboxArg} --minzoom=${zoom.min} --maxzoom=${zoom.max}`,
    afterFileReady: `Colocar edge/data/maps/${slug}.pmtiles y actualizar maps-manifest.json activeMap="${slug}.pmtiles"`
  };
}

function planManifestEntry(plan, hasPmtiles) {
  return {
    name: plan.name,
    slug: plan.slug,
    fileName: plan.fileName,
    status: hasPmtiles ? "PMTILES_READY" : "PREPARED_WAITING_FOR_FILE",
    generatedAt: plan.generatedAt,
    bbox: plan.bbox,
    center: plan.center,
    layers: plan.layers,
    estimated: plan.estimated
  };
}

async function readManifest(manifestPath) {
  try {
    return JSON.parse(await fs.readFile(manifestPath, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function lonToTileX(lon, zoom) {
  return Math.floor(((lon + 180) / 360) * (2 ** zoom));
}

function latToTileY(lat, zoom) {
  const rad = lat * Math.PI / 180;
  return Math.floor((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * (2 ** zoom));
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function roundNumber(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(Number(value) * factor) / factor;
}
