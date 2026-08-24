# ADR 0029 - GATE 16 estabilizacion y liberacion privada

Estado: ACEPTADO CON BLOQUEO DE CAMPO

## Decision

TRILYNK separa tres alcances de liberacion: desarrollo local, privada de campo y
produccion. Un `GO` local no autoriza una salida de campo. La liberacion privada
requiere la matriz fisica aplicable de GATE 15 y un paquete operativo verificado.

Cada preflight:

- caduca a los 15 minutos;
- queda sellado por SHA-256;
- se vincula al build, mapa, exportacion, campana de campo y modo central;
- no puede reutilizarse en otro canal;
- se revalida atomically antes de crear un candidato;
- produce como maximo un candidato idempotente por preflight.

La produccion continua bloqueada sin central TAK autorizado y firma externa. La
ausencia de esas condiciones se presenta como `NO-GO`, nunca como una falla
oculta ni como evidencia simulada.

## Consecuencias

- Un cambio de build o contexto invalida el preflight y obliga a repetirlo.
- Los preflights heredados sin sello version 2 no habilitan candidatos.
- GATE 17 permanece en `NO-GO` hasta cerrar las evidencias fisicas pendientes.
