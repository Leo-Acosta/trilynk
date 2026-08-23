# ADR 0022: notas de voz locales y control de turno PTT

## Estado

Aceptado para GATE 10.

## Contexto

La consola ya tenia señalizacion de sesiones PTT, pero no capturaba una nota de
voz real ni arbitraba de forma durable quien podia ocupar el turno. Presentar
esa señalizacion como audio operativo hubiera ocultado una carencia del plano de
media.

## Decision

- La nota de voz usa MediaRecorder solamente en contexto seguro, se limita a
  60 segundos y libera siempre el microfono al finalizar, cancelar, ocultar la
  pagina o cambiar de vista.
- El archivo de audio se fragmenta, verifica por SHA-256 y persiste mediante el
  mismo contrato seguro de adjuntos. Su mensaje es VOICE_NOTE, prioridad
  P2_OPERATIONAL y queda en cola durable IP.
- LoRa rechaza notas de voz, audio, video y archivos sin excepciones.
- El PTT usa un floor half-duplex con lease opaco, token, heartbeat, expiracion,
  propietario e idempotencia. Ningun heartbeat puede extender el turno mas de
  120 segundos y una liberacion o expiracion aplica un breve enfriamiento.
- Soltar antes de recibir la concesion provoca liberacion inmediata al llegar la
  respuesta. Liberaciones duplicadas no generan solicitudes concurrentes.
- El floor PTT es SIGNALING_ONLY: administra el turno, pero no declara audio
  extremo a extremo validado.
- Adquirir, rechazar, expirar, perder heartbeat y liberar quedan registrados en
  auditoria local.

## Consecuencias

Las notas de voz locales son funcionales y verificables. El control de turno es
robusto ante doble toque, abandono y perdida de cliente. La voz PTT entre dos
dispositivos continua pendiente de un plano de media autenticado, cifrado y
probado fisicamente en GATE 11.
