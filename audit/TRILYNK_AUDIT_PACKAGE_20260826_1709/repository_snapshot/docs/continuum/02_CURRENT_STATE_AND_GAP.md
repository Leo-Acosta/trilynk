# Estado actual y brecha

## Verificado

- Core/Edge local con autenticacion, roles, CSRF, firewall, auditoria, stores
  persistentes, outbox durable, exportaciones y 147 pruebas.
- MapLibre + PMTiles local, catalogo verificado, paquetes Buenos Aires 10 km y
  50 km, Range Requests y fallback recuperable.
- GPS web con `watchPosition`, estado, precision, seguimiento y persistencia.
- Android modular compilable con toolchain portable y feature Compass.
- Signalizacion multimedia y Air estan rotulados como simulados o parciales.
- Gateway TAK exige mTLS, pero no fue validado contra central autorizado.

## Real pero no validado fisicamente

- GPS en movimiento, stale exterior/interior y consumo.
- DeviceOrientation web y magnetometro Android.
- giro repetido y usabilidad con guantes en telefono/tableta.
- acceso HTTPS confiable en todos los dispositivos de campo.

## Simulado o parcial

- Air, PTT, video y LoRa fisico.
- llamadas bidireccionales, transferencia de archivos y salas completas.
- central TAK real.

## Brecha bloqueante para CONTINUUM

Faltan contratos versionados de observacion, PNT Confidence integrado,
readiness determinista y evidencia fisica de mapa/GPS/brujula. CONTINUUM no
debe ocultar estos huecos. Estado de GATE 17.0: `BLOCKED`.

