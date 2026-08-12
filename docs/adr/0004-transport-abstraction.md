# ADR 0004: Abstraccion de transporte

Estado: aceptado.

La app no se acopla a Meshtastic, WebRTC, TAK Server ni ningun SDK concreto. Todo envio pasa por `Transport`, `TransportStatus`, `TransportCapabilities`, `TransportPolicyEngine`, `MessageEnvelope` y `DeliveryReceipt`.

Consecuencia: LoRa no puede declarar audio, video, archivos grandes ni comandos sensibles.
