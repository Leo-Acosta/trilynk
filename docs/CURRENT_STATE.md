# TRILYNK - Estado de continuidad

Actualizado: 2026-08-20

## Direccion integrada vigente

El documento `docs/specs/TRILYNK_PROMPT_MAESTRO_INTEGRADO.docx`, con SHA-256
`65253f672c0f33cb86030d30b29c1fb3f610539bc612637d89d9361191ad1f4d`,
es la fuente rectora desde esta fecha. La ejecucion futura usa GATE 0-17 segun
`docs/MASTER_PROMPT_INTEGRATED.md`.

Las entradas GATE 25-31 de este archivo son evidencia historica y no se
renumeran ni eliminan. El baseline de adopcion corresponde a la rama
`codex/gate-31-deployment-drill`, commit `27037e9`, con 147 pruebas web
aprobadas, escaneo de seguridad aprobado y Android compilado, probado,
analizado por lint y ensamblado con toolchain portable.

Prioridad de continuidad:

1. Completar GATE 9.2, cartografia informativa en espanol y clasificacion explicita de POI.
2. Ejecutar en GATE 15 la matriz fisica pendiente de GATE 2, GATE 4, GATE 5 y GATE 6 aprobados por software.
3. Validar GPS, rumbo, tiempo, calibracion e interferencia en tablet/celular fisico.
4. Mantener GATE 17 CONTINUUM en NO-GO hasta completar esos prerequisitos.

## GATE 4 integrado - ubicacion real en tiempo real

- Rama: `codex/gate-04-realtime-location`.
- Build: `gate-04-realtime-location-2`.
- Estado: APROBADO SOFTWARE / `REAL_UNVERIFIED` hasta ensayo fisico en GATE 15.
- `watchPosition` continuo con estados TRACKING, DEGRADED, STALE y LOST.
- Movimiento derivado con distancia, velocidad y rumbo cuando el navegador no los entrega.
- Saltos improbables se degradan y no se presentan como movimiento confiable.
- Cobertura PMTiles se evalua separada de la validez GPS; registra salida y reingreso.
- Fallos de auditoria no bloquean ni detienen la captura del sensor.
- Las rutas de mapas, exportaciones y dependencias MapLibre quedan ancladas a `edge/data`, independientes del directorio de arranque de Node.
- La adquisicion GPS combina lectura precisa, seguimiento continuo, reintento equilibrado a los 8 s y diagnostico explicito a los 30 s.
- Validacion: 157/157 pruebas aprobadas y security scan aprobado.

## GATE 5 integrado - brujula real y orientacion

- Rama: `codex/gate-05-compass-orientation`.
- Build: `gate-05-compass-orientation-1`.
- Estado: APROBADO SOFTWARE / `REAL_UNVERIFIED` hasta ensayo fisico en GATE 15.
- La API disponible ya no se presenta como sensor activo: `SENSOR_REAL` exige una lectura fisica valida.
- Corrige el rumbo por rotacion de pantalla en portrait y landscape.
- Distingue adquisicion, orientacion activa, calibracion requerida, posible interferencia, lectura obsoleta y sensor perdido.
- Prioriza lecturas absolutas y conserva el fallback relativo con confianza limitada.
- Libera listeners en segundo plano y readquiere el sensor al volver a primer plano.
- Modo DEMO manual separado, visible y nunca presentado como evidencia fisica.
- Auditoria registra modo, estado, rumbo, precision, calidad, confianza, fuente, norte y rotacion.
- Validacion: 160/160 pruebas aprobadas y security scan aprobado.

## GATE 6 integrado - PNT Confidence

- Rama: `codex/gate-06-pnt-confidence`.
- Build: `gate-06-pnt-confidence-1`.
- Estado: APROBADO SOFTWARE / `REAL_UNVERIFIED` hasta ensayo fisico en GATE 15.
- Motor determinista `pnt-confidence-v1` con dimensiones posicion, navegacion y tiempo.
- Procedencia, instante, edad, calidad, score e incertidumbre quedan visibles y auditables.
- La ausencia de posicion, los datos demo, stale y conflictos imponen limites independientes del promedio.
- Course GPS solo participa con movimiento suficiente; contradicciones con brujula quedan explicadas.
- El reloj Edge se compara mediante ida y vuelta local y expone offset e incertidumbre temporal.
- La ultima posicion incrementa su incertidumbre al envejecer, en vez de quedar aparentemente exacta.
- Auditoria PNT omite coordenadas y registra transiciones, fuentes, edades y razones.
- Validacion: 170/170 pruebas aprobadas y security scan aprobado.

## GATE 7 integrado - arquitectura de comunicaciones

- Rama: `codex/gate-07-communications-architecture`.
- Build: `gate-07-communications-architecture-1`.
- Estado: APROBADO SOFTWARE / enlaces fisicos pendientes de GATE 15.
- Router determinista por capacidad para HaLow/IP, LoRa, backhaul y outbox.
- LoRa queda limitado a SOS, posicion reducida y texto breve; media, archivos y
  control permanecen bloqueados.
- PNT degrada posicion, CoT y SOS sin derribar texto independiente.
- Configuracion, disponibilidad observada, simulacion y validacion fisica son
  estados separados.
- Latencia, capacidad, RSSI, SNR y perdida no se inventan: sin telemetria son
  `null` y la UI muestra `SIN TELEMETRIA`.
- Evaluacion autenticada con CSRF y transiciones registradas en auditoria.
- Validacion: 176/176 pruebas aprobadas y security scan aprobado.
- Proxima capacidad: GATE 8, mensajes directos, grupos y salas.

## GATE 8 integrado - mensajes directos, grupos y salas

- Rama: `codex/gate-08-messaging-rooms`.
- Build: `gate-08-messaging-rooms-1`.
- Estado: APROBADO SOFTWARE / multidispositivo pendiente de GATE 15.
- Conversaciones persistentes `DIRECT`, `GROUP` y `ROOM` con membresia.
- Mensajes local-first con idempotencia, recibos y outbox durable unico.
- Replays no duplican mensajes ni entradas de sincronizacion.
- LoRa breve exige confirmacion; original y hash conservan trazabilidad.
- Audio y video permanecen prohibidos sobre LoRa.
- UI muestra ruta, cola y recibos sin presentar ACK externo ficticio.
- Validacion: 181/181 pruebas aprobadas y security scan aprobado.
- Proxima capacidad: GATE 9, transferencia segura de archivos.

## GATE 9 integrado - transferencia segura de archivos

- Rama: `codex/gate-09-secure-file-transfer`.

- Build: `gate-09-secure-files-1`.
- Estado: APROBADO SOFTWARE / multidispositivo pendiente de GATE 15.
- Fragmentos de 128 KiB con SHA-256 individual e integral.
- Reanudacion idempotente, ensamblado atomico y cuarentena ante diferencias.
- Cola durable `PENDING_FILE`, separada de entrega CoT de manifiestos.
- Maximo 50 MiB, tipos permitidos, capacidad de disco y descarga autenticada.
- LoRa queda prohibido en router, dominio y endpoint; no existe degradacion.
- Marcas de equipo y P1/P2/P3 se identifican como plan, no telemetria viva.
- Validacion: 185/185 pruebas aprobadas y security scan aprobado.
- Proxima capacidad: GATE 10, nota de voz y PTT.

## GATE 9.1 integrado - entidades operativas verificables

- Rama: `codex/gate-09-1-operational-entities`.
- Build: `gate-09-1-operational-entities-1`.
- Estado: APROBADO SOFTWARE / fuentes fisicas y CoT `REAL_UNVERIFIED`.
- Se eliminaron del mapa las plantillas P1/P2/P3, Equipo Alfa/Bravo y Relay Sierra.
- GPS/CoT vigente puede ser `LIVE`; PLAN, MANUAL y SIMULATION nunca se presentan como telemetria viva.
- Persistencia idempotente, historial temporal, retencion, aislamiento por mision y auditoria de transiciones.
- Capas y ficha operativa muestran identidad, procedencia, precision, edad, PNT, rumbo, velocidad y confirmacion.
- GPS demo no puede crear una entidad GPS real.
- Proximo tramo: GATE 9.2, informacion cartografica y POI sin ambiguedad.

## Punto estable

- GATE cerrado: 25 - mapa real offline PMTiles + GPS real.
- Build web: `gate-plan-real-5`.
- Rama base: `codex/frontier-recovery-gate-0`.
- Localhost: `http://127.0.0.1:8787/command`.
- Cartografia activa local: `buenos-aires-argentina-10km.pmtiles`.
- El archivo cartografico se conserva en `edge/data/maps` y no se versiona por su peso.

## Capacidades verificadas

- MapLibre carga PMTiles local sin depender de Internet durante la operacion.
- MAPA y PLAN comparten el mismo motor cartografico.
- GPS del navegador se representa con marcador y circulo de precision cuando hay lectura.
- El fallback demo queda oculto mientras el mapa real esta cargado.
- Rango de visualizacion MapLibre: zoom 5 a 22.
- Ajuste automatico de ruta: hasta zoom 18.
- El cliente detecta versiones antiguas y recarga sin descartar borradores de plan.

## Validacion del punto estable

- `node --check public/command/app.js`: aprobado.
- `node --check public/command/offline-map.js`: aprobado.
- `npm test`: 101/101 aprobadas.
- `npm run security:scan`: aprobado.

## Siguiente trabajo

GATE 28 - gateway interoperable CoT / TAK:

- contrato de transporte central autenticado;
- intercambio CoT compatible y acotado;
- certificados y confianza del servidor;
- receipts remotos y observabilidad de enlace;
- pruebas contra un TAK Server autorizado.

Antes de continuar desde una sesion nueva, comprobar este archivo, `git status`,
`git log -3 --oneline`, `edge/public/command/build.json` y las validaciones anteriores.

## Trabajo activo posterior al punto estable

- Rama: `codex/gate-26-advanced-planning`.
- Build: `gate-26-planning-2`.
- GATE 26 completado desde el commit estable `5861d9d`.
- PLAN permite seleccionar, editar, mover, reordenar y quitar waypoints; medir
  tramos; crear coberturas; validar persistencia y preparar publicacion CoT.
- Revision monotona y auditoria granular activas en backend.
- Validacion: 109/109 pruebas aprobadas y security scan aprobado.

## GATE 27 - sincronizacion offline-first

- Rama: `codex/gate-27-offline-sync`.
- Build: `gate-27-offline-sync-1`.
- Cola durable con payload local protegido, estados, intentos, backoff y receipts.
- Deduplicacion por hash e idempotency key por elemento de outbox.
- Conflictos de revision con resolucion `KEEP_LOCAL` o `ACCEPT_REMOTE`.
- Consola visible de sincronizacion para supervisor/admin.
- Modo honesto `LOCAL_ONLY` mientras no exista central configurado.
- Entradas historicas sin payload quedan `BLOCKED`, nunca se presentan como enviables.
- Validacion: 115/115 pruebas aprobadas, incluyendo concurrencia e indice local recuperable desde la cola durable.

## GATE 28 - gateway autenticado CoT / TAK

- Rama: `codex/gate-28-tak-gateway`.
- Build: `gate-28-tak-gateway-1`.
- Gateway HTTPS con TLS 1.3, mTLS obligatorio, CA explicita y pin SHA-256 opcional.
- Recibos centrales deben confirmar la misma idempotency key antes de marcar entrega.
- Drenaje automatico acotado se activa solamente con gateway y certificado listos.
- Configuracion incompleta o certificado fuera de vigencia deja la cola intacta.
- UI muestra destino, TLS, mTLS, certificado y ultimo intento sin exponer secretos.
- No se contacto un central externo; la prueba integrada requiere endpoint y certificados autorizados.
- Validacion: 120/120 pruebas aprobadas y security scan aprobado.
- Siguiente: GATE 29, validacion de hardware y enlace de campo.

## GATE 29 - validacion de hardware y enlace de campo

- Rama: `codex/gate-29-field-validation`.
- Build: `gate-29-field-validation-1`.
- Campana persistente con controles automaticos, fisicos y externos separados.
- Checks automaticos: API local, PMTiles offline, cadena hash y cola durable.
- Evidencia obligatoria para GPS, brujula, tablet, celular, perdida de red,
  recuperacion de cola y central TAK autorizado.
- Cierre bloqueado hasta que los 10 controles esten aprobados.
- Cada inicio, resultado, rechazo y cierre queda en auditoria encadenada.
- La proteccion CSRF ahora cubre POST, PATCH y DELETE autenticados.
- Validacion de software: 125/125 pruebas aprobadas y security scan aprobado.
- Pendiente de campo: ejecutar la campana con tablet/celular fisicos y un central
  TAK autorizado; el proyecto no declara esas pruebas completadas.
- Siguiente: GATE 30, resiliencia, release y despliegue controlado.

## GATE 30 - resiliencia, release y despliegue controlado

- Rama: `codex/gate-30-release-readiness`.
- Build: `gate-30-release-readiness-1`.
- Preflight persistente por canal con requisitos progresivos.
- Produccion bloqueada sin exportacion verificada, campana fisica completa,
  central TAK autorizado listo y firma externa configurada.
- Snapshots operativos verificables por SHA-256, sin credenciales ni claves.
- Restauracion en caliente deshabilitada; exige procedimiento offline y custodia.
- Endpoints y acciones protegidos por rol, CSRF, firewall local y auditoria.
- Validacion: 129/129 pruebas aprobadas y security scan aprobado.
- Pendiente externo: completar GATE 29 en hardware real y central autorizado.

## GATE 31 - ensayo integral de despliegue

- Rama: `codex/gate-31-deployment-drill`.
- Build: `gate-31-deployment-drill-1`.
- Consola persistente de once puertas automaticas, fisicas y externas.
- GPS de tablet/celular solo aprueba con modo `GPS_REAL` y precision valida.
- Brujula de tablet solo aprueba con modo `SENSOR_REAL` y rumbo numerico.
- Recuperacion de cola solo se evalua despues del corte WAN y las operaciones
  offline documentadas.
- Recibo TAK exige central `CENTRAL_READY`, receipt e idempotency key reales.
- Acciones protegidas por rol, CSRF, firewall local y auditoria encadenada.
- Estado: software del ensayo preparado; ejecucion con hardware y central
  autorizado pendiente. No se declara GATE 31 completado.
- Core continua limitado a loopback. La puerta HTTPS para tablet/celular exige
  autorizacion de IPs, certificado confiable y politica de acceso explicita.
- Puerta HTTPS portable implementada con TLS 1.3, allowlist de IPs privadas y
  rutas de mutacion acotadas; permanece apagada sin certificado y dispositivos.
- Ejecucion iniciada: baseline PMTiles/auditoria/cola aprobado, 1/11 puertas.
- Validacion de software: 137/137 pruebas y security scan aprobado.

## GATE 9.2 integrado - cartografia offline informativa

- Rama: `codex/gate-09-2-informative-cartography`.
- Build: `gate-09-2-informative-cartography-1`.
- PMTiles activo auditado con calles, lugares, POI, agua, suelo, edificios y
  limites reales disponibles en la fuente.
- Etiquetas priorizan `name:es`, luego `name` y `ref`; no se inventan nombres.
- POI rojos/celestes anonimos quedan ocultos; los identificados tienen leyenda
  y ficha consultable.
- Glyphs Noto Sans y sprite empaquetados localmente para operacion sin Internet.
- Selector de capas, densidad y busqueda local sobre teselas visibles.
- Pendiente: validacion tactil final en tablet y celular fisicos.

## GATE 9.3 integrado - mensajeria operativa y densidad funcional

- Rama: `codex/gate-09-2-informative-cartography` (cambios locales posteriores).
- Build: `gate-09-3-operational-messaging-1`.
- Timeline flexible y estado vacio compacto, sin altura artificial.
- Compositor acoplado al timeline con prioridad, LoRa breve, adjuntos y envio.
- Busqueda local, filtros y estados de entrega visibles con semantica honesta.
- Borradores por conversacion y teclado tactil desplegable que no permanece
  abierto al abandonar Mensajes.
- Tablet conserva tres superficies; celular usa selector de panel para priorizar
  conversacion y compositor.
- Pendiente: validacion tactil final en tablet y celular fisicos.

## GATE 9.4 integrado - Video y Air verificables

- Rama: `codex/gate-09-2-informative-cartography` (cambios locales posteriores).
- Build estable: `gate-09-4-stability-checkpoint-1`.
- Video ya no muestra bitrate, latencia, resolucion, cifrado o grabacion demo
  como si fueran observaciones reales.
- Air simulado queda rotulado `DEMO`, con procedencia y fuera del mapa
  operacional; solo evidencia `LIVE` autorizada puede representarse alli.
- Estados reales envejecen a `STALE` y `LOST`; timestamps futuros se rechazan.
- LoRa mantiene bloqueo total de media y solo conserva fallback critico.
- Comandos fisicos, captura, grabacion y compartir permanecen bloqueados sin
  hardware, readiness, sesion y confirmacion autorizados.
- Checkpoint previo a GATE 10: controles de red sensibles protegidos contra
  doble toque, IDs de interfaz verificados, enlaces JavaScript/HTML validados y
  version de cliente, HTML y service worker sincronizada.
- Se retiraron estilos heredados de ruta y marcadores Air que ya no representan
  entidades operativas.
- Validacion: 208/208 pruebas aprobadas y security scan aprobado.
- Pendiente: validacion con camara y adaptador Air fisicos autorizados.
