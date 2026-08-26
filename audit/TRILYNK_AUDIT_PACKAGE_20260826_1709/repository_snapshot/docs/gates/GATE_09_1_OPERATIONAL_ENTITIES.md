# GATE 9.1 - Entidades operativas y telemetria verificable

Build: `gate-09-1-operational-entities-1`.

## Estado

APROBADO SOFTWARE / fuentes fisicas y CoT `REAL_UNVERIFIED`.

## Implementado

- Eliminacion de P1/P2/P3, Equipo Alfa, Equipo Bravo y Relay Sierra del HTML.
- Contrato tipado y persistente para entidades y tracks.
- Estados deterministas `LIVE`, `STALE`, `LOST`, `PLAN`, `DEMO` y `OFFLINE`.
- Rechazo de timestamps futuros, GPS sin precision y CoT sin evidencia de
  gateway autorizado.
- Idempotencia por observacion, aislamiento por mision y retencion configurable.
- Auditoria de alta, cambio de identidad, transicion, duplicado y rechazo.
- Capas seleccionables y ficha compacta con procedencia, precision, edad,
  rumbo, velocidad, PNT, confirmacion e historial.
- Persistencia de `OPERATOR` solo al registrar una lectura real
  `browser-gps`; DEMO no genera telemetria.

## Real y planificado

- Real en software: contrato, almacenamiento, auditoria, API y render MapLibre.
- PLAN: waypoints derivados del plan, visibles solo al activar su capa.
- Pendiente fisico: GPS de tablet/celular y transiciones temporales durante un
  ensayo de campo.
- Pendiente externo: adaptador CoT/TAK con central y certificados autorizados.

## Validacion ejecutada

- Pruebas especificas de entidades: `7/7` aprobadas.
- Regresion Core/Edge: `192/192` aprobadas.
- Escaneo de seguridad: `TRILYNK security scan passed`.
- Sintaxis Node verificada en dominio, almacenamiento, HTTP, UI y mapa.

## Siguiente

GATE 9.2: cartografia informativa en espanol, leyenda e identificacion explicita
de POI/calles para que ningun punto del mapa resulte ambiguo.
