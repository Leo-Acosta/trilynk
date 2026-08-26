# Estado de build

## Estado actual - GATE 18 cerrado

Fecha: 2026-08-26.

El bloqueo historico descrito debajo fue resuelto con el toolchain portable del
repositorio. Estado verificado:

```text
gradlew projects                         PASS
core-model:testDebugUnitTest             PASS
core-database:testDebugUnitTest          PASS
feature-compass:testDebugUnitTest        PASS
app:compileDebugKotlin                    PASS
testDebugUnitTest                         PASS
app:lintDebug                             PASS
app:assembleDebug                         PASS
edge npm test                             263/263 PASS
edge npm run security:scan                PASS
```

APK debug generado:

```text
android/app/build/outputs/apk/debug/app-debug.apk
SHA-256: CDFF7DE56240E77DA98008E054D4F55DE48CFCC1351B617BB6FD7F27A33483D7
```

La evidencia completa, el diagnostico de Windows y las validaciones fisicas
pendientes estan en `docs/gates/GATE_18_REPRODUCIBLE_ANDROID_BUILD.md`.

## Historial anterior

Fecha: 2026-08-11.

El entorno inicial no expone:

- `java`
- `gradle`
- `ANDROID_HOME`
- `ANDROID_SDK_ROOT`

Por eso la generacion de APK puede quedar bloqueada hasta instalar o exponer JDK 17 y Android SDK. Los comandos intentados y resultados se registran al final del incremento.

## Comandos intentados

Desde `trilynk/android`:

```powershell
.\gradlew.bat test
.\gradlew.bat :app:assembleDebug
```

Resultado:

```text
Gradle wrapper jar is missing. Install Gradle 8.13 or regenerate the wrapper with: gradle wrapper --gradle-version 8.13
```

Durante Fase 1 se volvieron a intentar comandos de verificacion con el mismo bloqueo de toolchain.

Durante Fase 2 se preparo MapLibre Android, pero no se pudo resolver ni compilar la dependencia por el mismo bloqueo: no hay JDK/Gradle/Android SDK expuestos y falta `gradle-wrapper.jar`.

Durante Fase 5, desde la ruta del Escritorio, `npm test` en `edge/` paso con 17 pruebas. Android sigue bloqueado por:

```text
Gradle wrapper jar is missing. Install Gradle 8.13 or regenerate the wrapper with: gradle wrapper --gradle-version 8.13
```

Durante Fase 6, desde la ruta del Escritorio:

```powershell
cd edge
npm test
npm run security:scan
```

Resultado:

```text
tests 20
pass 20
TRILYNK security scan passed
```

Android sigue bloqueado por el mismo motivo de Gradle wrapper/JDK/SDK.

Durante Fase 7:

```powershell
cd edge
npm test
npm run security:scan
```

Resultado:

```text
tests 26
pass 26
TRILYNK security scan passed
```

Android sigue bloqueado por:

```text
Gradle wrapper jar is missing. Install Gradle 8.13 or regenerate the wrapper with: gradle wrapper --gradle-version 8.13
```

Durante Fase 8:

```powershell
cd edge
npm test
npm run security:scan
```

Resultado:

```text
tests 33
pass 33
TRILYNK security scan passed
```

Android sigue bloqueado por el mismo faltante de Gradle wrapper/JDK/Android SDK.

Durante Fase 9:

```powershell
cd edge
npm test
npm run security:scan
```

Resultado:

```text
tests 36
pass 36
TRILYNK security scan passed
```

Android sigue bloqueado por el mismo faltante de Gradle wrapper/JDK/Android SDK.

Busquedas acotadas posteriores no encontraron:

- `C:\Program Files\Android\Android Studio\jbr\bin\java.exe`
- `%LOCALAPPDATA%\Android\Sdk`
- `C:\Program Files\Eclipse Adoptium`
- `C:\Program Files\Java`

Durante realineacion con prompt maestro del 2026-08-12:

```powershell
cd android
.\gradlew.bat :app:compileDebugKotlin
```

Resultado:

```text
Gradle wrapper jar is missing. Install Gradle 8.13 or regenerate the wrapper with: gradle wrapper --gradle-version 8.13
```

Tambien se verifico que `gradle -v` no esta disponible globalmente.

El TRILYNK Core local se verifico desde `edge/`:

```powershell
npm test
npm run security:scan
```

Resultado:

```text
tests 54
pass 54
TRILYNK security scan passed
```

Durante Fase 11:

```powershell
cd android
.\gradlew.bat :core-model:testDebugUnitTest
```

Resultado:

```text
Gradle wrapper jar is missing. Install Gradle 8.13 or regenerate the wrapper with: gradle wrapper --gradle-version 8.13
```

Las pruebas unitarias de `core-model` quedaron escritas, pero no ejecutables hasta restaurar Gradle wrapper/JDK/Android SDK.

Durante Fase 12:

```powershell
cd android
.\gradlew.bat :core-database:testDebugUnitTest
```

Resultado:

```text
Gradle wrapper jar is missing. Install Gradle 8.13 or regenerate the wrapper with: gradle wrapper --gradle-version 8.13
```

Las pruebas unitarias de persistencia `core-database` quedaron escritas, pero no ejecutables hasta restaurar Gradle wrapper/JDK/Android SDK.

Durante Fase 13:

```powershell
cd android
.\gradlew.bat :feature-compass:testDebugUnitTest
```

Resultado:

```text
Gradle wrapper jar is missing. Install Gradle 8.13 or regenerate the wrapper with: gradle wrapper --gradle-version 8.13
```

Las pruebas unitarias de `feature-compass` quedaron escritas, pero no ejecutables hasta restaurar Gradle wrapper/JDK/Android SDK.

## Accion requerida para generar APK

1. Instalar JDK 17.
2. Instalar Android SDK con plataforma 36.
3. Instalar Gradle 8.13 o regenerar wrapper:

```powershell
gradle wrapper --gradle-version 8.13
```

4. Ejecutar:

```powershell
cd trilynk\android
gradle test lint :app:assembleDebug
```
