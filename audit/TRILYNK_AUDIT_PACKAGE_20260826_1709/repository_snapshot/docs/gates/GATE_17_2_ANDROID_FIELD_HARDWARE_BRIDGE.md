# GATE 17.2 - Cliente Android de campo y puente de hardware

## Objetivo

Conectar la aplicacion Android con capacidades fisicas del telefono o tableta sin presentar datos demo como sensores reales.

## Implementado

- GPS mediante `LocationManager`, con preferencia por proveedor GPS y fallback de red.
- Estados explicitos de ubicacion: permiso requerido, adquiriendo, live, degradado, obsoleto, perdido, proveedor desactivado y error.
- Validacion de coordenadas, timestamps futuros, precision y antiguedad.
- Brujula mediante el datasource Android existente: rotation vector y fallback acelerometro/magnetometro.
- Un solo listener de brujula compartido con la UI para evitar registros duplicados.
- Deteccion de camara y microfono, disponibilidad fisica y permisos independientes.
- Solicitud agrupada de permisos desde una accion visible del operador.
- Inicio de sensores en `onStart()` y liberacion en `onStop()`.
- Orientacion libre: la Activity conserva `screenOrientation="unspecified"`.
- Indicador compacto y honesto de GPS, brujula, camara y microfono.

## Limites honestos

- Camara y microfono quedan en estado de capacidad/readiness. Este GATE no inicia grabacion ni transmision multimedia.
- No se declara validacion fisica hasta probar APK en tablet y celular reales.
- El entitlement de Compass Premium sigue siendo local de desarrollo; no reemplaza identidad ni licencia productiva.
- No se instalaron herramientas globales ni se modificaron variables permanentes del equipo.

## Validacion fisica pendiente

1. Aceptar y rechazar permisos por separado.
2. Probar GPS exterior, perdida de proveedor, baja precision y recuperacion.
3. Girar el dispositivo en vertical y horizontal y contrastar norte/rumbo.
4. Suspender, reanudar y rotar repetidamente verificando que no se dupliquen listeners.
5. Confirmar presencia/ausencia real de camara y microfono en distintos equipos.
6. Medir consumo de bateria y calentamiento durante una sesion prolongada.

## Siguiente paso recomendado

GATE 17.3: convergencia visual movil Map-First, usando este puente como fuente de estados reales y trasladando diagnosticos secundarios a paneles contextuales.
