# GATE 8 integrado - Mensajes directos, grupos y salas

Build: `gate-08-messaging-rooms-1`.

## Estado

APROBADO SOFTWARE / entrega multidispositivo `REAL_UNVERIFIED`.

## Capacidades

- Conversaciones persistentes `DIRECT`, `GROUP` y `ROOM`.
- Participantes y pertenencia validados en backend.
- Mensajes local-first con ID e idempotency key estables.
- Outbox durable compartido con la sincronizacion existente.
- Replays suprimidos sin crear otro mensaje ni otra cola.
- Recibos locales idempotentes `RECEIVED` y `READ`.
- Ruta automatica por el router de capacidades de GATE 7.
- Fallback LoRa breve solamente con confirmacion explicita.
- Audio y video siguen bloqueados por LoRa.

## Interfaz

- Lista real de conversaciones y filtros directo/grupo/sala.
- Creacion compacta de conversaciones sin abandonar el tablero.
- Estado de ruta, cola, degradacion y recibos por mensaje.
- Teclado tactil sigue plegable y no envia hasta confirmar.
- Densidad compatible con tablet y celular; validacion fisica pendiente.

## Seguridad

- Sesion, permiso `chat:send`, CSRF y firewall en mutaciones.
- Membresia aplicada al envio, listado y recibos.
- Auditoria de creacion, cola, degradacion, duplicado y recibo.
- No se declara cifrado externo ni entrega central sin evidencia.

## Pendiente fisico para GATE 15

1. Ensayar dos dispositivos reales sobre HaLow/IP o LAN autorizada.
2. Verificar aislamiento de conversaciones con usuarios distintos.
3. Cortar red, enviar, reiniciar y recuperar la cola sin duplicados.
4. Probar texto breve y ACK sobre radio LoRa real.
5. Medir legibilidad, tacto y latencia en tablet/celular.

## Validacion automatica

- Pruebas especificas de dominio, persistencia, HTTP y outbox aprobadas.
- Regresion completa: 181/181 pruebas aprobadas.
- Escaneo de seguridad: aprobado.
