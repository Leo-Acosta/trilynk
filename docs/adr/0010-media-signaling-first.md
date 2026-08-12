# ADR 0010: Multimedia empieza por señalizacion

Estado: aceptado provisional.

TRILYNK inicia multimedia con señalizacion local de sesiones, no con captura o transmision real de audio/video. PTT se modela como sesion permitida solo por transporte IP. Video y drone video quedan rechazados hasta fases posteriores.

Motivo: validar politica, estados y restricciones de transporte antes de introducir WebRTC, codecs, permisos de microfono/camara o hardware.

Consecuencia: la Fase 7 no entrega audio real; entrega contratos, endpoints y pruebas que impiden usos inseguros o imposibles por LoRa.
