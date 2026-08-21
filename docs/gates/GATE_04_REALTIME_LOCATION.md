# GATE 4 integrado - Ubicacion real en tiempo real

Build vigente: `gate-04-realtime-location-2`.

## Estado

APROBADO SOFTWARE / `REAL_UNVERIFIED`.

La implementacion esta preparada para recibir ubicacion real del navegador. La
validacion fisica de movimiento, perdida de cielo, background/foreground y
consumo queda en GATE 15. Ninguna prueba automatica se presenta como evidencia
de sensor fisico.

## Contrato operativo

- `TRACKING`: muestra reciente y precision aceptable.
- `DEGRADED`: precision mayor a 75 m, error transitorio o salto improbable.
- `STALE`: ultima muestra tiene mas de 15 segundos.
- `LOST`: no existe una muestra nueva por 45 segundos.
- La ultima posicion conocida se conserva visible con estado y edad; no se
  presenta como posicion actual cuando esta obsoleta.
- El seguimiento de camara se suspende al entrar en `STALE` o `LOST`.
- El registro manual se bloquea si la muestra esta obsoleta o perdida.

Cada observacion expone fuente, timestamp, edad, precision, calidad, confianza,
movimiento, velocidad, rumbo y cobertura cartografica. La validez GPS y la
cobertura del paquete PMTiles son estados independientes.

## Resiliencia

- `getCurrentPosition` acelera la primera lectura y `watchPosition` mantiene el
  flujo continuo.
- Pulsar Activar mientras el watcher esta sano no lo reinicia ni cambia su
  estado a adquisicion.
- Un watcher perdido o en error puede reiniciarse de forma controlada.
- La auditoria se ejecuta fuera del camino critico del sensor; una falla HTTP no
  detiene la ubicacion.
- La bitacora registra activacion, errores, stale, perdida, recuperacion, cambio
  de calidad y entrada/salida de cobertura sin repetir el mismo evento cada
  segundo.

## Validacion

- Sintaxis de `app.js`, `gps-domain.js`, `offline-map.js` y `src/http.js`.
- Movimiento, velocidad derivada, rumbo, salto improbable, stale, perdida y
  cobertura mediante pruebas deterministas.
- Auditoria HTTP con procedencia, edad, precision, calidad y confianza.
- `npm test`: 154/154.
- `npm run security:scan`: aprobado.

## Pendiente fisico para GATE 15

1. Autorizar ubicacion bajo HTTPS confiable en tablet y celular.
2. Recorrer una ruta conocida y comparar distancia, velocidad y rumbo.
3. Provocar perdida de señal o suspender la aplicacion durante mas de 45 s.
4. Confirmar transiciones `STALE`, `LOST` y recuperacion.
5. Entrar y salir de un paquete PMTiles verificando la alerta de cobertura.
6. Medir comportamiento en background, consumo y precision sostenida.
