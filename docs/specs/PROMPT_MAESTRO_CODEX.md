# PROMPT MAESTRO PARA CODEX — TRILYNK

Quiero que construyas desde cero una aplicación Android privada llamada **TRILYNK — Tres redes. Una sola operación.**

Dispones de los renders ubicados en `01_RENDERS_UI/` y de la especificación `03_ESPECIFICACIONES/ESPECIFICACION_FUNCIONAL.md`. Debes leer ambos antes de programar. La especificación escrita prevalece frente a pequeñas inconsistencias tipográficas de los renders.

## Resultado buscado

Crear un producto propio de coordinación y conciencia situacional, compatible mediante adaptadores con CoT/TAK, pero sin depender internamente de ATAK ni copiar su código o identidad. Será una aplicación Android distribuida privadamente, offline-first y preparada para tres capas de conectividad:

1. HaLow/Wi‑Fi/LAN IP: mapas, voz, video, archivos y datos en tiempo real.
2. LoRa/Meshtastic: respaldo exclusivamente para SOS, posición y mensajes pequeños.
3. 4G/5G/satélite/Internet: backhaul opcional hacia TRILYNK Core/VPS y servicios CoT.

Nunca atribuyas audio, video o control de drones a LoRa.

## Instrucciones de trabajo

1. Inspecciona el repositorio y documenta el estado inicial.
2. Si está vacío, crea un proyecto Android nativo con Kotlin, Jetpack Compose y Gradle Kotlin DSL.
3. Propón un plan por fases y ejecuta solo una fase verificable a la vez.
4. No inventes credenciales, endpoints, SDKs ni hardware conectado. Implementa adaptadores simulados cuando no exista integración real.
5. Mantén el proyecto compilable al terminar cada fase.
6. Ejecuta pruebas, lint y build; corrige errores antes de continuar.
7. No reescribas cambios ajenos ni uses comandos destructivos.
8. Registra decisiones importantes en `docs/ADR/`.
9. Marca con claridad `DEMO`, `SIMULADO` o `NO CONFIGURADO` cualquier dato que no sea real.
10. No implementes funciones ofensivas, armas, selección de blancos ni vigilancia encubierta.

## Stack base

- Kotlin y Jetpack Compose.
- Clean Architecture modular + MVI/MVVM.
- Hilt o Koin para inyección; elige uno y justifica en ADR.
- Room, DataStore, Coroutines y Flow.
- Navigation Compose.
- MapLibre Native; cartografía offline sin obligación de Google Play Services.
- WorkManager para sincronización.
- WebRTC para voz/video IP en una fase posterior.
- Android Keystore y cifrado de datos sensibles.

## Navegación exacta

`CONFIGURACIÓN → PLAN → MAPA → MENSAJES → VIDEO → ENLACES → DRONES → MÓDULOS → SOS`

PLAN es la prioridad inmediata después de configurar y activar la misión. VIDEO va debajo de MENSAJES. SOS permanece separado en rojo.

## Flujo de configuración

La primera función debe ser crear/configurar la misión en seis etapas:

`DATOS → EQUIPOS → MAPA Y ZONA → REDES → SEGURIDAD → REVISIÓN`

La etapa **Mapa y zona** debe permitir:

- obtener GPS/GNSS del dispositivo;
- introducir coordenadas manuales;
- seleccionar un punto sobre el mapa;
- dibujar/edit ar un polígono y radio operativo;
- importar GeoJSON, KML y GPX;
- usar mapas MBTiles/GeoPackage offline;
- mostrar precisión y antigüedad de la posición;
- guardar y validar la geometría;
- funcionar aun si se niega el permiso, mediante entrada manual.

## Fases obligatorias

### Fase 0 — Base verificable

- Proyecto, módulos Gradle, convenciones, CI local, tema TRILYNK y documentación.
- Compilación y prueba smoke.

### Fase 1 — Shell visual y navegación

- Tablet landscape-first, adaptable a teléfono.
- Componentes reutilizables: barra superior, menú, paneles, badges, indicadores de red, diálogos críticos.
- Implementar las nueve rutas y datos demo.
- Pruebas de navegación.

### Fase 2 — Dominio de misión y Configuración

- Modelos, Room, repositorios, validación y máquina de estados.
- Las seis etapas completas.
- Guardar borrador, validar, activar y abrir Plan.

### Fase 3 — Mapa y zona

- MapLibre, permisos, GPS, ubicación manual, dibujo de geometrías, importación y mapas offline.
- Pruebas unitarias y UI del flujo geográfico.

### Fase 4 — Plan y mapa operativo

- Marcadores, rutas, áreas, capas, mediciones y datos demo con antigüedad visible.

### Fase 5 — Comunicaciones y enlaces simulados

- Mensajería offline-first, cola y adaptadores de transporte simulados.
- Política que impida audio/video/control sobre LoRa.

### Fase 6 — Video IP

- WebRTC de laboratorio o fuente simulada, permisos y estados.

### Fase 7 — Adaptadores de interoperabilidad

- Interfaces y pruebas para CoT, Meshtastic y drones; sin conectar hardware real hasta recibir documentación y autorización.

### Fase 8 — SOS de laboratorio y endurecimiento

- Flujo SOS simulado, acuses, PIN, auditoría, revisión de seguridad, distribución privada del APK.

## Primer encargo

Empieza ahora con **Fase 0 y Fase 1**. Antes de editar:

1. Resume lo que entendiste.
2. Presenta el árbol de módulos propuesto.
3. Identifica decisiones abiertas y adopta valores razonables que no bloqueen el prototipo.
4. Crea un plan verificable.

Después implementa el shell visual usando los renders como referencia, sin intentar integrar radios, servidor, CoT, WebRTC o drones todavía. Usa repositorios fake y datos demo tipados. Entrega:

- archivos creados/modificados;
- comandos para compilar y probar;
- resultados reales de build/tests;
- capturas o pruebas UI si el entorno lo permite;
- limitaciones y siguiente fase recomendada.

No declares completada una función si solo existe como imagen o botón sin estado y comportamiento verificable.
