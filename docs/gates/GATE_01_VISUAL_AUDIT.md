# GATE 1 - Auditoria visual reproducible

Fecha: 2026-08-15

## Estado: PARCIAL

Se conservaron las ocho referencias disponibles en `docs/design/references/` y se construyo la matriz `docs/design/MOBILE_VISUAL_GAP.md`.

## Evidencia

- Perfiles automatizados: 360x800 y 412x915 -> `phone-portrait`; 800x360 y 915x412 -> `phone-landscape`; 915x600 tactil -> `tablet`; 1280x800 -> `command`.
- Navegador controlado: PMTiles visible, MapLibre/WebGL activo, HTTP Range disponible y sin overflow horizontal.
- Capturas: `docs/evidence/mobile/gate-02-actual-responsive.png` y `docs/evidence/mobile/gate-02-campo-responsive.png`.
- Vista CAMPO comprobada en 2560x1440: superficie MapLibre 1983x637, `renderer=MAPLIBRE`, `loaded=true`, overflow horizontal 0.
- La prueba `test/field-shell.test.js` verifica perfiles, ausencia de `transform: scale`, unidades dinamicas, safe areas y blancos tactiles declarados.

## Pendiente critico

La herramienta de navegador disponible no permite fijar el viewport fisico. Los seis tamanos requeridos se validaron en la funcion de seleccion y CSS, pero faltan capturas pixel a pixel en esos seis viewports y repeticion en el telefono real. No se declara aprobado visual final.

## Rollback

Retirar solamente `field-shell.css`, `responsive-shell.js` y sus enlaces en `index.html`; conservar mapa, GPS y backend.

