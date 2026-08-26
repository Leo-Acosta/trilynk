# Brecha visual movil de TRILYNK

## Referencias

Las copias sin modificar se conservan en `docs/design/references/`. Los renders definen jerarquia, densidad y contraste; las fotografias reales demuestran el problema de un dashboard de escritorio reducido dentro del navegador movil.

| Brecha observada | Requisito aplicado | Evidencia/prueba |
|---|---|---|
| Navegacion lateral y columnas completas reducidas en telefono | Perfil `phone-landscape` con modo CAMPO, menu y contexto superpuestos | Viewports 800x360 y 915x412; prueba `field-shell.test.js` |
| Mapa demasiado pequeno en horizontal | Mapa flexible ocupa el espacio util restante y panel contextual se pliega | Capturas antes/despues; inspeccion del rectangulo del mapa |
| Scroll vertical excesivo en retrato | Mapa primero y panel contextual como bottom sheet | Viewports 360x800 y 412x915 |
| Botones diminutos | Acciones primarias de 44 px como minimo en CAMPO | medicion DOM automatizada |
| GPS marcado REAL sin evaluar edad | Estados GPS explicitos y REAL solo con muestra reciente de navegador | pruebas de transicion y stale |
| Ubicacion fuera del paquete sin explicacion | Advertencia de cobertura y distancia al limite | prueba `<REDACTED_COORDINATE>,<REDACTED_COORDINATE>` |
| Rotacion podia recortar MapLibre | `ResizeObserver` y `map.resize()` con debounce | prueba funcional de cambio de viewport |
| Barra del navegador consume campo util | manifest PWA standalone y service worker local versionado | validacion de manifest y SW |
| PMTiles dependia de un nombre rigido | catalogo validado con fallback de 10 km | prueba de seleccion y fallback |

## Evidencia posterior disponible

- `docs/evidence/mobile/gate-02-actual-responsive.png`
- `docs/evidence/mobile/gate-02-campo-responsive.png`
- CAMPO: MapLibre 1983x637, carga PMTiles OK y overflow horizontal 0 en el navegador controlado.
- Los viewports exactos requeridos siguen pendientes de captura; su seleccion de layout esta cubierta por pruebas unitarias.

## Riesgos pendientes de validacion fisica

- Medir targets y legibilidad con guantes en el telefono real.
- Confirmar cambio vertical/horizontal repetido sin reinicio del navegador.
- Confirmar GPS, heading y permisos en HTTPS confiable.
- Confirmar instalacion PWA en Brave/Chrome Android.
