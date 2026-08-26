# GATE 17.1 - Gestor cartografico operativo map-first

## Diagnostico inicial

TRILYNK ya renderizaba PMTiles con MapLibre, pero MAPA, PLAN, CONFIGURACION y SOS mantenian superficies cartograficas separadas. Esto favorecia reconstrucciones, perdida de encuadre y diferencias de capas. La PWA tambien podia conservar una compilacion anterior, mientras que los endpoints de verificacion y rollback no estaban permitidos por el firewall local.

El cambio conserva las superficies existentes para no romper contratos de cada modulo, pero las coordina mediante un unico `map workspace` persistente. Camara, orientacion, inclinacion, capas, densidad, paquete activo, zona y preparacion sobreviven a navegacion, rotacion y reapertura.

## Arquitectura implementada

- `map-workspace.js`: estado cartografico compartido y normalizado.
- `offline-map.js`: lectura, restauracion y notificacion de viewport sin listeners duplicados.
- Catalogo local: metadata, cobertura, licencia, tamano, zoom, hash y estado de cada PMTiles.
- Verificacion: comprueba catalogo, tamano, cabecera PMTiles v3 y SHA-256 antes de activar.
- Activacion atomica: guarda mapa activo y anterior mediante archivo temporal y rename.
- Rollback: vuelve al paquete anterior y repite todas las verificaciones.
- Firewall: autoriza de forma explicita solo los endpoints locales de verificar y rollback.
- Zona operativa: vista actual, centro/radio, BBox, rectangulo o poligono.
- Preparacion: estados persistentes, porcentaje, bytes, teselas, tiempo, espacio y error concreto.
- Map-first movil: gestor como panel desplegable; el mapa permanece como superficie principal.

## Semantica de preparacion

`LISTO` significa que el archivo PMTiles existe. Generar solamente metadata y manifest deja el flujo en `PREPARANDO`, con el mensaje de que falta importar o generar el archivo. Ningun plan parcial reemplaza el mapa activo.

La aplicacion no descarga cartografia pesada por iniciativa propia. La generacion requiere fuente legal, conexion solo durante la preparacion y autorizacion expresa. Una vez verificado y activado, el PMTiles, el estilo, los glyphs y los recursos locales funcionan sin Internet.

## Formatos

- PMTiles: render y verificacion operativos.
- MBTiles: adaptador futuro; requiere lector SQLite local.
- GeoPackage: adaptador futuro.
- GeoJSON, KML y GPX: previstos como overlays/importadores, no como mapa base.

## Resiliencia

- El mapa previo permanece activo ante error, cancelacion o paquete corrupto.
- La seleccion no acepta paquetes no verificados.
- CSRF, permisos y auditoria protegen verificar, activar, rollback y preparar.
- El viewport se limita a coordenadas, zoom, bearing y pitch validos.
- La zona y el estado se restauran desde almacenamiento local endurecido.

## Limitaciones honestas

- Las vistas comparten estado y comportamiento, no una unica instancia DOM de MapLibre. Unificar fisicamente el canvas requiere rehacer el shell de navegacion y queda fuera de este cambio acotado.
- No existe descarga pesada en segundo plano ni importador binario desde navegador.
- GPS fisico, suspension prolongada y rotacion deben validarse en dispositivos reales.
- MBTiles, GeoPackage, KML y GPX requieren sus adaptadores antes de declararse operativos.

## Validacion esperada

- Sintaxis de frontend y servidor.
- Tests de workspace, catalogo, verificacion, activacion, rollback, CSRF y auditoria.
- Suite completa y escaneo de seguridad.
- Revision visual en notebook, tablet y celular, horizontal y vertical.

## Proximo GATE recomendado

GATE 17.2 - Cliente Android de Campo y Puente de Hardware: integrar lifecycle, GPS, orientacion, permisos y almacenamiento del dispositivo sin duplicar la logica cartografica del Core/Edge.
