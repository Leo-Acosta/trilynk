# GATE 9.4 - Video y Air verificables

## Implementado

- Contrato `video-source-v1` con identidad, origen, protocolo, edad, estado,
  transporte, cifrado, grabacion y metricas verificables.
- Contrato `air-telemetry-v1` con fuente, adaptador, protocolo, posicion,
  precision, altura, velocidad, rumbo, bateria, PNT, enlace y antiguedad.
- Transiciones temporales `LIVE -> STALE -> LOST` para fuentes reales.
- Fuente sintetica local de Video rotulada `DEMO / NO ES TELEMETRIA`.
- Simulador Air rotulado `DEMO` y excluido del mapa operacional.
- Eliminacion de camaras, rutas y telemetria visual heredada sin procedencia.
- Bloqueo total de audio/video por LoRa.
- Perdida y reconexion controladas del enlace Air demo con auditoria.
- Controles fisicos y grabacion deshabilitados sin hardware autorizado.
- Proyeccion Air sobre entidades tipadas de GATE 9.1 solamente con evidencia.

## Validacion sin hardware

- `npm test`: 205/205 pruebas aprobadas.
- `npm run security:scan`: aprobado.
- Sintaxis Node validada para cliente, HTTP, Video y Air.
- Estados demo/offline, obsolescencia, perdida y timestamps futuros.
- Metricas de Video ocultas cuando la fuente no es real y vigente.
- Posiciones Air demo fuera del mapa operacional.
- Politica de transporte y bloqueo LoRa.
- Regresion Node, seguridad y sintaxis del cliente.

## Pendiente fisico

- Camara autorizada con flujo y cifrado reales.
- Medicion real de bitrate, latencia, perdida y resolucion.
- Adaptador GPS/CoT/MAVLink autorizado para una aeronave.
- Validacion de bateria, posicion, precision, rumbo y velocidad en dispositivo.
- Ensayo de reconexion y lifecycle con hardware real.
- Confirmacion de permisos y readiness antes de cualquier control fisico.

No se declara validacion fisica completada.
