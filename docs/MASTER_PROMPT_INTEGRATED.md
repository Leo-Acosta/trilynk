# TRILYNK - Direccion documental integrada

Fecha de adopcion: 2026-08-15

## Fuente rectora

- Documento: `docs/specs/TRILYNK_PROMPT_MAESTRO_INTEGRADO.docx`
- Tamano: 2,541,411 bytes
- SHA-256: `65253f672c0f33cb86030d30b29c1fb3f610539bc612637d89d9361191ad1f4d`
- Alcance: movilidad de campo, cartografia offline, ubicacion, orientacion,
  PNT, comunicaciones privadas y TRILYNK CONTINUUM.

El documento integrado tiene precedencia sobre numeraciones historicas. No
elimina evidencia anterior: la reclasifica y conserva como antecedente.

## Orden de autoridad

1. Seguridad, privacidad, integridad y cambios del usuario.
2. Comportamiento reproducible y estado Git real.
3. Documento rector integrado.
4. Especificaciones y referencias historicas.
5. Propuestas nuevas.

Una contradiccion material se registra en ADR. Se aplica temporalmente la
alternativa conservadora y reversible; no se elige silenciosamente.

## Secuencia ejecutable

| Gate | Capacidad | Estado al adoptar este documento |
|---|---|---|
| 0 | Baseline, custodia y trazabilidad | APROBADO |
| 1 | Documentacion integrada | GO CON CONDICIONES |
| 2 | ResponsiveShell y Modo Campo | APROBADO SOFTWARE; validacion fisica en GATE 15 |
| 3 | Cartografia offline y paquetes | APROBADO, 10 km + 50 km |
| 4 | Ubicacion real en tiempo real | PARCIAL, falta validacion fisica |
| 5 | Brujula real y orientacion | PARCIAL, web no validada; Android compila |
| 6 | PNT Confidence | NO INICIADO como contrato integrado |
| 7 | Arquitectura de comunicaciones | PARCIAL |
| 8 | Mensajes directos, grupos y salas | PARCIAL |
| 9 | Transferencia segura de archivos | NO INICIADO |
| 10 | Nota de voz y PTT | SENALIZACION/DEMO, sin medios reales |
| 11 | Llamadas bidireccionales | NO INICIADO |
| 12 | Acceso rapido contextual | NO INICIADO |
| 13 | PWA privada y Android lifecycle | PARCIAL |
| 14 | Seguridad, privacidad y observabilidad | PARCIAL AVANZADO |
| 15 | Pruebas fisicas y resiliencia | BLOQUEADO por ensayo humano/hardware |
| 16 | Estabilizacion y release privado | PARCIAL |
| 17 | TRILYNK CONTINUUM 17.0-17.13 | NO-GO hasta cerrar prerequisitos |

## Estados transversales

`REAL_VALIDATED`, `REAL_UNVERIFIED`, `SIMULATED`, `DEMO`,
`NOT_CONFIGURED`, `UNAVAILABLE`, `STALE`, `DEGRADED`, `CONFLICTING` y
`ERROR`.

Toda observacion nueva debe declarar fuente, instante observado, edad,
calidad, confianza y estado. Una pantalla visible o un fixture aprobado no
equivale a validacion fisica.

## Proxima prioridad

1. Cerrar GATE 4 con movimiento real, stale, permisos y fuera de cobertura.
2. Cerrar GATE 5 con magnetometro real, rotacion y calibracion.
3. Implementar GATE 6 antes de iniciar nuevas capacidades CONTINUUM.
4. Ejecutar en GATE 15 la matriz fisica pendiente de GATE 2.
