# GATE 5 - Preflight cartografia Buenos Aires 50 km

> Numeracion historica anterior al documento rector integrado. La capacidad se
> conserva como evidencia de cartografia del GATE 3 integrado. El GATE 5 vigente
> es `GATE_05_COMPASS_ORIENTATION.md`.

## Estado: COMPLETADO / CONTINUA EN GATE 6

La autorizacion explicita fue recibida. La generacion e integracion verificadas se documentan en `GATE_06_50KM_INTEGRATION.md`.

| Campo | BA-50KM-BASE |
|---|---|
| Fuente propuesta | Protomaps Basemap build `20260722`, OpenStreetMap y Natural Earth |
| Licencia | Produced Work ODbL; atribucion OpenStreetMap/Protomaps obligatoria |
| BBox | `-58.928,-35.053,-57.835,-34.154` |
| Dimensiones aproximadas | 100.1 x 99.4 km; rectangulo de 9,955 km2 |
| Punto de prueba | `<REDACTED_COORDINATE>,<REDACTED_COORDINATE>`, incluido |
| Zoom | z0-z16 |
| Capas | base, roads, water, buildings, landuse, places/POI, boundaries |
| Estimacion | 207 MiB por extrapolacion lineal: 8,723,358 bytes / 400 km2 x 9,955 km2 |
| Rango prudente | 170-300 MiB; no es tamano confirmado |
| Espacio libre medido | 496.1 GiB en C: |
| Margen requerido | 1 GiB minimo; 2 GiB recomendado para temporal, validacion y rollback |
| Tiempo estimado | 5-30 minutos segun enlace y servidor; no medido aun |
| Herramienta | `pmtiles` CLI portable; actualmente NO INSTALADA |

El bounding box cubre un cuadrado cercano a 100 x 100 km; sus esquinas exceden el radio circular de 50 km. La extraccion rectangular es compatible y reproducible. Un clip circular reduciria datos, pero requiere una region GeoJSON y una validacion adicional.

## Comando propuesto, no ejecutado

```powershell
.\.toolchain\pmtiles\pmtiles.exe extract `
  "https://build.protomaps.com/20260722.pmtiles" `
  "edge/data/maps/.staging/ba-50km-base.pmtiles" `
  --bbox=-58.928,-35.053,-57.835,-34.154 `
  --minzoom=0 --maxzoom=16
```

Luego se ejecutarian `pmtiles verify`, cabecera/metadatos, SHA-256, prueba de punto, Range 206 e integracion atomica al catalogo. Nunca se sobrescribe el fallback de 10 km.

## Perfil urbano z17

`BA-URBANO-DETALLE` se mantiene separado. La documentacion oficial indica que cada zoom adicional aproximadamente duplica el archivo; antes de autorizarlo hay que confirmar que la fuente ofrece z17 y medir un recorte urbano pequeno. No se recomienda z17 para todo el rectangulo sin esa medicion.

## Riesgos

- La URL historica puede dejar de estar disponible; debe fijarse una build vigente y registrar su hash antes de descargar.
- La estimacion por area no modela densidad urbana ni compresion.
- La operacion offline no requiere Internet despues de integrar el archivo; la generacion si requiere Internet.

## Puerta humana

Autorizada por el usuario el 15 de agosto de 2026. El paquete resultante fue de 43,94 MiB y la fuente disponible ofrecio z0-z15.
