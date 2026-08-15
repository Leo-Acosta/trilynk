# ADR 0001 - Determinismo antes de ML

Estado: ACEPTADO
Fecha: 2026-08-15

## Contexto

CONTINUUM propone prediccion, recomendacion y ensayo. Los datos fisicos aun no
estan validados en toda la matriz de dispositivos y no existe un corpus
operativo suficiente para justificar aprendizaje automatico.

## Decision

Los primeros motores seran reglas deterministas, explicables y versionadas.
Cada salida incluira entradas, regla aplicada, confianza, edad y limitaciones.
ML queda fuera hasta disponer de datos gobernados, evaluacion offline y una
decision arquitectonica nueva.

## Consecuencia

Las recomendaciones pueden auditarse y reproducirse. No se presentara una
estimacion como medicion ni una prediccion como garantia.
