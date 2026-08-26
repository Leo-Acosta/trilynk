# ADR 0015 - Enrutamiento por capacidad y evidencia

## Estado

Aceptado para GATE 7 por validacion de software. Los enlaces fisicos permanecen
sin validar hasta GATE 15.

## Decision

TRILYNK decide rutas por capacidad del payload y evidencia observable, no por
el nombre de una interfaz configurada. Cada transporte separa:

- configuracion;
- disponibilidad observada;
- procedencia;
- estado de validacion;
- metricas reales o `null`;
- capacidades y prohibiciones.

La politica `communications-capability-router-v1` usa HaLow/IP como ruta IP de
campo, LoRa como canal reducido para SOS, posicion y texto breve, y backhaul IP
solo cuando exista configuracion completa y observacion posterior. Configurar
un gateway no demuestra conectividad.

PNT condiciona SOS, posicion y CoT. Un PNT obsoleto o degradado conserva la
operacion con advertencia; un PNT ausente o conflictivo bloquea posicion/CoT,
pero no bloquea texto independiente. SOS sigue disponible sin posicion con
perdida semantica declarada.

Video, audio, archivos y control nunca se enrutan por LoRa. Control de drone
permanece bloqueado en este ciclo.

## Consecuencias

- Latencia, capacidad, RSSI, SNR y perdida quedan en `null` sin telemetria.
- Los transportes simulados se muestran como `SIMULATED`, no como fisicos.
- Sin ruta se usa outbox durable cuando el payload lo permite.
- Toda transicion de decision queda en auditoria encadenada, sin incluir
  coordenadas PNT.
