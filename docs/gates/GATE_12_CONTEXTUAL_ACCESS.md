# GATE 12 - Acceso rapido contextual

## Resultado

- Panel contextual accesible para entidades seleccionadas en el mapa.
- Capacidades derivadas de identidad, tipo, estado, procedencia, rol y ruta de
  comunicaciones; no se habilitan acciones por apariencia visual.
- Evidencia compacta de estado, fuente, PNT y transporte antes de actuar.
- Acceso a ubicacion, mensaje, llamada, archivo, tarea, SOS y cierre con una
  explicacion visible cuando una capacidad no esta disponible.
- El primer toque nunca inicia una llamada, envia un archivo, asigna una tarea
  ni transmite una alerta. Abre el flujo correspondiente para confirmacion.
- Navegacion por teclado, cierre con Escape, devolucion de foco y semantica de
  dialogo para tecnologias de asistencia.
- Presentacion lateral en escritorio y hoja inferior tactil en celular.

## Politica de transporte

- Con una ruta IP disponible, una entidad OPERATOR verificable puede habilitar
  llamada y mensajeria segun identidad y permisos.
- En modo solo LoRa se bloquean llamada y archivo, y se ofrece texto breve y el
  acceso al flujo SOS protegido con explicacion visible.
- Una entidad PLAN o SIMULATION nunca se trata como interlocutor vivo.
- Las acciones sobre la propia identidad se limitan para evitar llamadas o
  mensajes accidentales a la misma sesion.

## Limites honestos

- La asignacion de tareas permanece deshabilitada hasta que exista un modulo de
  tareas persistente, autorizado y auditable.
- La apertura del flujo SOS no transmite una alerta por si sola.
- La disponibilidad visual de una accion no demuestra entrega externa ni
  conectividad con un central.

## Validacion pendiente

- Ensayo tactil en tablet y celular fisicos.
- Revision con lector de pantalla real.
- Seleccion de dos operadores con telemetria GPS/CoT autorizada y llamada LAN.
- Verificacion de cambio de capacidad durante perdida y recuperacion de enlace.

