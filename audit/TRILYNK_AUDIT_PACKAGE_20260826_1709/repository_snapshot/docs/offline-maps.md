# TRILYNK offline maps

## Current support

GATE 23 enables real offline rendering for PMTiles through local MapLibre GL JS and local PMTiles protocol assets.

Installed local dependencies:

- `maplibre-gl` 6.3.0
- `pmtiles` 4.5.0

No CDN, Google Maps, or mandatory Internet services are used during operation after dependencies and map files exist locally.

## Where to place maps

Put offline map files here:

```text
edge/data/maps
```

Supported runtime render:

- `.pmtiles`

Detected but not rendered yet:

- `.mbtiles`

## Manifest

Create:

```text
edge/data/maps/maps-manifest.json
```

Example:

```json
{
  "name": "Sector Norte",
  "activeMap": "sector-norte.pmtiles",
  "projection": "WGS84",
  "notes": "Mapa offline privado para mision local."
}
```

Then restart TRILYNK Edge and open:

```text
http://<REDACTED_PRIVATE_IP>.1:8787/command
```

The UI should switch from `TOPO DEMO` to `MAPA OFFLINE` when a valid PMTiles package is available.

## Backend endpoints

```text
GET /v1/maps/status
GET /v1/maps/files/<map-name>.pmtiles
```

The file endpoint supports HTTP Range requests and only serves files from `edge/data/maps`.

## MBTiles status

MBTiles is detected in `/v1/maps/status`, but rendering MBTiles requires a SQLite reader/server. It is intentionally not enabled in this gate to avoid adding native SQLite dependencies on Windows before selecting the safest package and tile scheme handling.

Recommended follow-up:

- choose a SQLite dependency;
- read MBTiles metadata;
- serve `z/x/y` tiles;
- handle XYZ vs TMS;
- content-type by tile format.

## Operational fallback

If no PMTiles is present or MapLibre fails to load, TRILYNK keeps the tactical demo canvas active and clearly marks:

- `MAPA OFFLINE NO CARGADO`
- `FALLBACK DEMO`
- `GPS REAL SIN MAPA` when GPS works but no tiles are loaded.
