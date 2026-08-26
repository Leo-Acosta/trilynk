# Fase 10: Endurecimiento cibernetico local

Estado: implementado y verificado en Node.js.

## Alcance realizado

- Firewall local de aplicacion para TRILYNK Core.
- Modo `LOCAL_ONLY`.
- Hosts permitidos:
  - `<REDACTED_PRIVATE_IP>.1`
  - `localhost`
- Bloqueo de remotos no-loopback.
- Metodos permitidos:
  - `GET`
  - `POST`
  - `OPTIONS`
- Lista explicita de rutas mutables permitidas.
- Rate limit local inicial: 120 requests/minuto.
- Auditoria de requests permitidos y bloqueados.
- Autenticacion local de operador para la API `/v1/*`.
- Sesion local con expiracion de 30 minutos.
- Cookie `HttpOnly` con `SameSite=Strict`.
- Token CSRF local requerido para acciones `POST`.
- Roles locales:
  - `operator`
  - `supervisor`
  - `admin`
- Permisos finos:
  - `chat:send`
  - `mission:write`
  - `media:signal`
  - `lora:sos`
  - `security:view`
  - `audit:view`
  - `air:command`
  - `report:export`
  - `operators:admin`
  - `security:mode`
- Restriccion de comandos Air simulados a `supervisor` o `admin`.
- Bloqueo temporal de operador despues de intentos fallidos repetidos.
- Panel local de operadores para `admin`.
- Cambio de clave local por `admin`, guardando hash PBKDF2 con sal.
- Modo `LOCKED_DOWN` de mision cerrada:
  - Bloquea chat normal.
  - Bloquea multimedia.
  - Bloquea comandos Air.
  - Permite SOS LoRa con prioridad `P0_EMERGENCY`.
  - Permite registros GPS.
- Confirmacion y motivo obligatorios para comandos Air cuando auth esta activa.
- Exportacion local de reporte de mision en JSON.
- Auditoria persistente JSONL con hash encadenado.
- Endpoint:
  - `GET /v1/security/status`
  - `POST /v1/auth/login`
  - `GET /v1/auth/session`
  - `POST /v1/auth/logout`
  - `GET /v1/security/operators`
  - `POST /v1/security/operators/:username/passphrase`
  - `POST /v1/security/mission-mode`
  - `GET /v1/reports/mission`
- Headers de seguridad:
  - `Content-Security-Policy`
  - `X-Frame-Options: DENY`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
  - `Permissions-Policy`
  - `Cross-Origin-Opener-Policy`
  - `Cross-Origin-Resource-Policy`

## Limitaciones

- No reemplaza TLS/mTLS.
- No es firewall de sistema operativo.
- No abre ni administra reglas Windows Firewall.
- Las sesiones actuales viven en memoria y se pierden al reiniciar el servidor.
- Las credenciales locales de desarrollo deben cambiarse con variables de entorno antes de cualquier uso serio.
- El modo de mision y operadores se guardan localmente en `edge/data/security`.

## Acceso local de desarrollo

Credenciales locales incluidas para desarrollo:

- `operator` / `<REDACTED_TEST_CREDENTIAL>`
- `supervisor` / `<REDACTED_TEST_CREDENTIAL>`
- `admin` / `<REDACTED_TEST_CREDENTIAL>`

Variables de entorno para cambiarlas:

- `TRILYNK_OPERATOR_USER`
- `TRILYNK_OPERATOR_PASSPHRASE`
- `TRILYNK_SUPERVISOR_USER`
- `TRILYNK_SUPERVISOR_PASSPHRASE`
- `TRILYNK_ADMIN_USER`
- `TRILYNK_ADMIN_PASSPHRASE`

## Proxima mejora de seguridad

- mTLS para red real.
- Exportacion PDF firmada del reporte.
- Rotacion automatica de claves locales.
