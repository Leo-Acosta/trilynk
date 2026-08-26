# Roadmap

## Incremento 1

- Monorepo.
- App Android base.
- Marcadores locales.
- CoT minimo.
- Outbox local.
- Transportes simulados.
- Edicion de marcadores y pruebas de workflow.

## Incremento 2

- Integrar MapLibre con cache offline.
- Migrar persistencia a Room o alternativa SQL auditada.
- Permisos de ubicacion completos.
- Exportar vectores CoT.
- Renderizar marcadores como symbol layers.
- Importar paquetes offline sin servicios externos.

## Incremento 3

- TRILYNK Core local.
- TCP/TLS o WebSocket privado segun ADR.
- mTLS experimental.
- Sincronizacion deduplicada.
- API local de ingesta CoT.
- Persistencia edge JSONL para pruebas.
- Autenticacion y TLS antes de cualquier red real.

## Incremento 4

- Transporte IP local hacia TRILYNK Core.
- Recibos de entrega.
- Reintentos.
- Deduplicacion extremo edge.
- Contrato Android para gateway edge.
- TLS/mTLS antes de campo real.

## Incremento 5

- Codec LoRa compacto.
- Transporte LoRa simulado.
- SOS y posicion reducida.
- Rechazo probado de audio, video, archivos y control.
- Adaptador Meshtastic real en fase posterior.

## Incremento 6

- Firma privada preparada sin claves reales.
- Verificacion SHA-256 de artefactos.
- Canales `dev`, `pilot` y `release`.
- Escaneo basico de secretos.
- Bloqueo de trafico claro en Android.
- Firma separada requerida para `release`.

## Incremento 7

- Señalizacion PTT simulada.
- Politica multimedia por transporte.
- Rechazo de multimedia sobre LoRa.
- Contratos Android para audio futuro.
- WebRTC/Opus en fase posterior.

## Incremento 8

- TRILYNK Air simulado.
- Telemetria ficticia.
- Geocerca.
- Auditoria de comandos.
- Rechazo de comandos prohibidos.
- SITL solo en fase posterior.

## Incremento 9

- TRILYNK Command local.
- Panel web sin dependencias externas.
- Monitoreo de nodo, transportes, eventos, outbox y Air.
- Autenticacion y TLS pendientes para red real.

## Incrementos futuros

- Meshtastic real mediante adaptador aprobado.
- Audio PTT autohospedado.
- Video WebRTC/SRT/RTSP.
- Drones solo en simulacion SITL antes de hardware.
