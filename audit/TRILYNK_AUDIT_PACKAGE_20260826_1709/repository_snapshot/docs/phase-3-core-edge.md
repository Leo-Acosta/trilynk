# Fase 3: TRILYNK Core local/edge

Estado: implementado y verificable con Node.js, sin dependencias externas.

## Alcance realizado

- Servicio local `TRILYNK Core` en `edge/`.
- API HTTP de desarrollo enlazada por defecto a `<REDACTED_PRIVATE_IP>.1`.
- `GET /health` para estado del nodo.
- `POST /v1/events` para ingesta local de CoT XML.
- `GET /v1/events` para listar indice de eventos persistidos.
- `GET /v1/outbox` para listar cola edge local.
- Persistencia JSONL en `edge/data`.
- Deduplicacion por hash del payload CoT.
- Identidad de evento por `uid` CoT cuando existe.
- Limite de cuerpo: 32 KiB.
- Rechazo de `DOCTYPE`.
- Pruebas con `node:test`.

## Exclusiones deliberadas

- No es un servidor TAK.
- No conecta backhaul real.
- No escucha en interfaces publicas por defecto.
- No implementa TLS/mTLS todavia.
- No gestiona usuarios, grupos ni certificados.
- No transmite datos a terceros.

## Seguridad

Esta fase es solo desarrollo local. HTTP claro solo se acepta en loopback (`<REDACTED_PRIVATE_IP>.1`) para pruebas. Antes de cualquier red real se requiere:

- TLS/mTLS.
- Autenticacion de dispositivo.
- Autorizacion por rol/grupo.
- Logs sanitizados auditados.
- Rotacion de certificados.
- Pruebas de replay/deduplicacion.

## Comandos

```powershell
cd trilynk\edge
npm test
npm start
```
