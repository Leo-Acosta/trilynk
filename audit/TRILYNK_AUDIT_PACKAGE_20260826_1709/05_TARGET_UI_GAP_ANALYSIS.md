# Brecha hacia la interfaz objetivo

| Área | Estado actual | Objetivo | Brecha | Riesgo | Dependencias | Complejidad | Prioridad | Recomendación |
|---|---|---|---|---|---|---|---|---|
| Arquitectura visual | Shell multipanel | Mapa dominante | Alta | Operación lenta | Design system | Crítica | P0 | Shell map-first |
| Teléfono vertical | Navegación y tarjetas largas | Mapa + bottom sheet | Alta | Controles fuera de vista | Responsive | Grande | P0 | Hoja inferior contextual |
| Teléfono horizontal | Paneles permanentes | Full-screen map | Alta | Poco mapa | Shell | Grande | P0 | Toolbars flotantes |
| Tableta | Utilizable, densa | Split contextual | Media | Fatiga | Tokens UI | Mediana | P1 | Panel derecho plegable |
| Mapa/capas | Funcional parcial | Superficie operacional | Media | Confusión semántica | GIS | Grande | P0 | Un único renderer compartido |
| GPS/brújula | Implementados, no físicos | Evidencia fiable | Alta | Confianza falsa | Hardware | Grande | P0 | Estados PNT y prueba física |
| Mensajes/PTT | Local-first | Comunicación verificada | Alta | Entrega ambigua | Segundo nodo | Grande | P0 | ACK y calidad visibles |
| SOS | Local/cola | Flujo prioritario verificable | Alta | Falsa expectativa | Enlaces | Grande | P0 | Confirmación + mapa + entrega |
| Video/drones | Demo/simulación | Adaptadores reales | Alta | Confusión | SDK/hardware | Crítica | P2 | Separar video/telemetría/control |
| Accesibilidad | Parcial | Táctil/guantes/no color | Media | Errores de campo | Design system | Mediana | P1 | Targets 44-48 px y redundancia |

## Acciones contextuales

- Operador: soportable con adaptación menor; historial requiere política de privacidad.
- Punto/zona: mayormente soportable con adaptación menor.
- Dron/sensor: requiere nueva arquitectura de adaptadores y hardware.
- Propio operador: centrar/seguir/precisión soportados; navegación integrada parcial.

## Menú radial propuesto

```mermaid
stateDiagram-v2
  [*] --> Closed
  Closed --> Open: longPress/select
  Open --> Filtered: resolve(target, role, capabilities, links)
  Filtered --> Confirm: sensitiveAction
  Filtered --> Execute: safeAction
  Confirm --> Execute: explicitConfirm
  Open --> Closed: outside/back
  Execute --> Closed: result/audit
```

Contrato mínimo: targetId/type/state, missionId, role, installedCapabilities, availableTransports, permissions, actionId, riskLevel, confirmationPolicy, auditContext. SOS exige pulsación prolongada o confirmación y nunca comparte el mismo gesto que acciones comunes.
