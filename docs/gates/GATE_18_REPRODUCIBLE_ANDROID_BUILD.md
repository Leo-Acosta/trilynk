# GATE 18 - Build Android reproducible

Fecha de cierre: 2026-08-26.

## Resultado

TRILYNK Android dejo el estado `pre-build`: el proyecto fue evaluado, compilado,
probado, analizado con lint y empaquetado mediante un toolchain portable alojado
exclusivamente dentro del repositorio.

No se instalo Java, Gradle, Android Studio ni Android SDK de forma global. No se
modifico el Registro de Windows, no se uso `setx`, no se abrio ningun puerto y no
se creo una excepcion de firewall.

## Toolchain verificado

| Componente | Version/ruta |
| --- | --- |
| JDK | `.toolchain/jdk17/jdk-17.0.20+8` |
| Gradle | `8.13`, wrapper del proyecto |
| Android Gradle Plugin | `8.13.2` |
| Kotlin | `2.2.20` |
| Android SDK | `.toolchain/android-sdk` |
| Platform Tools | `37.0.1` |
| Plataforma | `platforms;android-36` revision 2 |
| Build Tools | `36.0.0` |

Las carpetas `platform-tools`, `platforms/android-36` y
`build-tools/36.0.0` fueron verificadas fisicamente. `local.properties`
apunta al SDK portable y permanece ignorado por Git.

## Incidencia de Windows y correccion

La JVM fallaba antes de evaluar Gradle con:

```text
java.io.IOException: Unable to establish loopback connection
```

La causa raiz fue `java.nio.Pipe`: este host anunciaba soporte AF_UNIX, pero la
conexion al socket local fallaba en `UnixDomainSockets` con `Invalid argument`.
No era un fallo del proyecto, de Gradle ni del firewall.

El script `scripts/android-portable.ps1` configura para la sesion y para los
procesos hijos de Gradle:

```text
JAVA_TOOL_OPTIONS=-Djdk.net.unixdomain.tmpdir=Z:\trilynk-no-unix-socket
```

La ruta AF_UNIX deliberadamente no valida y la propia JVM utiliza su fallback
TCP loopback interno. El alcance es local al proceso, reversible al cerrar la
terminal y no expone un listener externo.

## Puertas ejecutadas

| Puerta | Resultado real |
| --- | --- |
| `gradlew projects` | Aprobada, 17 modulos detectados |
| `core-model:testDebugUnitTest` | Aprobada |
| `core-database:testDebugUnitTest` | Aprobada |
| `feature-compass:testDebugUnitTest` | Aprobada |
| `app:compileDebugKotlin` | Aprobada, 159 tareas |
| `testDebugUnitTest` | Aprobada, 287 tareas |
| `app:lintDebug` | Aprobada, 457 tareas |
| `app:assembleDebug` | Aprobada, 257 tareas |
| `edge/npm test` | Aprobada, 263/263 pruebas |
| `edge/npm run security:scan` | Aprobada |

## APK generado

```text
android/app/build/outputs/apk/debug/app-debug.apk
Variante: debug
Tamano: 90,150,605 bytes (85.97 MiB)
SHA-256: CDFF7DE56240E77DA98008E054D4F55DE48CFCC1351B617BB6FD7F27A33483D7
Firma: Android Debug, APK Signature Scheme v2
```

Este APK es de desarrollo. No es un artefacto productivo ni una liberacion
privada firmada con la clave de TRILYNK.

## Instalacion USB autorizada

Con un dispositivo propio, depuracion USB habilitada y ADB portable:

```powershell
.\scripts\android-portable.ps1
& "$env:ANDROID_SDK_ROOT\platform-tools\adb.exe" devices
& "$env:ANDROID_SDK_ROOT\platform-tools\adb.exe" install -r ".\android\app\build\outputs\apk\debug\app-debug.apk"
```

No se habilita ADB por red.

## Validaciones fisicas pendientes

- GPS, magnetometro y rotacion real en telefono y tableta.
- Cruce 359/0, declinacion y precision de Compass Premium con sensores fisicos.
- Lifecycle real tras suspension, bloqueo de pantalla y recuperacion del proceso.
- Camara, microfono, consumo energetico y permisos Android en hardware real.
- PMTiles nativo y operacion sin conectividad en el dispositivo objetivo.

La compilacion y las pruebas automatizadas estan cerradas; estas validaciones no
se declaran completadas hasta ejecutarlas sobre hardware autorizado.
