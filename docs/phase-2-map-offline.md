# Fase 2: Mapa real/offline

Estado: preparada en codigo, pendiente de compilacion y prueba en dispositivo/emulador por toolchain Android faltante.

## Alcance realizado

- Dependencia MapLibre Android agregada al catalogo central de versiones.
- Modulo `core-maps` separado del resto de la app.
- Contratos iniciales:
  - `MapEngine`
  - `MapViewport`
  - `MapStyleSource`
  - `OfflineMapRegion`
  - `OfflineMapPolicy`
- UI con selector entre:
  - `LOCAL_GRID`: mapa tactico local del MVP.
  - `MAPLIBRE`: wrapper inicial de MapLibre.
- Estilo MapLibre local empaquetado como asset, sin API keys ni servicios externos.
- Pruebas unitarias de politica offline para limitar regiones y zoom.

## Decision tecnica

MapLibre Android se incorpora como motor cartografico abierto y auditable. La app conserva un fallback local para que TRILYNK siga mostrando una superficie operativa aunque el motor real o los tiles offline no esten disponibles.

## Offline en esta fase

Offline significa:

- No usar Google Maps.
- No requerir Google Play Services.
- No usar claves externas.
- No descargar mapas automaticamente.
- Preparar contratos para regiones offline.

Todavia no significa:

- Descargar paquetes de tiles.
- Importar MBTiles/PMTiles.
- Renderizar simbologia avanzada.
- Gestionar catalogo de mapas por zona.

## Siguiente vertical recomendada

Cuando compile el proyecto:

1. Verificar que `MapLibreMapSurface` renderiza el estilo local.
2. Agregar symbol layers para marcadores.
3. Definir formato de mapas offline aceptado: MBTiles, PMTiles o cache MapLibre.
4. Implementar importacion manual de paquete offline sin red externa.
