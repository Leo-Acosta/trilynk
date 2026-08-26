# GATE 15.4 - Convergencia operativa y dispositivos

## Objetivo

TRILYNK separa la experiencia de campo de la administracion y del diagnostico.
La interfaz de campo prioriza mapa, comunicaciones, plan y SOS; los detalles de
CSRF, auditoria, almacenamiento, colas y adaptadores quedan fuera de la vista
principal y permanecen disponibles para supervision tecnica.

## Modos de interfaz

- `CAMPO`: mapa primero, controles tactiles, navegacion inferior y contenido
  operativo. Oculta diagnosticos que no ayudan a una decision inmediata.
- `COMANDO`: conserva paneles de coordinacion, estado de mision y controles
  ampliados.
- `ADMIN/DIAGNOSTICO`: muestra registro de dispositivos, evidencia, adaptadores
  y estados internos sin presentarlos como telemetria de campo.

En telefono, Mensajes mantiene una sola conversacion visible, timeline con
scroll interno y compositor fijo. Plan y SOS usan scroll interno del modulo
cuando la altura disponible no permite mostrar todos sus controles.

## Registro de dispositivos

`DeviceRegistry` centraliza el estado persistente de dispositivos y evita usar
`AVAILABLE` como prueba de conexion. Los estados publicos son:

- `NO_CONFIGURADO`: existe soporte, pero faltan parametros o permisos.
- `CONFIGURADO`: hay configuracion valida sin evidencia de deteccion fisica.
- `DETECTADO`: el dispositivo fue observado, aun sin sesion operativa.
- `CONECTADO`: existe evidencia actual de conexion fisica o local verificable.
- `DEGRADADO`: hay conexion, pero no cumple los umbrales operativos.
- `DESCONECTADO`: existio una conexion verificable y se perdio.
- `NO_COMPATIBLE`: el entorno no ofrece la capacidad requerida.
- `SIMULADO`: fuente de prueba expresamente rotulada, nunca telemetria real.

Cada entrada separa `capability`, `configured`, `detected`,
`physicallyConnected` y `evidence`. La consola no debe inferir conexion por la
mera presencia de una capacidad.

Los valores internos heredados `AVAILABLE` que utiliza el selector de rutas son
entradas de compatibilidad del dominio. Antes de llegar a la UI se traducen a
`CAPACIDAD`; no representan conexion fisica.

## Contratos de adaptadores

El registro declara contratos extensibles para:

- `DeviceAdapter`
- `LocationAdapter`
- `OrientationAdapter`
- `MediaCaptureAdapter`
- `NetworkTransportAdapter`
- `LoRaGatewayAdapter`
- `HaLowGatewayAdapter`
- `AirTelemetryAdapter`

Agregar hardware exige implementar el adaptador, aportar evidencia actual y
transicionar el registro. Cambiar una etiqueta visual no habilita hardware.

## Reglas de continuidad

- El mapa PMTiles y el GPS mantienen sus contratos existentes.
- La UI conserva fallback honesto cuando falta cartografia o sensor.
- La navegacion movil tiene prioridad de interaccion sobre paneles ocultos.
- Los paneles laterales de Mapa no permanecen superpuestos en modo Campo.
- SOS se adapta al alto disponible y mantiene accesibles sus acciones mediante
  scroll interno en telefono.
- Los cambios de vista no deben crear listeners, capturas o conexiones
  duplicadas.

## Validacion realizada

- Sintaxis Node de `app.js`, `http.js` y `server.js`.
- Pruebas unitarias e integracion del Edge.
- Escaneo de seguridad local.
- Revision visual en 1366x768 y 1920x1080.
- Revision responsive con reglas de telefono en 480x800, equivalente funcional
  al breakpoint solicitado de 360x800, y navegacion entre Mapa, Mensajes, Plan
  y SOS.
- Mensajes: timeline con scroll interno y compositor visible.
- SOS: acciones y mapa accesibles sin scroll de pagina.

## Pendiente de dispositivo fisico

No se considera validado hasta ejecutar en tablet y telefono reales:

- GPS y perdida/recuperacion de senal.
- orientacion y rotacion vertical/horizontal.
- permisos y captura de microfono/camara.
- suspension, reanudacion y actualizacion PWA.
- HaLow, LoRa y gateways fisicos.
- telemetria Air autorizada.
- operacion a 360x800 y 412x915 en sus navegadores y densidades reales.

Estas pruebas deben registrar dispositivo, navegador, version Android,
permisos, resultado y evidencia. Una fuente simulada siempre conserva el estado
`SIMULADO`.
