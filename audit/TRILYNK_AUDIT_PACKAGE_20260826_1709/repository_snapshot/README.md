# TRILYNK

Tres redes. Una sola operacion.

TRILYNK es una plataforma privada de conciencia situacional para Android y web local, pensada para operar con red local IP, canal LoRa de respaldo y backhaul opcional. El cliente es una implementacion clean-room compatible con un subconjunto documentado de Cursor on Target (CoT), sin depender de ATAK, de su APK, plugins, iconos, recursos ni codigo fuente.

## Direccion vigente

Desde el 2026-08-15, la fuente rectora es
`docs/specs/TRILYNK_PROMPT_MAESTRO_INTEGRADO.docx`. Su custodia, hash,
precedencia, nueva secuencia GATE 0-17 y estado de adopcion estan en
`docs/MASTER_PROMPT_INTEGRATED.md`.

El dossier de arquitectura previa a TRILYNK CONTINUUM esta en
`docs/continuum/00_INDEX.md`. La numeracion GATE 25-31 permanece como historia
de construccion, pero no dirige el trabajo futuro.

Baseline reproducido al adoptar el documento:

- Web/Core Edge: 147 pruebas aprobadas y escaneo de seguridad aprobado.
- Android: compilacion Kotlin, pruebas, lint y `assembleDebug` aprobados con el
  toolchain portable del proyecto.
- Cartografia: paquetes offline de Buenos Aires de 10 km y 50 km verificados.
- Pendiente real: evidencia fisica de responsive, GPS, brujula, lifecycle y
  comunicaciones E2E.

Las especificaciones y renders historicos siguen preservados en `docs/specs/`
y `docs/renders/` como antecedentes controlados.

## Que no es

- No es ATAK ni un fork de ATAK.
- No incluye servidores reales, drones reales, audio, video ni control remoto en este incremento.
- No usa Google Play Services, Google Maps, publicidad, analitica externa ni servicios cloud obligatorios.
- No contiene claves reales ni secretos de produccion.

## Arquitectura de tres redes

- HaLow/IP: red privada principal para CoT, mensajes, archivos, mapas y medios futuros.
- Meshtastic/LoRa: respaldo de bajo ancho de banda para SOS, posiciones reducidas y alertas breves.
- Backhaul/Internet: enlace opcional hacia servicios privados, TAK central o actualizaciones.

TRILYNK debe seguir funcionando localmente cuando el backhaul desaparece.

## Estado funcional

Este primer incremento crea:

- Monorepo base.
- Proyecto Android modular en Kotlin.
- Interfaz Compose con identidad TRILYNK.
- Vista cartografica inicial propia, sin Google Maps.
- Preparacion de MapLibre Android con estilo local offline.
- Creacion, edicion y eliminacion de marcadores mediante pulsacion larga.
- Persistencia local en almacenamiento interno de la app con escritura atomica simple.
- Modelo interno independiente de CoT.
- Serializacion minima de marcador a CoT XML.
- Parseo minimo de CoT XML al modelo interno.
- Bandeja de salida local.
- Transportes simulados para HaLow/IP, LoRa y Backhaul.
- Motor de politica de transporte con pruebas unitarias.
- TRILYNK Core local inicial con ingesta CoT, deduplicacion y outbox edge.
- Transporte IP local simulado con recibos, reintentos y cliente de prueba.
- Canal LoRa/Meshtastic simulado para SOS, posicion reducida, alertas y ACK.
- Preparacion de seguridad y distribucion privada con hash de artefactos.
- Señalizacion multimedia inicial para PTT simulado, sin audio/video real.
- TRILYNK Air simulado con geocerca, telemetria ficticia y rechazo de comandos prohibidos.
- TRILYNK Command local para monitoreo de nodo, transportes, eventos, outbox y Air.
- Firewall local de aplicacion, headers de seguridad y auditoria de requests.
- Autenticacion local de operador, roles, sesion con expiracion y CSRF para acciones operativas.
- Panel de operadores, permisos finos, bloqueo por intentos fallidos, modo mision cerrada y reporte JSON local.
- Shell Android demo alineado al prompt maestro: navegacion canonica, configuracion de mision, plan, mapa, mensajes, video, enlaces, drones, modulos y SOS con estados visibles.

Detalle de Fase 1: `docs/phase-1-mvp-local.md`.
Detalle de Fase 2: `docs/phase-2-map-offline.md`.
Detalle de Fase 3: `docs/phase-3-core-edge.md`.
Detalle de Fase 4: `docs/phase-4-ip-transport.md`.
Detalle de Fase 5: `docs/phase-5-lora-meshtastic.md`.
Detalle de Fase 6: `docs/phase-6-security-distribution.md`.
Detalle de Fase 7: `docs/phase-7-multimedia-signaling.md`.
Detalle de Fase 8: `docs/phase-8-air-simulation.md`.
Detalle de Fase 9: `docs/phase-9-command-console.md`.
Detalle de Fase 10: `docs/phase-10-cyber-hardening.md`.
Detalle de Fase 11: `docs/phase-11-android-mission-domain.md`.
Detalle de Fase 12: `docs/phase-12-android-mission-persistence.md`.
Detalle de Fase 13: `docs/phase-13-compass-premium.md`.

## Acceso local a TRILYNK Command

Con el servidor local activo, abrir `http://<REDACTED_PRIVATE_IP>.1:8787/command`.

Credenciales locales de desarrollo:

- `operator` / `<REDACTED_TEST_CREDENTIAL>`
- `supervisor` / `<REDACTED_TEST_CREDENTIAL>`
- `admin` / `<REDACTED_TEST_CREDENTIAL>`

Antes de un uso serio, cambiar estas claves con las variables `TRILYNK_OPERATOR_PASSPHRASE`, `TRILYNK_SUPERVISOR_PASSPHRASE` y `TRILYNK_ADMIN_PASSPHRASE`.

El rol `admin` puede cambiar claves desde el panel local. El rol `supervisor` puede exportar reporte y ejecutar comandos Air simulados con confirmacion y motivo. El modo mision cerrada bloquea acciones no criticas y deja disponibles SOS LoRa de emergencia y registros GPS.

## Compilar

Requisitos previstos:

- JDK 17.
- Android SDK con compileSdk 36.
- Gradle 8.13 o wrapper equivalente.

Comandos previstos desde `trilynk/android`:

```powershell
.\gradlew.bat :app:assembleDebug
.\gradlew.bat test
.\gradlew.bat lint
```

En este entorno no se encontro `java`, `gradle`, `ANDROID_HOME` ni `ANDROID_SDK_ROOT` en el PATH al iniciar el incremento. Ver `docs/build-status.md`.

## Decisiones de versiones

- Android Gradle Plugin 8.13.2: estable, compatible con JDK 17 y API 36.1 segun notas oficiales de Android Developers.
- Gradle 8.13: requerido por AGP 8.13.
- Compose BOM 2026.06.00: BOM estable recomendado por Android Developers.
- MapLibre se reserva para el siguiente incremento con descarga de dependencias validada. El MVP usa una superficie cartografica Compose propia para evitar bloquear la vertical por SDK nativo externo.

## Licencia

Licencia inicial MIT para el codigo propio. Las dependencias futuras deben priorizar MIT, Apache-2.0 o BSD y documentarse antes de incorporarse.

## Roadmap

Ver `docs/product-roadmap.md`.
