# Hoja de ruta recomendada

No se asignan GATES nuevos. Estas etapas deben mapearse al índice vigente de GATES antes de ejecución.

| Etapa | Objetivo | Archivos probables | Riesgo | Dependencias | Pruebas/aceptación | Rollback | Evidencia | Tamaño |
|---|---|---|---|---|---|---|---|---|
| Baseline | Congelar estado verificable | docs/tests/git | Bajo | Ninguna | pruebas actuales | commit estable | logs | Pequeña |
| Design System | Tokens/componentes táctiles | CSS/core-ui | Medio | baseline | visual 5 viewports | feature flag | capturas | Mediana |
| Shell cartográfico | Mapa como superficie | command UI | Alto | design system | 100% zoom | shell anterior | capturas | Crítica |
| Responsive | Teléfono/tableta | CSS/Compose | Alto | shell | 5 viewports + rotación | breakpoints previos | video físico | Grande |
| Paneles contextuales | Reducir métricas | UI/state | Medio | shell | pocos toques | panel clásico | capturas | Mediana |
| Menú radial | Acciones por objeto/rol | UI/contracts | Alto | selección/capabilities | accesibilidad | feature flag | pruebas | Grande |
| Simbología | Verdad semántica | GIS/entities | Alto | layer registry | cero puntos anónimos | style previo | inventario | Grande |
| GPS/brújula | Validar PNT físico | Android/web | Alto | dispositivos | ensayo de campo | demo explícita | logs | Grande |
| GIS | Medición/geocercas | maps/plan | Medio | runtime mapa | exactitud | módulos aislados | datasets | Grande |
| Video genérico | Ingesta autorizada | media adapters | Alto | hardware | latencia/pérdida | demo | captura | Crítica |
| Drones/telemetría | Adaptadores desacoplados | drone modules | Crítico | SDK oficial | banco físico | control bloqueado | logs | Crítica |
| Offline/resiliencia | Recuperación integral | Edge/Android | Alto | storage | corte de red | cola actual | ensayo | Grande |
| Accesibilidad/seguridad | Campo y privacidad | UI/security | Alto | todas | checklist/scan | flags | auditoría | Grande |
| Release privado | APK firmado/canal | Gradle/distribution | Crítico | toolchain y pruebas | build reproducible | versión previa | hashes | Crítica |
