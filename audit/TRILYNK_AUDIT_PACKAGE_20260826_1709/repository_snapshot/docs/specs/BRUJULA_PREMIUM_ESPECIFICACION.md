# PROMPT COMPLEMENTARIO PARA CODEX — TRILYNK COMPASS PREMIUM

Trabaja sobre el repositorio actual de **TRILYNK — Tres redes. Una sola operación.** y utiliza como referencias obligatorias:

- `01_RENDERS_UI/01_mapa_operativo.png`
- `01_RENDERS_UI/03_configuracion_mapa_geolocalizacion.png`
- `01_RENDERS_UI/04_planificacion.png`
- `03_ESPECIFICACIONES/ESPECIFICACION_FUNCIONAL.md`
- `03_ESPECIFICACIONES/SISTEMA_DE_DISENO.md`
- `03_ESPECIFICACIONES/BRUJULA_PREMIUM_ESPECIFICACION.md`

## Rol

Actúa como ingeniero Android senior, arquitecto de sistemas geoespaciales, diseñador de interfaces para exteriores y especialista en seguridad y rescate civil.

## Objetivo

Implementa **TRILYNK Compass Premium** como una función real y profesional. La brújula que aparece en los renders no es decorativa: debe reaccionar en tiempo real cuando el operador rota o mueve físicamente la tableta.

Al tocar una vez el widget de brújula del Mapa, abre una vista dividida:

- 50 % izquierdo: mapa operativo;
- 50 % derecho: brújula premium;
- conservar centro, zoom, capas, misión y seguimiento del mapa;
- Atrás o `CERRAR` vuelve al mapa sin perder estado.

## Invariantes

- Android nativo, Kotlin y Jetpack Compose.
- Mantener la identidad TRILYNK: grafito, cian, verde, naranja y rojo solo para estados críticos.
- No rasterizar la brújula; dibujarla con Compose/Canvas y componentes accesibles.
- No exigir Google Play Services ni Google Play Store.
- No simular sensores como si fueran reales. Todo fake debe mostrar `DEMO`.
- No usar `TYPE_ORIENTATION`; es legado.
- LoRa no participa en el cálculo ni transporte de audio/video/control.
- No implementar funciones ofensivas, retículas o selección de blancos.

## Implementación técnica requerida

1. Crea un módulo o feature aislado `feature/compass` y una abstracción `CompassSensorDataSource`.
2. Usa `Sensor.TYPE_ROTATION_VECTOR` como fuente principal.
3. Implementa fallback con acelerómetro + campo geomagnético.
4. Si no existe magnetómetro confiable, permite `RUMBO GPS` solamente cuando la ubicación informe bearing válido y el usuario se desplace por encima del umbral configurado; rotúlalo como GPS, no como brújula magnética.
5. Corrige `Surface.ROTATION_0/90/180/270` con `SensorManager.remapCoordinateSystem`, prestando atención a tablet landscape.
6. Calcula azimuth, pitch y roll, normaliza `[0,360)` y filtra el heading con media circular/seno-coseno para evitar saltos entre `359°` y `0°`.
7. Para norte verdadero, aplica declinación a través de un `DeclinationProvider` basado inicialmente en `GeomagneticField`, usando ubicación, altitud y fecha. Si los datos no son suficientes, conserva norte magnético e informa el motivo.
8. Registra sensores solo cuando la UI esté visible; libera listeners al pausar/salir y limita recomposición para equilibrar fluidez y batería.
9. Procesa los datos localmente; no transmitas heading o ubicación sin política de misión autorizada.

## Experiencia premium

La mitad de brújula debe verse como un instrumento profesional de navegación, no como un velocímetro genérico:

- rosa de 360° con graduaciones mayores y menores;
- cardinales `N E S O` e intercardinales;
- rumbo grande, por ejemplo `027° NE`;
- norte magnético/verdadero claramente indicado;
- precisión y calidad de sensor;
- declinación aplicada;
- pitch, roll y nivel de la tableta;
- coordenadas, altitud y hora de lectura;
- flecha separada hacia el objetivo activo, con bearing y distancia;
- estados de calibración, interferencia, dato antiguo y ausencia de sensor;
- modo nocturno de bajo brillo;
- animaciones estables y discretas;
- TalkBack, contraste AA, áreas táctiles ≥48dp y texto escalable.

Incluye controles:

- `NORTE ARRIBA` / `RUMBO ARRIBA` / `LIBRE`;
- `MAGNÉTICO` / `VERDADERO`;
- `RECENTRAR`;
- `CALIBRAR`;
- `SELECCIONAR OBJETIVO`;
- `PANTALLA COMPLETA`;
- `CERRAR`.

## Seguridad de uso

- Nunca muestres precisión inventada.
- Si existe interferencia magnética o baja precisión, presenta una advertencia visible y una guía de calibración en forma de ocho.
- Distingue heading del dispositivo de curso GPS.
- Muestra origen y antigüedad de la posición y del objetivo.
- La brújula es una ayuda complementaria: no debe ocultar el mapa, las advertencias ni los procedimientos de rescate.
- Durante SOS, puede apuntar al evento o equipo autorizado, pero conserva origen, precisión y antigüedad visibles.

## Capacidad premium privada

Implementa `FeatureEntitlement.PREMIUM_COMPASS` detrás de una interfaz de entitlement:

- proveedor fake rotulado para desarrollo;
- preparado para licencia/política privada firmada y verificable offline;
- sin Google Play Billing;
- sin tienda pública;
- no bloquear funciones críticas de SOS por ausencia de entitlement.

## Estados obligatorios

Implementa y muestra:

- `LOADING`;
- `ACTIVE_OPTIMAL`;
- `ACTIVE_LOW_ACCURACY`;
- `CALIBRATION_REQUIRED`;
- `MAGNETIC_INTERFERENCE`;
- `GPS_COURSE_FALLBACK`;
- `NO_SENSOR`;
- `STALE_DATA`;
- `ENTITLEMENT_REQUIRED`;
- `DEMO`.

## Validación

Antes de declarar terminada la función:

- ejecuta tests de normalización, cruce 359/0, filtro circular, declinación, bearing, fallback y entitlement;
- prueba rotaciones de pantalla 0/90/180/270;
- prueba split 50/50, conservación del estado del mapa y lifecycle de listeners;
- prueba estados de interferencia, calibración y ausencia de sensor;
- renderiza/inspecciona la interfaz para descartar clipping, mala escala o inconsistencias con los renders;
- ejecuta build, lint y pruebas relevantes;
- si no hay dispositivo físico con sensores, implementa datos fake rotulados, deja tests sobre la abstracción e informa claramente qué validación física queda pendiente.

## Entrega esperada

Devuelve:

1. resumen de arquitectura adoptada;
2. archivos creados/modificados;
3. comportamiento implementado por control;
4. resultados reales de build, lint y tests;
5. capturas o previews del modo compacto y split 50/50;
6. limitaciones por hardware y validaciones físicas pendientes;
7. siguiente paso recomendado.

No declares completada la brújula si solo existe el diseño visual. La función se considera terminada únicamente cuando el heading proviene de la abstracción de sensores, la UI reacciona, los estados de degradación funcionan y las pruebas pasan.
