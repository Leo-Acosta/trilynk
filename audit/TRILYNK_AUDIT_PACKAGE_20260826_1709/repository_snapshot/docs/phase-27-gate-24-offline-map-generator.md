# GATE 24 - Generador de mapas offline PMTiles por zona operativa

Estado: implementado como preparador local seguro. No descarga ni genera archivos pesados sin confirmacion humana.

## Flujo operativo

1. Definir zona por centro/radio o bounding box.
2. Preparar metadata y manifest local.
3. Confirmar fuente y tamano antes de descargar o extraer PMTiles.
4. Colocar el archivo `.pmtiles` final en `edge/data/maps`.
5. TRILYNK Command lo detecta por `/v1/maps/status` y lo carga con MapLibre/PMTiles si existe.

## Comando portable

Desde `edge`:

```powershell
npm run maps:prepare -- --name sector-norte --center <REDACTED_COORDINATE>,<REDACTED_COORDINATE> --radius-km 10 --max-zoom 14
```

Alternativa con bounding box:

```powershell
npm run maps:prepare -- --name sector-norte --bbox -58.50,-34.70,-58.25,-34.52 --min-zoom 6 --max-zoom 14
```

Salida esperada:

- `edge/data/maps/<nombre>.metadata.json`
- `edge/data/maps/maps-manifest.json`
- ruta reservada `edge/data/maps/<nombre>.pmtiles`

## Capas declaradas

- mapa base;
- caminos/rutas;
- agua/rios;
- edificios/zonas urbanas;
- puntos de referencia;
- limites administrativos;
- limites operativos;
- waypoints;
- zonas de cobertura;
- zonas de riesgo;
- puntos SOS;
- registros GPS;
- ruta de mision;
- posicion del operador.

La capa `relief` queda soportada como declaracion, pero debe confirmarse la fuente de relieve porque suele requerir datos adicionales.

## Antes de descargar o generar un PMTiles real

Necesito que confirmes:

- zona exacta: centro/radio, bbox, o archivo GeoJSON/KML/GPX;
- zoom maximo deseado;
- fuente: Protomaps/PMTiles preparado, extracto OSM, MBTiles existente o pipeline propio;
- si queres relieve/topografia real;
- limite maximo de peso aceptable.

El sistema ya calcula una estimacion de:

- area en km2;
- cantidad aproximada de tiles;
- rango aproximado de MB;
- riesgo bajo/medio/alto.

## Riesgos y limites

- Un radio grande con zoom 14/15 puede crear archivos pesados.
- Relieve real puede necesitar una fuente separada.
- MBTiles queda detectado, pero el render directo actual es PMTiles.
- GPS real funciona aunque no exista mapa offline: se dibuja sobre el mapa demo y se registra localmente.
- Google Maps no se usa y no es dependencia del sistema.

## Endpoint

`POST /v1/maps/prepare`

Requiere:

- sesion local;
- CSRF;
- permiso `mission:configure` (supervisor/admin).

`GET /v1/maps/status` ahora informa:

- mapas `.pmtiles`/`.mbtiles` detectados;
- zonas preparadas;
- mapa activo;
- capas;
- warnings honestos si falta el archivo pesado.
