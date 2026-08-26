# GATE 3 - GPS operacional

## Estado: PARCIAL

## Implementado

- Estados: OFF, REQUESTING_PERMISSION, ACQUIRING, TRACKING, STALE, DENIED, UNAVAILABLE, INSECURE_CONTEXT, ERROR y SIMULATED.
- `getCurrentPosition` inicial y `watchPosition` continuo, con limpieza mediante `clearWatch`.
- Marcador incremental, circulo de precision, coordenadas, precision, timestamp, heading y speed cuando existen.
- Camara LIBRE, CENTRAR, SEGUIR y RUMBO_ARRIBA; pan manual suspende seguimiento.
- GPS reciente y cobertura PMTiles se diagnostican por separado.
- La coordenada `<REDACTED_COORDINATE>,<REDACTED_COORDINATE>` es valida pero queda fuera del paquete de 10 km; se calcula distancia al limite y se evita centrar sobre vacio.

## Evidencia

- Pruebas de transiciones, stale, denegado/no soportado/contexto inseguro y bounds en `test/field-shell.test.js`.
- Backend persistente existente para `POST /v1/location/records`, con CSRF y auditoria.

## Pendiente fisico

Permiso real, precision, heading, stale por perdida de cielo y ciclo background/foreground deben validarse en Android bajo HTTPS confiable. No se declara sensor fisico aprobado.

## Rollback

Mantener `gps-domain.js`; desactivar solo el watcher desde el adaptador de UI y volver a coordenadas manuales claramente rotuladas.

