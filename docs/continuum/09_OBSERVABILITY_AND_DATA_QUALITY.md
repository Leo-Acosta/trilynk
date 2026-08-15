# Observabilidad y calidad de datos

| Senal | Fuente actual | Frecuencia | Retencion | Estado |
|---|---|---|---|---|
| GPS | navegador / Android | evento | minima por mision | REAL_UNVERIFIED |
| Brujula | DeviceOrientation / SensorManager | evento limitado | no crudo por defecto | REAL_UNVERIFIED |
| Mapa | catalogo y renderer | cambio/health | metadata | REAL_VALIDATED en software |
| Enlace | Edge transport status | sondeo/evento | auditoria acotada | PARCIAL |
| Cola | offline sync store | evento | politica mision | REAL_VALIDATED en software |
| Energia | navegador/Android | cuando disponible | resumen | NOT_CONFIGURED parcial |
| Certificado | gateway config | inicio/cambio | auditoria | REAL_UNVERIFIED externo |

Metricas evitan coordenadas, mensajes o nombres en labels. Logs usan
correlation ID, componente, estado, error clasificado y edad. Datos imposibles,
obsoletos o contradictorios no se corrigen silenciosamente.

