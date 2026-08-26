# Alineacion con prompt maestro TRILYNK

> Documento historico. La alineacion vigente desde 2026-08-15 esta en
> `docs/MASTER_PROMPT_INTEGRATED.md` y toma como fuente rectora
> `docs/specs/TRILYNK_PROMPT_MAESTRO_INTEGRADO.docx`.

Fecha: 2026-08-12

## Fuente incorporada

El paquete maestro queda preservado en:

- `docs/specs/PROMPT_MAESTRO_CODEX.md`
- `docs/specs/ESPECIFICACION_FUNCIONAL.md`
- `docs/specs/SISTEMA_DE_DISENO.md`
- `docs/specs/CONTRATO_DE_INTERACCIONES.md`
- `docs/specs/MANIFIESTO_DE_RENDERS.md`
- `docs/specs/ESTRUCTURA_REPOSITORIO_PROPUESTA.md`
- `docs/renders/ui/`
- `docs/renders/system/`

## Cambio de direccion

El foco principal pasa a ser la aplicacion Android privada TRILYNK, con Kotlin y Jetpack Compose, siguiendo los renders como referencia visual y la especificacion escrita como fuente funcional.

El servidor `edge/` ya construido se conserva como TRILYNK Core local y consola auxiliar. No se elimina ni se reemplaza.

## Navegacion canonica

1. Configuracion
2. Plan
3. Mapa
4. Mensajes
5. Video
6. Enlaces
7. Drones
8. Modulos
9. SOS

## Flujo inicial canonico

`Crear mision -> completar datos -> asignar equipos -> configurar mapa y zona -> configurar redes -> revisar seguridad -> validar -> activar -> abrir Plan`

## Restricciones de seguridad y alcance

- LoRa/Meshtastic solo transporta SOS, posicion reducida y mensajes breves.
- LoRa nunca transporta audio, video, archivos grandes ni control de drones.
- Drones, WebRTC, CoT y hardware real se mantienen como adaptadores simulados hasta recibir documentacion y autorizacion.
- Toda accion critica debe tener confirmacion, estado observable y auditoria.
- Datos demo deben rotularse como `DEMO`, `SIMULADO` o `NO CONFIGURADO`.

## Fases ajustadas

### Fase 0: Base verificable Android

- Mantener estructura Gradle actual.
- Registrar documentos fuente.
- Confirmar estado de build y dependencias.
- Actualizar tema y tokens visuales.

### Fase 1: Shell visual y navegacion

- Implementar shell tablet landscape-first.
- Rutas canonicas y menu lateral.
- Pantallas demo con estado verificable.
- Componentes base: topbar, rail, panel, badge, red, dialogo critico.

### Fase 2: Dominio de mision

- Estado `DRAFT -> VALIDATING -> READY -> ACTIVE`.
- Configuracion de seis etapas.
- Guardado local y validacion.

### Fase 3: Mapa y zona

- GPS/GNSS, entrada manual, mapa, geometria, importacion y mapas offline.

### Fase 4: Plan y mapa operativo

- Marcadores, rutas, areas, capas, mediciones y demo con antiguedad visible.

### Fase 5: Comunicaciones y enlaces

- Mensajes offline-first, PTT simulado, politicas de transporte y fallback LoRa limitado.

### Fase 6: Video IP

- Fuente simulada o laboratorio WebRTC, permisos y estados.

### Fase 7: Interoperabilidad

- Adaptadores CoT, Meshtastic y drones simulados.

### Fase 8: SOS y seguridad Android

- SOS de laboratorio, PIN, auditoria, Keystore, cifrado y distribucion privada.
