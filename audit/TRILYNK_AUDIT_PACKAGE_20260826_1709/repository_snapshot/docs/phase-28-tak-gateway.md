# GATE 28 - Gateway autenticado CoT / TAK

Estado: IMPLEMENTADO, pendiente de validacion contra central autorizado.

Base de recuperacion: commit `c7fcc60` de GATE 27.

## Contrato de transporte

TRILYNK envia el XML CoT de la outbox mediante `POST` HTTPS a un gateway con
recibos. El enlace exige:

- TLS 1.3 como minimo;
- certificado y clave cliente para mTLS;
- CA explicita para verificar el servidor;
- hostname TLS valido;
- pin SHA-256 opcional del certificado servidor;
- timeout acotado y respuesta maxima de 64 KiB;
- `Idempotency-Key` estable por entrada de outbox;
- recibo JSON con la misma clave idempotente.
- drenaje automatico cada 15 segundos cuando el gateway esta listo.

Un TAK Server que solo expone el socket TLS CoT tradicional no devuelve este
tipo de recibo. Para conservar garantias de no duplicacion se requiere delante
un bridge HTTPS autorizado que acepte CoT, deduplique y emita el recibo.

## Recibo esperado

```json
{
  "accepted": true,
  "receiptId": "central-receipt-123",
  "idempotencyKey": "edge-outbox-...",
  "eventId": "cot-event-id",
  "duplicate": false,
  "remoteRevision": 8,
  "receivedAt": "2026-08-14T23:55:00.000Z"
}
```

Un conflicto se informa con HTTP 409 y `remoteRevision`. Un 2xx sin recibo
verificable no se considera entrega y permanece sujeto a reintento.

## Configuracion local

Los certificados, claves y endpoints no se versionan. Inicie el Edge en una
sesion PowerShell con:

```powershell
.\scripts\start-edge-tak.ps1 `
  -Endpoint "https://tak-gateway.autorizado.example/v1/cot" `
  -ClientCert "C:\ruta-segura\trilynk-client.pem" `
  -ClientKey "C:\ruta-segura\trilynk-client.key" `
  -CaCert "C:\ruta-segura\tak-ca.pem" `
  -ServerPinSha256 "SHA256_HEX_OPCIONAL"
```

Sin `TRILYNK_TAK_GATEWAY_URL`, el servicio continúa en `LOCAL_ONLY`. Si existe
una configuracion parcial o un certificado vencido, informa
`CENTRAL_NOT_READY` y no drena la cola.

## Validacion pendiente

No se contacto ningun servidor externo durante este GATE. Para validacion real
faltan un endpoint autorizado, la CA correspondiente, identidad cliente y el
contrato del bridge receptor. No deben compartirse claves privadas por Git.

Validacion local: 120/120 pruebas aprobadas y escaneo de seguridad aprobado.
