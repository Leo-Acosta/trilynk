# GATE 6 integrado - PNT Confidence

Build: `gate-06-pnt-confidence-1`.

## Estado

APROBADO SOFTWARE / `REAL_UNVERIFIED`.

TRILYNK integra posicion, navegacion y tiempo en una evaluacion determinista,
versionada y explicable. El score no sustituye los estados: una posicion
ausente, una observacion obsoleta o un conflicto critico limita el resultado
aunque las otras dimensiones sean buenas.

## Contrato operativo

- Posicion: GPS del navegador, precision horizontal, edad, saltos improbables
  e incertidumbre creciente tras 15 segundos sin fix nuevo.
- Navegacion: rumbo, tipo de norte, precision, edad y course GPS solamente
  cuando existe movimiento suficiente.
- Tiempo: reloj local Edge, ida y vuelta medida por el navegador, offset e
  incertidumbre temporal.
- Estados: `trusted`, `degraded`, `stale`, `conflicting`, `unavailable` y
  `simulated`.
- Validacion: el resultado permanece `REAL_UNVERIFIED` hasta completar la
  matriz fisica del GATE 15.

## Politica v1

- Pesos: posicion 50 %, navegacion 30 %, tiempo 20 %.
- Los limites por estado tienen precedencia sobre el promedio.
- Posicion ausente limita el score a 20 y produce `unavailable`.
- Fuente demo limita el score a 35 y produce `simulated`.
- Conflicto course/rumbo mayor a 60 grados, con velocidad minima de 0.8 m/s,
  produce `conflicting`.
- Divergencia de reloj mayor a 5 segundos produce `conflicting`.
- El score maximo es 85 mientras falte validacion fisica.
- La incertidumbre horizontal aumenta 1.5 m/s tras superar la edad util del
  fix; la ultima posicion nunca queda presentada como exacta indefinidamente.

## Seguridad y auditoria

- `GET /v1/pnt/status` entrega referencia horaria local y version de politica.
- `POST /v1/pnt/audit` exige sesion, permiso, CSRF y firewall local.
- Se auditan transiciones de estado, fuentes, edades, incertidumbres y razones.
- La transicion PNT no envia latitud ni longitud al registro de seguridad.

## Validacion automatica

- Sintaxis aprobada para `app.js`, `pnt-domain.js` y `src/http.js`.
- Ocho pruebas puras cubren reloj, falta de posicion, precision degradada,
  stale, crecimiento de incertidumbre, demo y conflictos.
- Pruebas HTTP cubren rol operador, CSRF, procedencia y cadena de auditoria.
- La UI y el service worker cubren panel, versionado y disponibilidad offline.
- `npm test`: 170/170.
- `npm run security:scan`: aprobado.

## Pendiente fisico para GATE 15

1. Comparar precision horizontal declarada con desplazamientos conocidos.
2. Validar rumbo absoluto, course en movimiento y conflicto intencional.
3. Ensayar stale y perdida real de GPS/brujula en background y sin cielo.
4. Medir offset temporal entre celular, tablet y Edge bajo carga.
5. Ajustar umbrales con evidencia de campo antes de declarar
   `REAL_VALIDATED`.
