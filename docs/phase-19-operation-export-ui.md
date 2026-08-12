# GATE 15 - UI de exportacion operativa y verificador local

## Objetivo

La consola TRILYNK permite generar un paquete operativo completo desde la vista de eventos, mostrar su manifest local, SHA-256, firma local de desarrollo y ejecutar una verificacion de integridad contra el archivo generado.

## Alcance implementado

- `POST /v1/reports/operation-export` genera el paquete dentro del directorio operativo configurado por el servidor.
- `POST /v1/reports/operation-export/verify` recalcula la integridad del paquete y compara contra el manifest.
- La verificacion solo acepta archivos bajo el directorio de exportacion configurado, para evitar lectura arbitraria desde consola.
- La UI muestra ruta del paquete, ruta del manifest, hash SHA-256, firma local y resultado de verificacion.
- La UI permite abrir el manifest, descargar el paquete JSON y copiar el SHA-256.
- La UI muestra un resumen compacto del contenido exportado: configuracion, plan, mensajes, registros, media y Air.
- La accion requiere permiso `report:export`; el rol `operator` queda bloqueado.
- Las descargas se exponen por nombre de paquete validado, no por rutas libres del filesystem.

## Nota de seguridad

La firma actual es HMAC-SHA256 local de desarrollo. Es util para trazabilidad y convergencia operativa local, pero no reemplaza una firma productiva con llave protegida, rotacion formal y custodia de claves.

## Validacion fisica pendiente

- Exportar paquetes desde una tablet real.
- Verificar apertura/descarga del manifest en Android.
- Verificar permiso de descarga en navegador movil con sesion expirada.
- Definir custodia productiva de claves y politica de retencion.
