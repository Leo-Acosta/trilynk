# GATE 27 - Sincronizacion offline-first

Estado: COMPLETADO

Base de recuperacion: commit `f9a123e` de GATE 26.

## Capacidades

- El registro local es la fuente de verdad durante una desconexion.
- Cada CoT nuevo guarda en outbox el payload necesario para reenvio.
- La API publica nunca devuelve el payload de la cola.
- Estados: `PENDING`, `RETRY`, `DELIVERED`, `CONFLICT`, `FAILED`, `BLOCKED`.
- Reintentos con backoff acotado y maximo de intentos.
- Clave idempotente estable por hash del evento.
- Receipts remotos persistentes.
- Deteccion de conflicto por revision base/remota.
- Reconciliacion controlada por supervisor/admin.
- Estado de la cola incorporado a salud operacional y auditoria.

## Limite honesto

No se configuró ni contacto un servidor central externo. El sistema opera en
`LOCAL_ONLY` y conserva la cola. La conexión autenticada con TAK/Core central
corresponde a GATE 28 y requerira endpoint y credenciales autorizadas.

## Recuperacion de datos historicos

Las entradas creadas antes de GATE 27 no contienen el XML completo. Se migran a
`BLOCKED` con causa `legacy_payload_unavailable`; no se inventa ni reconstruye
un mensaje que ya no puede verificarse.

La aceptacion de eventos se serializa y escribe primero la cola durable. Si el
proceso se interrumpe antes de actualizar el indice local, el arranque siguiente
reconstruye ese indice desde la outbox. Las claves derivadas del hash impiden que
reintentos concurrentes creen copias adicionales.
