# GATE 19 - Consola de auditoria operativa

## Objetivo

Hacer visible la cadena de auditoria local de TRILYNK desde la consola operativa, con integridad verificable, filtros, alertas criticas y exportacion del registro.

## Backend

- `GET /v1/security/audit` entrega integridad, resumen, eventos disponibles y entradas filtradas.
- Filtros soportados: `event`, `severity`, `limit`.
- `GET /v1/security/audit/export` descarga un JSON completo de auditoria.
- Cada entrada queda clasificada como `INFO`, `WARNING` o `CRITICAL`.
- La cadena hash sigue validandose con `verifyChain()`.

## UI

- Panel de auditoria dentro de Eventos.
- Estado de cadena: integra/fallo.
- Conteo de entradas, criticas y advertencias.
- Ultimo hash visible.
- Alerta critica reciente visible.
- Filtros por evento y severidad.
- Exportacion directa del registro.

## Eventos criticos iniciales

- Bloqueos de autenticacion o CSRF.
- Bloqueos del firewall local.
- Cambios/rechazos de modo mision.
- Rechazos de configuracion o plan.
- Limpieza/retencion de exportaciones.
- Cambios/rechazos de credenciales locales.

## Pendientes

- Vista de detalle expandible por entrada.
- Comparacion visual de hash anterior/hash actual.
- Exportacion firmada del log con llave productiva.
- Retencion independiente del log de auditoria.
