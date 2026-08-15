# Plan de prueba y evaluacion

## Automatizacion

- Unit/property: estados, angulos, coordenadas, bounds, idempotencia y schemas.
- Integracion: stores, HTTP, auth/CSRF, Range, outbox y receipts.
- E2E: mapa/GPS, rotacion, PWA, mensajes y recuperacion.
- Seguridad: entradas negativas, limites, scan, parsers y replay.
- Visual: 360x800, 800x360, 412x915, 915x412, 1280x800 y dispositivos reales.

## Campo

- walking/vehicle GPS, GNSS stale y fuera de mapa;
- cuatro cardinales, giro, calibracion e interferencia;
- dos dispositivos, corte/retorno de red y cola;
- bateria, temperatura, pantalla apagada y sesion larga;
- solo LoRa con rechazo explicito de medios/archivos/control.

Cada ensayo define aborto, fixture, dispositivo, entorno, duracion, evidencia,
resultado, riesgo y rollback. Simulacion no cierra validacion fisica.

