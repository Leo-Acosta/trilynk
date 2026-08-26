# GATE 20 - Panel de salud del sistema

## Objetivo

Convertir TRILYNK en una consola con readiness operacional visible: API local, almacenamiento, auditoria, exportaciones, sesion, firewall, latencia local y estado de mision en un solo tablero.

## Backend

- Nuevo endpoint `GET /v1/system/health`.
- Requiere permiso `security:view`, disponible para operador autenticado.
- Consolida estado de stores locales, auditoria hash chain, retencion de exportaciones, firewall, control de seguridad, sesion y estado de mision.
- Calcula `readiness.status` con valores `READY`, `DEGRADED` o `LOCKED`.
- Calcula `readiness.score` y lista checks/alertas legibles para operador.

## UI

- Mini panel `SALUD` en el lateral del mapa operativo.
- Panel completo en la vista principal con checks operativos y alertas.
- Latencia local medida desde el navegador durante cada refresco.
- Boton `REF` para actualizar salud sin cambiar de pantalla.

## Alcance honesto

El panel mide el Core/Edge local y los stores persistentes disponibles en esta consola. No valida radiofrecuencia, drones fisicos, sensores Android ni enlaces reales fuera del proceso local.
