# TRILYNK - Secuencia operativa vigente

Esta secuencia normaliza los GATES posteriores al cierre estable del mapa real.

| GATE | Estado | Objetivo |
|---|---|---|
| 26 | COMPLETADO | Planificacion avanzada sobre PMTiles real |
| 27 | COMPLETADO | Sincronizacion offline-first y conflictos |
| 28 | COMPLETADO* | Gateway interoperable CoT / TAK con mTLS; pendiente prueba central autorizada |
| 29 | SIGUIENTE | Validacion de hardware de campo |
| 30 | PENDIENTE | Resiliencia, release y despliegue controlado |

## Regla de continuidad

Cada GATE se inicia desde un commit estable, conserva pruebas verdes y actualiza
`docs/CURRENT_STATE.md`. La ausencia de red central nunca debe bloquear captura
GPS, consulta del mapa offline, edicion local o registro de auditoria.
