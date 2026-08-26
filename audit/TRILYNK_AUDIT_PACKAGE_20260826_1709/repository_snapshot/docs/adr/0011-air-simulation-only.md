# ADR 0011: TRILYNK Air solo simulacion

Estado: aceptado.

TRILYNK Air empieza exclusivamente con simulacion local. La primera vertical valida telemetria ficticia, geocerca, auditoria y rechazo de comandos prohibidos.

No hay conexion a drones reales, MAVLink, MAVSDK, PX4 ni ArduPilot en esta fase.

Comandos de armamento, liberacion de cargas, identificacion de objetivos, reconocimiento facial y acciones ofensivas autonomas quedan excluidos y se rechazan explicitamente.

Consecuencia: las fases futuras solo pueden avanzar a SITL despues de mantener estas politicas y agregar autenticacion, autorizacion, confirmacion humana y auditoria persistente.
