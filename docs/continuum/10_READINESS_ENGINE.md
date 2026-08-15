# Readiness Engine

Primera version propuesta: pura, determinista, versionada y sin ML.

Dimensiones: cartografia, PNT, enlaces, energia, almacenamiento,
identidad/certificados, Edge/Core y datos de mision. Cada dimension produce
nivel, evidencia y edad. Desconocido reduce confianza; no se transforma en
exito ni fallo.

Salida minima:

```text
score, confidence, level, dimensions[], reasons[], blockingConditions[],
recommendedActions[], assessedAt, validUntil, policyVersion
```

Bloqueos son independientes del score. Un override exige actor, rol, motivo,
expiracion y auditoria. Ningun LLM calcula el resultado.

Aceptacion futura: golden cases, determinismo, limites, unknown, stale,
contradicciones, politica invalida y override.

