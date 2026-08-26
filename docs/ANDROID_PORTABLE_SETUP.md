# Android portable setup

Este proyecto usa toolchain Android portable dentro del repositorio. No requiere instalar Java, Gradle ni Android Studio de forma global.

## Rutas

Proyecto:

```text
C:\Users\LiberaTion\Desktop\Proyectos Ciber\COMUNICACIONES ATAK\trilynk
```

JDK 17 portable:

```text
.toolchain\jdk17\jdk-17.0.20+8
```

Gradle 8.13 portable:

```text
.toolchain\gradle-8.13
```

Android SDK portable:

```text
.toolchain\android-sdk
```

SDK manager:

```text
.toolchain\android-sdk\cmdline-tools\latest\bin\sdkmanager.bat
```

## Preparar la sesion actual

Desde PowerShell:

```powershell
cd "C:\Users\LiberaTion\Desktop\Proyectos Ciber\COMUNICACIONES ATAK\trilynk"
.\scripts\android-portable.ps1
cd .\android
.\gradlew.bat --version
.\gradlew.bat projects --console=plain
```

El script solo modifica variables de entorno de la sesion actual:

- `JAVA_HOME`
- `ANDROID_HOME`
- `ANDROID_SDK_ROOT`
- `GRADLE_USER_HOME`
- `JAVA_TOOL_OPTIONS`
- `Path`

No usa `setx`, no modifica el Registro y no instala herramientas globales.

En este host, `JAVA_TOOL_OPTIONS` fuerza el fallback TCP loopback interno de
`java.nio.Pipe` porque la implementacion AF_UNIX de Windows falla al conectar.
La opcion se hereda en los procesos Gradle, se pierde al cerrar la sesion y no
abre ningun puerto externo.

## Licencias Android SDK

Antes de instalar paquetes del SDK Android, el usuario debe aceptar las licencias de Google manualmente.

Comando interactivo:

```powershell
$root = "C:\Users\LiberaTion\Desktop\Proyectos Ciber\COMUNICACIONES ATAK\trilynk"
.\scripts\android-portable.ps1
& "$root\.toolchain\android-sdk\cmdline-tools\latest\bin\sdkmanager.bat" --sdk_root="$root\.toolchain\android-sdk" --licenses
```

No se debe automatizar la respuesta afirmativa.

## Paquetes requeridos

Despues de aceptar licencias:

```powershell
$root = "C:\Users\LiberaTion\Desktop\Proyectos Ciber\COMUNICACIONES ATAK\trilynk"
.\scripts\android-portable.ps1
& "$root\.toolchain\android-sdk\cmdline-tools\latest\bin\sdkmanager.bat" `
  --sdk_root="$root\.toolchain\android-sdk" `
  "platform-tools" `
  "platforms;android-36" `
  "build-tools;36.0.0"
```

Luego crear `android/local.properties`:

```properties
sdk.dir=C:/Users/LiberaTion/Desktop/Proyectos Ciber/COMUNICACIONES ATAK/trilynk/.toolchain/android-sdk
```

## Validacion esperada

```powershell
.\gradlew.bat :core-model:testDebugUnitTest --stacktrace --console=plain
.\gradlew.bat :core-database:testDebugUnitTest --stacktrace --console=plain
.\gradlew.bat :feature-compass:testDebugUnitTest --stacktrace --console=plain
.\gradlew.bat :app:compileDebugKotlin --stacktrace --console=plain
.\gradlew.bat :app:assembleDebug --stacktrace --console=plain
```
