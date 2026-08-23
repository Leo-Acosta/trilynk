# ADR 0025 - PWA privada y lifecycle atomico

## Estado

Aceptado para validacion de software.

## Contexto

TRILYNK debe conservar una interfaz instalable y util durante perdida de red,
suspension del navegador y reinicio del proceso. Una actualizacion no puede
mezclar archivos de builds diferentes ni interrumpir trabajo critico del
operador.

## Decision

- El service worker precarga un shell completo y versionado.
- Un worker nuevo espera confirmacion explicita; no ejecuta `skipWaiting` al
  instalarse.
- La UI bloquea la activacion de una actualizacion mientras haya plan sin
  persistir, PTT concedido, grabacion de voz o llamada activa.
- Range Requests, API y PMTiles no se cachean en el shell.
- El snapshot de lifecycle contiene solo vista, conversacion, paquete de mapa y
  estado de borrador. Nunca contiene sesion, CSRF ni credenciales.
- Al pasar a segundo plano se liberan microfono, PTT y sensores que no requieren
  ejecucion continua. El estado durable se persiste antes de liberar recursos.
- Android no declara foreground service mientras no exista un caso autorizado
  de seguimiento continuo. Si se incorpora, exigira servicio y notificacion
  visibles.
- La instalacion privada por LAN requiere HTTPS con un certificado emitido por
  una CA interna autorizada y confiable en cada dispositivo.

## Consecuencias

El modo offline y la recuperacion son verificables por software. La instalacion
en dispositivos, Doze real, cierre forzado, rotacion y confianza de la CA deben
validarse fisicamente en GATE 15.
