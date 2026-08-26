# Gestor de paquetes offline

Catalogo versionado con id, archivo, bounds, center, zoom, size, SHA-256,
capas, fuente, licencia, fecha y estado. Se selecciona el paquete verificado
menor que cubre GPS. Corrupcion rechaza solo ese paquete y activa fallback.

Disponibles: Buenos Aires 10 km fallback y 50 km z0-z15. Archivos pesados no
se versionan; catalogo y metadata si. Internet se requiere para generacion, no
para operacion.

