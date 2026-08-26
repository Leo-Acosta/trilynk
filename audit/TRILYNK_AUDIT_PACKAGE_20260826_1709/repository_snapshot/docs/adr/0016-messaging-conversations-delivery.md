# ADR 0016 - Conversaciones y entrega local-first

## Estado

Aceptado para GATE 8 por validacion de software. La entrega entre dispositivos
y contra un central permanece pendiente de ensayo fisico en GATE 15.

## Decision

TRILYNK separa conversacion, mensaje, representacion de transporte y recibo.
Las conversaciones son `DIRECT`, `GROUP` o `ROOM`, tienen ID estable,
participantes explicitos cuando corresponde y persistencia independiente del
historial de mensajes.

Cada mensaje se guarda primero localmente y recibe una idempotency key. La
misma key produce el mismo ID y no crea otro mensaje ni otra entrada de outbox.
La entrega conserva dos estados distintos: aceptacion local y recibos
`RECEIVED`/`READ`. Ninguno implica entrega externa sin evidencia.

El router de GATE 7 decide el transporte. Si LoRa es la unica ruta, un texto que
excede el limite breve requiere confirmacion explicita antes de producir una
representacion reducida. El texto original permanece local y su hash vincula la
representacion breve. Audio, video y archivos nunca se degradan a LoRa.

## Consecuencias

- La cola offline existente es la unica cola durable de sincronizacion.
- Reinicios conservan conversaciones, mensajes, keys y recibos.
- Un replay no duplica mensajes ni entradas de outbox.
- La UI muestra `LOCAL`, `EN COLA`, `RECIBIDO` o `LEIDO`, y no inventa ACK.
- La confidencialidad entre dispositivos no se declara hasta validar mTLS/E2E.
