# Resultados de pruebas

| Comando | Resultado | Evidencia |
|---|---|---|
| npm test | PASS | 263 pruebas, 263 aprobadas, 0 fallidas |
| npm run security:scan | PASS | Escaneo local aprobado |
| gradlew projects --offline | BLOCKED | JVM no pudo establecer conexión loopback antes de evaluar Gradle |
| gradlew projects --offline --no-daemon --stacktrace | BLOCKED | Mismo error en PipeImpl/WEPollSelector/UnixDomainSockets |
| Tests/compile/lint Android | NOT RUN | No fue seguro inferirlos tras el bloqueo de Gradle |

El bloqueo Android es del entorno/toolchain, no evidencia de un error Kotlin. Tampoco permite afirmar que Android compile. No se descargaron dependencias.
