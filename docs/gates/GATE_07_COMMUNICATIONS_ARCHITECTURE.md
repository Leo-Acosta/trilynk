# GATE 7 integrado - Arquitectura de comunicaciones

Build: `gate-07-communications-architecture-1`.

## Estado

APROBADO SOFTWARE / transportes fisicos `REAL_UNVERIFIED`.

## Capacidades consolidadas

- HaLow/IP: SOS, posicion, texto, CoT, archivos y senalizacion de audio/video.
- LoRa: SOS, posicion reducida y texto breve, maximo actual 180 bytes.
- Backhaul IP: no disponible por configuracion; configurado no equivale a
  observado.
- Sin red: outbox durable para payloads recuperables; video y control quedan
  imposibles.
- Control drone: bloqueado en este ciclo por contrato.

## Integracion PNT

- PNT degradado, stale o simulado degrada semantica de posicion, CoT y SOS.
- PNT ausente o conflictivo bloquea posicion y CoT.
- SOS conserva una variante minima sin posicion.
- Texto independiente de posicion no se bloquea por degradacion PNT.
- La decision conserva score, estado, incertidumbre y validacion PNT sin
  copiar coordenadas en auditoria.

## Veracidad operacional

- La UI ya no inventa `42 ms` ni `8.4 Mbps`.
- Metricas sin sensor o modem se muestran `SIN TELEMETRIA`.
- HaLow/IP y LoRa actuales se rotulan `SIMULADO`.
- Backhaul se rotula `NO CONFIG.` o `SIN OBSERVACION`.
- Video, audio, archivos y control quedan bloqueados por LoRa.

## API y seguridad

- `GET /v1/communications/status`: contrato consolidado autenticado.
- `POST /v1/communications/evaluate`: aplica PNT del navegador y exige sesion,
  permiso, CSRF y firewall.
- Cambios de ruta generan `communications_route_transition` en la cadena de
  auditoria.

## Pendiente fisico para GATE 15

1. Medir latencia, capacidad, RSSI, SNR y perdida con adaptadores reales.
2. Ensayar perdida y recuperacion de HaLow/IP.
3. Ensayar payload reducido y confirmaciones sobre radio LoRa real.
4. Verificar backhaul mTLS contra central autorizado.
5. Calibrar umbrales con datos de campo antes de declarar enlaces reales.

## Validacion automatica

- Sintaxis aprobada para dominio, servidor HTTP, cliente web y arranque.
- Pruebas especificas del router: 5/5.
- Regresion completa: 176/176.
- Escaneo de seguridad: aprobado.
