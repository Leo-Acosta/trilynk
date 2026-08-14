# GATE 21 - Brujula Operativa / Compass Premium Web

## Objetivo

Reemplazar la brujula estatica del panel operativo por un instrumento web funcional, con sensor real cuando el navegador lo entrega y modo demo manual claramente rotulado cuando no hay sensor fisico.

## Alcance implementado

- Componente visual circular con grados, cardinales y aguja.
- Integracion en el panel lateral del mapa operativo.
- Actualizacion del compas pequeño sobre el mapa operativo.
- Boton `SENSOR` para solicitar/activar DeviceOrientation API.
- Boton `DEMO` y slider para rumbo manual.
- Estados visibles: `SENSOR REAL`, `DEMO MANUAL`, `SIN PERMISO`, `NO SOPORTADO`.
- Indicador de norte magnetico o pendiente.
- Indicador de precision cuando el navegador lo informa.
- Auditoria local de activacion de sensor, errores de permiso y modo demo.
- Cabecera `Permissions-Policy` actualizada para permitir sensores de orientacion en origen local.

## Honestidad operativa

La consola no declara validacion fisica si se ejecuta en PC o navegador sin sensor. En ese caso muestra `DEMO / SIN SENSOR FISICO` y usa el slider manual como entrenamiento visual.

## Pendiente en dispositivo fisico

- Confirmar permiso de sensores en tablet/celular real.
- Girar el dispositivo y verificar estabilidad.
- Evaluar precision reportada por el navegador.
- Comprobar interferencia magnetica y deriva.
- Verificar consumo y comportamiento con pantalla bloqueada/lifecycle real.
