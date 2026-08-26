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
| 4 | Ubicacion real en tiempo real | APROBADO SOFTWARE; validacion fisica en GATE 15 |
| 5 | Brujula real y orientacion | APROBADO SOFTWARE; validacion fisica en GATE 15 |
| 6 | PNT Confidence | APROBADO SOFTWARE; validacion fisica en GATE 15 |
| 7 | Arquitectura de comunicaciones | APROBADO SOFTWARE; enlaces fisicos en GATE 15 |
| 8 | Mensajes directos, grupos y salas | APROBADO SOFTWARE; multidispositivo en GATE 15 |
| 9 | Transferencia segura de archivos | APROBADO SOFTWARE; multidispositivo en GATE 15 |
| 10 | Nota de voz y PTT | APROBADO SOFTWARE; voz local real y PTT solo senalizacion; validacion fisica en GATE 15 |
| 11 | Llamadas bidireccionales | APROBADO SOFTWARE; WebRTC LAN real sin TURN externo; validacion fisica en GATE 15 |
| 12 | Acceso rapido contextual | APROBADO SOFTWARE; touch y lector de pantalla fisicos pendientes |
| 13 | PWA privada y Android lifecycle | APROBADO SOFTWARE + revision 13.1; instalacion, Doze y CA interna en GATE 15 |
| 14 | Seguridad, privacidad y observabilidad | APROBADO SOFTWARE; transporte y reposo pendientes |
| 15 | Pruebas fisicas y resiliencia | READY_FOR_FIELD_EXECUTION; cierre pendiente de ensayo humano/hardware |
| 16 | Estabilizacion y release privado | APROBADO SOFTWARE; NO-GO de campo hasta cerrar GATE 15 |
| 17 | TRILYNK CONTINUUM 17.0-17.13 | NO-GO hasta cerrar prerequisitos |

## Estados transversales

`REAL_VALIDATED`, `REAL_UNVERIFIED`, `SIMULATED`, `DEMO`,
`NOT_CONFIGURED`, `UNAVAILABLE`, `STALE`, `DEGRADED`, `CONFLICTING` y
`ERROR`.

Toda observacion nueva debe declarar fuente, instante observado, edad,
calidad, confianza y estado. Una pantalla visible o un fixture aprobado no
equivale a validacion fisica.

## Proxima prioridad

1. Ejecutar desde CAMPO/ENSAYO la matriz GATE 15 preparada para GATE 2, GATE 4, GATE 5, GATE 6, GATE 10, GATE 11, GATE 12 y GATE 13.
2. Validar certificados de campo, rotacion de credenciales, privacidad y observabilidad sobre dispositivos autorizados.
3. Mantener GATE 17 en NO-GO hasta cerrar los prerequisitos fisicos.
