# GATE 17.5 - Convergencia map-first y cartografia hibrida offline

## Resultado

El cliente Android prioriza el mapa operativo y reduce los paneles permanentes de metricas en MAPA y PLAN. El motor PMTiles inspecciona el tipo real de cada archivo y genera un estilo MapLibre compatible con datos vectoriales o imagen raster.

## Regla de veracidad

- `BASE VECTORIAL`: calles, agua, edificios y otros objetos provenientes del PMTiles OSM/Protomaps instalado.
- `BASE IMAGEN`: fotografia aerea u ortofoto incluida en un PMTiles raster con fuente y licencia documentadas.
- La base vectorial oscura actual es cartografia real, pero no es imagen satelital.
- TRILYNK no usa Google Maps ni descarga imagenes externas durante la operacion.

## Paquetes admitidos

El motor busca paquetes dentro de `core-maps/src/main/assets/trilynk/maps`:

1. `buenos-aires-argentina-imagery.pmtiles` (preferido si existe).
2. `buenos-aires-argentina-10km.pmtiles` (vectorial de respaldo).

El paquete de imagen debe ser PMTiles v3 con tiles PNG, JPEG o WebP. Debe incluir documentacion de fuente, fecha, cobertura, resolucion, licencia y atribucion. No se incluye una ortofoto en este GATE porque todavia no existe un archivo autorizado dentro del repositorio.

## Robustez

- El servidor de tiles escucha solo en `<REDACTED_PRIVATE_IP>.1` y usa un puerto efimero interno.
- El MIME se deriva del encabezado PMTiles; una imagen no se sirve como MVT.
- Un tipo desconocido se rechaza y activa el fallback tactico.
- El marcador del operador se mantiene separado de la cartografia base.
- El boton CENTRAR produce una solicitud explicita de camara y no reinicia el mapa.

## Pendientes fisicos

- Validar pan, zoom, centrado y rotacion en telefono y tableta reales.
- Incorporar una ortofoto legal de la zona operativa como paquete raster.
- Medir tamano, tiempo de apertura, memoria y legibilidad bajo luz exterior.
