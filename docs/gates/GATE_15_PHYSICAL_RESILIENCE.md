# GATE 15 - Pruebas fisicas y resiliencia

Estado: `READY_FOR_FIELD_EXECUTION`. La infraestructura de ensayo esta aprobada por software; la validacion fisica permanece pendiente hasta ejecutar esta matriz con dispositivos reales.

## Objetivo

Probar TRILYNK entre una notebook que ejecuta Core/Edge y una tablet y/o celular autorizados en la misma LAN. Ninguna lectura `DEMO`, dato antiguo o afirmacion automatica puede cerrar una prueba fisica.

## Evidencia aceptada

- Captura reciente: maximo 15 minutos y sin timestamps futuros.
- Contexto seguro del navegador para sensores y media.
- GPS `GPS_REAL`, precision positiva y no mayor a 200 m.
- Brujula `SENSOR_REAL` con rumbo numerico.
- Layout asociado al tipo real `TABLET` o `PHONE`.
- Rotacion con orientaciones vertical y horizontal observadas en la misma sesion.
- Suspension/reanudacion con ocultamiento y regreso observados, y estado durable restaurado.
- Audio con dos pares, flujo bidireccional y media real; PTT no cuenta como audio transportado.
- Corte WAN conservando Core local alcanzable; cola con operaciones y recuperacion sin perdida ni duplicados.
- Central TAK solamente con recibo autenticado e idempotency key. Puede quedar `BLOCKED` si no existe central autorizado.

La evidencia persistida elimina latitud y longitud exactas. Conserva modo, precision, plataforma, orientacion, tiempos y resultado.

## Secuencia de campo

1. Conectar notebook, tablet y celular a la misma LAN privada. Mantener Core/Edge en la notebook.
2. Abrir `/command` mediante HTTPS confiable en los dispositivos que requieran GPS, brujula o microfono.
3. En `CAMPO`, iniciar una campana y ejecutar `Checks automaticos`.
4. En cada dispositivo, activar GPS y brujula, esperar lectura vigente y comprobar precision.
5. Girar tablet y celular a vertical y horizontal; confirmar que no hay solapamientos ni perdida de estado.
6. Enviar la PWA al fondo, bloquear/desbloquear el equipo y volver. Verificar mapa, borrador y cola; sensores y audio deben reanudarse solo mediante politica autorizada.
7. Realizar una llamada entre dos operadores autenticados y confirmar audio en ambos sentidos.
8. Cortar solo WAN. Mantener LAN/Core, crear mensajes y registros, restaurar WAN y verificar cero perdidos y cero duplicados.
9. Registrar cada resultado con nota concreta. Marcar `FAIL` o `BLOCKED` si falta evidencia; nunca forzar `PASS`.
10. Cerrar la campana solo cuando todas las puertas obligatorias esten aprobadas.

## Resultado de software

- Validador comun de evidencia fisica y externa.
- Matriz CAMPO de 15 controles y ENSAYO de 16 puertas.
- Evidencia de orientacion y lifecycle acumulada en la sesion del navegador.
- Coordenadas precisas redactadas del expediente de validacion.
- Android: orientacion libre y politica conservadora para background, Doze y reinicio.

## Pendientes fisicos

- Precision y continuidad GPS al aire libre.
- Interferencia y calibracion de magnetometro.
- Rotacion en modelos reales de tablet/celular.
- Suspension, Doze, cierre forzado y consumo.
- Microfono, parlante, eco, jitter y reconexion WebRTC.
- Corte WAN, cola offline y recuperacion entre equipos.
- HTTPS/CA interna instalada en cada dispositivo.
- Recibo de central TAK autorizado, si se incorpora uno.

