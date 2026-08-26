# GATE 11 - Llamadas y audio bidireccional

## Resultado

- Plano de audio real con WebRTC nativo del navegador.
- Señalizacion local autenticada, autorizada por rol, protegida por CSRF e
  idempotente.
- Identidad del llamante tomada exclusivamente de la sesion local; el destino
  debe ser un operador registrado.
- Oferta exclusiva del llamante y respuesta exclusiva del destinatario.
- DTLS-SRTP administrado por el navegador. La UI solo muestra VALIDADO cuando
  `getStats()` informa DTLS conectado sobre una llamada negociada.
- Operacion LAN/offline-first con `iceServers: []`: no usa STUN, TURN, nube ni
  servicios externos ocultos.
- Reconexion ICE controlada con hasta tres intentos y espera exponencial.
- Metricas reales: RTT, jitter, perdida de paquetes y bitrate recibido.
- Cierre seguro del microfono ante corte, fallo, cierre de sesion o pagina.
- LoRa bloqueado para audio sin excepciones.

## Separacion de capacidades

- PTT SIGNALING_ONLY reserva un turno; no transporta audio.
- VOICE_NOTE captura y persiste un archivo verificable; no es una llamada.
- WEBRTC_ACTIVE es audio bidireccional efimero entre dos sesiones autenticadas.
- Una llamada no se marca ACTIVE sin oferta y respuesta registradas.

## Limites honestos

- Sin TURN autorizado, la llamada esta diseñada para la misma LAN y puede no
  atravesar NAT, VPN restrictiva o redes moviles.
- El estado de señalizacion es transitorio. Reiniciar el Edge cierra el medio y
  obliga a iniciar una nueva llamada; no se finge continuidad.
- WebRTC cifra el medio en transito, pero esto no constituye validacion fisica
  ni certificacion criptografica externa.

## Pendiente fisico

- Ensayo notebook-celular y celular-celular en la red autorizada.
- Permisos de microfono, auricular, altavoz, eco y orientacion.
- Corte y recuperacion de Wi-Fi durante una llamada.
- Medicion prolongada de latencia, jitter, perdida, consumo y calentamiento.
- TURN/mTLS autorizado si una operacion futura requiere atravesar redes.

