# GATE 26 - Planificacion avanzada sobre mapa real

Estado: INICIADO

Base de recuperacion: commit `5861d9d` de GATE 25.

## Primer incremento

- Seleccion explicita de waypoints desde la lista operativa.
- Resaltado del punto seleccionado en lista y mapa real.
- Movimiento controlado: seleccionar, activar movimiento y tocar nueva posicion.
- Eliminacion exacta del waypoint seleccionado.
- Bloqueo de eliminacion cuando la ruta quedaria con menos de dos puntos.
- Recalculo inmediato de distancia y tiempo estimado.
- Los cambios permanecen como borrador hasta pulsar `Guardar plan`.

## Pendiente del GATE

- Reordenamiento de waypoints.
- Edicion de nombre, rol y coordenadas del punto seleccionado.
- Medicion interactiva de tramos.
- Creacion y edicion tactil de zonas operativas y cobertura.
- Matriz de validacion previa a CoT con advertencias accionables.
- Auditoria granular de edicion y comparacion de revisiones.
