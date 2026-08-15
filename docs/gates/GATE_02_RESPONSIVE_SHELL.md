# GATE 2 - ResponsiveShell y Modo Campo

## Estado: PARCIAL

## Implementado

- Composiciones `phone-landscape`, `phone-portrait`, `tablet` y `command` sin escalado global.
- Selector persistente CAMPO/COMANDO por sesion.
- Navegacion y panel contextual como drawer/sheet en CAMPO.
- Mapa dominante, barra compacta, SOS protegido y fijo, safe areas y `100dvh`.
- `ResizeObserver`, debounce de 120 ms y `map.resize()` sin destruir la instancia PMTiles.
- PWA standalone con iconos propios y service worker que excluye Range, API y `.pmtiles` del cache shell.

## Evidencia

- `node --test test/field-shell.test.js` aprobado.
- CAMPO real: MapLibre 1983x637, carga OK, overflow horizontal 0.
- Archivos: `edge/public/command/responsive-shell.js`, `field-shell.css`, `manifest.webmanifest`, `service-worker.js` e iconos.

## Riesgo pendiente

Falta validar tactilidad con guantes, teclado virtual, barra visible de Brave y giro repetido en telefono/tableta fisicos. El codigo esta aprobado por automatizacion; la experiencia fisica sigue pendiente.

## Rollback

Desenlazar los cuatro archivos anteriores desde `index.html`. El shell de escritorio previo permanece en `styles.css`.

