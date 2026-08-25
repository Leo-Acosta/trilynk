# GATE 17.3 - Android mobile map-first

## Punto de recuperacion

- Commit base estable: `725f9dc feat(android): add field hardware bridge`.
- Rama de trabajo: `codex/gate-17-3-mobile-map-first`.
- El commit base no fue reescrito ni alterado.

## Objetivo

Convertir el cliente Android de campo en una interfaz operativa adaptable a telefono y tableta, priorizando mapa y acciones esenciales, sin presentar datos simulados como telemetria real.

## Implementacion

- Politica de layout determinista para telefono vertical, telefono horizontal y tableta.
- Cabecera compacta y navegacion inferior en telefonos.
- Rail lateral y panel contextual conservados para tabletas.
- Vista MAP-FIRST con ubicacion y rumbo procedentes del puente fisico de GATE 17.2 cuando existen.
- Estados honestos para GPS, red, video, Air y hardware no configurado.
- Eliminacion de marcadores heredados sin procedencia en la vista movil.
- Mensajeria local funcional: borrador, envio local, persistencia visual y rotulo `SIN ACK EXTERNO`.
- Vistas compactas para configuracion, plan, video, enlaces, Air, modulos y SOS.
- Cambio de orientacion sin bloqueo y sin duplicar listeners del puente de hardware.

## Alcance real

Funciona en codigo y pruebas:

- adaptacion responsive;
- lectura del puente Android de GPS y brujula;
- estados de permiso y ausencia de hardware;
- mensajeria local sin afirmar entrega remota;
- navegacion tactil compacta;
- compilacion y pruebas unitarias Android.

Pendiente de validacion o integracion fisica:

- render nativo de PMTiles en Android: la superficie actual es local y tactica, no cartografia PMTiles;
- captura real de camara y microfono;
- entrega y ACK contra un central autorizado;
- pruebas visuales en telefonos y tabletas fisicas de distintos tamanos;
- mediciones de consumo, suspension prolongada y recuperacion del sistema operativo.

## Validacion

```powershell
.\scripts\android-portable.ps1 -Command testDebugUnitTest
.\scripts\android-portable.ps1 -Command :app:lintDebug
.\scripts\android-portable.ps1 -Command :app:assembleDebug
```

Tambien se mantiene la regresion de Edge:

```powershell
cd edge
npm test
npm run security:scan
```

## Siguiente avance recomendado

GATE 17.4: cartografia PMTiles offline nativa en Android, captura multimedia fisica autorizada y validacion visual/lifecycle sobre telefono y tableta reales.
