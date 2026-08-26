# ADR 0017 - Transferencia segura de adjuntos

## Estado

Aceptado para GATE 9 por validacion de software. La transferencia entre dos
dispositivos y sobre un enlace IP fisico permanece `REAL_UNVERIFIED` hasta el
ensayo de GATE 15.

## Decision

Los adjuntos se reciben primero en almacenamiento local, divididos en
fragmentos de 128 KiB. Cada fragmento lleva SHA-256 y el archivo ensamblado se
publica solamente cuando tamano y SHA-256 final coinciden con el manifiesto.
Una discrepancia pone el archivo en cuarentena.

La idempotency key produce un ID estable y permite consultar fragmentos ya
recibidos para reanudar sin duplicar contenido. La cola usa el estado
`PENDING_FILE`, distinto de la cola CoT normal: transmitir el manifiesto nunca
equivale a entregar el archivo.

LoRa no es una ruta valida para archivos. El router y el endpoint rechazan una
seleccion LoRa explicita, eliminan LoRa de fallbacks y conservan el adjunto en
cola local hasta observar HaLow/IP o backhaul autorizado.

## Controles

- Maximo de 50 MiB y lista cerrada de tipos/extensiones.
- Nombre saneado, capacidad de disco previa y escrituras atomicas.
- Membresia de conversacion, sesion, rol, CSRF y firewall.
- Descarga autenticada sin ejecucion ni previsualizacion automatica.
- Auditoria de inicio, reanudacion, verificacion, cancelacion y descarga.
- Cuota exclusiva de fragmentos sin ampliar la cuota de otras mutaciones.

## Consecuencias

La implementacion protege integridad y durabilidad local. No declara cifrado
E2E, confidencialidad del transporte ni entrega remota hasta validar dos
dispositivos y el enlace fisico en GATE 15.
