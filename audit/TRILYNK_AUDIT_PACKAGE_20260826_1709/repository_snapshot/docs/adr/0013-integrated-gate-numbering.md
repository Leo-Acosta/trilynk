# ADR 0013 - Numeracion de GATE integrada

## Contexto

La documentacion historica uso GATE 5 y GATE 6 para la cartografia Buenos Aires
50 km. El documento rector adoptado el 15 de agosto de 2026 define GATE 3 para
cartografia y GATE 5 para brujula real y orientacion.

## Decision

La secuencia de `docs/MASTER_PROMPT_INTEGRATED.md` gobierna el desarrollo
nuevo. Los documentos historicos se conservan sin renombrar para no romper
trazabilidad, pero incluyen una advertencia de reclasificacion. El GATE 5
vigente se documenta en `docs/gates/GATE_05_COMPASS_ORIENTATION.md`.

## Consecuencias

- No se pierde evidencia historica.
- Una sesion nueva puede identificar sin ambiguedad el siguiente GATE.
- El siguiente avance integrado es GATE 6, PNT Confidence.
