# GATE 18 - Retencion y custodia de exportaciones

## Objetivo

Endurecer el ciclo de vida de paquetes operativos exportados para que no puedan limpiarse sin verificacion previa y para que cada accion relevante deje un sello de auditoria encadenado.

## Politica implementada

- Maximo local por defecto: 12 paquetes.
- Edad maxima por defecto: 30 dias.
- Borrado manual o por retencion requiere custodia verificada.
- Cada verificacion correcta crea `trilynk-operation-<timestamp>.json.custody.json`.
- La custodia registra operador, fecha, SHA-256, `auditId` y `auditSeal`.
- La limpieza elimina paquete, manifest y archivo de custodia.
- La limpieza queda sellada por auditoria local con `auditSeal`.

## UI implementada

- La consola muestra resumen de politica: maximo, edad, verificados, pendientes y elegibles.
- El historial indica si cada paquete esta verificado o sin custodia.
- El borrado de un paquete no verificado queda bloqueado.
- Hay boton para aplicar retencion local sobre paquetes elegibles.

## Riesgos pendientes

- La firma sigue siendo HMAC local de desarrollo.
- Falta politica productiva de custodia de claves.
- Falta retencion configurable desde UI con doble confirmacion admin.
- Falta validacion en tablet real de flujos de descarga, verificacion y limpieza.
