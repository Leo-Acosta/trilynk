export const CARTOGRAPHY_DENSITY = Object.freeze({
  BAJA: "BAJA",
  MEDIA: "MEDIA",
  ALTA: "ALTA"
});

export const CARTOGRAPHY_GROUPS = Object.freeze({
  roads: ["roads-paths", "roads-minor", "roads-major-casing", "roads-major", "road-labels-major", "road-labels-minor", "road-labels-paths"],
  places: ["place-labels"],
  poi: ["pois-hospitals", "pois-reference", "pois-parks", "poi-icons", "poi-labels"],
  buildings: ["buildings"],
  water: ["water-fill", "water-labels"],
  landuse: ["landcover", "landuse-parks"],
  boundaries: ["boundaries"]
});

const KIND_LABELS = Object.freeze({
  hospital: "Hospital",
  clinic: "Clinica",
  doctors: "Centro medico",
  police: "Policia",
  fire_station: "Bomberos",
  school: "Escuela",
  university: "Universidad",
  station: "Estacion",
  train_station: "Estacion ferroviaria",
  subway: "Estacion de subte",
  bus_stop: "Parada de transporte",
  park: "Parque",
  playground: "Plaza o espacio recreativo",
  major_road: "Via principal",
  highway: "Autopista o ruta",
  path: "Sendero",
  water: "Agua",
  locality: "Localidad",
  neighbourhood: "Barrio"
});

export function verifiedFeatureName(properties = {}) {
  return clean(properties["name:es"]) || clean(properties.name) || clean(properties.ref) || "";
}

export function describeCartographicFeature({ properties = {}, sourceLayer = "", layerId = "" } = {}) {
  const name = verifiedFeatureName(properties);
  const kind = clean(properties.kind) || clean(properties.kind_detail) || "sin_clasificar";
  return {
    name,
    kind,
    kindLabel: KIND_LABELS[kind] ?? technicalKindLabel(kind),
    sourceLayer: clean(sourceLayer) || "desconocida",
    layerId: clean(layerId) || "desconocida",
    provenance: "OpenStreetMap / Protomaps PMTiles",
    verified: Boolean(name && sourceLayer)
  };
}

export function normalizeCartographyQuery(value) {
  return clean(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es");
}

export function matchesCartographyQuery(properties, query) {
  const normalized = normalizeCartographyQuery(query);
  if (normalized.length < 2) return false;
  return [properties?.["name:es"], properties?.name, properties?.ref]
    .some((value) => normalizeCartographyQuery(value).includes(normalized));
}

export function cartographyDensitySettings(value) {
  const density = Object.values(CARTOGRAPHY_DENSITY).includes(value) ? value : CARTOGRAPHY_DENSITY.MEDIA;
  return {
    density,
    textPadding: density === CARTOGRAPHY_DENSITY.BAJA ? 10 : density === CARTOGRAPHY_DENSITY.ALTA ? 2 : 5,
    showMinorRoadLabels: density !== CARTOGRAPHY_DENSITY.BAJA,
    showPathLabels: density === CARTOGRAPHY_DENSITY.ALTA,
    showPoiLabels: density !== CARTOGRAPHY_DENSITY.BAJA
  };
}

function technicalKindLabel(value) {
  return value.split("_").filter(Boolean).map((part) => part[0]?.toUpperCase() + part.slice(1)).join(" ") || "Sin clasificar";
}

function clean(value) {
  return typeof value === "string" ? value.trim().slice(0, 160) : "";
}
