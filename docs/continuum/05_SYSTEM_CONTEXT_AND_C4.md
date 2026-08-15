# Contexto y C4

```mermaid
flowchart LR
  OP["Operador"] --> MOBILE["TRILYNK Mobile / PWA"]
  COORD["Coordinador"] --> COMMAND["TRILYNK Command"]
  MOBILE <--> EDGE["TRILYNK Edge local"]
  COMMAND <--> EDGE
  EDGE <--> CORE["TRILYNK Core privado"]
  EDGE <--> COT["Adaptador CoT/TAK"]
  MOBILE <--> IP["HaLow / Wi-Fi / Ethernet"]
  MOBILE <--> LORA["LoRa / Meshtastic reducido"]
  EDGE <--> BACKHAUL["4G / 5G / satelite opcional"]
  MOBILE --> MAPS["PMTiles locales"]
  MOBILE --> PNT["GNSS y sensores"]
```

## Limites de confianza

- Navegador y Android procesan permisos y sensores no confiables hasta validar.
- Edge valida sesion, rol, CSRF, limites, schema e idempotencia.
- CoT, TAK, MapLibre y Meshtastic son adaptadores, no dominio central.
- LoRa recibe solo payload reducido permitido.
- Core central es opcional para operacion local.

Sin red, Mobile/Command persisten y encolan. Al recuperar IP, Edge reconcilia
por ID estable, revision e idempotency key antes de emitir receipt.

