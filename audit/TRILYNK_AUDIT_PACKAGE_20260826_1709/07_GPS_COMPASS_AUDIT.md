# GPS y brújula

## Implementado

- Web: Geolocation API, estados de permiso, precisión, antigüedad, seguimiento y fallback demo.
- Android: módulos de localización, brújula, fuentes reales y demo, lifecycle y normalización.
- Pruebas: normalización 0-360, cruce 359/0, estados y fallback.

## No demostrado

- Precisión y frecuencia reales en teléfono/tableta.
- Calibración magnética, interferencia y norte verdadero en campo.
- Rotación física vertical/horizontal, suspensión y reanudación.
- Consumo energético y recuperación prolongada.

## Clasificación

GPS: BLOCKED para declaración REAL. Brújula: BLOCKED para declaración REAL. Calibración y orientación: PARTIAL. La simulación está separada, pero toda UI debe conservar rótulos inequívocos y la confianza PNT debe degradarse por edad, precisión y procedencia.
