# ADR 0007: Transporte IP edge local

Estado: aceptado provisional.

Se implementa un transporte IP local contra TRILYNK Core usando HTTP sobre `<REDACTED_PRIVATE_IP>.1` para pruebas reproducibles. El contrato de Android solo acepta HTTPS o HTTP localhost de desarrollo.

Motivo: necesitamos validar recibos, reintentos y deduplicacion antes de introducir TLS/mTLS, descubrimiento de nodos o hardware Haven/HaLow.

Consecuencia: no hay soporte para red de campo real hasta completar autenticacion, cifrado y autorizacion.
