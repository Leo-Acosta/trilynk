const endpoints = {
  session: "/v1/auth/session",
  login: "/v1/auth/login",
  logout: "/v1/auth/logout",
  missionMode: "/v1/security/mission-mode",
  report: "/v1/reports/mission",
  health: "/health",
  ip: "/v1/transport/status",
  lora: "/v1/lora/status",
  media: "/v1/media/status",
  mediaSessions: "/v1/media/sessions",
  chat: "/v1/chat/messages",
  mission: "/v1/mission/records",
  security: "/v1/security/status",
  air: "/v1/air/status",
  telemetry: "/v1/air/telemetry",
  airAudit: "/v1/air/audit",
  events: "/v1/events",
  outbox: "/v1/outbox"
};

let autoRefresh = true;
let refreshTimer = null;
let state = {};
let chatKindFilter = "";
let csrfToken = "";
let currentSession = null;

document.querySelectorAll(".nav-button").forEach((button) => {
  button.addEventListener("click", () => showView(button.dataset.view));
});
document.querySelectorAll("[data-chat-kind]").forEach((button) => {
  button.addEventListener("click", () => {
    chatKindFilter = button.dataset.chatKind;
    document.querySelectorAll("[data-chat-kind]").forEach((candidate) => {
      candidate.classList.toggle("is-active", candidate === button);
    });
    renderChat();
  });
});
document.getElementById("refresh").addEventListener("click", refresh);
document.getElementById("toggle-auto").addEventListener("click", toggleAuto);
document.getElementById("login-form").addEventListener("submit", login);
document.getElementById("logout").addEventListener("click", logout);
document.getElementById("lockdown-on").addEventListener("click", () => setMissionMode("LOCKED_DOWN"));
document.getElementById("lockdown-off").addEventListener("click", () => setMissionMode("NORMAL"));
document.getElementById("passphrase-form").addEventListener("submit", changeOperatorPassphrase);
document.getElementById("export-report").addEventListener("click", exportMissionReport);
document.getElementById("sos-form").addEventListener("submit", sendSos);
document.getElementById("chat-form").addEventListener("submit", sendChatMessage);
document.getElementById("mission-record-form").addEventListener("submit", addMissionRecord);
document.getElementById("open-chat").addEventListener("click", focusChat);
document.getElementById("quick-text").addEventListener("click", sendQuickText);
document.getElementById("quick-audio").addEventListener("click", createAudioSession);
document.getElementById("quick-video").addEventListener("click", createVideoSession);
document.getElementById("browser-gps").addEventListener("click", addBrowserGpsRecord);
document.getElementById("air-move-form").addEventListener("submit", moveAir);
document.getElementById("air-rth").addEventListener("click", returnAirHome);
document.getElementById("air-forbidden").addEventListener("click", testForbiddenAirCommand);

showView("overview");
initialize();

async function initialize() {
  const session = await loadJson(endpoints.session, { silentAuth: true });
  if (session?.session) {
    setSession(session.session);
    await refresh();
    scheduleAutoRefresh();
    return;
  }
  showLogin();
}

async function refresh() {
  const entries = await Promise.all(
    Object.entries(endpoints)
      .filter(([key]) => !["login", "logout", "missionMode", "report"].includes(key))
      .map(async ([key, url]) => [key, await loadJson(url)])
  );
  state = Object.fromEntries(entries);
  if (state.session?.session) {
    setSession(state.session.session);
  }
  renderAll();
}

async function loadJson(url, { silentAuth = false } = {}) {
  const response = await fetch(url, { cache: "no-store" });
  if (response.status === 401) {
    clearSession();
    if (!silentAuth) {
      toast("Sesion requerida o expirada");
    }
    return { error: response.status, url };
  }
  if (!response.ok) {
    return { error: response.status, url };
  }
  return response.json();
}

function renderAll() {
  renderSession();
  renderNode();
  renderSummary();
  renderTransportList();
  renderAirFacts();
  renderSessions();
  renderCounters();
  renderChat();
  renderMissionMap();
  renderSecurity();
  renderAudit();
  renderEvents();
}

function renderSession() {
  const label = currentSession
    ? `${currentSession.username} · ${currentSession.role}`
    : "Sin sesion";
  document.getElementById("operator-chip").textContent = label;
}

function renderCounters() {
  document.getElementById("chat-count").textContent = String(state.chat?.messages?.length ?? 0);
  document.getElementById("mission-count").textContent = String(state.mission?.records?.length ?? 0);
  document.getElementById("media-count").textContent = String(state.mediaSessions?.sessions?.length ?? 0);
}

function renderNode() {
  document.getElementById("node-dot").classList.toggle("ok", state.health?.status === "ok");
  document.getElementById("node-label").textContent = state.health?.status === "ok" ? "Nodo activo" : "Sin conexion";
  renderFacts("node-status", {
    Estado: state.health?.status ?? "--",
    Nodo: state.health?.nodeId ?? "--",
    Rol: state.health?.role ?? "--",
    Externo: state.health?.externalConnections ? "Si" : "No"
  });
}

function renderSummary() {
  document.getElementById("ip-chip").textContent = state.ip?.status ?? "--";
  document.getElementById("ip-detail").textContent = state.ip?.transportId ?? "Transporte principal";
  document.getElementById("lora-chip").textContent = state.lora?.status ?? "--";
  document.getElementById("media-chip").textContent = state.media?.pttAudio ?? "--";
  document.getElementById("air-chip").textContent = state.air?.mode ?? "--";
  document.getElementById("air-detail").textContent = state.air?.realHardwareConnected ? "Hardware real" : "Sin hardware real";
  document.getElementById("security-chip").textContent = state.security?.firewall?.mode ?? "--";
}

function renderSecurity() {
  const firewall = state.security?.firewall ?? {};
  const control = state.security?.control ?? {};
  const integrity = state.security?.auditIntegrity ?? {};
  renderFacts("security-facts", {
    Modo: firewall.mode ?? "--",
    "Modo mision": control.missionMode ?? "--",
    "Sesion CSRF": csrfToken ? "Activo" : "No disponible",
    "Auditoria": integrity.ok ? `Integra (${integrity.entries})` : "Revisar",
    Hosts: (firewall.allowedHosts ?? []).join(", "),
    Metodos: (firewall.allowedMethods ?? []).join(", "),
    "Rate limit": `${firewall.maxRequestsPerMinute ?? "--"} req/min`
  });
  renderOperators(state.security?.operators ?? []);
  const audit = state.security?.recentAudit ?? [];
  renderItemList("security-audit", audit.slice(0, 8), (entry) => `
    <div class="item">
      <div class="item-head">
        <strong>${escapeHtml(entry.event)}</strong>
        <span class="badge ${entry.event === "request_blocked" ? "bad" : "ok"}">${escapeHtml(entry.reason ?? "allowed")}</span>
      </div>
      <div>${escapeHtml(entry.method ?? "--")} ${escapeHtml(entry.path ?? "--")}</div>
      <small>${escapeHtml(entry.at)} · ${escapeHtml(entry.remote ?? "--")}</small>
    </div>
  `);
}

function renderOperators(operators) {
  renderItemList("operator-list", operators, (operator) => `
    <div class="item">
      <div class="item-head">
        <strong>${escapeHtml(operator.username)}</strong>
        <span class="badge ${operator.lockedUntil ? "bad" : "ok"}">${escapeHtml(operator.role)}</span>
      </div>
      <div>Sesiones: ${escapeHtml(String(operator.activeSessions ?? 0))}</div>
      <div>Permisos: ${escapeHtml((operator.permissions ?? []).join(", "))}</div>
      ${operator.lockedUntil ? `<div>Bloqueado hasta: ${escapeHtml(operator.lockedUntil)}</div>` : ""}
    </div>
  `);
}

function renderTransportList() {
  const transports = [
    {
      name: "HaLow/IP",
      status: state.ip?.status,
      detail: state.ip?.type,
      badge: "ok",
      caps: state.ip?.capabilities
    },
    {
      name: "LoRa",
      status: state.lora?.status,
      detail: `${state.lora?.maxPayloadBytes ?? "--"} bytes max`,
      badge: "warn",
      caps: state.lora?.capabilities
    },
    {
      name: "Multimedia",
      status: state.media?.pttAudio,
      detail: `Permitidos: ${(state.media?.allowedTransports ?? []).join(", ")}`,
      badge: "ok",
      caps: { videoCall: state.media?.videoCall, droneVideo: state.media?.droneVideo }
    }
  ];
  document.getElementById("transport-list").innerHTML = transports.map(renderTransport).join("");
}

function renderAirFacts() {
  const telemetry = state.telemetry?.telemetry ?? {};
  renderFacts("air-facts", {
    Vehiculo: telemetry.vehicleId ?? "--",
    Modo: telemetry.mode ?? "--",
    Armado: telemetry.armed ? "Si" : "No",
    Bateria: telemetry.batteryPercent == null ? "--" : `${telemetry.batteryPercent}%`,
    Posicion: telemetry.point ? `${telemetry.point.lat}, ${telemetry.point.lon}, ${telemetry.point.alt} m` : "--",
    Actualizado: telemetry.lastUpdatedAt ?? "--"
  });
}

function renderSessions() {
  const sessions = state.mediaSessions?.sessions ?? [];
  renderItemList("media-sessions", sessions, (session) => `
    <div class="item">
      <div class="item-head">
        <strong>${escapeHtml(session.kind)}</strong>
        <span class="badge ${session.status === "REJECTED" ? "bad" : "ok"}">${escapeHtml(session.status)}</span>
      </div>
      <div>Operador: ${escapeHtml(session.operatorId)}</div>
      <div>Transporte: ${escapeHtml(session.transportType)}</div>
      ${session.rejectReason ? `<div>Motivo: ${escapeHtml(session.rejectReason)}</div>` : ""}
    </div>
  `);
}

function renderChat() {
  const messages = (state.chat?.messages ?? [])
    .filter((message) => !chatKindFilter || message.kind === chatKindFilter);
  renderItemList("chat-messages", messages, (message) => `
    <div class="chat-message ${message.priority === "P0_EMERGENCY" ? "urgent" : ""}">
      <strong>${escapeHtml(message.sender)} · ${escapeHtml(message.kind ?? "TEXT")}</strong>
      <div>${escapeHtml(message.text)}</div>
      <small>${escapeHtml(message.channel)} · ${escapeHtml(message.priority ?? "--")} · ${escapeHtml(message.transport ?? "--")} · ${escapeHtml(message.status ?? "--")} · ${escapeHtml(message.createdAt)}</small>
    </div>
  `);
}

function renderMissionMap() {
  const map = document.getElementById("mission-map");
  map.querySelectorAll(".map-point,.map-label").forEach((node) => node.remove());
  const records = state.mission?.records ?? [];
  for (const record of records) {
    const point = document.createElement("div");
    point.className = `map-point ${mapPointClass(record)}`;
    const x = ((record.lon + 180) / 360) * 100;
    const y = ((90 - record.lat) / 180) * 100;
    point.style.left = `${x}%`;
    point.style.top = `${y}%`;
    const label = document.createElement("div");
    label.className = "map-label";
    label.textContent = record.label;
    label.style.left = `${x}%`;
    label.style.top = `${y}%`;
    map.append(point, label);
  }
}

function renderAudit() {
  const audit = state.airAudit?.audit ?? [];
  renderItemList("air-audit", audit, (entry) => `
    <div class="item">
      <div class="item-head">
        <strong>${escapeHtml(entry.commandType)}</strong>
        <span class="badge ${entry.accepted ? "ok" : "bad"}">${entry.accepted ? "ACEPTADO" : "RECHAZADO"}</span>
      </div>
      <div>${escapeHtml(entry.at)}</div>
      ${entry.reason ? `<div>Motivo: ${escapeHtml(entry.reason)}</div>` : ""}
    </div>
  `);
}

function renderEvents() {
  const events = state.events?.events ?? [];
  const outbox = state.outbox?.outbox ?? [];
  renderItemList("events", events, (event) => `
    <div class="item">
      <div class="item-head">
        <strong>${escapeHtml(event.id)}</strong>
        <span class="badge">${escapeHtml(event.source ?? "local")}</span>
      </div>
      <div>Hash: ${escapeHtml(event.hash ?? "--")}</div>
      <div>Recibido: ${escapeHtml(event.receivedAt ?? "--")}</div>
    </div>
  `);
  renderItemList("outbox", outbox, (entry) => `
    <div class="item">
      <div class="item-head">
        <strong>${escapeHtml(entry.id)}</strong>
        <span class="badge warn">${escapeHtml(entry.status ?? "PENDING")}</span>
      </div>
      <div>Evento: ${escapeHtml(entry.eventId ?? "--")}</div>
      <div>Prioridad: ${escapeHtml(entry.priority ?? "--")}</div>
    </div>
  `);
}

function renderFacts(id, facts) {
  const target = document.getElementById(id);
  target.innerHTML = Object.entries(facts)
    .map(([key, value]) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(String(value))}</dd>`)
    .join("");
}

function renderTransport(item) {
  return `
    <article class="item">
      <div class="item-head">
        <strong>${escapeHtml(item.name)}</strong>
        <span class="badge ${item.badge}">${escapeHtml(item.status ?? "--")}</span>
      </div>
      <div>${escapeHtml(item.detail ?? "--")}</div>
      <small>${escapeHtml(compactCaps(item.caps))}</small>
    </article>
  `;
}

function renderItemList(id, list, mapper) {
  document.getElementById(id).innerHTML = list.length === 0 ?
    '<div class="item"><span class="badge">Sin registros</span></div>' :
    list.map(mapper).join("");
}

async function sendSos(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const response = await postJson("/v1/lora/send", {
    envelope: {
      priority: "P0_EMERGENCY",
      contentType: "text/plain",
      payload: form.get("text")
    },
    message: {
      kind: "SOS",
      id: `sos-${Date.now()}`,
      ts: new Date().toISOString(),
      lat: Number(form.get("lat")),
      lon: Number(form.get("lon")),
      text: form.get("text")
    }
  });
  toast(response.accepted ? "SOS LoRa simulado aceptado" : `SOS rechazado: ${response.error}`);
  await refresh();
}

async function createPttSession(event) {
  event?.preventDefault();
  const response = await postJson("/v1/media/sessions", {
    kind: "PTT_AUDIO",
    operatorId: operatorId(),
    transportType: "HALOW_IP"
  });
  toast(response.session?.status === "REJECTED" ? `PTT rechazado: ${response.session.rejectReason}` : "Sesion PTT creada");
  await refresh();
}

async function createAudioSession() {
  await createPttSession();
  await postJson("/v1/chat/messages", {
    sender: operatorId(),
    text: "Solicitud PTT señalizada por IP",
    channel: "mission",
    kind: "AUDIO_SIGNAL",
    priority: "P2_OPERATIONAL",
    transport: "HALOW_IP",
    attachment: { media: "audio", status: "signaling-only" }
  });
  await refresh();
}

async function createVideoSession() {
  const response = await postJson("/v1/media/sessions", {
    kind: "VIDEO_CALL",
    operatorId: operatorId(),
    transportType: "HALOW_IP"
  });
  await postJson("/v1/chat/messages", {
    sender: operatorId(),
    text: "Solicitud de video señalizada por IP",
    channel: "mission",
    kind: "VIDEO_SIGNAL",
    priority: "P2_OPERATIONAL",
    transport: "HALOW_IP",
    attachment: { media: "video", status: "signaling-only" }
  });
  toast(response.session?.status === "REJECTED" ? `Video rechazado: ${response.session.rejectReason}` : "Sesion video señalizada");
  await refresh();
}

function focusChat() {
  document.querySelector("#chat-form input[name='text']").focus();
  toast("Chat listo para escribir");
}

async function sendQuickText() {
  await postJson("/v1/chat/messages", {
    sender: operatorId(),
    text: "Mensaje rapido: estado operativo confirmado",
    channel: "mission",
    kind: "TEXT",
    priority: "P2_OPERATIONAL",
    transport: "HALOW_IP"
  });
  toast("Mensaje rapido enviado");
  await refresh();
}

async function sendChatMessage(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const text = String(form.get("text") ?? "").trim();
  if (!text) {
    toast("Escribi un mensaje antes de enviar");
    return;
  }
  await postJson("/v1/chat/messages", {
    sender: operatorId(),
    text,
    channel: "mission",
    kind: "TEXT",
    priority: form.get("priority"),
    transport: "HALOW_IP"
  });
  event.currentTarget.reset();
  toast("Mensaje enviado");
  await refresh();
}

async function addMissionRecord(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  await postJson("/v1/mission/records", {
    label: form.get("label"),
    type: form.get("type"),
    lat: Number(form.get("lat")),
    lon: Number(form.get("lon")),
    source: "manual",
    note: "Registro manual de mision"
  });
  toast("Punto registrado en mapa");
  await refresh();
}

async function addBrowserGpsRecord() {
  if (!navigator.geolocation) {
    toast("GPS del navegador no disponible");
    return;
  }
  navigator.geolocation.getCurrentPosition(async (position) => {
    await postJson("/v1/mission/records", {
      label: "GPS navegador",
      type: "GPS",
      lat: position.coords.latitude,
      lon: position.coords.longitude,
      source: "browser-gps",
      note: `precision ${Math.round(position.coords.accuracy)} m`
    });
    toast("GPS del navegador registrado");
    await refresh();
  }, () => {
    toast("No se pudo obtener GPS del navegador");
  }, { enableHighAccuracy: true, timeout: 6000 });
}

async function moveAir(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const response = await postJson("/v1/air/commands", {
    type: "SET_SIMULATED_POSITION",
    mode: "SIMULATED",
    confirmation: true,
    reason: "Actualizacion manual desde consola",
    point: {
      lat: Number(form.get("lat")),
      lon: Number(form.get("lon")),
      alt: Number(form.get("alt"))
    }
  });
  toast(response.accepted ? "Air simulado actualizado" : `Air rechazado: ${response.auditEntry?.reason}`);
  await refresh();
}

async function returnAirHome() {
  const response = await postJson("/v1/air/commands", {
    type: "RETURN_TO_HOME_SIMULATED",
    mode: "SIMULATED",
    confirmation: true,
    reason: "Retorno simulado solicitado por operador"
  });
  toast(response.accepted ? "Air retorno a home simulado" : "Return to home rechazado");
  await refresh();
}

async function testForbiddenAirCommand() {
  const response = await postJson("/v1/air/commands", {
    type: "PAYLOAD_RELEASE",
    mode: "SIMULATED",
    confirmation: true,
    reason: "Prueba controlada de bloqueo"
  });
  toast(response.accepted ? "Comando aceptado inesperadamente" : `Bloqueado correctamente: ${response.auditEntry?.reason}`);
  await refresh();
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(csrfToken ? { "x-csrf-token": csrfToken } : {})
    },
    body: JSON.stringify(body)
  });
  if (response.status === 401) {
    clearSession();
    toast("Sesion expirada");
  }
  if (response.status === 403) {
    toast("Accion bloqueada por seguridad o rol");
  }
  if (response.status === 423) {
    toast("Modo mision cerrada activo");
  }
  return response.json();
}

async function login(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const response = await fetch(endpoints.login, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username: form.get("username"),
      passphrase: form.get("passphrase")
    })
  });
  const body = await response.json();
  if (!response.ok) {
    toast("Credenciales locales invalidas");
    return;
  }
  setSession(body.session);
  event.currentTarget.reset();
  hideLogin();
  toast("Sesion iniciada");
  await refresh();
  scheduleAutoRefresh();
}

async function logout() {
  await postJson(endpoints.logout, {});
  clearSession();
  showLogin();
  toast("Sesion cerrada");
}

function setSession(session) {
  currentSession = session;
  csrfToken = session.csrfToken ?? csrfToken;
  hideLogin();
  renderSession();
}

function clearSession() {
  currentSession = null;
  csrfToken = "";
  showLogin();
  renderSession();
}

function showLogin() {
  document.getElementById("login-screen").classList.remove("is-hidden");
}

function hideLogin() {
  document.getElementById("login-screen").classList.add("is-hidden");
}

function operatorId() {
  return currentSession?.username ?? "operator";
}

async function setMissionMode(mode) {
  const reason = mode === "LOCKED_DOWN"
    ? window.prompt("Motivo para cerrar la mision", "Sospecha o emergencia operativa")
    : window.prompt("Motivo para volver a modo normal", "Condicion normal restaurada");
  if (!reason) return;
  const response = await postJson(endpoints.missionMode, { mode, reason });
  toast(response.ok ? "Modo de mision actualizado" : `Modo rechazado: ${response.error}`);
  await refresh();
}

async function changeOperatorPassphrase(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const username = form.get("username");
  const passphrase = String(form.get("passphrase") ?? "");
  if (passphrase.length < 8) {
    toast("La clave local debe tener al menos 8 caracteres");
    return;
  }
  const response = await postJson(`/v1/security/operators/${encodeURIComponent(username)}/passphrase`, {
    passphrase
  });
  toast(response.ok ? "Clave local actualizada" : `Cambio rechazado: ${response.error}`);
  event.currentTarget.reset();
  await refresh();
}

async function exportMissionReport() {
  const report = await loadJson(endpoints.report);
  if (report.error) {
    toast("Reporte bloqueado por rol");
    return;
  }
  document.getElementById("report-preview").textContent = JSON.stringify(report, null, 2);
  toast("Reporte generado en consola");
}

function showView(name) {
  const titles = {
    overview: ["Panel operativo", "Estado general del nodo y redes."],
    operations: ["Comunicaciones", "Chat, texto, audio, video y registros de mision."],
    air: ["TRILYNK Air", "Telemetria y comandos de simulacion."],
    logs: ["Eventos", "Registro local y cola de salida."]
  };
  document.querySelectorAll(".nav-button").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.view === name);
  });
  document.querySelectorAll(".view").forEach((view) => {
    view.classList.toggle("is-visible", view.id === `view-${name}`);
  });
  document.getElementById("view-title").textContent = titles[name][0];
  document.getElementById("view-subtitle").textContent = titles[name][1];
}

function toggleAuto() {
  autoRefresh = !autoRefresh;
  document.getElementById("toggle-auto").textContent = `Auto: ${autoRefresh ? "ON" : "OFF"}`;
  scheduleAutoRefresh();
}

function scheduleAutoRefresh() {
  if (refreshTimer) clearInterval(refreshTimer);
  if (autoRefresh) {
    refreshTimer = setInterval(refresh, 10000);
  }
}

function toast(message) {
  const target = document.getElementById("toast");
  target.textContent = message;
  target.classList.add("is-visible");
  setTimeout(() => target.classList.remove("is-visible"), 3200);
}

function compactCaps(caps = {}) {
  return Object.entries(caps)
    .filter(([, value]) => value === true || typeof value === "string")
    .map(([key, value]) => `${key}:${value}`)
    .join("  ");
}

function mapPointClass(record) {
  if (record.source === "browser-gps" || record.type === "GPS") return "browser";
  if (record.type === "HAZARD") return "hazard";
  if (record.type === "AIR") return "air";
  return "";
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[char]));
}
