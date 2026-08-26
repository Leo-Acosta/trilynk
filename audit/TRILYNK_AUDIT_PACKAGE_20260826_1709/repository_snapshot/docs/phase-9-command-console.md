# Fase 9: TRILYNK Command

Estado: consola local implementada, robustecida y verificada en Node.js.

## Alcance realizado

- Panel web local servido por TRILYNK Core.
- Ruta: `/command`.
- Vistas:
  - panel operativo
  - comunicaciones
  - TRILYNK Air
  - eventos
- Navegacion lateral por secciones.
- Paneles desplegables con `details/summary`.
- Tarjetas de estado para HaLow/IP, LoRa, PTT y Air.
- Assets locales sin dependencias externas.
- Cache deshabilitada con `no-store`.
- Proteccion basica contra path traversal en archivos estaticos.
- Estado visible de firewall local.
- Auditoria reciente de seguridad.

## Comunicaciones

- Botones operativos:
  - iniciar chat
  - enviar texto rapido
  - iniciar senalizacion PTT
  - iniciar senalizacion de video por IP
- Mensajes con tipo:
  - `TEXT`
  - `AUDIO_SIGNAL`
  - `VIDEO_SIGNAL`
  - `SYSTEM`
- Prioridades operativas.
- Estado local de envio.
- Filtros por tipo de mensaje.
- Contadores de mensajes, registros y sesiones.
- Rechazo de audio/video por LoRa.

## Mapa de mision

- Mapa tactico minimalista en navegador.
- Registro manual por latitud/longitud.
- Registro GPS del navegador cuando esta disponible.
- Tipos visuales de registro:
  - `MARKER`
  - `OBSERVATION`
  - `HAZARD`
  - `GPS`
  - `AIR`
- Colores diferenciados por tipo.
- Leyenda visual.
- Validacion de coordenadas.

## Acciones simuladas

- Enviar SOS LoRa.
- Crear sesion PTT.
- Crear sesion video por IP.
- Mover Air simulado.
- Return to home simulado.
- Probar bloqueo de comando prohibido.

## Lo que no se implementa

- Autenticacion de operador.
- Roles/grupos.
- TLS/mTLS.
- Edicion operativa persistente desde consola.
- Audio/video real; en esta fase son senalizacion local.
- Despliegue publico.
- Control de hardware real.

## Uso

```powershell
cd trilynk\edge
npm start
```

Luego abrir:

```text
http://<REDACTED_PRIVATE_IP>.1:8787/command
```

La consola queda pensada para loopback de desarrollo. Antes de usarla en red real se requiere HTTPS/mTLS, autenticacion y autorizacion.
