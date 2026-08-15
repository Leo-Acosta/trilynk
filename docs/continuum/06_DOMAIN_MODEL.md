# Modelo de dominio CONTINUUM

## Agregados

- `MissionContinuityState`: estado nominal, riesgo, degradacion, aislamiento y recuperacion.
- `ReadinessAssessment`: score, confianza, dimensiones, bloqueos y acciones.
- `ContinuityCapsule`: manifiesto, recursos, integridad, expiracion y activacion.
- `SosTransaction`: evento estable, intentos, receipts, cancelacion y cierre.
- `RehearsalScenario`: seed, reloj, fallos, timeline y resultados simulados.

## Observaciones

`CapabilityObservation`, `LinkObservation`, `NodeObservation`,
`PowerObservation`, `MapCoverageObservation`, `PntObservation` y
`ServiceObservation` comparten un envelope versionado. Desconocido, cero,
falso y no disponible son valores diferentes.

## Decisiones

`RoutingDecision`, `DegradationDecision`, `RelayRecommendation` y
`DeliveryReceipt` incluyen policy/model version, razones, confianza,
limitaciones y vigencia. No son ordenes autonomas.

## Invariantes

- IDs estables y timestamps ISO-8601 UTC.
- Unidades SI en contratos.
- Payload sensible minimizado.
- Simulacion entra solo por adaptador seleccionado.
- LoRa nunca acepta audio, video, archivo grande o control de drones.

