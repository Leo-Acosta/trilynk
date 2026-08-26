# Recovery Ledger y procedencia

Registro verificable sin blockchain. Usa eventos append-only donde aporte,
hash chain existente, actor/dispositivo, tiempo y confianza temporal,
transporte, mutaciones, receipts, overrides y redaccion.

Debe detectar manipulacion, truncamiento, replay y reloj divergente; soportar
merge causal de nodos, retencion y exportacion verificable. No almacena payload
sensible cuando metadata basta. Los limites probatorios se documentan.

