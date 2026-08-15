# Modo Campo movil

Perfiles: phone-landscape, phone-portrait, tablet y command. CAMPO es default
en telefono salvo preferencia de sesion. Mapa ocupa 65-80 %, controles
primarios >=44 px, SOS persistente, paneles en sheet y cero overflow horizontal.

Rotacion conserva mapa, mision, seleccion, GPS y panel. `ResizeObserver` y
`map.resize()` se ejecutan sin recrear PMTiles. Estado actual: automatizacion
aprobada; guantes, teclado, browser chrome y giro fisico pendientes.

