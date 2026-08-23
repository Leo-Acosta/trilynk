export const CONTEXT_ACTION_IDS = Object.freeze({
  LOCATION: "VIEW_LOCATION",
  MESSAGE: "MESSAGE",
  CALL: "CALL",
  FILE: "FILE",
  TASK: "TASK",
  SOS: "SOS",
  CLOSE: "CLOSE"
});

const CONTACT_TYPES = new Set(["OPERATOR", "TEAM"]);
const LIVE_CONTACT_STATES = new Set(["LIVE", "STALE", "LOST", "OFFLINE"]);
const AVAILABLE_STATES = new Set(["AVAILABLE", "CONNECTED", "ONLINE", "ACTIVE"]);

export function deriveContextCapabilities({
  entity = null,
  session = null,
  links = {},
  taskModuleAvailable = false
} = {}) {
  const permissions = new Set(session?.permissions ?? []);
  const role = session?.role ?? "operator";
  const ipAvailable = AVAILABLE_STATES.has(String(links.ip ?? "").toUpperCase());
  const loraAvailable = AVAILABLE_STATES.has(String(links.lora ?? "").toUpperCase());
  const loraOnly = loraAvailable && !ipAvailable;
  const validLocation = validCoordinate(entity?.lat, entity?.lon);
  const contact = CONTACT_TYPES.has(entity?.type) && LIVE_CONTACT_STATES.has(entity?.status);
  const authenticatedPeer = entity?.type === "OPERATOR" && entity?.source !== "PLAN" && entity?.source !== "SIMULATION";
  const self = authenticatedPeer && entity?.name === session?.username;
  const canChat = permissions.has("chat:send");
  const canSignal = permissions.has("media:signal");
  const canSos = permissions.has("lora:sos");
  const canAssign = ["supervisor", "admin"].includes(role);

  return {
    context: {
      entityId: entity?.id ?? null,
      entityName: entity?.name ?? "Sin seleccion",
      entityType: entity?.type ?? "NONE",
      entityStatus: entity?.status ?? "UNAVAILABLE",
      transportMode: loraOnly ? "LORA_ONLY" : ipAvailable ? "IP_AVAILABLE" : loraAvailable ? "LORA_AVAILABLE" : "OFFLINE"
    },
    actions: [
      action(CONTEXT_ACTION_IDS.LOCATION, "Ver ubicacion y confianza", validLocation,
        validLocation ? locationDetail(entity) : "La entidad no tiene coordenadas verificables."),
      action(CONTEXT_ACTION_IDS.MESSAGE, loraOnly ? "Mensaje breve LoRa" : "Enviar mensaje", contact && canChat && (ipAvailable || loraAvailable),
        !contact ? "Disponible para operadores o equipos con identidad operacional."
          : !canChat ? "El rol actual no puede enviar mensajes."
            : !(ipAvailable || loraAvailable) ? "No hay transporte disponible; el compositor conservara el borrador local."
              : loraOnly ? "Solo texto breve; audio, video y archivos quedan bloqueados." : "Abre el compositor sin enviar automaticamente."),
      action(CONTEXT_ACTION_IDS.CALL, "Llamar por IP", authenticatedPeer && !self && canSignal && ipAvailable,
        !authenticatedPeer ? "Requiere un operador autenticado con procedencia verificable."
          : self ? "No se puede llamar al operador de esta sesion."
            : !canSignal ? "El rol actual no puede negociar medios."
              : !ipAvailable ? "Llamadas bloqueadas: LoRa no transporta audio." : "WebRTC autenticado; requiere microfono y confirmacion."),
      action(CONTEXT_ACTION_IDS.FILE, "Enviar archivo seguro", contact && canChat && ipAvailable,
        !contact ? "Requiere un operador o equipo identificable."
          : !canChat ? "El rol actual no puede transferir adjuntos."
            : !ipAvailable ? "Archivos bloqueados: LoRa no admite esta capacidad." : "Abre el selector; SHA-256 y cola durable permanecen activos."),
      action(CONTEXT_ACTION_IDS.TASK, "Asignar tarea", Boolean(entity) && canAssign && taskModuleAvailable,
        !canAssign ? "Solo supervisor o admin puede asignar tareas."
          : !taskModuleAvailable ? "Modulo de tareas aun no implementado; no se simula la asignacion." : "Requiere confirmacion antes de publicar."),
      action(CONTEXT_ACTION_IDS.SOS, "Abrir gestion SOS", canSos && loraAvailable,
        !canSos ? "El rol actual no puede iniciar el flujo SOS."
          : !loraAvailable ? "LoRa no esta disponible; revise transportes antes de abrir el flujo." : "Solo abre el flujo protegido; no transmite ninguna alerta."),
      action(CONTEXT_ACTION_IDS.CLOSE, "Cerrar sin accion", true, "Cierra este panel sin modificar la mision.")
    ]
  };
}

function action(id, label, enabled, detail) {
  return { id, label, enabled: Boolean(enabled), detail };
}

function validCoordinate(lat, lon) {
  const latitude = Number(lat);
  const longitude = Number(lon);
  return Number.isFinite(latitude) && Number.isFinite(longitude) && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
}

function locationDetail(entity) {
  const accuracy = entity?.accuracy == null ? "precision no informada" : `precision ${Math.round(Number(entity.accuracy))} m`;
  const confidence = entity?.confidence?.label ?? "NINGUNA";
  return `${Number(entity.lat).toFixed(6)}, ${Number(entity.lon).toFixed(6)} · ${accuracy} · PNT ${confidence}`;
}
