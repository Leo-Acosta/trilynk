# Evidencia integrada - GATE 4

Fecha: 2026-08-16

## Punto de recuperacion

- Base estable GATE 2: commit `74fefcd`.
- Rama de trabajo: `codex/gate-04-realtime-location`.
- Build web: `gate-04-realtime-location-2`.

## Resultados

- `node --check public/command/app.js`: aprobado.
- `node --check public/command/gps-domain.js`: aprobado.
- `node --check public/command/offline-map.js`: aprobado.
- `node --check src/http.js`: aprobado.
- `npm test`: 157 pruebas aprobadas, 0 fallidas.
- `npm run security:scan`: `TRILYNK security scan passed`.

## Hallazgo corregido

El valor `null` de velocidad y rumbo del navegador se convertia implicitamente
en cero. Esto impedia derivar velocidad y rumbo a partir de dos posiciones. La
normalizacion ahora diferencia dato ausente de cero real y las pruebas cubren
el caso.

## Recuperacion GATE 4.2

- Se reprodujo el fallback al iniciar `node edge/src/server.js` desde la raiz del repositorio.
- Causa: mapas y dependencias del renderer se resolvian parcialmente contra `process.cwd()`.
- Correccion: `config.mapsDir`, `config.operationExportDir` y `EDGE_NODE_MODULES` usan rutas absolutas derivadas del modulo.
- PMTiles activo: `buenos-aires-argentina-50km.pmtiles`.
- API: `OFFLINE_OPERATIONAL`, `offlineReady=true`, `serverReady=true`.
- Range verificado: HTTP 206, cabecera `PMTiles` version 3.
- GPS: los timeouts tardios ya no invalidan una lectura fresca; existe reintento de precision equilibrada y watchdog de adquisicion.

## Limite de evidencia

La inspeccion de interfaz confirma que los nuevos campos de estado se sirven en
localhost. La automatizacion no certifica movimiento ni perdida de señal de un
sensor fisico. Esa evidencia queda expresamente pendiente para GATE 15.
