# Estructura inicial propuesta

```text
trilynk/
├─ app/
├─ build-logic/
├─ core/
│  ├─ common/
│  ├─ designsystem/
│  ├─ database/
│  ├─ security/
│  ├─ network/
│  ├─ geo/
│  └─ testing/
├─ domain/
│  ├─ mission/
│  ├─ communications/
│  ├─ transport/
│  ├─ video/
│  ├─ drone/
│  └─ emergency/
├─ feature/
│  ├─ mission-setup/
│  ├─ plan/
│  ├─ map/
│  ├─ communications/
│  ├─ video/
│  ├─ links/
│  ├─ drones/
│  ├─ modules/
│  └─ sos/
├─ integration/
│  ├─ cot/
│  ├─ meshtastic/
│  ├─ webrtc/
│  └─ drone-adapters/
├─ docs/
│  ├─ ADR/
│  ├─ architecture/
│  └─ security/
└─ gradle/
```

En las primeras fases, los módulos `integration/*` contienen interfaces y simuladores; no dependencias de hardware real.
