# SOS resiliente

El SOS usa ID estable, identidad, necesidad, ubicacion con confianza,
timestamp, transportes intentados y receipts. Formato completo via IP y
formato minimo via LoRa siguen la misma transaccion.

Outbox, reintento, deduplicacion y store-carry-forward son obligatorios. La UI
distingue intentando, entregado a un nodo, confirmado por destino y sin
confirmacion. Cancelar exige rol/PIN segun politica y deja auditoria. Nunca se
afirma que un receipt garantice rescate.

