# Matriz de verdad funcional

Criterio: REAL exige evidencia suficiente con datos o hardware real. Una prueba unitaria no convierte una capacidad física en REAL.

| Capacidad | Estado | Web | Android | Evidencia | Prueba existente | Dependencia | Riesgo | Próximo paso |
|---|---|---|---|---|---|---|---|---|
| Autenticación | REAL | Sí/parcial | Sí/parcial | Local con pruebas automatizadas | Sí, local | Local | Medio | Validar el siguiente criterio físico o contractual |
| Roles | REAL | Sí/parcial | Sí/parcial | Política local y pruebas | Sí, local | Local | Medio | Validar el siguiente criterio físico o contractual |
| Sesiones | REAL | Sí/parcial | Sí/parcial | Sesión temporal y CSRF probados | Sí, local | Local | Medio | Validar el siguiente criterio físico o contractual |
| Gestión de usuarios | PARTIAL | Sí/parcial | No demostrado | Operadores locales; administración completa no demostrada | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Configuración de misión | REAL | Sí/parcial | No demostrado | Persistencia Edge probada | Sí, local | Local | Medio | Validar el siguiente criterio físico o contractual |
| Planificación | REAL | Sí/parcial | No demostrado | Plan, rutas y cobertura persistentes | Sí, local | Local | Medio | Validar el siguiente criterio físico o contractual |
| GPS | BLOCKED | Código parcial | Sí/parcial | Código web/Android; falta evidencia física vigente | No concluyente | Hardware/SDK/entorno | Alto | Validar el siguiente criterio físico o contractual |
| Seguimiento en movimiento | BLOCKED | Sí/parcial | No demostrado | Requiere prueba física de dispositivo | No concluyente | Hardware/SDK/entorno | Alto | Validar el siguiente criterio físico o contractual |
| Brújula | BLOCKED | Código parcial | Sí/parcial | Sensores y fallback implementados; sin evidencia física | No concluyente | Hardware/SDK/entorno | Alto | Validar el siguiente criterio físico o contractual |
| Calibración | PARTIAL | Sí/parcial | No demostrado | Estados implementados; calibración física pendiente | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Rotación vertical/horizontal | PARTIAL | Sí/parcial | No demostrado | Responsive y lifecycle presentes; prueba física pendiente | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Mapas | PARTIAL | Sí/parcial | Sí/parcial | PMTiles web disponible; experiencia y Android no cerrados | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| PMTiles | PARTIAL | Sí/parcial | Sí/parcial | Paquetes locales detectados; Android no validado | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Capas | PARTIAL | Sí/parcial | No demostrado | Capas y selector existen; semántica/estilo requieren consolidación | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Marcadores | REAL | Sí/parcial | No demostrado | Persistencia local probada | Sí, local | Local | Medio | Validar el siguiente criterio físico o contractual |
| Rutas | REAL | Sí/parcial | No demostrado | Planificación y pruebas Edge | Sí, local | Local | Medio | Validar el siguiente criterio físico o contractual |
| Geocercas | PARTIAL | Sí/parcial | No demostrado | Modelo y UI; prueba de campo pendiente | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Mediciones | PARTIAL | Sí/parcial | No demostrado | Código presente; exactitud física no validada | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Importación y exportación | REAL | Sí/parcial | No demostrado | Paquetes, manifiestos y verificador local probados | Sí, local | Local | Medio | Validar el siguiente criterio físico o contractual |
| Mensajes | PARTIAL | Sí/parcial | Sí/parcial | Persistencia/cola local probadas; entrega externa no demostrada | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| PTT | SIMULATED | Sí/parcial | No demostrado | Señalización local, no audio transportado | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Llamadas | PARTIAL | Sí/parcial | No demostrado | WebRTC y sesión local; extremo remoto físico no validado | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Audio bidireccional | BLOCKED | Código parcial | No demostrado | Requiere micrófono, permisos y segundo dispositivo | No concluyente | Hardware/SDK/entorno | Alto | Validar el siguiente criterio físico o contractual |
| Video | DEMO | Sí/parcial | Sí/parcial | Fuente sintética; adaptadores preparados | No concluyente | Local | Alto | Validar el siguiente criterio físico o contractual |
| Grabación | BLOCKED | Código parcial | No demostrado | Requiere cámara/micrófono físicos y permisos | No concluyente | Hardware/SDK/entorno | Alto | Validar el siguiente criterio físico o contractual |
| Drones | SIMULATED | Sí/parcial | Sí/parcial | Banco aislado rotulado | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Telemetría de drones | SIMULATED | Sí/parcial | No demostrado | Telemetría sintética rotulada | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Control de drones | BLOCKED | Sí/parcial | No demostrado | Bloqueado sin hardware/SDK autorizado | No concluyente | Hardware/SDK/entorno | Alto | Validar el siguiente criterio físico o contractual |
| LoRa/Meshtastic | SIMULATED | Sí/parcial | No demostrado | Política y ruta simuladas; sin radio físico | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Wi-Fi HaLow/Haven | SIMULATED | Sí/parcial | No demostrado | Capacidad modelada; sin enlace físico | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Wi-Fi convencional | PARTIAL | Sí/parcial | No demostrado | LAN operativa observada; despliegue formal pendiente | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| 4G/5G | BLOCKED | Sí/parcial | No demostrado | Sin adaptador/enlace validado | No concluyente | Hardware/SDK/entorno | Alto | Validar el siguiente criterio físico o contractual |
| Satélite | ABSENT | Sí/parcial | No demostrado | Sin integración demostrada | No concluyente | Local | Alto | Validar el siguiente criterio físico o contractual |
| CoT | PARTIAL | Sí/parcial | No demostrado | Cola/adaptador y pruebas; central autorizado ausente | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Interoperabilidad TAK | BLOCKED | Sí/parcial | No demostrado | Requiere central autorizado y certificados | No concluyente | Hardware/SDK/entorno | Alto | Validar el siguiente criterio físico o contractual |
| Alertas | PARTIAL | Sí/parcial | No demostrado | Eventos locales; entrega externa pendiente | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| SOS | PARTIAL | Sí/parcial | No demostrado | Registro y cola local; entrega de campo no demostrada | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Sincronización | REAL | Sí/parcial | No demostrado | Cola durable e idempotencia probadas localmente | Sí, local | Local | Medio | Validar el siguiente criterio físico o contractual |
| Operación offline | REAL | Sí/parcial | No demostrado | Edge local, cola y PMTiles disponibles | Sí, local | Local | Medio | Validar el siguiente criterio físico o contractual |
| Reintentos | REAL | Sí/parcial | No demostrado | Backoff/cola probados | Sí, local | Local | Medio | Validar el siguiente criterio físico o contractual |
| Recuperación de red | PARTIAL | Sí/parcial | No demostrado | Lógica probada; ensayo físico pendiente | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Cifrado | PARTIAL | Sí/parcial | No demostrado | Controles locales; mTLS extremo a extremo no validado | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| VPN | BLOCKED | Sí/parcial | No demostrado | No configurada ni validada en auditoría | No concluyente | Hardware/SDK/entorno | Alto | Validar el siguiente criterio físico o contractual |
| Auditoría | REAL | Sí/parcial | No demostrado | Hash chain y pruebas | Sí, local | Local | Medio | Validar el siguiente criterio físico o contractual |
| Custodia | REAL | Sí/parcial | No demostrado | Retención/verificación/exportación probadas | Sí, local | Local | Medio | Validar el siguiente criterio físico o contractual |
| Exportaciones | REAL | Sí/parcial | No demostrado | Paquete firmado localmente y verificador | Sí, local | Local | Medio | Validar el siguiente criterio físico o contractual |
| Salud del sistema | REAL | Sí/parcial | No demostrado | Endpoint y tablero local | Sí, local | Local | Medio | Validar el siguiente criterio físico o contractual |
| Módulos | PARTIAL | Sí/parcial | Sí/parcial | Registro/firma local; actualización real pendiente | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Actualizaciones privadas | PARTIAL | Sí/parcial | No demostrado | PWA/lifecycle y política; distribución cerrada pendiente | Sí, local | Local | Alto | Validar el siguiente criterio físico o contractual |
| Firma del APK | BLOCKED | Código parcial | No demostrado | Build Android no ejecutable en este entorno | No concluyente | Hardware/SDK/entorno | Alto | Validar el siguiente criterio físico o contractual |
| Distribución privada | BLOCKED | Sí/parcial | No demostrado | Requiere APK firmado y canal de distribución | No concluyente | Hardware/SDK/entorno | Alto | Validar el siguiente criterio físico o contractual |
| Pruebas físicas | BLOCKED | Código parcial | No demostrado | Sin dispositivo conectado durante auditoría | No concluyente | Hardware/SDK/entorno | Alto | Validar el siguiente criterio físico o contractual |
| Operación multidispositivo | BLOCKED | Sí/parcial | No demostrado | Sin ensayo integral actual | No concluyente | Hardware/SDK/entorno | Alto | Validar el siguiente criterio físico o contractual |

## Totales

- REAL: 15
- SIMULATED: 5
- DEMO: 1
- PARTIAL: 18
- BLOCKED: 13
- ABSENT: 1
- UNKNOWN: 0
