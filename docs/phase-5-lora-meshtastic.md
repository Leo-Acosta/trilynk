# Fase 5: LoRa/Meshtastic simulado

Estado: implementado y verificado en Node.js como simulacion local.

## Alcance realizado

- Codec compacto LoRa en `edge/src/lora-codec.js`.
- Limite inicial de payload: 180 bytes.
- Tipos permitidos:
  - `SOS`
  - `POSITION`
  - `ALERT`
  - `ACK`
  - `TELEMETRY`
- Endpoint `GET /v1/lora/status`.
- Endpoint `POST /v1/lora/send`.
- Politica que permite solo:
  - `P0_EMERGENCY`
  - `P1_POSITION`
- Rechazo explicito de:
  - audio
  - video
  - imagenes
  - archivos binarios
  - comandos sensibles
  - CoT operacional completo
- Contratos Android:
  - `LoraCompactMessage`
  - `LoraMessageKind`
  - `LoraCapabilityPolicy`

## Decision

LoRa/Meshtastic es un canal de respaldo de muy bajo ancho de banda. No transporta trafico TAK completo. La app debe adaptar los eventos a representaciones compactas y mostrar al operador que esta usando LoRa.

## Lo que no se implementa todavia

- Conexion real con Meshtastic.
- Bluetooth/USB/serial.
- Cifrado o claves de canal reales.
- Descubrimiento de nodos.
- Reintentos reales sobre radio.
- Fragmentacion.

## Comandos

```powershell
cd trilynk\edge
npm test
```
