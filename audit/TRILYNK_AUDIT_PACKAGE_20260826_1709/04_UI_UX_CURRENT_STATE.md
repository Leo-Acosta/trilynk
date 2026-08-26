# Estado UI/UX actual

## Inventario

| Pantalla | Ruta/vista | Estado | Datos | Hallazgos principales |
|---|---|---|---|---|
| Login | /command modal | REAL local | Locales | Claro, requiere política de recuperación y bloqueo visible |
| Panel/Salud | overview/health | PARTIAL | Locales | Exceso de métricas secundarias en móvil |
| Configuración | settings | REAL local | Mixtos | El mapa de zona no siempre usa la misma superficie PMTiles |
| Plan | plan | REAL local | Plan | Mapa y edición existen; panel lateral domina en móvil |
| Mapa | map | PARTIAL | PMTiles/GPS | Es la superficie más madura, pero el shell reduce área útil |
| Mensajes | operations | PARTIAL | Locales | Timeline/compositor densos; audio externo no validado |
| Enlaces | links | PARTIAL | Mayormente simulados | Métricas deben colapsarse según contexto |
| Video | video | DEMO | Sintéticos | Correctamente rotulado, no operativo |
| Drones | air | SIMULATED | Sintéticos | Bloqueos honestos; demasiado contenido para teléfono |
| Módulos | modules | PARTIAL | Locales | Confianza visible; gestión real pendiente |
| SOS | sos | PARTIAL | Locales | Debe usar mapa real y confirmación inequívoca |
| Auditoría/Eventos | logs | REAL local | Locales | Útil para admin, no debe competir en modo CAMPO |
| Exportación | overview/modules | REAL local | Locales | Flujo funcional pero disperso |
| CAMPO | field | PARTIAL | Locales/físicos | Debe ser map-first y filtrar controles administrativos |
| ENSAYO | drill | PARTIAL | Simulados | Separación correcta; requiere guion físico |
| Liberación | release | PARTIAL | Locales | Checklist útil; build Android bloqueado |
| Compass Premium | map/panel | BLOCKED | Sensor/demo | Visual operativa; físico pendiente |

## Responsive

- 390x844 y 412x915: riesgo alto de navegación, tarjetas y barras acumuladas; controles críticos requieren bandejas contextuales.
- 844x390: el mapa debería dominar; los paneles permanentes reducen el campo útil.
- 1280x800: viable con lateral plegable y panel derecho contextual.
- 1440x900: la densidad es aceptable, aunque persisten jerarquías y métricas innecesarias.
- Debe evitarse scroll de página en operación; usar scroll interno sólo en timeline/listas.

## Evidencia de capturas

No se capturaron vistas autenticadas: el estado persistido contiene datos operativos y coordenadas que el paquete debe excluir. La ausencia se documenta en screenshots/current/SCREENSHOT_STATUS.md.
