# GATE 9 integrado - Transferencia segura de archivos

Build: `gate-09-secure-files-1`.

## Estado

APROBADO SOFTWARE / transferencia multidispositivo `REAL_UNVERIFIED`.

## Capacidades

- Adjuntos de imagen, PDF, texto, GeoJSON, GPX y ZIP, maximo 50 MiB.
- Fragmentacion de 128 KiB con SHA-256 por fragmento.
- Ensamblado atomico y verificacion SHA-256 integral.
- Reanudacion idempotente sin duplicar fragmentos, mensaje ni outbox.
- Cola durable separada `PENDING_FILE` para contenido pendiente.
- Prohibicion automatica de archivos sobre LoRa en router, dominio y HTTP.
- Descarga autenticada para miembros de la conversacion.

## Interfaz

- Panel plegable `ADJUNTOS SEGUROS` dentro de Mensajes.
- Progreso por fragmento, estado de integridad, tamano y hash abreviado.
- Reanudacion al seleccionar nuevamente el mismo archivo y conversacion.
- Cancelacion controlada de cargas incompletas y descarga de archivos completos.
- Marcas heredadas de mapa rotuladas `PLAN`; P1/P2/P3 no son telemetria viva.

## Pendiente fisico para GATE 15

1. Transferir entre notebook y celular sobre LAN/HaLow autorizado.
2. Cortar el enlace durante una carga y verificar reanudacion.
3. Confirmar que LoRa real nunca recibe fragmentos ni manifiestos de archivo.
4. Medir memoria, tiempo y consumo con archivos grandes en celular.
5. Validar almacenamiento lleno y recuperacion tras reinicio abrupto.

## Validacion automatica

- Pruebas especificas: 3/3 aprobadas.
- Regresion completa: 185/185 aprobadas.
- Escaneo de seguridad: aprobado.
