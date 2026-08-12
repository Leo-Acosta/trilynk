# ADR 0003: Motor cartografico

Estado: aceptado.

Usamos MapLibre Android como motor cartografico abierto y auditable, publicado en Maven Central. La app conserva una superficie cartografica Compose local como fallback operativo y como modo de prueba sin dependencias nativas.

La primera integracion usa un estilo local empaquetado como asset y no incluye API keys ni servicios externos. La cache offline real se implementara mediante regiones offline o paquetes importados manualmente.

Riesgo: MapLibre es una dependencia nativa. Debe verificarse en dispositivo/emulador cuando el entorno Android este disponible.
