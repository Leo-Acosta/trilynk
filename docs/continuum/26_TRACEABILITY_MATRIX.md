# Matriz de trazabilidad

| Escenario | Requisito | Componente | Contrato | Riesgo | Prueba | Gate |
|---|---|---|---|---|---|---|
| caminar sin Internet | CON-FR-002/003 | offline-map/GPS | PntObservation | R-01/R-03 | field-shell + campo | 3/4 |
| giro de dispositivo | CON-FR-005 | Compass | PntObservation | R-02 | compass-web + fisica | 5/6 |
| reconexion | CON-FR-007 | offline-sync | DeliveryReceipt | R-06 | offline-sync | 8/17.4 |
| solo LoRa | CON-FR-009 | policy/router | RoutingDecision | R-05 | lora/media policy | 7/17.4 |
| SOS degradado | CON-SAF-003 | SOS/outbox | SosTransaction | R-06 | auth/lora/chaos futura | 10/17.7 |
| mapa movil | CON-UX-001/002 | ResponsiveShell | shell profile | R-04 | field-shell + capturas | 2 |
| central privado | CON-SEC-002 | TAK gateway | Receipt | R-07 | transport + central real | 14/15 |
| preparacion | CON-FR-010 | Readiness | Assessment | R-08 | golden futura | 17.2 |

No se considera cerrada una fila dependiente de hardware sin evidencia fisica.

