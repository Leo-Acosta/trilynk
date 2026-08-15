# PNT Confidence

PNT separa posicion, navegacion y tiempo. Entradas: GNSS, red, heading
magnetico/verdadero, course, ultima posicion, manual y simulada.

Salida: posicion, accuracy horizontal/vertical, fuente y edad; headings y sus
fuentes; course, velocidad, time source, estado, confianza, razones y limites.

Estados: `trusted`, `degraded`, `stale`, `conflicting`, `unavailable` y
`simulated`. Sin fix, la ultima posicion no permanece exacta: se marca stale y
su incertidumbre crece segun politica. Course no existe sin movimiento
suficiente. Un conflicto GPS/brujula se explica, no se resuelve en silencio.

