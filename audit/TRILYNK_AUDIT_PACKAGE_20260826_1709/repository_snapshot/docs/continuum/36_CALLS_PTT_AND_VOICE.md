# Llamadas, PTT y voz

Nota de voz push-to-record y PTT half-duplex son capacidades distintas. Se
implementa nota primero si no existe floor control real. LoRa nunca transporta
audio.

Llamada 1:1 requiere signalizacion autenticada, WebRTC/DTLS-SRTP, ICE y TURN
privado configurable, mute/altavoz, timeout, reconexion acotada y metricas sin
contenido. Estado actual: signalizacion demo; medios E2E no validados.

