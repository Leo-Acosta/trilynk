# Seguridad y privacidad

## Controles presentes

Autenticación local, roles, expiración de sesión, CSRF, firewall local, auditoría hash chain, integridad SHA-256, custodia, bloqueo de módulos no confiables y política de no transportar media por LoRa.

## Hallazgos sensibles aislados

Se detectaron archivos locales de configuración, claves/certificados de acceso de campo, sesiones operativas y referencias de credenciales de prueba. No se copió ni mostró ningún valor. Todos fueron excluidos o redactados.

## Riesgos

- Credenciales/certificados de desarrollo viven bajo el árbol de trabajo aunque no estén rastreados.
- HTTP en LAN es sólo aceptable para ensayo controlado; producción requiere TLS/mTLS y política de red.
- Coordenadas, tracks, mensajes, audio y video son datos sensibles con retención mínima y acceso por rol.
- Los estados simulados deben formar parte del modelo, no sólo del color o texto visual.

## Estado del paquete

SANITIZED. El snapshot elimina rutas personales, IP privadas, correos, coordenadas, secretos asignados y credenciales de prueba; excluye claves, certificados, sesiones, mapas y evidencia física.
