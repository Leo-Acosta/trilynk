# ADR 0020 - Densidad operativa de Mensajes

## Estado

Aceptado para GATE 9.3.

## Decision

La consola de Mensajes usa tres superficies en tablet horizontal:
conversaciones, timeline/compositor y comunicaciones. El timeline consume el
alto realmente disponible y el compositor permanece inmediatamente debajo del
ultimo mensaje. No se reserva un panel vacio de altura fija.

En pantallas angostas las superficies se convierten en vistas mutuamente
excluyentes. La conversacion y el compositor tienen prioridad. El teclado
tactil y los adjuntos son herramientas desplegables y se cierran al abandonar
Mensajes.

Los borradores se conservan localmente por conversacion. No se persiste el
estado abierto del teclado ni de los paneles auxiliares.

## Estados de entrega

- `LOCAL`: aceptado solamente por la consola local.
- `QUEUED`: almacenado en la cola durable.
- `FRAGMENTING`: adjunto en preparacion por fragmentos.
- `SENT`: entregado al transporte, sin recibo externo confirmado.
- `CONFIRMED`: recibo externo verificable asociado a la operacion.
- `RETRYING`: nuevo intento programado o en curso.
- `FAILED`: fallo visible que requiere reintento o intervencion.

Nunca se presenta `CONFIRMED` por una mera escritura local. La interfaz muestra
transporte, hora y procedencia disponibles sin inventar conectividad externa.

## Seguridad y operacion

La reestructuracion no modifica autenticacion, CSRF, roles, deduplicacion,
persistencia, cola offline ni la prohibicion de archivos por LoRa. Los paneles
de conversaciones y timeline tienen scroll interno; la vista principal no
depende de scroll de pagina para operar.
