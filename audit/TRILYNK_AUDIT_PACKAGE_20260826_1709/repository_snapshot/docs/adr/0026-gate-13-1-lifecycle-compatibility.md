# ADR 0026 - GATE 13.1 continuidad, rotacion y compatibilidad

## Estado

Aceptado para validacion de software.

## Problemas detectados

- HTML solicitaba CSS y JavaScript con version en la URL, mientras el service
  worker precargaba las rutas sin query. El modo offline podia no encontrar un
  recurso que ya estaba en cache.
- Un fallo aislado de glyph o sprite podia impedir instalar todo el worker.
- Android permitia rotacion, pero el rail fijo de 188 dp no era apto para un
  telefono vertical y el contexto visual se reiniciaba al recrear la Activity.
- Gradle conservaba una propiedad obsoleta sin uso real.

## Decision

- Comparar assets cacheados por pathname, limitar el cache al mismo origen y
  separar nucleo obligatorio de recursos cartograficos opcionales.
- Exigir version de esquema al restaurar snapshots y hacer idempotente el
  arranque del controlador PWA.
- Mantener `screenOrientation=unspecified`; no interceptar manualmente cambios
  de configuracion. Compose recompone con rail para anchos amplios y barra
  horizontal tactil bajo 700 dp.
- Restaurar solamente vista y paso de configuracion. SOS, estado de mision y
  sesion requieren repositorio/autenticacion, nunca `savedInstanceState` visual.
- Eliminar `android.defaults.buildfeatures.buildconfig` y conservar versiones
  centralizadas para actualizaciones controladas.

## Compatibilidad futura

Las nuevas versiones de Android, AGP, Kotlin y Compose se adoptaran mediante
una rama y una matriz de compilacion, tests, lint, rotacion y lifecycle. No se
actualizara todo el stack de manera conjunta sin una causa demostrada. La
continuidad se apoya en APIs AndroidX estables y en estado durable, no en evitar
la recreacion normal de Activity.

## Limite de validacion

Los tests prueban contratos y compilacion. Rotacion repetida, multi-window,
Doze, recuperacion tras cierre del proceso y cambios del fabricante requieren
tablet y celular fisicos en GATE 15.
