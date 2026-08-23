# ADR 0024 - Acciones contextuales derivadas de evidencia

## Estado

Aceptado.

## Contexto

Un acceso rapido sobre el mapa puede reducir pasos operativos, pero tambien
puede convertir una marca planificada o simulada en una accion aparentemente
real. Ademas, llamada, archivo y SOS tienen requisitos de transporte y
confirmacion diferentes.

## Decision

El cliente deriva las capacidades desde un contrato determinista que considera
tipo, fuente y estado de la entidad, identidad de sesion, permisos y rutas
observadas. El panel muestra las razones de bloqueo y ninguna accion critica se
ejecuta en el primer toque.

Las entidades PLAN y SIMULATION conservan consulta de ubicacion, pero no se
convierten en pares de comunicacion. LoRa solo permite texto breve y acceso al
flujo SOS protegido; audio y archivos permanecen bloqueados. La asignacion de
tareas queda inactiva hasta contar con dominio, persistencia y auditoria propios.

## Consecuencias

- La politica puede probarse sin depender del render del mapa.
- La interfaz evita presentar capacidad de transporte inexistente.
- Agregar tareas exige un GATE posterior con contrato explicito.
- La validacion completa de touch y accesibilidad requiere hardware fisico.

