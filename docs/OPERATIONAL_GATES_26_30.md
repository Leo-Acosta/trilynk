# TRILYNK - Secuencia operativa vigente

Esta secuencia normaliza los GATES posteriores al cierre estable del mapa real.

| GATE | Estado | Objetivo |
|---|---|---|
| 26 | COMPLETADO | Planificacion avanzada sobre PMTiles real |
| 27 | COMPLETADO | Sincronizacion offline-first y conflictos |
| 28 | COMPLETADO* | Gateway interoperable CoT / TAK con mTLS; pendiente prueba central autorizada |
| 29 | COMPLETADO* | Consola y custodia de validacion; pendientes pruebas fisicas y central autorizado |
| 30 | COMPLETADO* | Preflight, snapshots verificables y liberacion bloqueada por evidencia |

## Regla de continuidad

Cada GATE se inicia desde un commit estable, conserva pruebas verdes y actualiza
`docs/CURRENT_STATE.md`. La ausencia de red central nunca debe bloquear captura
GPS, consulta del mapa offline, edicion local o registro de auditoria.

`COMPLETADO*` significa que la capacidad de software esta implementada y probada,
pero el cierre operacional exige evidencia generada con hardware fisico o un
servicio externo autorizado. La UI impide confundir controles automaticos con
GPS, brujula, tablet, celular, corte de red o recibos TAK reales.

GATE 30 no elimina los pendientes externos de GATE 29: los convierte en
condiciones obligatorias y visibles para piloto/produccion.
