# Fase 12: Persistencia local de mision Android

Estado: implementado en codigo fuente; compilacion Android pendiente por toolchain.

## Objetivo

Agregar una capa local para guardar y recuperar borradores/misiones activas sin introducir dependencias nuevas ni bloquear el avance por Room.

## Alcance realizado

- Interfaz `MissionRepository`.
- Implementacion `InMemoryMissionRepository` para pruebas y shell demo.
- Implementacion `FileMissionRepository` para almacenamiento interno Android.
- Serializacion TSV versionada `TRILYNK_MISSION_V1`.
- Escritura atomica para evitar archivos parcialmente escritos.
- Persistencia de:
  - identidad;
  - ventana horaria;
  - miembros;
  - equipos;
  - zona geografica;
  - politica de red;
  - seguridad;
  - estado y version.
- Pruebas unitarias preparadas para round-trip de mision e in-memory repository.
- Shell Android conectado a `MissionRepository` para guardar borrador y mision activa demo.

## Decisiones

- Se eligio archivo TSV interno para este avance porque el proyecto ya usa ese patron en marcadores/outbox.
- Room queda reservado para una fase posterior cuando el toolchain Android este operativo.
- La serializacion esta versionada para permitir migracion futura.

## Limitaciones

- `FileMissionRepository` requiere `Context`, por eso su prueba real queda pendiente hasta poder ejecutar Android/JVM con toolchain.
- La UI aun no edita todos los campos de `Mission`; usa una mision demo tipada.
- No hay cifrado en reposo todavia para la mision; se abordara en seguridad Android con Keystore/SQLCipher o equivalente.

## Proximo avance recomendado

Conectar el formulario de configuracion Android a campos editables reales de `Mission` y guardar cada etapa. Despues migrar a Room/DataStore cuando Gradle/JDK/SDK esten disponibles.
