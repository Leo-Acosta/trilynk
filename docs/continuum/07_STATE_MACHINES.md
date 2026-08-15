# Maquinas de estado

## Continuidad

```mermaid
stateDiagram-v2
  [*] --> UNKNOWN
  UNKNOWN --> NOMINAL: observaciones suficientes
  NOMINAL --> AT_RISK: umbral preventivo
  AT_RISK --> DEGRADED: capacidad perdida
  DEGRADED --> ISOLATED: sin transporte util
  ISOLATED --> RECOVERING: enlace recuperado
  RECOVERING --> NOMINAL: reconciliacion verificada
  RECOVERING --> DEGRADED: recuperacion incompleta
```

## GPS

`OFF -> REQUESTING_PERMISSION -> ACQUIRING -> TRACKING -> STALE` con salidas
a `DENIED`, `UNAVAILABLE`, `INSECURE_CONTEXT`, `ERROR` o `SIMULATED`.

## Brujula

`UNAVAILABLE -> PERMISSION_REQUIRED -> INITIALIZING -> CALIBRATING ->
ACTIVE_MAGNETIC/ACTIVE_TRUE_NORTH`, con `DEGRADED`, `INTERFERENCE`, `STALE`,
`SIMULATED` y `ERROR`.

## Sincronizacion

`QUEUED -> SENDING -> DELIVERED` o `RETRY_WAIT/BLOCKED/CONFLICT`. Reinicios
conservan ID e intentos. Un receipt solo completa el mismo idempotency key.

## SOS

`DRAFT -> ARMED -> SENT -> ACKNOWLEDGED -> ASSIGNED -> RESOLVED`, con
`RETRYING`, `FAILED` y cancelacion protegida. Entrega y rescate son conceptos
distintos.

