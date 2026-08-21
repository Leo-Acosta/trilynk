# ADR 0014 - Contrato determinista PNT Confidence

Estado: ACEPTADO

Fecha: 2026-08-20

## Contexto

GPS, brujula y reloj poseen fuentes, edades e incertidumbres distintas. Un
promedio optimista podria ocultar una posicion ausente, un rumbo relativo o un
reloj divergente y producir falsa confianza operacional.

## Decision

Se adopta `pnt-confidence-v1`, un motor puro y determinista. Cada dimension
produce score, fuente, instante, edad, razones, limitaciones e incertidumbre.
El resultado aplica pesos 50/30/20, pero los estados criticos imponen limites
independientes del promedio. Course se usa solo con movimiento suficiente y
los conflictos quedan visibles. La salida se limita a `REAL_UNVERIFIED` hasta
la validacion fisica del GATE 15.

## Consecuencias

- Las decisiones son reproducibles y auditables sin ML.
- La ultima posicion aumenta su incertidumbre al envejecer.
- Un sensor faltante o demo no puede convertirse en confianza alta.
- Los umbrales deben recalibrarse con evidencia de campo antes de produccion.
