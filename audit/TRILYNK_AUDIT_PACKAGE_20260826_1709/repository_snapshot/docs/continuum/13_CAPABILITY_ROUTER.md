# Capability Router

El router decide por capacidad, no por nombre de interfaz.

| Payload | IP campo | Backhaul IP | LoRa | Sin red |
|---|---|---|---|---|
| SOS reducido | si | si | si | outbox |
| Posicion | si | si | reducida | outbox |
| Texto | si | si | breve | outbox |
| CoT | si | si | subset futuro | outbox |
| Archivo | si | si | no | outbox referenciada |
| Audio/PTT | si | si | no | nota pendiente |
| Video | si | si | no | no disponible |
| Control drone | no en este ciclo | no | no | no |

La decision contiene policyVersion, razones, prioridad, limites, energia,
fallback e idempotencia. Interfaz configurada no implica enlace disponible.

