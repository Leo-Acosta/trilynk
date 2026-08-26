# ADR 0023: audio bidireccional WebRTC local

## Estado

Aceptado para GATE 11.

## Contexto

TRILYNK distinguia notas de voz y turno PTT, pero no disponia de un plano de
audio bidireccional. La etiqueta PTT no podia utilizarse como evidencia de que
se transportaba audio.

## Decision

- Usar WebRTC del navegador para el medio y un contrato local autenticado para
  oferta, respuesta, ICE, renegociacion y corte.
- No configurar servidores ICE externos por defecto. El alcance inicial es la
  LAN operativa y el sistema conserva independencia de Internet.
- Validar el orden y rol de la negociacion en el servidor antes de aceptar el
  estado ACTIVE.
- Reportar DTLS-SRTP como validado solamente con evidencia de `getStats()`.
- Limitar la reconexion a tres intentos con backoff y fallar en modo seguro.
- Mantener llamadas transitorias en memoria: un reinicio invalida la sesion y
  libera el microfono en el cliente, en lugar de aparentar una llamada viva.
- Mantener LoRa completamente fuera del plano de audio.

## Consecuencias

Dos operadores autenticados pueden negociar audio real dentro de una LAN sin
dependencias de nube. Para redes separadas sera necesario incorporar y aprobar
un TURN propio; hasta entonces la UI no promete conectividad fuera de LAN.

