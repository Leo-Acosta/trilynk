# Registro de riesgos

| ID | Riesgo | P/I | Senal | Mitigacion | Residual |
|---|---|---|---|---|---|
| R-01 | GPS rotulado real pero stale | M/A | edad excedida | maquina de estados y edad visible | M |
| R-02 | Heading relativo tratado como norte | A/A | API no absoluta | fuente/precision y fallback norte-arriba | M |
| R-03 | PMTiles corrupto/ausente | B/A | hash/Range falla | catalogo verificado y fallback 10 km | B |
| R-04 | UI ilegible en campo | M/A | overflow/touch pequeno | perfiles reales y ensayo fisico | M |
| R-05 | LoRa recibe payload prohibido | B/A | decision invalida | policy deny y tests negativos | B |
| R-06 | Duplicacion al reconectar | M/A | receipt ambiguo | idempotencia y revision | B |
| R-07 | Central TAK no autorizado | M/A | mTLS incompleto | mantener LOCAL_ONLY | B |
| R-08 | Falsa confianza en prediccion | M/A | porcentaje sin calibrar | determinismo, razones y limites | M |
| R-09 | Ubicacion sensible en logs | M/A | coordenadas en export | redaccion y retencion | M |
| R-10 | Dos copias principales | M/M | ramas divergentes | politica de portabilidad y Git | B |

Propietarios operativos y legales quedan pendientes de designacion humana.

