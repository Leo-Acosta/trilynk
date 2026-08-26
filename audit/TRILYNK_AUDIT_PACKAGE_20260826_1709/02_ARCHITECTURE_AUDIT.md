# Auditoría de arquitectura

## Mapa actual

```mermaid
flowchart LR
  UI[Command Web / PWA] --> HTTP[Edge HTTP API]
  Android[Android Compose] --> Core[Core modules]
  HTTP --> Store[JSON/persistencia local]
  HTTP --> Queue[Cola durable e idempotente]
  HTTP --> Maps[PMTiles y GeoJSON local]
  Queue --> Cot[Adaptador CoT/TAK]
  Core --> Sensors[GPS, brújula, cámara, micrófono]
  Cot -. central autorizado pendiente .-> Central[TAK/Core externo]
```

## Flujos

- Autenticación: credenciales locales, sesión temporal, rol y CSRF para mutaciones.
- Misión/plan: API Edge, persistencia local y auditoría.
- Cartografía: manifiesto local, PMTiles, MapLibre web y fallback explícito.
- Localización/brújula: navegador o sensores Android, estados degradados y fallback demo.
- Mensajes/media: persistencia local, cola offline, fragmentación e integridad; ACK externo no demostrado.
- CoT: adaptación y cola preparadas; mTLS/central real bloqueados.
- SOS: evento local prioritario, registro y cola; entrega física pendiente.
- Exportaciones: manifiesto, hash, custodia y verificación local.

## Fronteras y deuda

- Edge es la fuente de verdad local, pero la UI monolítica concentra muchas vistas en un único app.js/index.html.
- Web y Android comparten conceptos, no un contrato generado único; existe riesgo de deriva semántica.
- La capa de dispositivos está preparada, pero falta un registro de capacidades real que gobierne UI y permisos.
- Existen documentos GATE duplicados o históricos que requieren índice de vigencia.
- El shell permanente, paneles y métricas compiten con el mapa en móvil.

## Puntos únicos de falla

1. Un proceso Edge local para API, sesión, cola y archivos.
2. Persistencia JSON local sin evidencia de estrategia transaccional completa bajo corte abrupto.
3. Inicialización MapLibre/PMTiles sensible a workers, CSP y lifecycle.
4. Toolchain Android actualmente bloqueado por la JVM antes de Gradle.

## Preservar / encapsular / reemplazar después

- Preservar: modelos, cola, idempotencia, auditoría, exportaciones, manifiestos PMTiles, pruebas Edge.
- Encapsular: app.js monolítico, renderer cartográfico, adaptadores de sensores y comunicaciones.
- Evaluar reemplazo futuro: shell visual desktop-first y paneles permanentes en móvil.
