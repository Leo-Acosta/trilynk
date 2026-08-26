# GATE 31 - Ensayo integral de despliegue

Estado: ensayo iniciado; baseline automatico aprobado; ejecucion fisica pendiente.

## Objetivo

Ejecutar una salida controlada con tablet y celular reales, GPS y brujula fisicos,
corte de la salida WAN, operacion offline, recuperacion de cola y recibo de un
central TAK expresamente autorizado.

La consola `DRL ENSAYO` conserva once puertas. Una puerta fisica no puede ser
aprobada por una captura automatica ni por datos rotulados como demo.

## Puertas

1. Baseline automatico de Core, PMTiles, auditoria y cola.
2. GPS real en tablet, con precision entre 1 y 200 metros.
3. Brujula real en tablet, con rumbo numerico y modo `SENSOR_REAL`.
4. Layout operativo completo en tablet.
5. GPS real en celular, con precision entre 1 y 200 metros.
6. Layout operativo completo en celular.
7. Corte WAN controlado, conservando LAN y acceso al Core local.
8. Creacion de operaciones locales durante el corte.
9. Recuperacion automatica sin perdida, duplicados, conflictos ni fallos.
10. Recibo TAK con central `CENTRAL_READY`, receipt e idempotency key.
11. Integridad final automatica de auditoria y cola.

## Secuencia segura

1. Con todos los equipos en la LAN operativa, iniciar el ensayo y ejecutar los
   controles automaticos.
2. En exterior y con vista suficiente del cielo, activar GPS en cada dispositivo.
   Verificar coordenadas, precision, timestamp y marcador sobre PMTiles.
3. En la tablet, activar la brujula y comprobar giros fisicos en varios rumbos.
4. Revisar MAPA, PLAN, MENSAJES y SOS en orientacion horizontal y vertical.
5. Cortar solo la salida WAN del router de prueba. No apagar la LAN ni la
   interfaz que comunica los dispositivos con Core.
6. Crear registros, mensajes y una actualizacion de plan. Confirmar que quedan
   en la cola durable.
7. Restaurar WAN y ejecutar sincronizacion. Confirmar que no aparecen elementos
   `CONFLICT`, `FAILED` o `BLOCKED`.
8. Conectar exclusivamente al central TAK autorizado y capturar su recibo.
9. Ejecutar nuevamente los controles automaticos y cerrar el ensayo.

## Restriccion de acceso a dispositivos

Core permanece ligado a `<REDACTED_PRIVATE_IP>.1`. No se expone de forma indiscriminada a la
LAN. Para una prueba desde tablet/celular se necesita una puerta HTTPS autenticada
con certificado confiable para el nombre/IP usado y una lista explicita de
clientes autorizados. No se debe usar HTTP plano para geolocalizacion de navegador
ni publicar todas las rutas administrativas en `0.0.0.0`.

Antes de habilitar esa puerta se requieren:

- IP o nombre de la interfaz LAN del equipo Core;
- IP exacta de tablet y celular autorizados;
- certificado TLS y clave local, sin versionar;
- CA confiable en ambos dispositivos o certificados cliente si se adopta mTLS;
- puerto aprobado por el responsable de red.

### Puerta HTTPS portable

El gateway de campo se inicia en primer plano y falla cerrado si falta un dato:

```powershell
.\scripts\start-field-access.ps1 `
  -AllowedIps "<IP-TABLET>,<IP-CELULAR>" `
  -PfxPath "<CERTIFICADO-CON-SAN-PARA-<REDACTED_PRIVATE_IP>.pfx>" `
  -BindAddress "<REDACTED_PRIVATE_IP>" `
  -Port 9443
```

La clave PFX se solicita interactivamente y no se escribe en el repositorio.
Para mTLS, agregar `-ClientCaPath "<CA-CLIENTES.pem>"`. El certificado servidor
debe ser confiable en ambos dispositivos; no se deben ignorar advertencias TLS.

La puerta permite lecturas de la consola y solamente mutaciones necesarias para
el ensayo, sensores, mensajeria, mision, plan y sincronizacion. Las mutaciones
administrativas permanecen bloqueadas. Core sigue escuchando exclusivamente en
`<REDACTED_PRIVATE_IP>.1:8787`.

## Central TAK

La prueba externa requiere endpoint autorizado, CA, certificado y clave de
cliente, y opcionalmente pin SHA-256. Los secretos se configuran fuera del
repositorio. La ausencia de estos datos mantiene la puerta TAK pendiente y no
afecta la operacion offline.

## Criterio de cierre

GATE 31 solo se considera completado cuando las once puertas muestran `PASS` y
la consola registra el cierre. Las pruebas unitarias validan el contrato de
evidencia, pero no sustituyen la salida con hardware.

## Ejecucion actual

- Core: operativo en `<REDACTED_PRIVATE_IP>.1:8787`.
- Interfaz LAN detectada: `<REDACTED_PRIVATE_IP>/24`.
- PMTiles: `buenos-aires-argentina-10km.pmtiles` aprobado.
- Ensayo: `RUNNING`, 1 puerta aprobada y 10 pendientes.
- Dispositivos visibles: ninguno; deben conectarse a la misma LAN.
- Central: `LOCAL_ONLY`; falta endpoint y material mTLS autorizado.
- Validacion de software: 137/137 pruebas y security scan aprobados.
