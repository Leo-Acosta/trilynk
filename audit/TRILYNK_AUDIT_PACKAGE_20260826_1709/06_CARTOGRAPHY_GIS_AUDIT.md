# Cartografía y GIS

- Motor web: MapLibre GL JS 6.3.0 con protocolo PMTiles 4.5.0.
- Activos: 2 paquetes PMTiles locales inventariados, no incluidos.
- Capas conocidas: límites, edificios, tierra, cobertura/uso de suelo, lugares, POI, caminos y agua.
- Funciones observadas en código: pan, zoom, centrado, seguimiento, capas, búsqueda local, marcadores, rutas, polígonos y fallback.
- Riesgos: inicialización/worker/CSP, estilos y metadatos no uniformes, memoria móvil, deriva entre renderer web/plan/config/Android.
- Android: dependencia MapLibre declarada, pero build y render físico no verificados.
- Offline: viable en web con paquetes locales; cambio de paquete y cobertura requieren ensayo de campo.

## Por qué aún no es una superficie operacional completa

La cartografía funciona como módulo dentro de un shell denso. Falta convertirla en la superficie principal, consolidar simbología verificable, ocultar puntos anónimos, usar paneles contextuales, medir rendimiento/memoria y garantizar recuperación después de suspensión o fallo WebGL.

## Recomendación

Unificar Map/Plan/Config/SOS sobre un MapRuntime con lifecycle, diagnóstico, source-of-truth, style registry, layer registry, selection model y fallback. No implementado en esta auditoría.
