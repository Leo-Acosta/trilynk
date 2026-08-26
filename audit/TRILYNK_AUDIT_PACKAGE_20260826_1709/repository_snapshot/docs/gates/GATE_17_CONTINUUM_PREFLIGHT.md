# GATE 17 - Preflight CONTINUUM

Estado: `IMPLEMENTED_BLOCKED`

## Alcance implementado

- Evaluador puro y determinista de prerrequisitos `GATE 17.0`.
- Agregacion sin duplicar evidencia desde Campana de Campo y Ensayo Integral.
- Deteccion de evidencia pendiente, fallida, contradictoria, futura u obsoleta.
- Vigencia corta de la evaluacion, hash SHA-256 de evidencia y politica versionada.
- Endpoint autenticado `GET /v1/continuum/readiness`.
- Estado visible en la consola de Liberacion con bloqueos y acciones correctivas.
- Autorizacion explicita de `17.1` y `17.2` unicamente despues de `GO`.

## Politica

El score no puede anular un bloqueo. Una fuente desconocida no se interpreta como
exito. Un `PASS` fisico exige la evidencia ya validada por los stores de Campo y
Ensayo. El evaluador no escribe ni modifica esos expedientes.

Dimensiones:

1. baseline local verificable;
2. GPS fisico;
3. brujula y orientacion;
4. continuidad movil y lifecycle Android;
5. corte de red y recuperacion durable;
6. contexto HTTPS confiable.

## Estado actual

El codigo de GATE 17.0 esta implementado, pero la decision operacional continua
`BLOCKED` mientras las pruebas fisicas no esten completas. No se declara GPS,
brujula, Android ni recuperacion de red como validados por pruebas de software.

## Proximo corte

Cuando GATE 17.0 produzca `GO`, los unicos subgates inicialmente autorizados son:

- `17.1`: ObservationEnvelope y pipeline de observaciones.
- `17.2`: Readiness determinista sobre observaciones versionadas.

Forecast, relay advisor e inteligencia local permanecen fuera de alcance hasta
contar con datos reales y baseline reproducible.
