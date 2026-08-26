# Politica de conectividad

## Prioridades

- `P0_EMERGENCY`: SOS.
- `P1_POSITION`: posicion y alertas breves.
- `P2_OPERATIONAL`: CoT normal y mensajes.
- `P3_AUDIO`: voz.
- `P4_VIDEO`: video y archivos grandes.
- `P5_CONTROL`: comandos autorizados futuros.

## Reglas

- P0 puede usar IP o LoRa.
- P1 puede usar IP o LoRa compactado.
- P2 usa IP salvo adaptacion explicita.
- P3 solo IP.
- P4 solo IP.
- P5 solo IP autenticado, cifrado y autorizado.
- LoRa nunca anuncia audio, video, archivos grandes ni comandos sensibles.
- LoRa no transporta CoT operacional completo; usa representaciones compactas.
- El operador debe ver la red seleccionada.
- Los mensajes deben tener ID unico, TTL, reintentos y deduplicacion.

## Transportes simulados del MVP

- HaLow/IP: disponible, admite mensajes, archivos, audio y video.
- LoRa: disponible, solo mensajes compactos de baja prioridad/tamano.
- Backhaul: disponible opcional, IP con mayor latencia logica.
