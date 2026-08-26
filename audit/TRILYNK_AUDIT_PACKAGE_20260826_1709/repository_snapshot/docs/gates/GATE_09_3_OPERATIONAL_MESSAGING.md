# GATE 9.3 - Mensajeria operativa y densidad funcional

## Resultado

La vista de Comunicaciones fue reorganizada como una consola continua y
compacta. Conserva conversaciones, salas, PTT, redes, adjuntos seguros y cola
offline, pero elimina la distancia inutil entre el timeline y el compositor.

## Capacidades implementadas

- Timeline flexible con estado vacio compacto.
- Compositor siempre accesible debajo del ultimo mensaje.
- Busqueda local y filtros por texto, audio, video y archivos.
- Prioridad, modo LoRa breve, adjuntos y envio en una zona ergonomica.
- Teclado tactil y transferencia de adjuntos desplegables.
- Borrador local independiente por conversacion.
- Estados visibles: local, en cola, fragmentando, enviado, confirmado,
  reintentando y fallido.
- Transporte, hora y procedencia visibles sin afirmar entrega inexistente.
- Tres paneles en tablet horizontal y selector de panel en celular.
- Scroll interno para conversaciones y timeline.

## Limites honestos

PTT, audio y video continúan siendo capacidades locales o senalizadas cuando no
existe un medio real conectado. Una confirmacion externa solamente se muestra
cuando existe un recibo verificable en la cola de salida.

## Validacion pendiente de dispositivo

La comprobacion tactil final debe repetirse en tablet y celular fisicos, en
orientacion vertical y horizontal, incluyendo aparicion del teclado nativo,
rotacion y retorno desde segundo plano.
