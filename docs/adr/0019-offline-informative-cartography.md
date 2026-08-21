# ADR 0019 - Cartografia offline informativa

## Estado

Aceptado para GATE 9.2.

## Decision

TRILYNK renderiza el PMTiles vectorial con un estilo MapLibre local. Las
etiquetas usan `name:es`, luego `name` y finalmente `ref`. Un simbolo POI solo
se dibuja si tiene un nombre verificable en la fuente.

Los glyphs Noto Sans y el sprite se sirven desde `edge/public/maps/assets`.
Durante la operacion no se consulta ningun proveedor cartografico externo.

## Consecuencias

- El mapa conserva pan, zoom, GPS, registros, entidades y plan sobre PMTiles.
- Calles, senderos, lugares, agua y POI pueden rotularse cuando el archivo los
  contiene.
- Los edificios del paquete actual no tienen campo de nombre; se dibuja su
  geometria, pero no se inventan etiquetas.
- La busqueda local recorre las teselas cargadas en la vista. No equivale a un
  geocodificador mundial ni promete prestaciones de Google Maps.
- La atribucion Protomaps/OpenStreetMap permanece visible.

## Seguridad e integridad

Los recursos de estilo son locales y versionados. Si faltan glyphs, sprites o
capas, el diagnostico conserva el error y el mapa puede caer al fallback sin
romper la consola.
