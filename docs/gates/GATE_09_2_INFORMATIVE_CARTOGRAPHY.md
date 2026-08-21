# GATE 9.2 - Cartografia offline informativa

## Alcance implementado

- auditoria del PMTiles Buenos Aires 50 km;
- estilo MapLibre offline con calles, rutas, senderos, agua, parques, edificios,
  limites, barrios, localidades y POI identificados;
- prioridad de nombres `name:es` -> `name` -> `ref`;
- Noto Sans, sprites e iconos alojados localmente;
- selector de capas y densidad de etiquetas;
- busqueda por nombre en las teselas de la vista;
- ficha de procedencia al tocar un simbolo o etiqueta;
- leyenda que separa POI OSM, GPS de operador, registro de mision y PLAN;
- ocultamiento de POI anonimos;
- diagnostico de renderer, PMTiles y recursos cartograficos.

## Auditoria del archivo activo

El archivo `buenos-aires-argentina-50km.pmtiles` contiene las capas vectoriales
`boundaries`, `buildings`, `earth`, `landcover`, `landuse`, `places`, `pois`,
`roads` y `water`. `roads`, `places`, `pois`, `water` y `earth` exponen campos
de nombre; `buildings` no expone nombres en este paquete.

Los antiguos puntos rojos provenian de `pois` de salud. Los celestes provenian
de `pois` de referencia y transporte. GATE 9.2 evita mostrarlos cuando no tienen
nombre verificable y permite consultar su ficha cuando si lo tienen.

## Regeneracion

Cuando falten nombres o POI, el problema debe corregirse regenerando el PMTiles
desde una fuente OSM/Protomaps que contenga esos atributos. El estilo no traduce
ni inventa datos. Tras reemplazar el archivo se debe actualizar el manifest,
verificar SHA-256, reiniciar Edge y revisar el diagnostico de capas.

## Pendiente fisico

Validar legibilidad y seleccion tactil en un celular y una tablet reales. La
validacion automatica no sustituye esa prueba de campo.
