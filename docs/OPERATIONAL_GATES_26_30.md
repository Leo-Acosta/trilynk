# TRILYNK - Secuencia operativa vigente

Esta secuencia normaliza los GATES posteriores al cierre estable del mapa real.

| GATE | Estado | Objetivo |
|---|---|---|
| 26 | COMPLETADO | Planificacion avanzada sobre PMTiles real |
| 27 | COMPLETADO | Sincronizacion offline-first y conflictos |
| 28 | SIGUIENTE | Gateway interoperable CoT / TAK |
| 29 | PENDIENTE | Validacion de hardware de campo |
| 30 | PENDIENTE | Resiliencia, release y despliegue controlado |

## Regla de continuidad

Cada GATE se inicia desde un commit estable, conserva pruebas verdes y actualiza
`docs/CURRENT_STATE.md`. La ausencia de red central nunca debe bloquear captura
GPS, consulta del mapa offline, edicion local o registro de auditoria.
