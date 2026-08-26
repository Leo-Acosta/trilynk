# ADR 0028 - Evidencia fisica no inferida

## Decision

TRILYNK separa checks `AUTOMATED`, `PHYSICAL` y `EXTERNAL`. Un `PASS` fisico exige evidencia estructurada, reciente y compatible con la capacidad probada. Una observacion demo, una nota libre o un resultado de software no se promueven a validacion de hardware.

La evidencia de ensayo no conserva coordenadas exactas. GPS se acredita mediante fuente, precision, instante y contexto del dispositivo. El cierre de campana sigue bloqueado mientras falte una puerta.

## Consecuencias

- La consola puede preparar y guiar GATE 15 sin fingir que Codex manipulo hardware.
- El operador debe ejecutar rotacion, suspension, audio y cortes controlados.
- Una central TAK ausente se registra como `BLOCKED`, no como fallo del producto ni como aprobado.
- GATE 16 no puede declarar release privado de campo hasta cerrar la matriz aplicable.

