# GATE 0 - Baseline y custodia

Fecha: 2026-08-15 (America/Buenos_Aires)

## Estado verificado

- Raiz Git: `C:/Users/LiberaTion/Desktop/Proyectos Ciber/COMUNICACIONES ATAK/trilynk`.
- Rama: `codex/gate-31-deployment-drill`.
- Commit de partida: `4842cde feat: harden gate 31 field access`.
- No existe un repositorio Git superior que deba conservarse.
- Node.js: `v24.11.1`; npm: `11.6.2`.
- Servicio Core: `<REDACTED_PRIVATE_IP>.1:8787`, un listener.
- Gateway HTTPS de campo: `<REDACTED_PRIVATE_IP>:9443`, un listener.
- Baseline: `npm test` -> 137/137; `npm run security:scan` -> passed.

## Cambios previos preservados

Al comenzar existian cambios no confirmados en:

- `edge/public/command/app.js`
- `edge/public/command/build.json`
- `edge/public/command/index.html`
- `edge/public/command/offline-map.js`

Corresponden al build `gate-31-map-recovery-2`: reintento del estado de mapa, reintento del renderer y recuperacion de importacion MapLibre tras un fallo transitorio. Se incorporan de forma explicita; no se descartaron ni ocultaron.

## Cartografia custodiada

- Archivo: `edge/data/maps/buenos-aires-argentina-10km.pmtiles`.
- Tamano: 8,723,358 bytes.
- SHA-256: `0573f54f3829754c877b684691c25adff87aec231f7d840939249aadb6e6dde7`.
- Bounds: `[<REDACTED_COORDINATE>, <REDACTED_COORDINATE>, <REDACTED_COORDINATE>, <REDACTED_COORDINATE>]`.
- Centro: `[<REDACTED_COORDINATE>, <REDACTED_COORDINATE>]`.
- Fuente registrada: Protomaps build 20260722, derivado de OpenStreetMap/Natural Earth.
- La posicion de prueba `<REDACTED_COORDINATE>,<REDACTED_COORDINATE>` queda al sur y fuera de cobertura.

## Rollback

1. Detener solamente los procesos locales de Core/Gateway iniciados para la prueba.
2. Volver al commit `4842cde` mediante una rama nueva; no usar `reset --hard`.
3. Restaurar el paquete de 10 km verificando el SHA-256 anterior.
4. Ejecutar `npm test` y `npm run security:scan` desde `edge`.

El paquete PMTiles de 10 km no se sustituye ni se elimina durante los Gates 0-5.
