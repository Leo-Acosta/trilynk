# TRILYNK Frontier Roadmap

Estado vivo de recuperacion, convergencia y desarrollo de frontera.

## Reglas de avance

- No avanzar mas alla de GATE 2 mientras el mapa operativo siga siendo demo, vacio o no navegable.
- No declarar GPS real validado sin evidencia del navegador/dispositivo fisico.
- No declarar capacidades de audio, video, drones o LoRa como reales sin hardware o contraparte real.
- Toda capacidad debe exponer uno de estos estados: REAL_VALIDATED, REAL_UNVERIFIED, SIMULATED, DEMO, NOT_CONFIGURED, UNAVAILABLE o ERROR.

## Gates actuales

| Gate | Nombre | Estado | Evidencia |
| --- | --- | --- | --- |
| 0 | Repositorio y recuperacion | APROBADO CON LIMITACIONES | `docs/evidence/gate-00-01-02-summary.md` |
| 1 | Runtime y observabilidad local | APROBADO CON LIMITACIONES | `docs/evidence/gate-00-01-02-summary.md` |
| 2 | Motor cartografico real | APROBADO TECNICAMENTE / PENDIENTE BRAVE | MapLibre/PMTiles, WebGL, pan y zoom validados en navegador automatizado |
| 3 | GPS/GNSS y Compass Premium | PENDIENTE | Depende de GATE 2 y de prueba fisica/navegador |
| 4 | Objetos, capas y herramientas | PENDIENTE | No avanzar hasta GATE 2 |
| 5 | Rutas y navegacion | PENDIENTE | No avanzar hasta GATE 2 |
| 6 | Offline-first y sincronizacion | PENDIENTE | Parcial en Edge, falta consolidacion |
| 7 | CoT/TAK Gateway | PENDIENTE | Solo adaptadores/contratos iniciales |
| 8 | Tres redes | PENDIENTE | Politicas/simulacion, falta evidencia real |
| 9 | Contactos, mensajes y SOS | PENDIENTE | Persistencia parcial, falta flujo completo real |
| 10 | Audio y video reales | PENDIENTE | UI/señalizacion, falta medios reales |
| 11 | Drones | PENDIENTE | Simulacion, no control real |
| 12 | Paquetes y modulos | PENDIENTE | Exportacion/custodia parcial |
| 13 | Seguridad | PENDIENTE | Controles parciales, falta consolidacion |
| 14 | Convergencia visual integral | PENDIENTE | Renders disponibles, falta comparacion sistematica |
| 15 | Android privado | APROBADO CON LIMITACIONES | `assembleDebug` OK; falta validacion fisica |
| 16 | Resiliencia y release | PENDIENTE | Sin baselines medidos |

## Prioridad inmediata

1. GATE 2: confirmar en Brave/Edge del operador que el mapa real se ve, arrastra y amplía.
2. GATE 2: completar ruta tecnica admin-only y prueba automatizada de archivo PMTiles corrupto.
3. GATE 3: solo despues de aprobar GATE 2, validar GPS real, marcador, precision y seguimiento en dispositivo fisico.
