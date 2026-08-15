# GATE 4 - Catalogo multimapas

## Estado: APROBADO por automatizacion

## Implementado

- Catalogo validado en `edge/data/maps/catalog.json`.
- Paquete fallback de 10 km registrado con bounds, zoom, tamano y SHA-256 reales.
- Seleccion manual y sugerencia automatica del paquete verificado mas pequeno que cubra el GPS.
- Activacion persistente y atomica en `maps-selection.json`.
- Backend rechaza nombre inseguro, archivo ausente, cabecera distinta de PMTiles v3, tamano o hash incorrectos.
- `POST /v1/maps/activate` exige sesion, permiso, CSRF y genera auditoria.
- PMTiles no se cachea en el service worker y continua servido con HTTP Range 206.

## Evidencia

- `test/map-catalog-store.test.js`: activacion valida y rechazo por hash.
- `test/auth-http.test.js`: activacion HTTP, CSRF, seleccion persistida, auditoria y Range.
- Interfaz: `MAPA REAL`, `Renderer: MAPLIBRE`, `Source: PMTILES`, `Carga: OK`.

## Rollback

Eliminar solo `maps-selection.json`; el servidor vuelve al `activeId` verificado del catalogo. El PMTiles de 10 km permanece intacto.

