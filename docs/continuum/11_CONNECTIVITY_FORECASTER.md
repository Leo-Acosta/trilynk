# Connectivity Forecaster

V0 usara reglas sobre tendencia observable de RSSI/SNR/latencia/perdida,
antiguedad, relay, bateria, ruta y cobertura local. Si una señal no existe, no
se inventa. V1 agrega ventana movil, horizonte y bandas de riesgo calibrables.

No se publicaran probabilidades sin calibracion ni ML sin dataset. El fallback
es el ultimo estado con edad y limitacion visible. Salida: objetivo, horizonte,
banda de riesgo, confianza, evidencia, razones, vigencia, version y limites.

