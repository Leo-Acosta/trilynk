# ADR 0002 - Autoridad local-first

Estado: ACEPTADO
Fecha: 2026-08-15

## Contexto

TRILYNK debe continuar durante perdida de backhaul y central. La cola durable,
los registros de mision, la cartografia y la auditoria ya viven localmente.

## Decision

El estado local confirmado es la fuente operativa durante desconexion. La
sincronizacion remota usa idempotencia, revisiones y conflictos explicitos; no
sobrescribe silenciosamente una decision local. El central amplifica y
coordina, pero su ausencia no invalida el trabajo de campo persistido.

## Consecuencia

Toda capacidad nueva debe definir comportamiento offline, reintento,
reconciliacion, recuperacion y evidencia de entrega.
