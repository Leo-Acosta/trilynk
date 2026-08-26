# ADR 0006: TRILYNK Core local inicial

Estado: aceptado provisional.

TRILYNK Core inicia como servicio Node.js sin dependencias externas para permitir pruebas locales reproducibles en este entorno. Usa solo modulos estandar, persiste JSONL y enlaza por defecto a `<REDACTED_PRIVATE_IP>.1`.

HTTP claro se acepta unicamente para loopback de desarrollo. Cualquier despliegue fuera de localhost requiere TLS/mTLS, autenticacion de dispositivo y autorizacion explicita.

Consecuencia: esta fase puede probarse sin Android SDK y sin conectar servicios externos.
