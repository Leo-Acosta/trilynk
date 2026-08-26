# TRILYNK Core

Servicio edge local de desarrollo para TRILYNK.

Estado: Fase 3 inicial. No es un servidor TAK real, no expone Internet y no debe usarse en produccion sin TLS/mTLS, autenticacion y endurecimiento.

## Ejecutar

```powershell
npm test
npm start
npm run send:sample
```

Por defecto escucha en `<REDACTED_PRIVATE_IP>.1:8787`.

## Endpoints

- `GET /health`: estado del nodo.
- `POST /v1/events`: ingesta local de eventos CoT XML.
- `GET /v1/events`: lista eventos persistidos.
- `GET /v1/outbox`: cola edge local.
- `GET /v1/transport/status`: estado del transporte IP local simulado.
- `GET /v1/lora/status`: estado del transporte LoRa simulado.
- `POST /v1/lora/send`: envio compacto LoRa simulado.
- `GET /v1/media/status`: estado multimedia simulado.
- `POST /v1/media/sessions`: señalizacion local de sesion PTT.
- `GET /v1/air/status`: estado de TRILYNK Air simulado.
- `GET /v1/air/telemetry`: telemetria ficticia.
- `POST /v1/air/commands`: comandos simulados con geocerca y auditoria.
- `GET /command`: consola local TRILYNK Command.

## Seguridad

- Bind local por defecto.
- Limite de cuerpo: 32 KiB.
- Sin secretos.
- Sin conexion a servicios externos.
- Deduplicacion por UID CoT o hash del payload.
- Persistencia JSONL local en `edge/data`.

## Cliente de prueba

`src/transport-client.js` implementa un cliente IP local con timeout y reintentos. `npm run send:sample` envia `protocol/cot-marker-sample.xml` al Core iniciado.
