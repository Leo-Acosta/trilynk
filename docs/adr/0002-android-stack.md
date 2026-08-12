# ADR 0002: Stack Android inicial

Estado: aceptado provisional.

Usamos Kotlin, Gradle Kotlin DSL, Jetpack Compose y arquitectura de estado unidireccional. `minSdk` provisional: 29. `compileSdk` y `targetSdk`: 36.

AGP 8.13.2 se elige por estabilidad documentada con JDK 17, Gradle 8.13 y API 36.1. El namespace provisional es `com.trilynk.mobile`.
