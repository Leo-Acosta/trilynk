import * as maplibregl from "/vendor/maplibre/maplibre-gl.mjs?v=gate-31-map-recovery-2";

let protocolRegistered = false;
let pmtilesLoader = null;
const VIEW_MIN_ZOOM = 5;
const VIEW_MAX_ZOOM = 22;
const PLAN_FIT_MAX_ZOOM = 18;

export function createOfflineMapRuntime({ containerId, onEvent = () => {}, onMapClick = null, onUserPan = null } = {}) {
  const container = document.getElementById(containerId);
  let map = null;
  let activeName = null;
  let loaded = false;
  let lastError = "";
  let operatorMarker = null;
  let accuracySource = null;
  let resizeObserver = null;
  let pendingRecords = [];
  let pendingPlan = null;
  let pendingPlanOptions = {};

  async function load(status) {
    const activeMap = status?.activeMap;
    if (!container || !activeMap || activeMap.type !== "PMTILES" || !activeMap.url) {
      destroy();
      onEvent("offline_map_fallback_demo", { reason: "no_pmtiles_active" });
      return { ok: false, reason: "no_pmtiles_active" };
    }
    try {
      if (map && activeName === activeMap.name && loaded) {
        requestAnimationFrame(() => map?.resize());
        return { ok: true, mapName: activeMap.name, reused: true };
      }
      await registerProtocol();
      const archiveUrl = `${window.location.origin}${activeMap.url}`;
      registerArchive(archiveUrl);
      const style = buildVectorStyle({ archiveUrl, mapName: activeMap.name });
      container.classList.add("is-loading");
      container.dataset.renderer = "MAPLIBRE";
      container.dataset.source = "PMTILES";
      container.dataset.map = activeMap.name;
      if (!map || activeName !== activeMap.name) {
        destroy();
        container.classList.add("is-loading");
        container.dataset.renderer = "MAPLIBRE";
        container.dataset.source = "PMTILES";
        container.dataset.map = activeMap.name;
        map = new maplibregl.Map({
          container,
          style,
          center: [-58.3816, -34.6037],
          zoom: 12.8,
          minZoom: VIEW_MIN_ZOOM,
          maxZoom: VIEW_MAX_ZOOM,
          interactive: true,
          dragPan: true,
          scrollZoom: true,
          touchZoomRotate: true,
          doubleClickZoom: true,
          attributionControl: false,
          logoPosition: "bottom-left"
        });
        map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
        map.on("load", () => {
          loaded = true;
          lastError = "";
          container.classList.remove("is-loading");
          container.classList.add("is-active");
          container.dataset.loaded = "true";
          container.closest(".mission-map")?.classList.add("has-offline-map");
          syncViewState();
          renderRecords(pendingRecords);
          renderPlan(pendingPlan, pendingPlanOptions);
          onEvent("offline_map_activated", { map: activeMap.name });
        });
        if (typeof onMapClick === "function") {
          map.on("click", (event) => onMapClick({
            lon: event.lngLat.lng,
            lat: event.lngLat.lat
          }));
        }
        map.on("moveend", syncViewState);
        map.on("zoomend", syncViewState);
        if (typeof onUserPan === "function") map.on("dragstart", () => onUserPan());
        map.on("error", (event) => {
          lastError = event?.error?.message ?? "maplibre_error";
          onEvent("offline_map_load_failed", { map: activeMap.name, reason: lastError });
        });
        resizeObserver = new ResizeObserver(() => map?.resize());
        resizeObserver.observe(container);
        requestAnimationFrame(() => map?.resize());
        activeName = activeMap.name;
      }
      await waitForMapLoad(map, activeMap.name);
      return { ok: true, mapName: activeMap.name };
    } catch (error) {
      destroy();
      lastError = error.message;
      onEvent("offline_map_load_failed", { map: activeMap.name, reason: error.message });
      return { ok: false, reason: error.message };
    }
  }

  function updateOperator(location) {
    if (!map || location?.lat == null || location?.lon == null) return;
    const lngLat = [Number(location.lon), Number(location.lat)];
    if (!operatorMarker) {
      const element = document.createElement("div");
      element.className = "offline-operator-marker";
      element.textContent = "OP";
      operatorMarker = new maplibregl.Marker({ element }).setLngLat(lngLat).addTo(map);
    } else {
      operatorMarker.setLngLat(lngLat);
    }
    updateAccuracyCircle(lngLat, Number(location.accuracy ?? 0));
  }

  function center(location) {
    if (!map || location?.lat == null || location?.lon == null) return false;
    map.easeTo({ center: [Number(location.lon), Number(location.lat)], zoom: Math.max(map.getZoom(), 14), duration: 400 });
    return true;
  }

  function zoomIn() {
    if (!map || !loaded) return false;
    map.zoomIn({ duration: 180 });
    return true;
  }

  function zoomOut() {
    if (!map || !loaded) return false;
    map.zoomOut({ duration: 180 });
    return true;
  }

  function resize() {
    if (!map) return false;
    map.resize();
    return true;
  }

  function setBearing(bearing) {
    if (!map || !Number.isFinite(Number(bearing))) return false;
    map.easeTo({ bearing: Number(bearing), duration: 180 });
    return true;
  }

  function renderRecords(records = []) {
    pendingRecords = Array.isArray(records) ? records : [];
    if (!map || !map.isStyleLoaded()) return;
    const features = pendingRecords
      .filter((record) => Number.isFinite(Number(record.lat)) && Number.isFinite(Number(record.lon)))
      .map((record) => ({
        type: "Feature",
        properties: {
          label: record.label ?? "Registro",
          type: record.type ?? "MARKER",
          source: record.source ?? "manual"
        },
        geometry: {
          type: "Point",
          coordinates: [Number(record.lon), Number(record.lat)]
        }
      }));
    const data = { type: "FeatureCollection", features };
    if (map.getSource("mission-records")) {
      map.getSource("mission-records").setData(data);
      return;
    }
    map.addSource("mission-records", { type: "geojson", data });
    map.addLayer({
      id: "mission-record-points",
      type: "circle",
      source: "mission-records",
      paint: {
        "circle-radius": 6,
        "circle-color": [
          "match",
          ["get", "type"],
          "GPS", "#53e025",
          "HAZARD", "#ff3b3b",
          "AIR", "#9b6cff",
          "#ffad1f"
        ],
        "circle-stroke-color": "#071018",
        "circle-stroke-width": 2
      }
    });
  }

  function renderPlan(plan, options = {}) {
    pendingPlan = plan && typeof plan === "object" ? plan : null;
    pendingPlanOptions = options && typeof options === "object" ? options : {};
    if (!map || !map.isStyleLoaded() || !pendingPlan) return;
    const waypoints = (pendingPlan.waypoints ?? []).filter(validCoordinate);
    const routeData = featureCollection(waypoints.length >= 2 ? [{
      type: "Feature",
      properties: { kind: "route" },
      geometry: { type: "LineString", coordinates: waypoints.map((point) => [Number(point.lon), Number(point.lat)]) }
    }] : []);
    const pointData = featureCollection(waypoints.map((point, index) => ({
      type: "Feature",
      properties: {
        index: index + 1,
        label: point.label ?? `Punto ${index + 1}`,
        role: point.role ?? "CHECKPOINT",
        selected: point.id === pendingPlanOptions.selectedWaypointId
      },
      geometry: { type: "Point", coordinates: [Number(point.lon), Number(point.lat)] }
    })));
    const coverageData = featureCollection((pendingPlan.coverageZones ?? [])
      .filter((zone) => validCoordinate(zone.center) && Number(zone.radiusKm) > 0)
      .map((zone) => ({
        type: "Feature",
        properties: { label: zone.label ?? "Cobertura", transport: zone.transport ?? "--" },
        geometry: {
          type: "Polygon",
          coordinates: [buildCircle([Number(zone.center.lon), Number(zone.center.lat)], Number(zone.radiusKm) * 1000)]
        }
      })));
    upsertGeoJson("plan-coverage", coverageData);
    upsertGeoJson("plan-route", routeData);
    upsertGeoJson("plan-points", pointData);
  }

  function fitPlan(plan = pendingPlan) {
    const points = (plan?.waypoints ?? []).filter(validCoordinate);
    if (!map || !loaded || !points.length) return false;
    const bounds = points.reduce(
      (result, point) => result.extend([Number(point.lon), Number(point.lat)]),
      new maplibregl.LngLatBounds([Number(points[0].lon), Number(points[0].lat)], [Number(points[0].lon), Number(points[0].lat)])
    );
    map.fitBounds(bounds, { padding: 70, maxZoom: PLAN_FIT_MAX_ZOOM, duration: 420 });
    return true;
  }

  function setPlanLayerVisibility(layer, visible) {
    if (!map || !map.isStyleLoaded()) return false;
    const ids = {
      route: ["plan-route-line"],
      points: ["plan-point-circles"],
      coverage: ["plan-coverage-fill", "plan-coverage-line"]
    }[layer] ?? [];
    ids.forEach((id) => map.getLayer(id) && map.setLayoutProperty(id, "visibility", visible ? "visible" : "none"));
    return ids.length > 0;
  }

  function isActive() {
    return Boolean(map && loaded);
  }

  function diagnostics() {
    const bounds = container?.getBoundingClientRect();
    return {
      active: Boolean(map && loaded),
      loaded,
      renderer: map ? "MAPLIBRE" : "DEMO",
      source: map ? "PMTILES" : "NONE",
      mapName: activeName,
      lastError,
      webgl: hasWebGl(),
      mapLibreSupported: maplibregl.supported?.() ?? null,
      secureContext: window.isSecureContext,
      browser: browserLabel(),
      container: bounds ? {
        width: Math.round(bounds.width),
        height: Math.round(bounds.height)
      } : null,
      center: map ? [map.getCenter().lng, map.getCenter().lat] : null,
      zoom: map ? map.getZoom() : null
    };
  }

  function destroy() {
    resizeObserver?.disconnect();
    resizeObserver = null;
    if (map) {
      map.remove();
      map = null;
    }
    activeName = null;
    loaded = false;
    operatorMarker = null;
    accuracySource = null;
    container?.classList.remove("is-active");
    container?.classList.remove("is-loading");
    if (container) {
      delete container.dataset.renderer;
      delete container.dataset.source;
      delete container.dataset.map;
      delete container.dataset.loaded;
    }
    container?.closest(".mission-map")?.classList.remove("has-offline-map");
  }

  function upsertGeoJson(sourceId, data) {
    const source = map.getSource(sourceId);
    if (source) {
      source.setData(data);
      return;
    }
    map.addSource(sourceId, { type: "geojson", data });
    if (sourceId === "plan-route") {
      map.addLayer({
        id: "plan-route-line",
        type: "line",
        source: sourceId,
        paint: { "line-color": "#24cfff", "line-width": 5, "line-opacity": 0.95 }
      });
    }
    if (sourceId === "plan-coverage") {
      map.addLayer({
        id: "plan-coverage-fill",
        type: "fill",
        source: sourceId,
        paint: { "fill-color": "#6fcb18", "fill-opacity": 0.16 }
      });
      map.addLayer({
        id: "plan-coverage-line",
        type: "line",
        source: sourceId,
        paint: { "line-color": "#6fcb18", "line-width": 2, "line-dasharray": [3, 2] }
      });
    }
    if (sourceId === "plan-points") {
      map.addLayer({
        id: "plan-point-circles",
        type: "circle",
        source: sourceId,
        paint: {
          "circle-radius": ["case", ["boolean", ["get", "selected"], false], 16, 12],
          "circle-color": ["match", ["get", "role"], "RISK", "#ff3b3b", "START", "#53e025", "END", "#ffad1f", "#071018"],
          "circle-stroke-color": ["case", ["boolean", ["get", "selected"], false], "#ffffff", "#24cfff"],
          "circle-stroke-width": ["case", ["boolean", ["get", "selected"], false], 5, 3]
        }
      });
    }
  }

  function waitForMapLoad(candidate, mapName, timeoutMs = 15_000) {
    if (!candidate) return Promise.reject(new Error("maplibre_instance_missing"));
    if (candidate.loaded()) {
      loaded = true;
      container.dataset.loaded = "true";
      container.closest(".mission-map")?.classList.add("has-offline-map");
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const onLoad = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        candidate.off("load", onLoad);
        reject(new Error(lastError || `maplibre_load_timeout:${mapName}`));
      }, timeoutMs);
      candidate.once("load", onLoad);
    });
  }

  function updateAccuracyCircle(center, accuracyMeters) {
    if (!map || !Number.isFinite(accuracyMeters) || accuracyMeters <= 0) return;
    const data = {
      type: "FeatureCollection",
      features: [{
        type: "Feature",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [buildCircle(center, Math.min(accuracyMeters, 5000))]
        }
      }]
    };
    if (!accuracySource && map.isStyleLoaded()) {
      map.addSource("operator-accuracy", { type: "geojson", data });
      map.addLayer({
        id: "operator-accuracy-fill",
        type: "fill",
        source: "operator-accuracy",
        paint: {
          "fill-color": "#53e025",
          "fill-opacity": 0.12
        }
      });
      map.addLayer({
        id: "operator-accuracy-line",
        type: "line",
        source: "operator-accuracy",
        paint: {
          "line-color": "#53e025",
          "line-width": 2
        }
      });
      accuracySource = map.getSource("operator-accuracy");
      return;
    }
    accuracySource = map.getSource("operator-accuracy");
    accuracySource?.setData(data);
  }

  function syncViewState() {
    if (!map || !container) return;
    const center = map.getCenter();
    container.dataset.center = `${center.lng.toFixed(6)},${center.lat.toFixed(6)}`;
    container.dataset.zoom = map.getZoom().toFixed(2);
  }

  return {
    load,
    updateOperator,
    center,
    zoomIn,
    zoomOut,
    resize,
    setBearing,
    renderRecords,
    renderPlan,
    fitPlan,
    setPlanLayerVisibility,
    isActive,
    diagnostics,
    destroy
  };
}

function featureCollection(features) {
  return { type: "FeatureCollection", features };
}

function validCoordinate(point) {
  const lat = Number(point?.lat);
  const lon = Number(point?.lon);
  return Number.isFinite(lat) && lat >= -90 && lat <= 90 && Number.isFinite(lon) && lon >= -180 && lon <= 180;
}

function hasWebGl() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

async function registerProtocol() {
  const PMTiles = await loadPmtilesStandalone();
  if (protocolRegistered) return;
  const protocol = new PMTiles.Protocol({ metadata: true });
  globalThis.trilynkPmtilesProtocol = protocol;
  maplibregl.addProtocol("pmtiles", protocol.tile);
  protocolRegistered = true;
}

function registerArchive(archiveUrl) {
  const PMTiles = globalThis.pmtiles;
  const protocol = globalThis.trilynkPmtilesProtocol;
  if (!PMTiles?.PMTiles || !PMTiles?.FetchSource || !protocol?.add) return;
  if (protocol.get?.(archiveUrl)) return;
  const source = new PMTiles.FetchSource(archiveUrl, new Headers(), "same-origin");
  protocol.add(new PMTiles.PMTiles(source));
}

async function loadPmtilesStandalone() {
  if (globalThis.pmtiles?.Protocol) return globalThis.pmtiles;
  if (!pmtilesLoader) {
    pmtilesLoader = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "/vendor/pmtiles/pmtiles.js?v=gate-2-recovery-3";
      script.async = true;
      script.onload = () => globalThis.pmtiles?.Protocol
        ? resolve(globalThis.pmtiles)
        : reject(new Error("pmtiles global missing"));
      script.onerror = () => reject(new Error("pmtiles asset load failed"));
      document.head.append(script);
    });
  }
  return pmtilesLoader;
}

function browserLabel() {
  const userAgent = navigator.userAgent;
  if (/Edg\//.test(userAgent)) return "EDGE";
  if (/Brave/i.test(navigator.brave?.isBrave ? "Brave" : "")) return "BRAVE";
  if (/Chrome\//.test(userAgent)) return "CHROMIUM";
  if (/Firefox\//.test(userAgent)) return "FIREFOX";
  return "OTRO";
}

function buildVectorStyle({ archiveUrl, mapName }) {
  return {
    version: 8,
    name: `TRILYNK Offline ${mapName}`,
    sources: {
      offline: {
        type: "vector",
        url: `pmtiles://${archiveUrl}`
      }
    },
    layers: [
      {
        id: "background",
        type: "background",
        paint: { "background-color": "#071018" }
      },
      {
        id: "earth",
        type: "fill",
        source: "offline",
        "source-layer": "earth",
        paint: { "fill-color": "#13201d" }
      },
      {
        id: "landuse-parks",
        type: "fill",
        source: "offline",
        "source-layer": "landuse",
        filter: ["in", ["get", "kind"], ["literal", ["park", "forest", "grass", "recreation_ground", "cemetery"]]],
        paint: { "fill-color": "#1f5135", "fill-opacity": 0.82 }
      },
      {
        id: "water-fill",
        type: "fill",
        source: "offline",
        "source-layer": "water",
        paint: { "fill-color": "#07536b", "fill-opacity": 0.92 }
      },
      {
        id: "boundaries",
        type: "line",
        source: "offline",
        "source-layer": "boundaries",
        minzoom: 7,
        paint: {
          "line-color": "#4f7180",
          "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.6, 14, 1.4],
          "line-dasharray": [3, 3],
          "line-opacity": 0.72
        }
      },
      {
        id: "roads-minor",
        type: "line",
        source: "offline",
        "source-layer": "roads",
        minzoom: 12,
        filter: ["!", ["in", ["get", "kind"], ["literal", ["highway", "major_road", "trunk", "motorway"]]]],
        paint: {
          "line-color": "#738896",
          "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.55, 15, 1.8],
          "line-opacity": 0.66
        }
      },
      {
        id: "roads-major-casing",
        type: "line",
        source: "offline",
        "source-layer": "roads",
        filter: ["in", ["get", "kind"], ["literal", ["highway", "major_road", "trunk", "motorway"]]],
        paint: {
          "line-color": "#031018",
          "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1.8, 15, 7]
        }
      },
      {
        id: "roads-major",
        type: "line",
        source: "offline",
        "source-layer": "roads",
        filter: ["in", ["get", "kind"], ["literal", ["highway", "major_road", "trunk", "motorway"]]],
        paint: {
          "line-color": "#f0a21a",
          "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.9, 15, 4],
          "line-opacity": 0.96
        }
      },
      {
        id: "buildings",
        type: "fill",
        source: "offline",
        "source-layer": "buildings",
        minzoom: 13,
        paint: {
          "fill-color": "#38464d",
          "fill-outline-color": "#7292a0",
          "fill-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0.36, 15, 0.68]
        }
      },
      {
        id: "pois-hospitals",
        type: "circle",
        source: "offline",
        "source-layer": "pois",
        minzoom: 12,
        filter: ["in", ["get", "kind"], ["literal", ["hospital", "clinic", "doctors"]]],
        paint: {
          "circle-color": "#ff3b3b",
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 4, 15, 7],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 1.6
        }
      },
      {
        id: "pois-reference",
        type: "circle",
        source: "offline",
        "source-layer": "pois",
        minzoom: 13,
        filter: ["in", ["get", "kind"], ["literal", ["school", "university", "police", "fire_station", "station", "bus_stop", "subway"]]],
        paint: {
          "circle-color": "#24cfff",
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 13, 2.2, 15, 4.8],
          "circle-stroke-color": "#071018",
          "circle-stroke-width": 1.2,
          "circle-opacity": 0.86
        }
      }
    ]
  };
}

function buildCircle([lon, lat], radiusMeters) {
  const points = [];
  const earthRadius = 6378137;
  const latRad = lat * Math.PI / 180;
  const lonRad = lon * Math.PI / 180;
  const distance = radiusMeters / earthRadius;
  for (let index = 0; index <= 64; index += 1) {
    const bearing = 2 * Math.PI * index / 64;
    const pointLat = Math.asin(
      Math.sin(latRad) * Math.cos(distance) +
      Math.cos(latRad) * Math.sin(distance) * Math.cos(bearing)
    );
    const pointLon = lonRad + Math.atan2(
      Math.sin(bearing) * Math.sin(distance) * Math.cos(latRad),
      Math.cos(distance) - Math.sin(latRad) * Math.sin(pointLat)
    );
    points.push([pointLon * 180 / Math.PI, pointLat * 180 / Math.PI]);
  }
  return points;
}
