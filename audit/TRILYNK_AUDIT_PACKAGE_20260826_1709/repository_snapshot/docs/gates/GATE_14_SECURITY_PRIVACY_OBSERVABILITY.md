# GATE 14 - Seguridad, privacidad y observabilidad

## Resultado

Estado: APROBADO SOFTWARE, hardening de transporte y almacenamiento pendiente.

## Seguridad local

- Autenticacion local con roles, expiracion de sesion, CSRF y bloqueo temporal.
- Firewall de aplicacion con hosts, metodos, mutaciones y limites de frecuencia
  acotados.
- Cabeceras defensivas para aislamiento, no indexacion y reduccion de superficie
  del navegador.
- Los errores internos entregan un `requestId`, no rutas, trazas ni mensajes del
  servidor.
- La auditoria permanece encadenada por SHA-256 y se verifica desde la consola.

## Privacidad

- La auditoria elimina credenciales, cookies, tokens, secretos, material de
  claves y campos equivalentes antes de persistir o calcular el hash.
- Las coordenadas de auditoria se reducen a precision operacional aproximada;
  la telemetria funcional conserva su contrato propio.
- Los textos de auditoria tienen profundidad, longitud y cardinalidad acotadas.
- La observabilidad no registra cuerpos, query strings, direcciones IP ni
  identidades de operador.

## Observabilidad

- Cada solicitud recibe `x-request-id` para correlacion local.
- Se exponen solamente agregados: solicitudes, inflight, clases de estado,
  latencia, rutas normalizadas y errores recientes 5xx.
- El panel EVENTOS muestra postura de privacidad, controles activos, limites
  conocidos e integridad de auditoria.
- El endpoint `/v1/security/observability` exige sesion y permiso
  `security:view`.

## Limites honestos

- El Core local HTTP no cifra el transporte por si mismo. El acceso de campo
  debe usar la puerta HTTPS autorizada o un proxy interno confiable.
- Los datos operativos locales no estan cifrados en reposo todavia.
- Las credenciales locales predeterminadas deben rotarse antes de un despliegue.
- SBOM, revision de dependencias y validacion fisica pertenecen a las puertas de
  estabilizacion y ensayo.

## Validacion

- Pruebas de redaccion, precision, hash chain, metricas agregadas, permisos y no
  filtracion de errores.
- Regresion web completa y escaneo de seguridad obligatorios.
- La validacion visual debe cubrir EVENTOS en notebook y celular.

