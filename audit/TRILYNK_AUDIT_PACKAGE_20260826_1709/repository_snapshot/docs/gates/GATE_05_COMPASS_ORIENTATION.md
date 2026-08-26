# GATE 5 integrado - Brujula real y orientacion

Build: `gate-05-compass-orientation-1`.

## Estado

APROBADO SOFTWARE / `REAL_UNVERIFIED`.

La consola puede consumir `DeviceOrientationEvent` y solo declara
`SENSOR_REAL` despues de recibir una lectura valida. La disponibilidad de la API
o el permiso concedido no equivalen a una lectura fisica ni a validacion de
campo.

## Contrato operativo

- `SOLICITANDO PERMISO`: espera la decision explicita del usuario.
- `ADQUIRIENDO`: listeners activos, todavia sin una lectura util.
- `ORIENTACION ACTIVA`: lectura vigente y util entregada por el navegador.
- `CALIBRACION REQUERIDA`: fuente relativa o precision limitada.
- `POSIBLE INTERFERENCIA`: precision deficiente o dispersion angular elevada.
- `LECTURA OBSOLETA`: mas de 3 segundos sin muestra nueva.
- `SENSOR SIN LECTURA`: mas de 10 segundos sin muestra nueva.
- `DEMO MANUAL`: entrada manual separada y rotulada; nunca es evidencia fisica.

El rumbo se normaliza en 0-360, cruza 359/0 por el camino angular corto y se
corrige con la rotacion de pantalla 0/90/180/270. Las fuentes absolutas tienen
prioridad temporal sobre eventos relativos duplicados.

## Lifecycle y resiliencia

- Los listeners se liberan al pasar la pagina a segundo plano.
- Al volver a primer plano se readquiere el sensor sin reutilizar una muestra
  obsoleta.
- Un cambio portrait/landscape invalida la ventana previa y adquiere una nueva
  orientacion corregida.
- La recalibracion reinicia muestras y muestra instrucciones fisicas; no finge
  calibrar por software el magnetometro.
- La auditoria queda fuera del camino critico de lectura.

## Validacion automatica

- Sintaxis aprobada para `app.js`, `compass-math.js`, `compass-domain.js` y
  `src/http.js`.
- Normalizacion, cruce 359/0, correccion landscape, dispersion circular,
  calibracion, interferencia, stale y perdida cubiertos por pruebas.
- Lifecycle, versionado PWA y controles del panel cubiertos por pruebas.
- `npm test`: 160/160.
- `npm run security:scan`: aprobado.

## Pendiente fisico para GATE 15

1. Comparar rumbo con una referencia conocida en portrait y ambos landscape.
2. Ejecutar figura de ocho y observar recuperacion de calidad.
3. Acercar y retirar una fuente magnetica controlada para comprobar alertas.
4. Bloquear/desbloquear y pasar background/foreground verificando stale y
   readquisicion.
5. Medir estabilidad, consumo y comportamiento en tablet y celular reales.
6. No declarar norte verdadero hasta integrar declinacion con procedencia en
   GATE 6.
