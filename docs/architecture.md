# Arquitectura

TRILYNK se organiza como monorepo:

- `android/`: TRILYNK Mobile.
- `edge/`: futuro TRILYNK Core y servicios de campo.
- `protocol/`: modelos, esquemas y vectores de prueba CoT.
- `infrastructure/`: configuracion futura de servidores y redes.
- `docs/`: decisiones, amenazas y operacion.
- `scripts/`: verificaciones reproducibles.

## Android

La app separa:

- Dominio: modelos internos (`core-model`).
- CoT: adaptadores XML (`core-cot`).
- Red: contratos y politicas de transporte (`core-network`).
- Persistencia: repositorios locales (`core-database`).
- UI: tema e identidad (`core-ui`).
- Funciones: marcadores y conectividad simulada.

El estado fluye desde repositorios y servicios hacia `MainViewModel` y Compose. La UI no conoce XML CoT ni detalles concretos de transporte.

## Bucle operativo

1. Capturar evento.
2. Validar.
3. Clasificar prioridad.
4. Persistir localmente.
5. Evaluar transportes.
6. Seleccionar ruta.
7. Codificar para el transporte.
8. Transmitir o encolar.
9. Registrar recibo local.
10. Mostrar estado al operador.

## TRILYNK Core

`edge/` contiene un servicio local inicial sin dependencias externas. Persiste eventos CoT en JSONL, crea una cola edge local y deduplica eventos repetidos. Es una base de desarrollo para sincronizacion futura, no un servidor TAK ni un servicio de produccion.

## Transporte IP local

El transporte IP inicial usa HTTP solo en loopback de desarrollo. `EdgeTransportClient` envia CoT a TRILYNK Core y recibe recibos de entrega. Android tiene contratos para una futura implementacion HTTPS/mTLS, pero no conecta redes reales en esta fase.

## Mapas

El incremento inicial renderiza una superficie cartografica Compose local, preparada para reemplazo por MapLibre en el siguiente incremento. No usa Google Maps ni servicios propietarios.
