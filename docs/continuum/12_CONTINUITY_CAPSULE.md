# Continuity Capsule

La capsula prepara mapas, mision, rutas, objetos, contactos, procedimientos y
mensajes pendientes antes de desconexion. El manifiesto incluye version,
hashes, tamanos, prioridad, expiracion y politica.

Estados: `PREPARING`, `READY`, `PARTIAL`, `FAILED`, `EXPIRED`. La activacion es
atomica y conserva rollback. El selector determinista maximiza recursos MUST,
luego SHOULD, bajo almacenamiento, energia y tiempo disponibles.

Controles: path traversal, limites, archivo corrupto, manifest malicioso, zip
bomb, espacio insuficiente y ausencia de secretos exportables.

