# GATE 0 - Baseline, custodia y trazabilidad

Fecha: 2026-08-15 (America/Buenos_Aires)

## Estado

APROBADO. No se detectaron cambios sin commit al iniciar la adopcion del
documento integrado.

## Git y entorno

- Raiz: `C:/Users/LiberaTion/Desktop/Proyectos Ciber/COMUNICACIONES ATAK/trilynk`.
- Rama: `codex/gate-31-deployment-drill`.
- Commit: `27037e9e1f2d450dd9245c926a0050ee7ceedbf7`.
- Remoto: `https://github.com/Leo-Acosta/trilynk.git`.
- Node.js: `v24.11.1`.
- npm: `11.6.2`.
- Espacio libre medido en C: 497.24 GiB.

## Fuente documental custodiada

- Archivo: `docs/specs/TRILYNK_PROMPT_MAESTRO_INTEGRADO.docx`.
- Tamano: 2,541,411 bytes.
- SHA-256: `65253f672c0f33cb86030d30b29c1fb3f610539bc612637d89d9361191ad1f4d`.
- Lectura estructural: 2,042 parrafos, 224 encabezados, 2 tablas y 11
  referencias visuales.

## Core / Edge

- `node --check public/command/app.js`: aprobado.
- `node --check public/command/offline-map.js`: aprobado.
- `node --check src/http.js`: aprobado.
- `npm test`: 147/147 aprobadas.
- `npm run security:scan`: aprobado.

## Android portable

- Gradle: 8.13.
- Kotlin de Gradle: 2.0.21.
- JVM launcher: Eclipse Adoptium 17.0.20+8.
- JVM real: `.toolchain/jdk17/jdk-17.0.20+8`.
- SDK: `.toolchain/android-sdk`, plataforma Android 36 presente.
- `gradlew projects`: aprobado; 16 modulos reconocidos.
- `core-model`, `core-database` y `feature-compass`: pruebas aprobadas.
- `app:compileDebugKotlin`: aprobado.
- `testDebugUnitTest`: aprobado.
- `app:lintDebug`: aprobado.
- `app:assembleDebug`: aprobado.
- APK debug: 80,830,603 bytes.
- APK SHA-256: `ecedc81f7b93730a597cf367362fbf81910034fede7055c326cfb05d6a622157`.

Existe una advertencia no bloqueante: la propiedad global
`android.defaults.buildfeatures.buildconfig=true` esta deprecada y debe
migrarse antes de AGP 10.

## Cartografia

- Fallback 10 km preservado y verificado.
- Paquete 50 km activo: 46,079,241 bytes, z0-z15.
- SHA-256 50 km:
  `17275a696494aaf7b7f92ff256dd1b3c4d3b47b46bf5cec21df2374125b1a53a`.
- PMTiles v3, MVT gzip y HTTP Range 206 verificados.
- El archivo pesado permanece fuera de Git; catalogo y metadata se versionan.

## Rollback

Crear una rama desde `27037e9` y aplicar solo los documentos deseados. No usar
`reset --hard`. Los PMTiles de 10 km y 50 km no se modifican en esta adopcion.

