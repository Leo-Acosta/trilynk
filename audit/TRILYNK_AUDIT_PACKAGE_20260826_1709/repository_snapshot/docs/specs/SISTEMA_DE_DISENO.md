# TRILYNK — sistema de diseño inicial

Los valores son una base reproducible para Android; Codex puede ajustarlos levemente por accesibilidad sin alterar la identidad.

## 1. Paleta

| Token | Valor sugerido | Uso |
|---|---|---|
| `background` | `#080C0F` | fondo general |
| `surface` | `#10161A` | paneles |
| `surfaceVariant` | `#172027` | controles y tarjetas |
| `outline` | `#3A4852` | bordes |
| `primary` | `#17B8F2` | acción/selección cian |
| `success` | `#6FCB18` | conectado, válido |
| `warning` | `#FF9800` | LoRa, advertencia, prioridad |
| `danger` | `#D92C22` | SOS y acciones críticas |
| `backhaul` | `#8C6BEA` | 5G/satélite en diagramas |
| `onBackground` | `#F1F5F7` | texto principal |
| `onSurfaceMuted` | `#AEB8BE` | texto secundario |

Contraste mínimo: WCAG AA. No depender solo del color; combinar icono, texto y estado.

## 2. Tipografía

- Familia de implementación: `Roboto Condensed` para títulos/etiquetas y `Roboto` para texto de formularios.
- Título de pantalla: 24sp, semibold, mayúsculas moderadas.
- Sección: 18sp, semibold.
- Cuerpo: 14–16sp.
- Etiquetas críticas: 14sp semibold.
- Números de telemetría: usar dígitos tabulares.

No incrustar texto como imagen en la aplicación.

## 3. Espaciado y forma

- Unidad base: 4dp.
- Separaciones: 8/12/16/24dp.
- Bordes de panel: 1dp.
- Radio: 4–8dp; evitar estilo excesivamente redondeado.
- Altura táctil mínima: 48dp; en tableta preferir 56dp.
- Menú lateral en landscape: 176–208dp, plegable en teléfonos.

## 4. Breakpoints conceptuales

- `compact`: teléfono portrait; navegación inferior o drawer, contenido de una columna.
- `medium`: teléfono landscape/tableta pequeña; rail lateral reducido.
- `expanded`: tableta landscape; menú textual completo y paneles múltiples como los renders.

No forzar 1536×1024: los renders son referencia de composición, no tamaño fijo.

## 5. Componentes

- `TrilynkTopBar`
- `MissionNavigationRail`
- `NetworkStatusBar`
- `StatusBadge`
- `TelemetryRow`
- `PanelCard`
- `SectionHeader`
- `MissionStepIndicator`
- `CriticalActionButton`
- `ConfirmCriticalActionDialog`
- `MapToolbar`
- `CoordinateInput`
- `EmptyState`, `OfflineState`, `ErrorState`, `PermissionState`

## 6. Iconografía

Usar Material Symbols/Icons como base, manteniendo significado consistente. Los iconos de radio, relay o CoT pueden ser vectores propios. Evitar copiar marcas o iconos protegidos de productos externos.

## 7. Movimiento y feedback

- Transiciones: 150–250 ms.
- Cambios de red no deben parpadear; aplicar debounce/histeresis visual.
- SOS: feedback háptico y pulsación prolongada; no usar animación que distraiga del estado.
- Carga de mapas y video: skeleton/progreso explícito, no pantalla vacía.

## 8. Accesibilidad

- TalkBack: descripción semántica de iconos, estado de red y mapa.
- Escala de fuente al menos hasta 1.3 sin recortes críticos.
- Navegación por teclado/DPAD cuando el hardware la ofrezca.
- Confirmaciones críticas con foco inicial seguro.
