# Fase 8: TRILYNK Air simulado

Estado: simulacion local implementada y verificada en Node.js.

## Alcance realizado

- Simulador edge `AirSimulator`.
- Politica `AirSafetyPolicy`.
- Geocerca inicial de entrenamiento.
- Telemetria simulada:
  - vehiculo
  - modo
  - conexion
  - armado falso siempre `false`
  - posicion
  - bateria
  - timestamp
- Endpoints:
  - `GET /v1/air/status`
  - `GET /v1/air/telemetry`
  - `GET /v1/air/audit`
  - `POST /v1/air/commands`
- Comandos permitidos solo en simulacion:
  - `REQUEST_STATUS`
  - `SET_SIMULATED_POSITION`
  - `RETURN_TO_HOME_SIMULATED`
- Auditoria local de comandos.
- Modulo Android reservado `module-drone` con contratos y politica.

## Exclusiones estrictas

- No se conecta hardware real.
- No se usa MAVLink real.
- No se usa MAVSDK real.
- No se conecta PX4 ni ArduPilot SITL todavia.
- No se arma ningun vehiculo.
- No se implementa despegue.
- No se implementa liberacion de cargas.
- No se implementa armamento.
- No se implementa identificacion de objetivos.
- No se implementa reconocimiento facial.
- No se implementa control autonomo ofensivo.

## Seguridad

Todo comando debe declarar `mode: SIMULATED`. Los comandos prohibidos se rechazan aunque declaren modo simulado. Los cambios de posicion deben permanecer dentro de la geocerca.

## Comandos

```powershell
cd trilynk\edge
npm test
```
