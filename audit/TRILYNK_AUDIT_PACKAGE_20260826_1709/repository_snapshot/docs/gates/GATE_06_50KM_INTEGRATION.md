# GATE 6 - Cartografia offline Buenos Aires 50 km

## Estado: IMPLEMENTADO Y VERIFICADO

El paquete se genero como archivo nuevo. El mapa estable de 10 km no fue sobrescrito y permanece disponible como fallback.

| Campo | Resultado real |
|---|---|
| Fuente | Protomaps Basemap build `20260722`; OpenStreetMap y Natural Earth |
| Archivo | `edge/data/maps/buenos-aires-argentina-50km.pmtiles` |
| BBox | `-58.928,-35.053,-57.835,-34.154` |
| Centro | `<REDACTED_COORDINATE>,<REDACTED_COORDINATE>` |
| Zoom real de la fuente | z0-z15 |
| Teselas direccionadas | 13.471 |
| Tamano | 46.079.241 bytes / 43,94 MiB |
| SHA-256 | `17275a696494aaf7b7f92ff256dd1b3c4d3b47b46bf5cec21df2374125b1a53a` |
| Formato | PMTiles v3 / MVT / gzip |
| CLI portable | pmtiles 1.31.2 dentro de `.toolchain/pmtiles` |

## Capas verificadas

`boundaries`, `buildings`, `earth`, `landcover`, `landuse`, `places`, `pois`, `roads` y `water`.

## Controles ejecutados

- `pmtiles verify` aprobado.
- Cabecera `PMTiles` y version 3 aprobadas.
- Tamano y SHA-256 registrados en el catalogo.
- Cobertura del punto de prueba `<REDACTED_COORDINATE>,<REDACTED_COORDINATE>` aprobada.
- Integracion atomica mediante `maps-selection.json`.
- Estado API: `offlineReady: true`, seleccion `persisted` y paquete activo de 50 km.
- Servicio de archivo: HTTP Range `206`, `Accept-Ranges: bytes` y cabecera `PMTiles v3`.
- Regresion Core/Edge: 147 de 147 pruebas aprobadas.
- Escaneo de seguridad: aprobado.
- El paquete de 10 km se conserva como fallback verificado.
- El mapa no requiere Internet durante la operacion.

## Limite conocido

La build oficial disponible llega hasta z15. No se declara z16. Un paquete urbano z16/z17 debe generarse y medirse por separado para evitar un archivo innecesariamente grande.
