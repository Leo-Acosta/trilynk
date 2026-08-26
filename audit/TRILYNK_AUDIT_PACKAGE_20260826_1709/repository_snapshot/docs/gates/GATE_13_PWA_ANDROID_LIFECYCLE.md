# GATE 13 - PWA privada y Android lifecycle

## Resultado

Estado: APROBADO SOFTWARE, validacion fisica pendiente.

Revision GATE 13.1: endurecimiento aprobado por software.

## PWA privada

- Manifest standalone, orientacion libre y lanzamiento sobre una instancia ya
  abierta.
- Instalacion iniciada por el operador, sin Play Store.
- Panel de lifecycle con red, contexto seguro, display, service worker y build.
- Shell offline versionado y activacion atomica controlada.
- Actualizacion bloqueada mientras exista trabajo operativo critico.
- Recuperacion de contexto no sensible con caducidad de 24 horas.
- PMTiles y solicitudes Range permanecen fuera del cache del shell.
- Los recursos versionados se resuelven por pathname para que el shell offline
  no falle por el parametro de build de HTML.
- El nucleo del shell es atomico; fuentes y sprites opcionales no impiden
  instalar una actualizacion valida.
- Solicitudes de otro origen no ingresan al cache local.

## Lifecycle web

- Estados ACTIVE, BACKGROUND, OFFLINE_ACTIVE, FROZEN y RESTORING.
- Persistencia del borrador de plan antes de suspender.
- Liberacion de listeners de brujula, PTT, microfono y llamadas al ocultar la
  aplicacion.
- Recarga unica y controlada cuando el nuevo worker toma control.
- Snapshot con version de esquema obligatoria y controlador idempotente para
  evitar listeners duplicados.

## Android

- Politica determinista para primer plano, segundo plano, Doze y reinicio.
- Sensores, audio y drenaje de red requieren sesion autenticada.
- Segundo plano suspende recursos por defecto.
- Seguimiento continuo futuro exige autorizacion, foreground service y
  notificacion visible.
- Orientacion vertical y horizontal permitida sin bloqueo global.
- Shell adaptativo: rail lateral en tablet y navegacion tactil compacta en
  celular vertical.
- La rotacion conserva vista y etapa no sensibles; no restaura SOS, mision
  activa, credenciales ni estados efimeros sin evidencia durable.
- Se elimino una propiedad Gradle obsoleta para reducir riesgo en futuras
  versiones de Android Gradle Plugin.

## Pendiente fisico

- Instalar la PWA por HTTPS en tablet y celular autorizados.
- Confiar una CA interna en ambos dispositivos.
- Probar rotacion, suspension, Doze, cierre forzado y recuperacion tras reinicio.
- Confirmar que GPS, brujula, microfono y cola durable recuperan su estado sin
  duplicar listeners ni acciones.
- Medir consumo de bateria y comportamiento del fabricante Android.
