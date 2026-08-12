# Fase 1: MVP local

Estado: implementado en codigo, pendiente de compilacion por toolchain local faltante.

## Alcance realizado

- Pantalla principal con identidad TRILYNK.
- Superficie cartografica local Compose, sin Google Maps.
- Permiso de ubicacion con fallback a posicion simulada.
- Creacion de marcador por pulsacion larga.
- Edicion de nombre, tipo y descripcion.
- Eliminacion local.
- Persistencia local de marcadores con escritura atomica simple.
- Modelo interno independiente de CoT.
- Serializacion marcador -> CoT XML.
- Parseo CoT XML -> modelo interno.
- Proteccion XXE y limite de tamano de CoT entrante.
- Outbox local con TTL a nivel de `MessageEnvelope`.
- Transportes simulados HaLow/IP, LoRa y Backhaul.
- Politica que impide audio/video por LoRa.
- Pruebas unitarias de CoT, politica de transporte, TTL y workflow de marcador.

## Limitaciones

- El mapa es una superficie tactica local inicial, no MapLibre todavia.
- La persistencia usa archivos internos TSV para el MVP; Room queda para la siguiente fase tecnica.
- No hay sincronizacion entre dispositivos.
- No hay transporte real.
- No hay APK generado en este entorno por falta de JDK/Gradle/Android SDK.

## Criterio para cerrar Fase 1 completamente

Instalar toolchain Android y ejecutar:

```powershell
cd trilynk\android
gradle test lint :app:assembleDebug
```

Al pasar esos comandos, la Fase 1 queda cerrada como MVP local verificable.
