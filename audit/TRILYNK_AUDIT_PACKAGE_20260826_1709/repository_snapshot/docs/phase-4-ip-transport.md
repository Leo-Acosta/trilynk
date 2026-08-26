# Fase 4: Transporte IP de campo

Estado: implementado y verificado en Node.js para entorno local.

## Alcance realizado

- Endpoint `GET /v1/transport/status` en TRILYNK Core.
- Recibos de entrega con:
  - `receiptId`
  - `eventId`
  - `outboxId`
  - `transportId`
  - `accepted`
  - `duplicate`
  - `receivedAt`
- Cliente `EdgeTransportClient` con:
  - timeout
  - reintentos
  - envio CoT por HTTP local
  - lectura de estado de transporte
- Pruebas de:
  - estado de transporte
  - envio exitoso
  - deduplicacion/idempotencia
  - reintento tras falla transitoria
- Contratos Android futuros:
  - `EdgeGatewayConfig`
  - `EdgeGatewayReceipt`
  - `EdgeGatewayTransport`

## Restricciones de seguridad

HTTP claro solo se permite en `<REDACTED_PRIVATE_IP>.1` para desarrollo. En Android, `EdgeGatewayConfig` rechaza HTTP hacia direcciones no-localhost. Para campo real se requiere HTTPS/mTLS.

## Lo que aun no se implementa

- TLS/mTLS.
- Certificados por dispositivo.
- WebSocket.
- Sincronizacion bidireccional completa.
- Descubrimiento de nodos Haven/HaLow.
- Transmision en red real.

## Comandos

```powershell
cd trilynk\edge
npm test
npm start
npm run send:sample
```
