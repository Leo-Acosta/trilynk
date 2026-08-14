# Evidencia Gate 0-1-2 - TRILYNK

Fecha: 2026-08-14

Repositorio:

```text
C:\Users\LiberaTion\Desktop\Proyectos Ciber\COMUNICACIONES ATAK\trilynk
```

Rama local de recuperacion:

```text
codex/frontier-recovery-gate-0
```

## Matriz de verdad

| Afirmacion | Estado | Evidencia |
| --- | --- | --- |
| Ultimo commit conocido `24e0e7b feat: harden mission operations and export custody` | CONFIRMADO | `git log -1 --oneline` |
| Hay cambios sin commit despues de ese commit | CONFIRMADO | `git status --short --branch` |
| `.toolchain/` esta ignorado | CONFIRMADO | `.gitignore`, `git status --ignored --short` |
| `edge/data/` esta ignorado | CONFIRMADO | `.gitignore`, `git status --ignored --short` |
| PMTiles Buenos Aires existe | CONFIRMADO | `edge/data/maps/buenos-aires-argentina-10km.pmtiles` |
| PMTiles SHA-256 informado | CONFIRMADO | `0573F54F3829754C877B684691C25ADFF87AEC231F7D840939249AADB6E6DDE7` |
| Edge tests pasan | CONFIRMADO | `npm test` |
| Edge security scan pasa | CONFIRMADO | `npm run security:scan` |
| Android tiene wrapper Gradle | CONFIRMADO | `android/gradlew.bat` |
| Android usa JDK portable | CONFIRMADO | Gradle daemon JVM en `.toolchain/jdk17/jdk-17.0.20+8` |
| Android genera APK debug | CONFIRMADO | `:app:assembleDebug` OK |
| Mapa real navegable visible en navegador automatizado | CONFIRMADO | MapLibre/PMTiles `Carga: OK`; canvas WebGL visible; pan y zoom verificados |
| Mapa real navegable visible en Brave/Edge del operador | NO COMPROBADO | Requiere confirmacion humana tras recargar localhost |

## Gate 0 - Repositorio y recuperacion

ESTADO: APROBADO CON LIMITACIONES

Cambios/evidencia:

```text
git rev-parse --show-toplevel
git status --short --branch
git log -1 --oneline
git status --ignored --short
```

Resultado:

- raiz Git confirmada;
- rama local de recuperacion creada;
- cambios existentes conservados;
- `.toolchain/`, builds, `local.properties`, `node_modules/`, `edge/data/`, APK/AAB, logs y secretos estan ignorados;
- hay un arbol sucio amplio que requiere revision antes de snapshot/commit consolidado.

Secret scan:

- no se encontraron claves privadas ni tokens externos evidentes;
- se detectaron passphrases locales por defecto en `edge/src/auth.js`; se clasifican como riesgo de GATE 1, no como secreto privado filtrado.

Limitacion:

- no se hizo snapshot commit porque el arbol contiene cambios amplios y archivos vendor untracked que requieren decision antes de versionar.

## Gate 1 - Runtime y observabilidad local

ESTADO: APROBADO CON LIMITACIONES

Smoke test:

```text
/command                         200
/health                          ok
/v1/auth/login                   admin/admin
/v1/maps/status                  PMTILES activo
/vendor/maplibre/maplibre-gl-worker.mjs 200
```

Pruebas:

```text
node --check public/command/app.js
node --check public/command/offline-map.js
node --check src/http.js
npm test
npm run security:scan
```

Resultado:

- sintaxis OK;
- suite Edge OK;
- security scan OK;
- localhost puede levantarse manualmente con `node src/server.js`.

Limitaciones:

- falta un comando/script unico robusto para iniciar/parar Edge con diagnostico de puerto;
- recuperacion administrativa aun depende de passphrases por defecto o variables de entorno;
- no se capturo consola real del navegador.

## Gate 2 - Motor cartografico real

ESTADO: APROBADO TECNICAMENTE / PENDIENTE BRAVE

Evidencia:

- `edge/data/maps/buenos-aires-argentina-10km.pmtiles` existe;
- tamaño: `8723358` bytes;
- SHA-256: `0573F54F3829754C877B684691C25ADFF87AEC231F7D840939249AADB6E6DDE7`;
- `/v1/maps/status` reporta `offlineReady=true`, `activeMap.type=PMTILES`;
- MapLibre principal, shared, worker y PMTiles assets responden 200;
- pruebas de Range valido e invalido para PMTiles pasan;
- la importacion de MapLibre usa exports nombrados compatibles con `6.3.0`;
- el canvas reporta `Renderer: MAPLIBRE / Source: PMTILES / WebGL: SI / Carga: OK`;
- el contenedor medido tiene tamaño mayor que cero;
- `ResizeObserver` ejecuta `map.resize()` ante cambios de layout;
- zoom automatizado: `12.80` a `13.80`;
- pan por cursor automatizado: centro `-58.381600,-34.603700` a `-58.403291,-34.594773`;
- la UI muestra `MAPA REAL` y `Mapa operativo offline - PMTiles`, no `TOPO DEMO`, cuando la carga es correcta;
- CSP y estilo usan recursos locales `self`; no se habilitaron tiles externos.

Errores raiz corregidos:

- MapLibre `6.3.0` no exporta `default`; la importacion incorrecta impedia crear el canvas;
- el guard del mapa no exponia `diagnostics()` y podia interrumpir el render;
- overlays tacticos capturaban el cursor por encima del canvas;
- la UI ocultaba el fallback durante un fallo PMTiles;
- el firewall acumulaba assets, lecturas y mutaciones en un solo bucket y la consola se auto-limitaba.

Validacion automatizada:

```text
node --check public/command/app.js        OK
node --check public/command/offline-map.js OK
node --check src/http.js                  OK
npm test                                 99/99
npm run security:scan                    passed
```

Pendiente para aprobar totalmente el gate:

- recargar `http://127.0.0.1:8787/command` en Brave/Edge;
- confirmar visualmente calles/agua/edificios;
- arrastrar con cursor y usar `+`/`-`;
- confirmar que no aparece un error cartografico nuevo en ese navegador.

### Recuperacion resiliente de navegador (2026-08-14)

- el refresco valida primero la sesion y carga `/v1/maps/status` como recurso prioritario;
- un fallo aislado de telemetria, auditoria o red ya no reemplaza el mapa por DEMO;
- `401` elimina el estado de sesion fantasma y solicita un nuevo ingreso;
- errores de red y `429` se informan sin abortar todo el ciclo de refresco;
- `/v1/maps/diagnostics` es exclusivo de admin y verifico `PMTiles v3`, Range y assets locales;
- navegador integrado Chromium: `MAPA REAL ACTIVO`, canvas `1983x637`, WebGL `SI`, carga `OK`;
- interaccion estable: zoom `12.80` a `13.80` y centro `-58.381600,-34.603700` a `-58.374205,-34.604512`;
- centro y zoom permanecieron estables despues de un refresco automatico completo;
- validacion posterior: `npm test` `100/100`; `npm run security:scan` `passed`.

### Blindaje del mapa compartido y PLAN operativo (2026-08-14)

- MAPA y PLAN consumen el mismo runtime local MapLibre + PMTiles, sin servicios cartograficos externos;
- PLAN dejo de usar una ruta dibujada con CSS y renderiza waypoints, ruta y cobertura como GeoJSON sobre el PMTiles real;
- la carga de PLAN esta serializada para impedir carreras entre navegacion y refresco automatico;
- una instancia ya validada se reutiliza sin volver a esperar tiles durante cada refresco;
- estados visibles: `MAPA REAL`, `PMTILES OPERATIVO`, `REAL_UNVERIFIED` y fallback explicito con causa;
- edicion tactil comprobada: activar `Agregar en mapa`, tocar cartografia, pasar de 4 a 5 puntos y revertir a 4;
- controles agregados: zoom, encuadrar ruta, alta por mapa, alta desde GPS, quitar ultimo y visibilidad por capa;
- distancia y tiempo se recalculan en backend desde coordenadas; el cliente no puede imponer metricas falsas;
- desnivel se muestra `NO CALC.` hasta disponer de una fuente topografica verificable;
- el mapa permanecio activo despues de un ciclo completo de refresco automatico;
- validacion responsive sin desborde horizontal en perfiles tablet y celular;
- regresion posterior: `npm test` `101/101`; `npm run security:scan` `passed`.

## Android

Comandos ejecutados con toolchain portable:

```text
.\gradlew.bat projects --console=plain
.\gradlew.bat :core-model:testDebugUnitTest --console=plain
.\gradlew.bat :core-database:testDebugUnitTest --console=plain
.\gradlew.bat :feature-compass:testDebugUnitTest --console=plain
.\gradlew.bat :app:assembleDebug --console=plain
```

Resultado:

```text
GRADLE_PROJECTS_OK
CORE_MODEL_TEST_OK
CORE_DATABASE_TEST_OK
FEATURE_COMPASS_TEST_OK
ASSEMBLE_DEBUG_OK
```

APK:

```text
android/app/build/outputs/apk/debug/app-debug.apk
size: 80830603 bytes
sha256: ECEDC81F7B93730A597CF367362FBF81910034FEDE7055C326CFB05D6A622157
```

Limitacion:

- APK debug no es release productivo;
- falta prueba fisica en tableta/celular;
- no se ejecuto `lintDebug` en esta pasada.
