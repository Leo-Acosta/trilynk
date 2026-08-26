# Comunicaciones

## Estado

- Mensajes: PARTIAL. Persistencia, sala local, cola offline, fragmentación, SHA-256, idempotencia y reintentos tienen pruebas. No hay evidencia actual de ACK extremo a extremo.
- PTT: SIMULATED como señalización. No debe confundirse con audio transportado.
- Llamadas/audio: PARTIAL/BLOCKED, con WebRTC y contratos, pero sin ensayo físico entre dos dispositivos.
- Video: DEMO. Fuente sintética rotulada; LoRa bloquea media.
- HaLow/LoRa: SIMULATED sin hardware real. Wi-Fi LAN: PARTIAL. Backhaul/TAK: BLOCKED.

## Riesgos

1. Estados AVAILABLE pueden interpretarse como enlace físico cuando provienen de simulación.
2. Cola local no equivale a entrega remota.
3. Media requiere permisos, codecs, límites y almacenamiento controlado.
4. UX móvil del compositor/PTT necesita priorización y controles contextuales.

## Próximo criterio de aceptación

Dos dispositivos autorizados deben intercambiar texto, audio y llamada en LAN controlada, registrar transporte/ACK/latencia/pérdida, sobrevivir corte y recuperar sin duplicados.
