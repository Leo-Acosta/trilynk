# Fase 7: Multimedia inicial

Estado: señalizacion simulada implementada y verificada en Node.js.

## Alcance realizado

- Politica multimedia edge:
  - PTT permitido solo por IP (`HALOW_IP`, `BACKHAUL`).
  - LoRa rechazado para cualquier medio.
  - Video llamada y video de drone rechazados en esta fase.
- Endpoints:
  - `GET /v1/media/status`
  - `GET /v1/media/sessions`
  - `POST /v1/media/sessions`
  - `POST /v1/media/sessions/{id}/activate`
  - `POST /v1/media/sessions/{id}/end`
- Estado de sesion:
  - `REQUESTED`
  - `ACTIVE`
  - `ENDED`
  - `REJECTED`
- Modulo Android reservado `module-audio` con contratos PTT.
- Pruebas de politica y endpoints.

## Lo que no se implementa

- Captura de microfono.
- Reproduccion de audio.
- WebRTC.
- Opus real.
- Video.
- RTSP/SRT.
- Servicios externos.
- Transmision por radio real.

## Regla operacional

LoRa nunca transporta audio, video, imagenes, mapas, archivos ni comandos sensibles.

## Comandos

```powershell
cd trilynk\edge
npm test
```
