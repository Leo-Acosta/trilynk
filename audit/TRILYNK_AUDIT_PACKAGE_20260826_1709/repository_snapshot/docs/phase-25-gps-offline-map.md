# GATE 22 - GPS real + mapa offline operativo

## Estado implementado

- GPS real mediante `navigator.geolocation.watchPosition`.
- Estados visibles: GPS real, GPS demo/no disponible, permiso, precision, timestamp y seguimiento.
- Registro persistente de puntos GPS en mission records mediante `POST /v1/location/records`.
- Auditoria local para activacion, error, permiso denegado y registro GPS.
- Estado de mapas offline mediante `GET /v1/maps/status`.
- Carpeta preparada: `edge/data/maps`.
- Fallback honesto cuando no hay mapa offline: el operador se muestra sobre el canvas demo con aviso visible.

## Operacion sin Internet

TRILYNK Command no usa Google Maps ni servicios externos obligatorios. Con el servidor local activo, puede registrar coordenadas GPS y persistirlas aunque no haya Internet. La precision y disponibilidad de ubicacion real dependen del navegador, Windows y el hardware/servicios de ubicacion del dispositivo.

## Carga de mapas offline

Colocar paquetes en:

```text
edge/data/maps
```

Formatos preparados:

- `.pmtiles`
- `.mbtiles`

Manifest opcional:

```text
edge/data/maps/maps-manifest.json
```

Ejemplo:

```json
{
  "name": "Sector Norte",
  "activeMap": "sector-norte.pmtiles",
  "projection": "WGS84",
  "notes": "Mapa offline privado para mision local."
}
```

## Pendiente para GATE 23

- Integrar MapLibre GL JS o renderer equivalente.
- Leer PMTiles/MBTiles localmente.
- Renderizar tiles reales offline dentro del panel `MAPA OPERATIVO`.
- Validar rendimiento en tablet/celular fisico.
