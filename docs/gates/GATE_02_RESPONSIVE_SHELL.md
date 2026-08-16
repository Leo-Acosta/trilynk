# GATE 2 - ResponsiveShell y Modo Campo

## Estado: APROBADO A NIVEL DE SOFTWARE

La validacion fisica con guantes, barras reales de navegador y rotacion de
telefono/tableta se conserva como requisito humano de GATE 15. No se presenta
como realizada.

## Contrato implementado

- Perfiles independientes `phone-landscape`, `phone-portrait`, `tablet` y
  `command`, sin `transform: scale` ni zoom global.
- Telefono horizontal y vertical entra en `CAMPO` salvo seleccion manual
  persistida; `CAMPO`/`COMANDO` tambien se puede cambiar desde el menu lateral.
- Altura basada en `VisualViewport`, `100dvh` y safe areas; el teclado virtual
  no desplaza el SOS sobre campos de entrada.
- Navegacion, informacion contextual y editor de PLAN son superficies
  excluyentes con fondo, ARIA y cierre por `Esc`.
- En telefono horizontal el mapa ocupa 75.6 % del alto de la consola y los
  controles primarios miden al menos 44 CSS px.
- En telefono vertical el mapa aparece primero; registro GPS directo y SOS
  siguen accesibles. La edicion manual extensa permanece disponible en
  `COMANDO` para no reducir el terreno con teclado.
- PLAN mantiene el mapa en el flujo principal y desplaza sus herramientas a
  una bandeja tactil desplegable.
- Rotacion conserva la instancia de mapa y solicita `map.resize()` mediante
  `ResizeObserver`, `VisualViewport` y debounce.
- Versionado coordinado de HTML, CSS, JavaScript y service worker evita mezclar
  una composicion nueva con recursos cacheados de una version anterior.

## Evidencia reproducible

- Build: `gate-02-responsive-shell-4`.
- `node --test test/field-shell.test.js`: 9/9 aprobadas.
- Matriz automatizada:
  - 916 x 412: `phone-landscape`, CAMPO, mapa 899 x 311, sin overflow.
  - 480 x 916: `phone-portrait`, CAMPO, mapa primero, sin overflow.
  - 1024 x 768: perfil `tablet` detectado.
- Evidencia ampliada: `docs/evidence/integrated/GATE_02_RESPONSIVE_SHELL.md`.

## Riesgo residual

- Pendiente GATE 15: guantes, teclado real, barra visible de Brave, multiples
  rotaciones, instalacion PWA y prueba sostenida en telefono/tableta fisicos.
- `REAL_VALIDATED` no se usa para ninguna de esas comprobaciones.

## Rollback

Restaurar `responsive-shell.js`, `field-shell.css`, `index.html`, `app.js`,
`service-worker.js` y `build.json` desde el commit estable anterior a GATE 2.
La composicion de escritorio permanece separada en `styles.css`.
