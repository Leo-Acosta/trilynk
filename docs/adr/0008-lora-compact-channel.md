# ADR 0008: Canal LoRa compacto

Estado: aceptado provisional.

TRILYNK trata LoRa/Meshtastic como canal de respaldo compacto, no como red de datos general. Solo se permiten SOS, posicion reducida, alertas breves, ACK y telemetria esencial.

Se rechazan audio, video, imagenes, mapas, archivos, comandos sensibles y CoT operacional completo.

Consecuencia: todo evento que viaje por LoRa debe pasar por un codec compacto y una politica de capacidad antes del envio.
