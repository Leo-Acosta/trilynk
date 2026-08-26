# ADR 0003 - Procedencia e incertidumbre obligatorias

Estado: ACEPTADO
Fecha: 2026-08-15

## Contexto

La interfaz combina datos reales no validados, simulados, demo, stale y no
configurados. Una etiqueta optimista puede inducir una decision incorrecta.

## Decision

Toda observacion nueva declara `source`, `observedAt`, `ageMs`, `quality`,
`confidence` y uno de los estados canonicos. Los derivados conservan la
procedencia de sus insumos y nunca mejoran silenciosamente su confianza.

## Consecuencia

La UI y la auditoria pueden explicar que se sabe, desde cuando, con que fuente
y con que limite. `REAL_UNVERIFIED` no equivale a `REAL_VALIDATED`.
