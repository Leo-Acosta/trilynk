# ADR 0027 - GATE 14 seguridad, privacidad y observabilidad local

## Estado

Aceptado para validacion de software.

## Contexto

TRILYNK ya poseia autenticacion, CSRF, firewall local y auditoria encadenada,
pero los datos enviados a auditoria no atravesaban una politica central de
minimizacion y el servidor carecia de correlacion y metricas locales seguras.
Exponer trazas, cuerpos o coordenadas exactas habria mejorado el diagnostico a
costa de privacidad operacional.

## Decision

- Sanitizar los eventos antes de persistirlos y antes de calcular su hash.
- Mantener telemetria funcional y observabilidad separadas: la segunda solo
  conserva agregados no identificables.
- Correlacionar solicitudes mediante UUID y devolverlo en errores internos sin
  filtrar detalles de implementacion.
- Publicar postura, metricas e integridad en un endpoint protegido por permiso.
- Declarar como riesgos, no como controles completados, la ausencia de TLS en el
  Core local y de cifrado de datos en reposo.

## Consecuencias

La cadena de auditoria conserva evidencia util sin almacenar secretos
accidentales. El diagnostico permite detectar errores y degradacion sin crear un
segundo repositorio de telemetria personal. El cifrado en reposo y la gestion de
claves requieren un diseno posterior que contemple recuperacion y custodia.

## Limite de validacion

Las pruebas verifican contratos y filtrado. Pentest, certificados de campo,
custodia de claves, dispositivo perdido y restauracion cifrada requieren ensayo
autorizado en hardware real.

