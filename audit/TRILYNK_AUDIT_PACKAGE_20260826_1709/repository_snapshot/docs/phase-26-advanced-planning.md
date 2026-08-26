# GATE 26 - Planificacion avanzada sobre mapa real

Estado: COMPLETADO

Base de recuperacion: commit `5861d9d` de GATE 25.

## Primer incremento

- Seleccion explicita de waypoints desde la lista operativa.
- Resaltado del punto seleccionado en lista y mapa real.
- Movimiento controlado: seleccionar, activar movimiento y tocar nueva posicion.
- Eliminacion exacta del waypoint seleccionado.
- Bloqueo de eliminacion cuando la ruta quedaria con menos de dos puntos.
- Recalculo inmediato de distancia y tiempo estimado.
- Los cambios permanecen como borrador hasta pulsar `Guardar plan`.

## Cierre del GATE

- Reordenamiento protegido de waypoints con limites de inicio y fin de lista.
- Edicion de nombre, rol, latitud y longitud del punto seleccionado.
- Medicion por tramos y distancia acumulada recalculada en cada cambio.
- Creacion tactil de coberturas centradas en un waypoint, con radio y transporte.
- Matriz previa a CoT: mapa, ruta minima, roles, cobertura, persistencia y estado CoT.
- Bloqueo de validar o publicar cuando hay cambios locales sin guardar.
- Backend reforzado con revision monotona, IDs unicos y roles START/END obligatorios.
- Auditoria de backend ampliada con revision, puntos, coberturas, distancia y checks.

## Validacion

- Build: `gate-26-planning-2`.
- `npm test`: 109/109 aprobadas.
- `npm run security:scan`: aprobado.
- PMTiles operativo en localhost durante la prueba funcional.
- Escritorio, tableta y celular sin desbordamiento horizontal.
