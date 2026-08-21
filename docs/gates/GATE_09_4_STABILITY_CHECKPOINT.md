# Checkpoint estable previo a GATE 10

## Alcance

Este punto de recuperacion consolida GATE 4 a GATE 9.4 sin iniciar GATE 10.
La consola mantiene semantica honesta para GPS, PNT, comunicaciones,
mensajeria, archivos, entidades, cartografia, Video y Air.

## Refuerzos incorporados

- Una sola solicitud activa para diagnostico de video y transiciones del enlace
  Air demo; los botones permanecen bloqueados hasta recibir respuesta local.
- Prueba automatica de IDs HTML unicos.
- Prueba automatica de correspondencia entre controles HTML y listeners
  JavaScript estaticos.
- Version sincronizada entre `build.json`, HTML, cliente y service worker para
  evitar mezclar recursos antiguos y nuevos entre navegadores.
- Eliminacion de estilos heredados de marcadores y rutas Air no verificables.

## Evidencia

- `node --check public/command/app.js`: aprobado.
- `npm test`: 208/208 pruebas aprobadas.
- `npm run security:scan`: aprobado.
- `GET /command/build.json`: entrega
  `gate-09-4-stability-checkpoint-1` desde el servidor local.

## Limites honestos

- Video y Air fisicos continúan pendientes de hardware autorizado.
- GPS y brujula fisicos requieren validacion en tablet o celular compatible.
- Un central TAK no se presenta como conectado mientras no exista un destino
  autorizado con certificados validos.
