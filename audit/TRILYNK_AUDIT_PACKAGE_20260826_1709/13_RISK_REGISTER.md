# Registro de riesgos

| ID | Riesgo | Severidad | Probabilidad | Evidencia | Mitigación |
|---|---|---|---|---|---|
| R1 | UI móvil no map-first y controles fuera de vista | Crítica | Alta | Código/CSS y evidencia visual previa | Shell responsive y pruebas por viewport |
| R2 | Estados simulados confundibles con enlaces reales | Crítica | Media | Modelos y etiquetas diversas | Capability registry y badges estructurales |
| R3 | Android sin build verificable | Crítica | Alta | Fallo loopback JVM | Reparar toolchain y ejecutar gates |
| R4 | GPS/brújula sin validación física actual | Alta | Alta | Sin evidencia de dispositivo | Ensayo físico documentado |
| R5 | Mensajes/audio sin ACK extremo a extremo | Alta | Alta | Sólo pruebas locales | Prueba con dos nodos |
| R6 | Persistencia local ante corte abrupto | Alta | Media | Arquitectura de archivos | Atomicidad, backups y fault injection |
| R7 | Secretos de desarrollo bajo el árbol | Alta | Media | Escaneo de rutas | Vault/local fuera del repo y rotación |
| R8 | Drift entre web y Android | Alta | Media | Contratos duplicados | Schemas compartidos/generados |
| R9 | PMTiles/metadatos no uniformes | Media | Alta | Inventario local | Catálogo validado y migración |
| R10 | Documentación GATE duplicada | Media | Alta | Inventario docs | Índice de vigencia y ADR |
