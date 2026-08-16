# TRILYNK - Estado de continuidad

Actualizado: 2026-08-15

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

1. Cerrar GATE 4 y GATE 5 con GPS y brujula fisicos.
2. Implementar GATE 6 como contrato PNT con procedencia e incertidumbre.
3. Ejecutar en GATE 15 la matriz fisica pendiente del GATE 2 aprobado por software.
4. Mantener GATE 17 CONTINUUM en NO-GO hasta completar esos prerequisitos.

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
