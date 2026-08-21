# ADR 0021 - Fuentes verificables de Video y Air

## Decision

Video y Air usan contratos de procedencia explicitos. Una fuente se presenta
como operativa solamente cuando existe evidencia vigente, identidad estable y
un adaptador autorizado. `DEMO` y `SIMULATION` son bancos de prueba aislados:
no publican posicion en el mapa operativo ni exponen metricas inventadas.

Video admite `REAL`, `SIMULATED`, `DEMO`, `PLAN`, `STALE`, `LOST` y `OFFLINE`.
Las metricas de enlace se muestran solo para una fuente `REAL` vigente. LoRa
queda prohibido para audio/video y sirve exclusivamente para control critico,
texto breve, posicion, SOS y ACK.

Air admite adaptadores neutrales GPS, CoT y MAVLink. Una posicion Air entra al
mapa solo con estado `LIVE`, coordenadas validas y procedencia GPS/CoT/MAVLink.
El simulador conserva su utilidad de pruebas, pero siempre produce `DEMO`.

## Seguridad

- Los comandos fisicos permanecen bloqueados.
- Perder o recuperar el enlace demo requiere accion explicita y queda auditado.
- Timestamps futuros son rechazados.
- Evidencia envejecida transita a `STALE` y luego `LOST`.
- Grabacion y cifrado no se declaran activos sin fuente real.

## Consecuencias

La UI puede verse menos espectacular sin hardware, pero no confunde una
escena sintetica con una capacidad operacional. La integracion fisica futura
debe implementar el contrato, permisos, readiness y auditoria existentes.
