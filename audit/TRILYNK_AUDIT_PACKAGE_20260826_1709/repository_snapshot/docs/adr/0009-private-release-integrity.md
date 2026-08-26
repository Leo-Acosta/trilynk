# ADR 0009: Integridad de distribucion privada

Estado: aceptado provisional.

TRILYNK usara manifiestos de artefactos con SHA-256 para los canales `dev`, `pilot` y `release`. El canal `release` requiere firma separada antes de distribucion real.

No se guardan keystores ni claves privadas en el repositorio. Android solo usa firma privada si existe `keystore.properties`, archivo ignorado por Git.

Consecuencia: la instalacion manual inicial puede validar hashes, pero produccion exige firma, canal privado y control de certificados.
