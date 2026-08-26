# ADR 0018 - Contrato de confianza para entidades operativas

Estado: ACEPTADO para GATE 9.1.

## Contexto

El mapa operativo contenia marcas HTML heredadas que podian confundirse con
telemetria viva. Una consola de mision no puede inferir equipos, relays ni
posiciones a partir de una maqueta visual.

## Decision

TRILYNK usa el contrato `operational-entity-v1` para `WAYPOINT`, `CHECKPOINT`,
`TEAM`, `RELAY`, `OPERATOR`, `VEHICLE`, `SENSOR` y `ASSET`.

- `GPS` y `COT` son las unicas fuentes capaces de producir `LIVE`, siempre que
  la evidencia sea vigente y suficiente.
- Una observacion tiene 30 segundos de vigencia `LIVE`, pasa a `STALE` hasta
  los 120 segundos y despues a `LOST`.
- `PLAN` y `MANUAL` producen exclusivamente `PLAN`.
- `SIMULATION` produce exclusivamente `DEMO`.
- GPS exige precision; CoT exige gateway autorizado, UID y huella de
  certificado antes de ser admitido por HTTP.
- Los eventos usan claves de observacion idempotentes y conservan historial
  limitado a 120 observaciones o 7 dias.
- Las consultas quedan aisladas por mision.

La posicion GPS del navegador no se convierte en entidad persistida hasta que
el operador ejecuta explicitamente `Registrar punto`. Un registro demo nunca
se promueve a GPS real.

## Consecuencias

La ausencia de entidades es un estado valido y se muestra como `SIN TELEMETRIA
VERIFICADA`. Los waypoints planificados pueden verse en una capa opcional con
estado y borde `PLAN`; no se presentan como personas o equipos vivos.

## Extension

Los adaptadores futuros de GPS de dispositivo, CoT/TAK, vehiculos, sensores y
activos deben traducir sus datos a este contrato sin modificar la UI. La
integracion CoT real permanece pendiente de un central y certificados
autorizados.
