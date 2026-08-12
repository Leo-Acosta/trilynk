const endpoints = {
  session: "/v1/auth/session",
  login: "/v1/auth/login",
  logout: "/v1/auth/logout",
  missionConfig: "/v1/mission/config",
  missionValidate: "/v1/mission/config/validate",
  missionActivate: "/v1/mission/config/activate",
  missionPlan: "/v1/mission/plan",
  missionPlanValidate: "/v1/mission/plan/validate",
  missionPlanPublish: "/v1/mission/plan/publish-cot",
  missionMode: "/v1/security/mission-mode",
  report: "/v1/reports/mission",
  operationExport: "/v1/reports/operation-export",
  operationHistory: "/v1/reports/operation-export/history",
  operationVerify: "/v1/reports/operation-export/verify",
  operationRetention: "/v1/reports/operation-export/retention/apply",
  health: "/health",
  ip: "/v1/transport/status",
  lora: "/v1/lora/status",
  media: "/v1/media/status",
  mediaSessions: "/v1/media/sessions",
  chat: "/v1/chat/messages",
  mission: "/v1/mission/records",
  security: "/v1/security/status",
  modules: "/v1/modules/status",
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
let airEnduranceSnapshot = null;
let lastOperationExport = null;
let selectedOperationExport = null;
let lastVerifiedOperation = null;
const mapAdapter = createDemoMapAdapter("mission-map");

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
document.getElementById("operation-export").addEventListener("click", exportOperationPackage);
document.getElementById("operation-verify").addEventListener("click", verifyOperationPackage);
document.getElementById("operation-open-manifest").addEventListener("click", openOperationManifest);
document.getElementById("operation-download-package").addEventListener("click", downloadOperationPackage);
document.getElementById("operation-copy-sha").addEventListener("click", copyOperationSha);
document.getElementById("operation-delete-package").addEventListener("click", deleteOperationPackage);
document.getElementById("operation-refresh-history").addEventListener("click", refreshOperationHistory);
document.getElementById("operation-apply-retention").addEventListener("click", applyOperationRetention);
document.getElementById("sos-form").addEventListener("submit", sendSos);
document.getElementById("sos-form-secondary").addEventListener("submit", sendSos);
document.getElementById("sos-open-map").addEventListener("click", () => showView("overview"));
document.getElementById("sos-fill-gps").addEventListener("click", fillSosDemoGps);
document.getElementById("sos-cancel").addEventListener("click", cancelSosVisual);
document.getElementById("chat-form").addEventListener("submit", sendChatMessage);
document.getElementById("mission-record-form").addEventListener("submit", addMissionRecord);
document.getElementById("open-chat").addEventListener("click", focusChat);
document.getElementById("quick-text").addEventListener("click", sendQuickText);
document.getElementById("quick-audio").addEventListener("click", createAudioSession);
document.getElementById("quick-video").addEventListener("click", createVideoSession);
document.getElementById("quick-audio-video").addEventListener("click", createAudioSession);
document.getElementById("quick-video-map").addEventListener("click", openVideoOnMap);
document.getElementById("video-start-session").addEventListener("click", createVideoSession);
document.getElementById("video-open-map").addEventListener("click", openVideoOnMap);
document.getElementById("video-reconnect").addEventListener("click", verifyVideoLink);
document.getElementById("browser-gps").addEventListener("click", addBrowserGpsRecord);
document.getElementById("config-save").addEventListener("click", saveMissionDraft);
document.getElementById("config-validate").addEventListener("click", validateMissionConfig);
document.getElementById("config-activate").addEventListener("click", activateMissionConfig);
document.getElementById("plan-save").addEventListener("click", saveMissionPlan);
document.getElementById("plan-validate").addEventListener("click", validateMissionPlan);
document.getElementById("plan-publish").addEventListener("click", publishMissionPlanCot);
document.getElementById("air-move-form").addEventListener("submit", moveAir);
document.getElementById("air-rth").addEventListener("click", returnAirHome);
document.getElementById("air-forbidden").addEventListener("click", testForbiddenAirCommand);
document.querySelectorAll(".touch-keyboard button").forEach((button) => {
  button.addEventListener("click", () => handleTouchKeyboard(button));
});

showView("overview");
initialize();
setInterval(tickAirEnduranceClock, 1000);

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
        .filter(([key]) => ![
          "login",
          "logout",
          "missionValidate",
          "missionActivate",
          "missionPlanValidate",
          "missionPlanPublish",
          "missionMode",
          "report",
          "operationExport",
          "operationVerify",
          "operationRetention"
        ].includes(key))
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
  renderTopStatus();
  renderNode();
  renderSummary();
  renderTransportList();
  renderAirFacts();
  renderSessions();
  renderCounters();
  renderChat();
  renderOperationalSummary();
  renderMissionConfig();
  renderPlan();
  renderVoiceStatus();
  renderVideoStatus();
  renderLinksStatus();
  renderModulesStatus();
  renderSosStatus();
  mapAdapter.render(state.mission?.records ?? []);
  renderSecurity();
  renderAudit();
  renderEvents();
  renderOperationHistory();
}

function renderSession() {
  const label = currentSession
    ? `${currentSession.username} / ${currentSession.role}`
    : "Sin sesion";
  document.getElementById("operator-chip").textContent = label;
}

function renderCounters() {
  document.getElementById("chat-count").textContent = String(state.chat?.messages?.length ?? 0);
  document.getElementById("mission-count").textContent = String(state.mission?.records?.length ?? 0);
  document.getElementById("media-count").textContent = String(state.mediaSessions?.sessions?.length ?? 0);
}

function renderOperationalSummary() {
  setText("op-record-count", String(state.mission?.records?.length ?? 0));
  setText("op-session-count", String(state.mediaSessions?.sessions?.length ?? 0));
  setText("op-event-count", String(state.events?.events?.length ?? 0));
  setText("op-air-status", state.air?.mode ?? "--");
  setText("map-record-status", `${state.mission?.records?.length ?? 0} REG`);
}

function renderMissionConfig() {
  const config = state.missionConfig?.config ?? {};
  const identity = config.identity ?? {};
  const area = config.area ?? {};
  const center = area.center ?? {};
  const timeZone = config.timeZone ?? {};
  setInputValue("config-name", identity.name ?? "OPERACION CONDOR 01");
  setInputValue("config-code", identity.code ?? "CONDOR-01");
  setInputValue("config-type", identity.operationType ?? "BUSQUEDA Y ASISTENCIA");
  setInputValue("config-description", identity.description ?? "Coordinacion y comunicaciones de campo");
  setInputValue("config-operator", currentSession ? `${currentSession.username} / ${currentSession.role}` : "Sin sesion");
  setInputValue("config-start-date", formatMissionDate(timeZone.startsAt));
  setInputValue("config-start-time", formatMissionTime(timeZone.startsAt));
  setInputValue("config-end-date", formatMissionDate(timeZone.endsAt));
  setInputValue("config-end-time", formatMissionTime(timeZone.endsAt));
  setInputValue("config-area-label", area.label ?? "SECTOR NORTE - DEMO");
  setInputValue("config-map-base", area.mapBase ?? "TOPOGRAFICO DEMO - NO MAPLIBRE");
  setInputValue("config-lat", center.lat == null ? "--" : Number(center.lat).toFixed(5));
  setInputValue("config-lon", center.lon == null ? "--" : Number(center.lon).toFixed(5));
  setInputValue("config-gps-source", area.gpsSource ?? "NAVEGADOR / DEMO, NO SENSOR FISICO");
  setText("config-status", config.status ?? "DRAFT");
  setText("config-operators-count", String(state.security?.operators?.length ?? "--"));
  setText("config-records-count", String(state.mission?.records?.length ?? "--"));
  setText("config-primary-link", config.networks?.primary ?? state.ip?.status ?? "--");
  setText("config-backup-link", config.networks?.backup ?? state.lora?.status ?? "--");
  setText("config-security-state", config.security?.mode ?? state.security?.firewall?.mode ?? "--");
  setText("config-note", missionConfigNote(config));
}

function renderPlan() {
  const plan = state.missionPlan?.plan ?? {};
  const metrics = plan.metrics ?? {};
  const waypoints = plan.waypoints ?? [];
  const validation = plan.validation ?? {};
  setText("plan-status-badge", plan.status ?? "PLAN");
  setText("plan-cot-ribbon", plan.lastCotUid ? `CoT: ${plan.lastCotUid.slice(0, 18)}...` : "CoT: NO PUBLICADO");
  setText("plan-name", `PLAN: ${plan.name ?? "RUTA NORTE"}`);
  setText("plan-distance", `${metrics.distanceKm ?? "8.6"} km`);
  setText("plan-time", formatMinutes(metrics.estimatedMinutes ?? 130));
  setText("plan-record-count", String(waypoints.length || Math.max(4, state.mission?.records?.length ?? 0)));
  setText("plan-elevation", `${metrics.elevationGainM ?? 420} m`);
  setText("plan-risk", metrics.risk ?? "MEDIO");
  setText("plan-users-state", `${state.security?.operators?.length ?? "--"} OPS`);
  setText("plan-relay-state", state.lora?.status ?? "--");
  setText("plan-link-state", state.ip?.status ?? "--");
  setText("plan-validation-state", validation.ok ? (plan.status ?? "VALIDATED") : "PEND.");
  setText("plan-note", plan.lastCotUid
    ? `Ultimo CoT publicado: ${plan.lastCotUid}`
    : plan.validation?.errors?.length
      ? `Pendiente: ${plan.validation.errors.join(", ")}`
      : "Plan persistente local. Validar antes de publicar CoT.");
  setHtml("plan-waypoint-list", waypoints.map((point, index) => `
    <div class="plan-list-item"><strong>${index + 1}</strong><span>${escapeHtml(point.label)}</span><small>${escapeHtml(point.role)}</small></div>
  `).join(""));
}

function renderVoiceStatus() {
  setText("voice-ip-state", state.ip?.status ?? "--");
  setText("voice-lora-state", state.lora?.status ?? "--");
  setText("voice-ptt-state", state.media?.pttAudio ?? "--");
  setText("voice-ack-state", state.chat?.messages?.length ? "REG." : "LOCAL");
  setText("voice-session-state", currentSession ? "ACTIVA" : "NO");
  setText("voice-csrf-state", csrfToken ? "ACTIVO" : "NO");
}

function renderVideoStatus() {
  const policy = state.media?.videoTransportPolicy ?? {};
  const primaryTransport = policy.primaryTransport ?? state.ip?.transportId ?? "HALOW/IP";
  const backupTransport = policy.backupTransport ?? "LORA_CONTROL";
  const ipAvailable = ["CONNECTED", "AVAILABLE"].includes(state.ip?.status);
  const loraFallback = Array.isArray(policy.loraFallback) ? policy.loraFallback.join("/") : "SOS/TEXTO/POS";
  const safeDegradation = Array.isArray(policy.safeDegradation) ? policy.safeDegradation.length : 0;
  const videoAllowed = state.media?.videoCall ? "PERMITIDO" : "NO";
  setText("video-link-state", state.ip?.status ?? "--");
  setText("video-backup-state", state.lora?.status ?? "--");
  setText("video-safe-state", policy.mode ?? (state.media?.videoCall ? "IP ONLY" : "BLOQUEADO"));
  setText("video-policy-ip", videoAllowed);
  setText("video-session-state", `${state.mediaSessions?.sessions?.length ?? 0} SES.`);
  setText("video-record-state", policy.mediaPlaneActive ? "REC LOCAL" : "REC LOCAL DEMO");
  setText("video-health-state", ipAvailable ? "DEMO ESTABLE" : "REVISAR");
  setText("video-route-state", `RUTA ${primaryTransport}`);
  setText("video-local-session", currentSession ? "ACTIVA" : "NO");
  setText("video-csrf-state", csrfToken ? "ACTIVO" : "NO");
  setText("video-ip-check", state.ip?.status ?? "--");
  setText("video-halow-lane", `${primaryTransport} ${state.ip?.status ?? "--"}`);
  setText("video-lora-lane", `${backupTransport} ${loraFallback}`);
  setText("video-halow-log", ipAvailable ? "OK" : "REV.");
  setText("video-log-time", new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }));
  setText("video-log-result", ipAvailable ? `OK/${safeDegradation} PASOS` : "DEGRADAR");
}

function renderLinksStatus() {
  const policy = state.media?.videoTransportPolicy ?? {};
  const ipAvailable = ["CONNECTED", "AVAILABLE"].includes(state.ip?.status);
  const loraAvailable = ["CONNECTED", "AVAILABLE"].includes(state.lora?.status);
  const primaryTransport = policy.primaryTransport ?? "HALOW_IP";
  const backupTransport = policy.backupTransport ?? "LORA_CONTROL_ONLY";
  const loraFallback = Array.isArray(policy.loraFallback) ? policy.loraFallback.join(" / ") : "SOS / TEXT / POSITION / ACK";
  const degradation = Array.isArray(policy.safeDegradation) ? policy.safeDegradation : [];
  const mediaPlane = policy.mediaPlaneActive ? "ACTIVO" : "SENAL ONLY";
  const health = ipAvailable && loraAvailable ? "RUTAS LISTAS" : ipAvailable ? "SIN RESPALDO" : "DEGRADAR";

  setText("links-health-state", health);
  setText("links-halow-state", state.ip?.status ?? "--");
  setText("links-lora-state", state.lora?.status ?? "--");
  setText("links-backhaul-state", (state.media?.allowedTransports ?? []).includes("BACKHAUL") ? "RESERVA" : "NO CONFIG.");
  setText("links-halow-latency", ipAvailable ? "42 ms DEMO" : "--");
  setText("links-halow-capacity", ipAvailable ? "8.4 Mbps DEMO" : "--");
  setText("links-halow-video", state.media?.videoCall ?? "--");
  setText("links-lora-payload", `${state.lora?.maxPayloadBytes ?? "--"} B`);
  setText("links-lora-fallback", loraFallback);
  setText("links-lora-video", (state.media?.disallowedTransports ?? []).includes("LORA") ? "BLOQ." : "REV.");
  setText("links-vpn-state", (state.media?.allowedTransports ?? []).includes("BACKHAUL") ? "RESERVA" : "NO EXT.");
  setText("links-video-primary", state.media?.videoCall ?? "--");
  setText("links-video-decision", policy.mode ?? "IP ONLY");
  setText("links-primary-route", primaryTransport);
  setText("links-backup-route", backupTransport);
  setText("links-media-plane", mediaPlane);
  setText("links-policy-state", policy.mode ?? "--");
  setText("links-firewall-state", state.security?.firewall?.mode ?? "--");
  setText("links-session-state", currentSession ? "ACTIVA" : "NO");
  setText("links-csrf-state", csrfToken ? "ACTIVO" : "NO");
  setText("links-log-time", new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }));
  setText("links-log-result", health);
  setText("links-ip-log", ipAvailable ? "OK" : "REV.");
  setText("links-lora-log", loraAvailable ? "OK" : "REV.");
  const halowMeter = document.getElementById("links-halow-meter");
  const loraMeter = document.getElementById("links-lora-meter");
  if (halowMeter) halowMeter.style.width = ipAvailable ? "86%" : "24%";
  if (loraMeter) loraMeter.style.width = loraAvailable ? "64%" : "18%";
  setHtml("links-degradation-list", degradation.length
    ? degradation.map((step, index) => `<span><strong>${index + 1}</strong>${escapeHtml(humanizePolicyStep(step))}</span>`).join("")
    : '<span><strong>0</strong>Sin politica reportada</span>');
}

function renderModulesStatus() {
  const modules = state.modules?.modules ?? [];
  const summary = state.modules?.summary ?? {};
  const policy = state.modules?.policy ?? {};
  setText("modules-installed-count", String(summary.installed ?? "--"));
  setText("modules-verified-count", String(summary.verified ?? "--"));
  setText("modules-blocked-count", String(summary.blocked ?? "--"));
  setText("modules-policy-mode", policy.installMode ?? "--");
  setText("modules-dynamic-state", policy.dynamicCodeExecution === false ? "BLOQ." : "REV.");
  setText("modules-unsigned-state", policy.unsignedPackagesAllowed === false ? "BLOQ." : "REV.");
  setText("modules-firewall-state", state.security?.firewall?.mode ?? "--");
  setText("modules-session-state", currentSession ? "ACTIVA" : "NO");
  setText("modules-required-protections", (policy.requiredProtections ?? []).map(humanizePolicyStep).join(" / ") || "--");
  setHtml("module-grid", modules.map(renderModuleCard).join("") || '<div class="item">Sin modulos reportados</div>');
  setHtml("module-blocked-reasons", (policy.blockedReasons ?? []).map((reason) =>
    `<span>${escapeHtml(humanizePolicyStep(reason))}</span>`
  ).join("") || '<span>Sin bloqueos</span>');
}

function renderSosStatus() {
  const missionRecords = state.mission?.records ?? [];
  const sosRecords = missionRecords.filter((record) => record.type === "SOS");
  setText("sos-session-state", currentSession ? "ACTIVA" : "NO");
  setText("sos-csrf-state", csrfToken ? "ACTIVO" : "NO");
  setText("sos-lora-capability", state.lora?.capabilities?.sos ? "ACTIVA" : "NO");
  setText("sos-lockdown-state", state.security?.control?.missionMode ?? "--");
  setText("sos-ip-state", state.ip?.status ?? "--");
  setText("sos-lora-state", state.lora?.status ?? "--");
  setText("sos-map-state", `${sosRecords.length} REG.`);
  setText("sos-payload-max", `${state.lora?.maxPayloadBytes ?? "--"} B`);
  setText("sos-active-state", sosRecords.length ? "SOS REG." : "ARMADO");
  renderItemList("sos-log", sosRecords.slice(-5).reverse(), (record) => `
    <div class="item">
      <div class="item-head">
        <strong>${escapeHtml(record.label ?? "SOS")}</strong>
        <span class="badge bad">P0</span>
      </div>
      <div>${escapeHtml(record.lat)}, ${escapeHtml(record.lon)}</div>
      <small>${escapeHtml(record.createdAt ?? record.ts ?? "--")}</small>
    </div>
  `);
}

async function saveMissionDraft() {
  const config = state.missionConfig?.config ?? {};
  const response = await postJson(endpoints.missionConfig, {
    identity: {
      ...(config.identity ?? {}),
      coordinator: operatorId()
    }
  }, { method: "PATCH" });
  toast(response.ok ? "Borrador de mision persistido" : `Mision no guardada: ${response.error}`);
  await refresh();
}

async function validateMissionConfig() {
  const response = await postJson(endpoints.missionValidate, {});
  toast(response.ok ? "Mision validada por backend" : `Validacion fallida: ${(response.validation?.errors ?? []).join(", ")}`);
  await refresh();
}

async function activateMissionConfig() {
  const response = await postJson(endpoints.missionActivate, {});
  toast(response.ok ? "Mision activa" : `Activacion rechazada: ${response.error}`);
  await refresh();
}

async function saveMissionPlan() {
  const plan = state.missionPlan?.plan ?? {};
  const response = await postJson(endpoints.missionPlan, {
    description: plan.description ?? "Ruta local de campo con cobertura tactica."
  }, { method: "PATCH" });
  toast(response.ok ? "Plan persistido en backend" : `Plan no guardado: ${response.error}`);
  await refresh();
}

async function validateMissionPlan() {
  const response = await postJson(endpoints.missionPlanValidate, {});
  toast(response.ok ? "Plan validado por backend" : `Plan invalido: ${(response.validation?.errors ?? []).join(", ")}`);
  await refresh();
}

async function publishMissionPlanCot() {
  const response = await postJson(endpoints.missionPlanPublish, {});
  toast(response.ok ? `CoT publicado: ${response.uid}` : `Publicacion rechazada: ${response.error}`);
  await refresh();
}

function renderModuleCard(module) {
  const verified = module.verified?.ok;
  return `
    <article class="module-card ${verified ? "is-verified" : "is-blocked"}">
      <div class="module-card-head">
        <span class="module-icon">${escapeHtml(module.status?.slice(0, 3) ?? "MOD")}</span>
        <div>
          <strong>${escapeHtml(module.name)}</strong>
          <small>${escapeHtml(module.description ?? "--")}</small>
        </div>
        <em>${escapeHtml(module.status ?? "--")}</em>
      </div>
      <div class="module-meta">
        <span>Version <strong>${escapeHtml(module.version ?? "--")}</strong></span>
        <span>Firma <strong>${module.signed ? "SI" : "NO"}</strong></span>
        <span>Hash <strong>${escapeHtml(module.sha256 ?? "--")}</strong></span>
      </div>
      <div class="module-permissions">${(module.permissions ?? []).map((permission) =>
        `<span>${escapeHtml(permission)}</span>`
      ).join("")}</div>
      <div class="module-verdict ${verified ? "ok" : "bad"}">
        ${verified ? "VERIFICADO" : "BLOQUEADO"} / ${escapeHtml(humanizePolicyStep(module.verified?.reason ?? module.blockedReason ?? "--"))}
      </div>
    </article>
  `;
}

function humanizePolicyStep(step) {
  const labels = {
    FREEZE_LAST_FRAME: "Congelar ultimo frame",
    STOP_MEDIA_PLANE: "Detener media",
    KEEP_LORA_CRITICAL_MESSAGES: "Mantener LoRa critico",
    LOG_LOCAL_EVENT: "Registrar evento local"
  };
  return labels[step] ?? String(step).replaceAll("_", " ");
}

function renderNode() {
  document.getElementById("node-dot").classList.toggle("ok", state.health?.status === "ok");
  document.getElementById("node-label").textContent = state.health?.status === "ok" ? "Nodo activo" : "Sin conexion";
  const facts = {
    Estado: state.health?.status ?? "--",
    Nodo: state.health?.nodeId ?? "--",
    Rol: state.health?.role ?? "--",
    Externo: state.health?.externalConnections ? "Si" : "No"
  };
  renderFacts("node-status", facts);
  renderFacts("node-status-secondary", facts);
}

function renderSummary() {
  document.getElementById("ip-chip").textContent = state.ip?.status ?? "--";
  document.getElementById("ip-detail").textContent = state.ip?.transportId ?? "Transporte principal";
  document.getElementById("lora-chip").textContent = state.lora?.status ?? "--";
  document.getElementById("media-chip").textContent = state.media?.pttAudio ?? "--";
  document.getElementById("air-chip").textContent = state.air?.mode ?? "--";
  document.getElementById("air-detail").textContent = state.air?.realHardwareConnected ? "Hardware real" : "Sin hardware real";
  setText("security-chip", state.security?.firewall?.mode ?? "--");
  setText("security-chip-summary", state.security?.firewall?.mode ?? "--");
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
      <small>${escapeHtml(entry.at)} / ${escapeHtml(entry.remote ?? "--")}</small>
    </div>
  `);
}

function renderTopStatus() {
  const now = new Date();
  setText("clock-chip", now.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }));
  setText("link-status", `${state.ip?.status ?? "--"} / ${state.lora?.status ?? "--"} / ${state.media?.pttAudio ?? "--"}`);
  setText("gps-status", "GPS DEMO");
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
  const html = transports.map(renderTransport).join("");
  setHtml("transport-list", html);
  setHtml("transport-list-secondary", html);
  setHtml("transport-list-links", html);
}

function renderAirFacts() {
  const telemetry = state.telemetry?.telemetry ?? {};
  const point = telemetry.point ?? {};
  const airStatus = state.air ?? {};
  const airPolicy = airStatus.policy ?? {};
  const linkPolicy = airPolicy.linkPolicy ?? {};
  const readiness = airStatus.readiness ?? {};
  const endurance = readiness.endurance ?? {};
  const connected = telemetry.connected ? "ENLACE" : "SIN ENLACE";
  renderFacts("air-facts", {
    Vehiculo: telemetry.vehicleId ?? "--",
    Modo: telemetry.mode ?? "--",
    Armado: telemetry.armed ? "Si" : "No",
    Bateria: telemetry.batteryPercent == null ? "--" : `${telemetry.batteryPercent}%`,
    Posicion: telemetry.point ? `${telemetry.point.lat}, ${telemetry.point.lon}, ${telemetry.point.alt} m` : "--",
    Actualizado: telemetry.lastUpdatedAt ?? "--"
  });
  setText("air-mode-chip", airStatus.realHardwareConnected ? "HARDWARE" : "SIMULADO");
  setText("air-flight-state", connected);
  setText("air-vehicle-id", telemetry.vehicleId ?? "--");
  setText("air-telemetry-mode", telemetry.mode ?? "--");
  setText("air-battery", telemetry.batteryPercent == null ? "--" : `${telemetry.batteryPercent}%`);
  airEnduranceSnapshot = buildEnduranceSnapshot(endurance);
  tickAirEnduranceClock();
  setText("air-endurance-source", endurance.source ? humanizePolicyStep(endurance.source) : "--");
  setText("air-total-clock", formatDuration(endurance.totalRemainingSeconds));
  setText("air-reserve-state", endurance.reserveState ? `${endurance.reserveState} / ${endurance.reservePercent}%` : "--");
  setText("air-altitude", point.alt == null ? "--" : `${point.alt} m`);
  setText("air-position", point.lat == null ? "--" : `${point.lat}, ${point.lon}`);
  setText("air-updated", telemetry.lastUpdatedAt ? new Date(telemetry.lastUpdatedAt).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }) : "--");
  setText("air-geofence-state", airStatus.geofence?.id ?? "--");
  setText("air-readiness-state", readiness.status ?? "--");
  setText("air-real-hardware", airStatus.realHardwareConnected ? "CONECT." : "NO");
  setText("air-auth-state", currentSession && csrfToken ? "ACTIVO" : "NO");
  setText("air-firewall-state", state.security?.firewall?.mode ?? "--");
  setText("air-ip-link", state.ip?.status ?? "--");
  setText("air-lora-link", state.lora?.status ?? "--");
  setText("air-video-link", state.media?.videoCall ?? "--");
  setText("air-seq-session", currentSession ? "OK" : "NO");
  setText("air-seq-csrf", csrfToken ? "OK" : "NO");
  setText("air-seq-geofence", airStatus.geofence?.id ? "OK" : "NO");
  setText("air-seq-hardware", airStatus.realHardwareConnected ? "CONECT." : "NO");
  setText("air-command-plane", airPolicy.commandPlane ?? "--");
  setText("air-control-primary", linkPolicy.controlPrimary ?? "--");
  setText("air-policy-fallback", linkPolicy.fallback ?? "--");
  setText("air-lora-media", linkPolicy.loraMedia === false ? "BLOQ." : "--");
  setHtml("air-allowed-commands", (airPolicy.allowedCommands ?? []).map((command) =>
    `<span>${escapeHtml(humanizePolicyStep(command))}</span>`
  ).join("") || '<span>Sin comandos</span>');
  setHtml("air-blocked-families", (airPolicy.blockedCommandFamilies ?? []).map((family) =>
    `<span>${escapeHtml(humanizePolicyStep(family))}</span>`
  ).join("") || '<span>Sin politica</span>');
  setText("air-recommended-action", readiness.recommendedAction ? humanizePolicyStep(readiness.recommendedAction) : "--");
  setHtml("air-readiness-checks", Object.entries(readiness.checks ?? {}).map(([name, ok]) =>
    `<span class="${ok ? "ok" : "bad"}"><strong>${ok ? "OK" : "NO"}</strong>${escapeHtml(humanizePolicyStep(name))}</span>`
  ).join("") || '<span class="bad"><strong>NO</strong>Sin diagnostico</span>');
  setHtml("air-readiness-reasons", (readiness.reasons ?? []).map((reason) =>
    `<span>${escapeHtml(humanizePolicyStep(reason))}</span>`
  ).join("") || '<span>Sin alertas de readiness</span>');
}

function formatDuration(seconds) {
  if (typeof seconds !== "number") return "--";
  const safeSeconds = Math.max(0, seconds);
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function buildEnduranceSnapshot(endurance) {
  if (typeof endurance.remainingSecondsToReserve !== "number") return null;
  return {
    receivedAtMs: Date.now(),
    secondsToReserve: endurance.remainingSecondsToReserve,
    reserveState: endurance.reserveState ?? "UNKNOWN"
  };
}

function tickAirEnduranceClock() {
  const target = document.getElementById("air-endurance-clock");
  if (!target) return;
  if (!airEnduranceSnapshot) {
    target.textContent = "--";
    target.classList.remove("is-reserve", "is-critical");
    return;
  }
  const elapsedSeconds = Math.floor((Date.now() - airEnduranceSnapshot.receivedAtMs) / 1000);
  const remaining = Math.max(0, airEnduranceSnapshot.secondsToReserve - elapsedSeconds);
  target.textContent = formatDuration(remaining);
  target.classList.toggle("is-reserve", airEnduranceSnapshot.reserveState === "RESERVE" || remaining <= 300);
  target.classList.toggle("is-critical", airEnduranceSnapshot.reserveState === "CRITICAL" || remaining <= 60);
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
      <strong>${escapeHtml(message.sender)} / ${escapeHtml(message.kind ?? "TEXT")}</strong>
      <div>${escapeHtml(message.text)}</div>
      <small>${escapeHtml(message.channel)} / ${escapeHtml(message.priority ?? "--")} / ${escapeHtml(message.transport ?? "--")} / ${escapeHtml(message.status ?? "--")} / ${escapeHtml(message.createdAt)}</small>
    </div>
  `);
}

function createDemoMapAdapter(mapId) {
  return {
    kind: "DEMO_TOPO_ADAPTER",
    render(records) {
      const map = document.getElementById(mapId);
      if (!map) return;
      map.querySelectorAll(".map-point,.map-label").forEach((node) => node.remove());
      const bounds = mapBounds(records);
      setText("map-lat-north", `LAT ${formatCoord(bounds.north)}`);
      setText("map-lat-south", `LAT ${formatCoord(bounds.south)}`);
      setText("map-lon-west", `LON ${formatCoord(bounds.west)}`);
      setText("map-lon-east", `LON ${formatCoord(bounds.east)}`);
      for (const record of records) {
        const point = document.createElement("div");
        point.className = `map-point ${mapPointClass(record)}`;
        const x = normalizeCoord(record.lon, bounds.west, bounds.east) * 100;
        const y = (1 - normalizeCoord(record.lat, bounds.south, bounds.north)) * 100;
        point.style.left = `${x}%`;
        point.style.top = `${y}%`;
        const label = document.createElement("div");
        label.className = "map-label";
        label.textContent = `${record.label} - ${formatCoord(record.lat)}, ${formatCoord(record.lon)}`;
        label.style.left = `${x}%`;
        label.style.top = `${y}%`;
        map.append(point, label);
      }
    }
  };
}

function mapBounds(records) {
  const fallbackLat = -34.6037;
  const fallbackLon = -58.3816;
  const lats = records.map((record) => Number(record.lat)).filter(Number.isFinite);
  const lons = records.map((record) => Number(record.lon)).filter(Number.isFinite);
  if (!lats.length || !lons.length) {
    return paddedBounds(fallbackLat, fallbackLat, fallbackLon, fallbackLon);
  }
  return paddedBounds(Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons));
}

function paddedBounds(south, north, west, east) {
  const minSpan = 0.012;
  const latSpan = Math.max(north - south, minSpan);
  const lonSpan = Math.max(east - west, minSpan);
  const latPad = latSpan * 0.35;
  const lonPad = lonSpan * 0.35;
  const latMid = (north + south) / 2;
  const lonMid = (east + west) / 2;
  return {
    north: latMid + latSpan / 2 + latPad,
    south: latMid - latSpan / 2 - latPad,
    east: lonMid + lonSpan / 2 + lonPad,
    west: lonMid - lonSpan / 2 - lonPad
  };
}

function normalizeCoord(value, min, max) {
  if (max === min) return 0.5;
  return Math.min(0.96, Math.max(0.04, (value - min) / (max - min)));
}

function formatCoord(value) {
  return Number(value).toFixed(5);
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
  if (!target) return;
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
  const target = document.getElementById(id);
  if (!target) return;
  target.innerHTML = list.length === 0 ?
    '<div class="item"><span class="badge">Sin registros</span></div>' :
    list.map(mapper).join("");
}

async function sendSos(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  if (event.currentTarget.id === "sos-form-secondary" && form.get("confirm") !== "yes") {
    toast("Confirma la emergencia antes de enviar SOS");
    return;
  }
  const lat = Number(form.get("lat"));
  const lon = Number(form.get("lon"));
  const text = String(form.get("text") ?? "SOS operador").slice(0, 48);
  const type = String(form.get("type") ?? "SOS");
  const sosId = `sos-${Date.now()}`;
  const response = await postJson("/v1/lora/send", {
    envelope: {
      priority: "P0_EMERGENCY",
      contentType: "text/plain",
      payload: text
    },
    message: {
      kind: "SOS",
      id: sosId,
      ts: new Date().toISOString(),
      lat,
      lon,
      text
    }
  });
  if (response.accepted) {
    await postJson("/v1/mission/records", {
      label: `SOS ${type}`,
      type: "SOS",
      lat,
      lon,
      source: "sos-lora",
      note: `${text} / ${sosId}`
    });
  }
  toast(response.accepted ? "SOS LoRa simulado aceptado" : `SOS rechazado: ${response.error}`);
  await refresh();
}

function fillSosDemoGps() {
  const form = document.getElementById("sos-form-secondary");
  form.elements.lat.value = "-34.6037";
  form.elements.lon.value = "-58.3816";
  toast("GPS demo cargado en SOS");
}

function cancelSosVisual() {
  toast("Cancelacion visual: requiere PIN/rol en fase posterior");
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
    text: "Solicitud PTT senalizada por IP",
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
    text: "Solicitud de video senalizada por IP",
    channel: "mission",
    kind: "VIDEO_SIGNAL",
    priority: "P2_OPERATIONAL",
    transport: "HALOW_IP",
    attachment: { media: "video", status: "signaling-only" }
  });
  toast(response.session?.status === "REJECTED" ? `Video rechazado: ${response.session.rejectReason}` : "Sesion video senalizada");
  await refresh();
}

function openVideoOnMap() {
  showView("overview");
  toast("Vista de mapa abierta para referencia de video demo");
}

async function verifyVideoLink() {
  await refresh();
  toast("Enlace de video reverificado con estado local");
}

function focusChat() {
  document.querySelector("#chat-form input[name='text']").focus();
  toast("Chat listo para escribir");
}

function handleTouchKeyboard(button) {
  const input = document.getElementById("message-input");
  if (!input) return;
  const action = button.dataset.action;
  const key = button.dataset.key;
  const template = button.dataset.template;
  if (action === "backspace") {
    input.value = input.value.slice(0, -1);
  } else if (action === "clear") {
    input.value = "";
  } else if (template) {
    input.value = input.value ? `${input.value} ${template}` : template;
  } else if (key) {
    input.value += key;
  }
  input.focus();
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

async function postJson(url, body, { method = "POST" } = {}) {
  const response = await fetch(url, {
    method,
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

async function exportOperationPackage() {
  setText("operation-export-state", "Generando...");
  setText("operation-export-verify", "Pendiente");
  const response = await postJson(endpoints.operationExport, {});
  if (!response.ok) {
    renderOperationExport(response);
    toast(`Exportacion bloqueada: ${response.error ?? "sin permiso"}`);
    return;
  }
  lastOperationExport = response;
  selectedOperationExport = response;
  renderOperationExport(response);
  await renderOperationExportCompact(response);
  await refreshOperationHistory();
  toast("Paquete operativo generado");
}

async function verifyOperationPackage() {
  const current = selectedOperationExport ?? lastOperationExport;
  if (!current?.packageName && !current?.packagePath && !current?.manifest?.packageName) {
    toast("Primero genera un paquete operativo");
    return;
  }
  setText("operation-export-verify", "Verificando...");
  const response = await postJson(endpoints.operationVerify, {
    packageName: current.packageName ?? current.manifest?.packageName,
    packagePath: current.packagePath,
    manifest: current.manifest
  });
  setText("operation-export-verify", response.ok ? "OK" : "FALLO");
  if (response.ok) {
    lastVerifiedOperation = {
      packageName: response.packageName ?? current.packageName ?? current.manifest?.packageName,
      verifiedAt: response.verifiedAt
    };
    setText("operation-last-verified", `${lastVerifiedOperation.packageName} / ${formatMissionTime(response.verifiedAt)}`);
  }
  document.getElementById("operation-export-preview").textContent = JSON.stringify({
    manifest: current.manifest ?? current,
    verification: response
  }, null, 2);
  toast(response.ok ? "Integridad local verificada" : `Verificacion fallo: ${response.error ?? "hash invalido"}`);
}

function renderOperationExport(result) {
  const manifest = result.manifest ?? {};
  const signature = manifest.signature?.value ?? "--";
  setText("operation-export-state", result.ok ? "Paquete listo" : "Bloqueado");
  setText("operation-export-sha", manifest.sha256 ?? "--");
  setText("operation-export-signature", signature === "--" ? "--" : `${signature.slice(0, 18)}...`);
  setText("operation-export-verify", result.ok ? "Pendiente" : "No disponible");
  setInputValue("operation-export-package", result.packagePath ?? "Sin paquete generado");
  setInputValue("operation-export-manifest", result.manifestPath ?? "Sin manifest generado");
  document.getElementById("operation-export-preview").textContent = JSON.stringify(manifest, null, 2);
}

function renderOperationHistory() {
  const exports = state.operationHistory?.exports ?? [];
  const retention = state.operationHistory?.retention ?? {};
  const policy = retention.policy ?? {};
  setText("operation-retention-state", `${retention.total ?? 0} paquetes / ${retention.deleteEligible ?? 0} elegibles`);
  setText("operation-retention-max", String(policy.maxPackages ?? "--"));
  setText("operation-retention-age", policy.maxAgeDays == null ? "--" : `${policy.maxAgeDays} d`);
  setText("operation-retention-verified", String(retention.verified ?? "--"));
  setText("operation-retention-pending", String(retention.pendingVerification ?? "--"));
  setText("operation-retention-eligible", String(retention.deleteEligible ?? "--"));
  renderItemList("operation-export-history", exports, (entry) => `
    <button class="history-export-row ${selectedExportName() === entry.packageName ? "is-active" : ""}" type="button" data-export-name="${escapeHtml(entry.packageName)}">
      <span>
        <strong>${escapeHtml(entry.packageName)}</strong>
        <small>${escapeHtml(formatMissionDate(entry.generatedAt))} ${escapeHtml(formatMissionTime(entry.generatedAt))} / ${escapeHtml(entry.generatedBy)} / ${entry.custody?.verified ? "VERIFICADO" : "SIN CUSTODIA"}</small>
      </span>
      <span><small>SHA</small><strong>${escapeHtml(String(entry.sha256).slice(0, 12))}</strong></span>
      <span><small>Tamano</small><strong>${formatBytes(entry.sizeBytes)}</strong></span>
      <span><small>Retencion</small><strong>${escapeHtml(entry.retention?.reason ?? "--")}</strong></span>
    </button>
  `);
  document.querySelectorAll("[data-export-name]").forEach((button) => {
    button.addEventListener("click", () => selectOperationExport(button.dataset.exportName));
  });
}

function selectedExportName() {
  return selectedOperationExport?.packageName ?? selectedOperationExport?.manifest?.packageName ?? null;
}

async function selectOperationExport(packageName) {
  const entry = (state.operationHistory?.exports ?? []).find((candidate) => candidate.packageName === packageName);
  if (!entry) return;
  selectedOperationExport = entry;
  lastOperationExport = {
    ...entry,
    manifest: {
      packageName: entry.packageName,
      sha256: entry.sha256,
      signature: { scope: entry.signatureScope }
    }
  };
  setText("operation-export-state", "Historico seleccionado");
  setText("operation-export-sha", entry.sha256);
  setText("operation-export-signature", entry.signatureScope ?? "--");
  setText("operation-export-verify", "Pendiente");
  setInputValue("operation-export-package", entry.packageUrl);
  setInputValue("operation-export-manifest", entry.manifestUrl);
  await renderOperationExportCompact(entry);
  renderOperationHistory();
  toast("Exportacion historica seleccionada");
}

async function renderOperationExportCompact(result) {
  if (!result.packageUrl) return;
  const payload = await loadJson(result.packageUrl);
  if (payload.error) {
    toast("No se pudo abrir el paquete exportado");
    return;
  }
  const airAudit = Array.isArray(payload.air?.audit) ? payload.air.audit.length : 0;
  setHtml("operation-export-compact", `
    <span><small>Configuracion</small><strong>${escapeHtml(payload.missionConfig?.status ?? "--")}</strong></span>
    <span><small>Plan</small><strong>${escapeHtml(payload.missionPlan?.status ?? "--")}</strong></span>
    <span><small>Mensajes</small><strong>${payload.chat?.length ?? 0}</strong></span>
    <span><small>Registros</small><strong>${payload.missionRecords?.length ?? 0}</strong></span>
    <span><small>Media</small><strong>${payload.media?.length ?? 0}</strong></span>
    <span><small>Air audit</small><strong>${airAudit}</strong></span>
  `);
  document.getElementById("operation-export-preview").textContent = JSON.stringify({
    manifest: result.manifest,
    contenido: {
      schemaVersion: payload.schemaVersion,
      generatedAt: payload.generatedAt,
      generatedBy: payload.generatedBy,
      missionConfig: payload.missionConfig?.status,
      missionPlan: payload.missionPlan?.status,
      chat: payload.chat?.length ?? 0,
      missionRecords: payload.missionRecords?.length ?? 0,
      media: payload.media?.length ?? 0,
      events: payload.events?.length ?? 0,
      outbox: payload.outbox?.length ?? 0,
      airAudit
    }
  }, null, 2);
}

function openOperationManifest() {
  const current = selectedOperationExport ?? lastOperationExport;
  if (!current?.manifestUrl) {
    toast("Primero genera un paquete operativo");
    return;
  }
  window.open(current.manifestUrl, "_blank", "noopener");
}

function downloadOperationPackage() {
  const current = selectedOperationExport ?? lastOperationExport;
  if (!current?.packageUrl) {
    toast("Primero genera un paquete operativo");
    return;
  }
  const link = document.createElement("a");
  link.href = current.packageUrl;
  link.download = current.packageName ?? current.manifest?.packageName ?? "trilynk-operation.json";
  document.body.appendChild(link);
  link.click();
  link.remove();
  toast("Descarga del paquete iniciada");
}

async function copyOperationSha() {
  const current = selectedOperationExport ?? lastOperationExport;
  const sha = current?.sha256 ?? current?.manifest?.sha256;
  if (!sha) {
    toast("Primero genera un paquete operativo");
    return;
  }
  await navigator.clipboard.writeText(sha);
  toast("SHA-256 copiado");
}

async function refreshOperationHistory() {
  state.operationHistory = await loadJson(endpoints.operationHistory);
  renderOperationHistory();
  toast("Historial actualizado");
}

async function deleteOperationPackage() {
  const current = selectedOperationExport ?? lastOperationExport;
  const packageName = current?.packageName ?? current?.manifest?.packageName;
  if (!packageName) {
    toast("Selecciona una exportacion para limpiar");
    return;
  }
  const confirmation = window.confirm(`Limpiar exportacion local?\n${packageName}`);
  if (!confirmation) return;
  const response = await postJson(`/v1/reports/operation-export/files/${encodeURIComponent(packageName)}`, {}, { method: "DELETE" });
  if (response.ok) {
    if (selectedExportName() === packageName) selectedOperationExport = null;
    if (lastOperationExport?.manifest?.packageName === packageName) lastOperationExport = null;
    setText("operation-export-state", "Exportacion limpiada");
    setText("operation-export-sha", "--");
    setText("operation-export-signature", "--");
    setText("operation-export-verify", "Pendiente");
    setInputValue("operation-export-package", "Sin paquete generado");
    setInputValue("operation-export-manifest", "Sin manifest generado");
    setHtml("operation-export-compact", `
      <span><small>Configuracion</small><strong>--</strong></span>
      <span><small>Plan</small><strong>--</strong></span>
      <span><small>Mensajes</small><strong>--</strong></span>
      <span><small>Registros</small><strong>--</strong></span>
      <span><small>Media</small><strong>--</strong></span>
      <span><small>Air</small><strong>--</strong></span>
    `);
    document.getElementById("operation-export-preview").textContent = JSON.stringify(response, null, 2);
    await refreshOperationHistory();
  }
  toast(response.ok ? "Exportacion local limpiada" : `Limpieza rechazada: ${response.error}`);
}

async function applyOperationRetention() {
  const confirmation = window.confirm("Aplicar politica de retencion local? Solo se limpiaran paquetes elegibles y verificados.");
  if (!confirmation) return;
  const response = await postJson(endpoints.operationRetention, {
    reason: "operator_retention_apply"
  });
  document.getElementById("operation-export-preview").textContent = JSON.stringify(response, null, 2);
  await refreshOperationHistory();
  toast(response.ok ? `Retencion aplicada: ${response.results?.filter((entry) => entry.ok).length ?? 0} limpiados` : `Retencion rechazada: ${response.error}`);
}

function showView(name) {
  const titles = {
    overview: ["OPERACION CONDOR 01", "Mapa operativo local - DEMO"],
    operations: ["COMUNICACIONES", "Canales, mensajes, PTT y senalizacion multimedia."],
    air: ["CONTROL DE DRONES", "Telemetria y comandos de simulacion."],
    logs: ["EVENTOS", "Registro local y cola de salida."],
    settings: ["CONFIGURACION DE MISION", "Datos, equipos, mapa, redes y seguridad."],
    plan: ["PLANIFICACION DE CAMPO", "Ruta, cobertura, validacion y publicacion CoT."],
    video: ["VIDEO EN VIVO", "Fuente demo rotulada, enlace, controles y grabacion local."],
    links: ["GESTOR DE ENLACES", "Politica de transportes desde Core/Edge."],
    modules: ["MODULOS TRILYNK", "Firma, permisos, confianza y bloqueo de codigo no verificado."],
    sos: ["GESTION DE EMERGENCIA", "SOS LoRa, ubicacion, registro local y bitacora."]
  };
  document.querySelectorAll(".nav-button").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.view === name);
  });
  document.querySelectorAll(".view").forEach((view) => {
    view.classList.toggle("is-visible", view.id === `view-${name}`);
  });
  const title = titles[name] ?? titles.overview;
  document.getElementById("view-title").textContent = title[0];
  document.getElementById("view-subtitle").textContent = title[1];
  if (name !== "operations") {
    document.querySelectorAll(".touch-keyboard[open]").forEach((keyboard) => {
      keyboard.removeAttribute("open");
    });
  }
}

function toggleAuto() {
  autoRefresh = !autoRefresh;
  document.getElementById("toggle-auto").textContent = `AUTO ${autoRefresh ? "ON" : "OFF"}`;
  scheduleAutoRefresh();
}

function setHtml(id, html) {
  const target = document.getElementById(id);
  if (target) target.innerHTML = html;
}

function setText(id, text) {
  const target = document.getElementById(id);
  if (target) target.textContent = text;
}

function setInputValue(id, value) {
  const target = document.getElementById(id);
  if (target) target.value = value;
}

function formatMissionDate(value) {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleDateString("es-AR");
}

function formatMissionTime(value) {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
}

function formatMinutes(value) {
  const minutes = Number.parseInt(value, 10);
  if (!Number.isFinite(minutes)) return "--";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours > 0 ? `${hours} h ${String(rest).padStart(2, "0")}` : `${rest} min`;
}

function formatBytes(value) {
  const bytes = Number(value);
  if (!Number.isFinite(bytes)) return "--";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function missionConfigNote(config) {
  const validation = config.validation ?? {};
  if (config.status === "ACTIVE") return `Mision activa desde ${formatMissionTime(config.activatedAt)}.`;
  if (config.status === "VALIDATED") return "Mision validada. Lista para activar.";
  if (validation.errors?.length) return `Pendiente: ${validation.errors.join(", ")}`;
  if (validation.warnings?.length) return `Advertencias: ${validation.warnings.join(", ")}`;
  return "Estado persistente local de mision.";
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

