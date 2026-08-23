# GATE 10 - Nota de voz y PTT

## Resultado

- Build: gate-10-voice-ptt-1.
- Nota de voz real del navegador mediante permiso explicito de microfono.
- Duracion maxima: 60 segundos.
- Fragmentacion y SHA-256 por bloque y archivo completo.
- Persistencia local, reanudacion, deduplicacion y cola durable IP.
- Reproductor de audio en el timeline y descarga del original.
- Floor PTT half-duplex con lease de 5 a 30 segundos, heartbeat, expiracion,
  propietario, token e idempotencia. El uso continuo tiene un maximo absoluto
  de 120 segundos y un enfriamiento de 750 ms antes de readquirir.
- Proteccion frente a soltar antes de conceder y liberaciones tactiles
  duplicadas.
- Auditoria de adquisicion, rechazo, perdida, expiracion y liberacion.
- Permiso de navegador limitado a microphone=(self).
- Bloqueo total de notas de voz y PTT sobre LoRa.

## Semantica honesta

- VOICE_NOTE: audio local real capturado, verificado y persistido.
- PTT SIGNALING_ONLY: turno operativo real, sin plano de audio E2E validado.
- No se afirma llamada, entrega externa ni cifrado E2E mientras no exista
  evidencia de dos dispositivos y transporte autenticado.

## Validacion

- Pruebas de concesion, heartbeat, liberacion, concurrencia e idempotencia.
- Prueba de expiracion automatica de lease abandonado.
- Prueba de rechazo LoRa y prioridad operacional de nota de voz.
- Prueba integrada HTTP y auditoria del ciclo del floor.
- Pruebas estaticas de captura, controles y version coordinada.

## Pendiente fisico

- Permiso y captura de microfono en telefono y tableta reales.
- Reproduccion con parlante/auricular y cambio de orientacion.
- Perdida de red durante carga y reanudacion posterior.
- Latencia, eco y consumo energetico.
- PTT sigue siendo señalizacion de turno. El audio bidireccional real se
  implementa por separado en GATE 11.
