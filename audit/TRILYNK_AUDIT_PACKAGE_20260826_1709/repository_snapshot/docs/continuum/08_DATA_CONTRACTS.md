# Contratos de datos

## ObservationEnvelope v1

```json
{
  "id": "uuid",
  "schemaVersion": "1.0",
  "missionId": "mission-id",
  "deviceId": "device-id",
  "source": "browser-geolocation",
  "observedAt": "2026-08-15T18:00:00.000Z",
  "receivedAt": "2026-08-15T18:00:00.200Z",
  "validUntil": "2026-08-15T18:00:15.000Z",
  "status": "REAL_UNVERIFIED",
  "quality": { "score": 0.7, "reasons": ["accuracy_115m"] },
  "confidence": 0.6,
  "payload": {}
}
```

## Reglas

- Limite inicial: 64 KiB por observacion; payloads mayores se referencian.
- `observedAt` futuro mas alla de tolerancia se rechaza o marca conflictivo.
- `validUntil <= observedAt` es invalido.
- `status`, `source` y unidades son obligatorios.
- Coordenadas fuera de WGS84 se rechazan.
- Unknown usa `null` con razon; no usa cero artificial.
- Compatibilidad menor es aditiva; cambio incompatible incrementa major.
- Integridad y autenticidad se aplican en envelope de transporte, no con
  criptografia propia.

