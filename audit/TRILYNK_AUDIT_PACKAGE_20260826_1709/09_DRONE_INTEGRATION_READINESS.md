# Preparación de integración de drones

## Veredicto

La arquitectura está preparada conceptualmente, no validada con un dron real. Video y telemetría deben seguir separados del control.

## Interfaces recomendadas

```text
DroneVideoAdapter
DroneTelemetryAdapter
DroneControlAdapter
DroneCapabilityDescriptor
DroneConnectionHealth
```

## Capas

- Video: recepción RTSP/RTP/RTMP/SRT/WebRTC/HLS/UVC/HDMI, decodificación, distribución, cifrado, grabación, latencia y recuperación. Estado actual: DEMO/PARTIAL.
- Telemetría: MAVLink/API/CoT/MISB cuando sea legal, con posición, altura, rumbo, batería, gimbal, FOV, timestamp y calidad. Estado: SIMULATED.
- Control: BLOCKED. Requiere SDK oficial, modelo/firmware, autorización, geofence, roles, confirmación, auditoría y pruebas físicas.

No se afirma compatibilidad con fabricante alguno.
