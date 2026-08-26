# Fase 13: TRILYNK Compass Premium

Estado: implementado en codigo fuente; compilacion Android pendiente por toolchain.

## Fuente

Especificacion preservada en `docs/specs/BRUJULA_PREMIUM_ESPECIFICACION.md`.

## Arquitectura

- Modulo aislado `android/feature-compass`.
- Abstraccion `CompassSensorDataSource`.
- `AndroidCompassSensorDataSource`:
  - fuente principal `Sensor.TYPE_ROTATION_VECTOR`;
  - fallback acelerometro + campo geomagnetico;
  - remapeo por `Surface.ROTATION_0/90/180/270`;
  - registro/liberacion por lifecycle de composable mediante `DisposableEffect`.
- `DeclinationProvider` con implementacion inicial `AndroidDeclinationProvider` basada en `GeomagneticField`.
- `EntitlementProvider` con `FakeEntitlementProvider` rotulado `DEMO`.
- Dominio puro:
  - normalizacion `[0,360)`;
  - filtro circular seno/coseno;
  - cardinales `N E S O`;
  - bearing y distancia a objetivo;
  - estado de entitlement y dato antiguo.

## UI implementada

- `CompassPremiumPane` con:
  - rosa de 360 grados en Canvas;
  - ticks mayores y menores;
  - cardinales e intercardinales;
  - rumbo grande;
  - norte magnetico/verdadero;
  - fuente, estado, declinacion, pitch, roll;
  - bearing/distancia a objetivo;
  - advertencia de baja precision/calibracion/interferencia;
  - modo noche;
  - controles: norte arriba, rumbo arriba, libre, magnetico, verdadero, recentrar, calibrar, seleccionar objetivo, pantalla completa y cerrar.
- `CompassSplitView` 50/50.
- Widget de brujula en mapa operativo: un toque abre split 50/50 y `CERRAR` vuelve al mapa.

## Estados cubiertos

- `LOADING`
- `ACTIVE_OPTIMAL`
- `ACTIVE_LOW_ACCURACY`
- `CALIBRATION_REQUIRED`
- `MAGNETIC_INTERFERENCE`
- `GPS_COURSE_FALLBACK`
- `NO_SENSOR`
- `STALE_DATA`
- `ENTITLEMENT_REQUIRED`
- `DEMO`

## Seguridad

- No usa `TYPE_ORIENTATION`.
- No transmite heading ni ubicacion.
- LoRa no participa en brujula, audio, video ni control.
- Datasource demo se rotula como `DEMO`.
- Ausencia de sensor se representa como `NO_SENSOR`.

## Pruebas preparadas

- Normalizacion de heading.
- Cruce 359/0 con filtro circular.
- Declinacion y wrap.
- Bearing/distancia.
- Entitlement requerido.
- Dato antiguo.

## Validacion pendiente

No se pudo ejecutar build/lint/tests Android por ausencia de `gradle-wrapper.jar`, Gradle global, JDK/Android SDK.

Tambien queda pendiente validacion fisica en dispositivo con sensores reales:

- precision del rotation vector;
- fallback acelerometro + magnetometro;
- interferencia magnetica;
- calibracion en forma de ocho;
- rotaciones fisicas de pantalla;
- consumo de bateria con listeners activos.
