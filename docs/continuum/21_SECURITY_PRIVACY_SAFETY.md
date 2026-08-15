# Seguridad, privacidad y safety

Fuente canonica ampliada: `docs/threat-model.md`.

Amenazas prioritarias: identidad falsa, replay, GPS/heading manipulado, archivo
malicioso, llamada abusiva, dispositivo perdido, certificado vencido, payload
sobredimensionado y abuso interno.

Controles actuales: sesion local expirable, roles, CSRF, firewall, rate limit,
headers, auditoria encadenada, mTLS para TAK y scan de secretos. Pendientes:
minimizacion verificable de coordenadas, threat model de llamadas/archivos,
SBOM y fuzzing de parsers.

Toda recomendacion mantiene override humano. Modo demo es separado y visible.

