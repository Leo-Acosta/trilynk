# ADR 0012: TRILYNK Command local

Estado: aceptado provisional.

TRILYNK Command empieza como consola web local servida por TRILYNK Core. No se despliega, no usa servicios externos y no abre red publica por defecto.

Motivo: necesitamos visibilidad operativa de transportes, eventos, outbox, multimedia y Air sin introducir autenticacion incompleta ni infraestructura prematura.

Consecuencia: antes de habilitar acceso en red real se requiere HTTPS/mTLS, autenticacion de operador, autorizacion por rol y auditoria.
