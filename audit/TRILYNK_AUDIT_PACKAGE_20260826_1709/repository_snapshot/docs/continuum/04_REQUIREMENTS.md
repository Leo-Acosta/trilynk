# Requisitos integrados iniciales

| ID | Requisito verificable | Prioridad | Estado | Aceptacion |
|---|---|---|---|---|
| CON-FR-001 | Registrar observaciones con fuente, tiempo, edad, calidad, confianza y estado | MUST | PROPOSAL | Schema y tests validos/invalidos |
| CON-FR-002 | Mantener mapa offline navegable sin Internet | MUST | VERIFIED_IN_REPO | PMTiles + Range + ensayo offline |
| CON-FR-003 | Actualizar ubicacion mediante watcher continuo | MUST | VERIFIED_IN_REPO | Movimiento y stale fisico |
| CON-FR-004 | Separar GPS valido de cobertura cartografica | MUST | VERIFIED_IN_REPO | Caso fuera de bounds |
| CON-FR-005 | Separar heading de dispositivo, magnetico, verdadero, course y bearing | MUST | PARTIAL | Contrato y UI sin mezcla |
| CON-FR-006 | Seleccionar el paquete verificado menor que cubre el GPS | SHOULD | VERIFIED_IN_REPO | Tests de catalogo |
| CON-FR-007 | Persistir outbox e impedir duplicados | MUST | VERIFIED_IN_REPO | Reinicio, idempotencia y conflicto |
| CON-FR-008 | Ofrecer mensaje local-first con estados explicitos | MUST | PARTIAL | E2E dos dispositivos |
| CON-FR-009 | Rechazar audio, video, archivo grande y control por LoRa | MUST | VERIFIED_IN_REPO | Matriz negativa |
| CON-FR-010 | Producir readiness determinista con causas y vigencia | SHOULD | NOT_CONFIGURED | Golden tests y panel |
| CON-SAF-001 | No mostrar capacidad simulada como real | MUST | PARTIAL | Revision automatica y fisica |
| CON-SAF-002 | No convertir recomendaciones en orden automatica | MUST | PROPOSAL | Contrato sin actuator |
| CON-SAF-003 | Proteger activacion/cancelacion SOS por rol y confirmacion | MUST | VERIFIED_IN_REPO | Tests auth/CSRF/auditoria |
| CON-SEC-001 | Proteger mutaciones con sesion, rol y CSRF | MUST | VERIFIED_IN_REPO | Suite HTTP |
| CON-SEC-002 | Usar TLS/mTLS y primitivas estandar | MUST | PARTIAL | Central autorizado pendiente |
| CON-SEC-003 | Mantener secretos, certificados y mapas pesados fuera de Git | MUST | VERIFIED_IN_REPO | Scan y gitignore |
| CON-PRI-001 | Minimizar y redactar ubicacion en logs/exportaciones | MUST | PARTIAL | Test de redaccion |
| CON-UX-001 | Telefono horizontal usa mapa dominante al 100 % | MUST | PARTIAL | Captura y ensayo fisico |
| CON-UX-002 | Ningun perfil depende de `transform: scale` o zoom global | MUST | VERIFIED_IN_REPO | Test CSS |
| CON-UX-003 | Acciones primarias tienen blanco tactil de 44 px minimo | MUST | PARTIAL | Medicion por viewport |
| CON-OBS-001 | Exponer health honesto de mapa, GPS, brujula, enlaces y servicios | MUST | PARTIAL | Endpoint y estados stale/error |
| CON-INT-001 | Mantener dominio propio independiente de CoT | MUST | VERIFIED_IN_REPO | Adaptador acotado |
| CON-INT-002 | Conservar IDs estables e idempotencia extremo a extremo | MUST | PARTIAL | Receipt central real pendiente |

Fuente: prompt maestro integrado y evidencia del repositorio. Los requisitos
dependientes de hardware no pueden superar `REAL_UNVERIFIED` sin ensayo.

