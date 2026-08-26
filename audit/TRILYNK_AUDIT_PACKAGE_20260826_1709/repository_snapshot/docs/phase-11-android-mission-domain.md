# Fase 11: Dominio Android de mision

Estado: implementado en codigo fuente; compilacion Android pendiente por toolchain.

## Objetivo

Alinear el shell Android con el prompt maestro para que la configuracion de mision deje de ser un boton decorativo y tenga reglas de dominio iniciales.

## Alcance realizado

- Modelo `Mission`.
- Estados:
  - `DRAFT`
  - `VALIDATING`
  - `READY`
  - `ACTIVE`
  - `PAUSED`
  - `COMPLETED`
  - `ARCHIVED`
- Etapas de configuracion:
  - `DATA`
  - `TEAMS`
  - `MAP_AND_ZONE`
  - `NETWORKS`
  - `SECURITY`
  - `REVIEW`
- Modelos iniciales:
  - `MissionMember`
  - `MissionTeam`
  - `GeoArea`
  - `NetworkPolicy`
  - `MissionSecurity`
- Validador `MissionValidator`.
- Maquina de estados `MissionStateMachine`.
- Regla explicita: LoRa no puede transportar audio, video ni control de drones.
- Shell Android conectado a validacion y activacion de mision demo.
- Pruebas unitarias preparadas para:
  - mision incompleta queda en `DRAFT`;
  - mision completa pasa a `READY` y luego `ACTIVE`;
  - politica LoRa invalida se rechaza;
  - activacion exige estado `READY`.

## Limitaciones

- Persistencia Room/DataStore todavia no implementada para `Mission`.
- La UI usa una mision demo tipada para validar el flujo.
- Las pruebas Android no pudieron ejecutarse porque falta `gradle-wrapper.jar` y no hay Gradle global disponible.

## Proximo avance recomendado

Implementar repositorio local de mision y persistencia simple, primero con archivo/DataStore o Room segun disponibilidad del toolchain. Luego conectar campos reales del formulario a `Mission` en lugar de usar la mision demo.
