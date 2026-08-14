# TRILYNK - Estado de continuidad

Actualizado: 2026-08-14

## Punto estable

- GATE cerrado: 25 - mapa real offline PMTiles + GPS real.
- Build web: `gate-plan-real-5`.
- Rama base: `codex/frontier-recovery-gate-0`.
- Localhost: `http://127.0.0.1:8787/command`.
- Cartografia activa local: `buenos-aires-argentina-10km.pmtiles`.
- El archivo cartografico se conserva en `edge/data/maps` y no se versiona por su peso.

## Capacidades verificadas

- MapLibre carga PMTiles local sin depender de Internet durante la operacion.
- MAPA y PLAN comparten el mismo motor cartografico.
- GPS del navegador se representa con marcador y circulo de precision cuando hay lectura.
- El fallback demo queda oculto mientras el mapa real esta cargado.
- Rango de visualizacion MapLibre: zoom 5 a 22.
- Ajuste automatico de ruta: hasta zoom 18.
- El cliente detecta versiones antiguas y recarga sin descartar borradores de plan.

## Validacion del punto estable

- `node --check public/command/app.js`: aprobado.
- `node --check public/command/offline-map.js`: aprobado.
- `npm test`: 101/101 aprobadas.
- `npm run security:scan`: aprobado.

## Siguiente trabajo

GATE 27 - sincronizacion offline-first y resolucion de conflictos:

- cola durable de cambios locales;
- revision base y deteccion de conflicto;
- reintentos idempotentes;
- reconciliacion visible para supervisor;
- estado operativo sin conectividad central.

Antes de continuar desde una sesion nueva, comprobar este archivo, `git status`,
`git log -3 --oneline`, `edge/public/command/build.json` y las validaciones anteriores.

## Trabajo activo posterior al punto estable

- Rama: `codex/gate-26-advanced-planning`.
- Build: `gate-26-planning-2`.
- GATE 26 completado desde el commit estable `5861d9d`.
- PLAN permite seleccionar, editar, mover, reordenar y quitar waypoints; medir
  tramos; crear coberturas; validar persistencia y preparar publicacion CoT.
- Revision monotona y auditoria granular activas en backend.
- Validacion: 109/109 pruebas aprobadas y security scan aprobado.
