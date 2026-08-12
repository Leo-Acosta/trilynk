# GATE 17 - Historial de exportaciones operativas

## Objetivo

TRILYNK mantiene un historial local de paquetes operativos exportados para que supervisor/admin puedan reabrir, descargar, verificar o limpiar paquetes anteriores desde la consola.

## Alcance implementado

- `GET /v1/reports/operation-export/history` lista paquetes generados bajo el directorio controlado de exportacion.
- La UI muestra historial con fecha, operador, SHA-256 parcial, tamano y estado de manifest.
- Cualquier paquete historico puede seleccionarse, abrirse, descargarse o verificarse por `packageName`.
- La consola marca el ultimo paquete verificado con hora local.
- `DELETE /v1/reports/operation-export/files/:packageName` elimina paquete y manifest con validacion estricta del nombre.
- El firewall local permite `DELETE` solamente para la ruta whitelisted de exportacion.

## Controles de seguridad

- No se aceptan rutas libres desde la UI para listar o borrar.
- El nombre de paquete debe coincidir con `trilynk-operation-<timestamp>.json`.
- Todas las acciones requieren permiso `report:export`.
- La eliminacion queda registrada en la auditoria local como `operation_export_deleted`.

## Pendiente fisico

- Validar flujo completo en tablet Android y navegador movil.
- Confirmar comportamiento de descarga en modo pantalla completa.
- Definir retencion automatica por antiguedad o cantidad maxima de paquetes.
