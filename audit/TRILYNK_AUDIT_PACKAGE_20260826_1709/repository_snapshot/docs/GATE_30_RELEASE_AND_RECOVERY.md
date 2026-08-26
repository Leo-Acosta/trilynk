# GATE 30 - Liberacion, resiliencia y recuperacion

## Alcance implementado

- Preflight persistente para `development`, `pilot` y `production`.
- Requisitos progresivos por canal y bloqueo por evidencia ausente.
- Candidato de liberacion reservado al rol administrador.
- Snapshot de recuperacion con SHA-256 y verificacion posterior.
- Auditoria encadenada de preflight, candidato, snapshot y verificacion.
- Snapshot sin credenciales de operador, claves privadas ni certificados.

## Politica de canales

| Canal | Condiciones obligatorias |
|---|---|
| Desarrollo | API local, PMTiles, auditoria y cola durable |
| Piloto | Desarrollo + exportacion verificada + campana de campo completa |
| Produccion | Piloto + central TAK listo + firma externa configurada |

Una cola con elementos pendientes es valida en modo offline-first. Conflictos,
fallos o entradas bloqueadas impiden la liberacion.

## Recuperacion

La UI permite crear y verificar un snapshot, pero deliberadamente no restaura
datos mientras Core esta activo. Procedimiento controlado:

1. Verificar el SHA-256 del snapshot desde `LIBERACION`.
2. Detener TRILYNK Core.
3. Copiar fuera del proyecto el directorio `edge/data` actual.
4. Registrar responsable, motivo, fecha y snapshot elegido.
5. Restaurar los datos operativos con una herramienta de migracion versionada.
6. Iniciar Core y ejecutar nuevamente preflight y tests de integridad.

Los snapshots se almacenan en `edge/data/recovery` y no sustituyen el respaldo
separado de certificados o secretos. Nunca deben publicarse en Git.

## Limites honestos

La capacidad de software queda cerrada, pero una liberacion piloto o productiva
seguira bloqueada hasta cargar evidencia real de GATE 29. La firma de produccion
debe permanecer externa al repositorio y no se genera automaticamente.
