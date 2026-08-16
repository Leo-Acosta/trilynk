import {
  compassHeadingFromDeviceOrientation,
  formatHeading,
  headingCardinal,
  normalizeHeading,
  shortestHeadingDelta
} from "./compass-math.js";
import {
  appendWaypoint,
  moveWaypoint,
  removeWaypoint,
  reorderWaypoint,
  routeSegments,
  updateWaypoint,
  upsertCoverageZone
} from "./plan-editing.js";
import { createResponsiveShell } from "./responsive-shell.js";
import {
  CAMERA_MODE,
  distanceToBoundsKm,
  GPS_STATUS,
  gpsStatusAfterEvent,
  isFreshGpsSample,
  pointInBounds,
  sampleAgeMs
} from "./gps-domain.js";
import { smallestVerifiedMapForPoint, validateMapCatalog, verifiedFallback } from "./map-catalog.js";

const CLIENT_BUILD = "gate-02-responsive-shell-4";
const MAP_STATUS_RETRY_DELAYS_MS = [0, 400, 1200];
const MAP_RENDER_RETRY_DELAYS_MS = [0, 600, 1600];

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
  maps: "/v1/maps/status",
  mapsDiagnostics: "/v1/maps/diagnostics",
  mapsPrepare: "/v1/maps/prepare",
  mapsActivate: "/v1/maps/activate",
  location: "/v1/location/status",
  locationRecord: "/v1/location/records",
  locationAudit: "/v1/location/audit",
  security: "/v1/security/status",
  systemHealth: "/v1/system/health",
  compassAudit: "/v1/compass/audit",
  securityAudit: "/v1/security/audit",
  securityAuditExport: "/v1/security/audit/export",
  modules: "/v1/modules/status",
  air: "/v1/air/status",
  telemetry: "/v1/air/telemetry",
  airAudit: "/v1/air/audit",
  events: "/v1/events",
  outbox: "/v1/outbox",
  sync: "/v1/sync/status",
  fieldValidation: "/v1/field-validation",
  deploymentDrill: "/v1/deployment-drill",
  releaseStatus: "/v1/release/status"
};

let autoRefresh = true;
let refreshTimer = null;
let refreshInFlight = null;
let state = {};
let chatKindFilter = "";
let csrfToken = "";
let currentSession = null;
let airEnduranceSnapshot = null;
let lastOperationExport = null;
let selectedOperationExport = null;
let lastVerifiedOperation = null;
let operationalGeoJsonCache = null;
let operationalGeoJsonUrl = "";
let serverMapDiagnostics = null;
let currentView = "overview";
let planDraft = null;
let planDraftDirty = false;
let planAddMode = false;
let planMoveMode = false;
let selectedPlanWaypointId = null;
let lastRecoverySnapshot = null;
let planMapSyncInFlight = null;
const compassState = {
  heading: 0,
  mode: "DEMO_MANUAL",
  status: "DEMO MANUAL",
  accuracy: null,
  north: "PENDIENTE",
  source: "slider manual",
  permission: "PENDIENTE",
  lastDelta: 0,
  listener: null
};
const locationState = {
  mode: GPS_STATUS.OFF,
  permission: "PENDIENTE",
  source: "demo",
  current: null,
  watchId: null,
  follow: false,
  cameraMode: CAMERA_MODE.LIBRE,
  lastError: "--",
  support: "NO VERIFICADO",
  secureContext: window.isSecureContext ? "SEGURO" : "NO SEGURO"
};
const mapAdapter = createDemoMapAdapter("mission-map");
const offlineMap = createOfflineMapGuard({ containerId: "offline-map-layer", onUserPan: suspendGpsFollowByUser });
const planOfflineMap = createOfflineMapGuard({
  containerId: "plan-offline-map-layer",
  onMapClick: addPlanWaypointFromMap
});
const responsiveShell = createResponsiveShell({
  onMapResize: () => {
    offlineMap.resize();
    planOfflineMap.resize();
  }
});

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
document.getElementById("audit-apply-filter").addEventListener("click", refreshAuditConsole);
document.getElementById("audit-export").addEventListener("click", exportAuditLog);
document.getElementById("system-health-refresh").addEventListener("click", refreshSystemHealth);
document.getElementById("sync-run").addEventListener("click", runOfflineSync);
document.getElementById("sync-entry-list").addEventListener("click", handleSyncEntryAction);
document.getElementById("field-start").addEventListener("click", startFieldValidation);
document.getElementById("field-automatic").addEventListener("click", runAutomaticFieldValidation);
document.getElementById("field-complete").addEventListener("click", completeFieldValidation);
document.getElementById("field-check-list").addEventListener("click", saveFieldCheck);
document.getElementById("drill-start").addEventListener("click", startDeploymentDrill);
document.getElementById("drill-automatic").addEventListener("click", runDeploymentDrillAutomatic);
document.getElementById("drill-complete").addEventListener("click", completeDeploymentDrill);
document.getElementById("drill-step-list").addEventListener("click", saveDeploymentDrillStep);
document.getElementById("release-channel").addEventListener("change", refreshReleaseStatus);
document.getElementById("release-preflight").addEventListener("click", runReleasePreflight);
document.getElementById("release-candidate").addEventListener("click", createReleaseCandidate);
document.getElementById("recovery-create").addEventListener("click", createRecoverySnapshot);
document.getElementById("recovery-verify").addEventListener("click", verifyRecoverySnapshot);
document.getElementById("compass-activate").addEventListener("click", activateCompass);
document.getElementById("compass-demo").addEventListener("click", enableCompassDemo);
document.getElementById("compass-heading-input").addEventListener("input", updateCompassDemoHeading);
document.getElementById("gps-activate-panel").addEventListener("click", activateGpsReal);
document.getElementById("gps-diagnostic").addEventListener("click", diagnoseGps);
document.getElementById("gps-center").addEventListener("click", centerOnOperator);
document.getElementById("gps-follow").addEventListener("click", toggleGpsFollow);
document.getElementById("gps-camera-mode").addEventListener("click", cycleGpsCameraMode);
document.getElementById("gps-register").addEventListener("click", registerCurrentGps);
document.getElementById("gps-register-panel").addEventListener("click", registerCurrentGps);
document.getElementById("map-zoom-in").addEventListener("click", () => offlineMap.zoomIn());
document.getElementById("map-zoom-out").addEventListener("click", () => offlineMap.zoomOut());
document.getElementById("map-prepare-current").addEventListener("click", prepareCurrentOfflineMap);
document.getElementById("map-keep-view").addEventListener("click", () => { locationState.follow = false; locationState.cameraMode = CAMERA_MODE.LIBRE; renderLocationStatus(); });
document.getElementById("map-auto-package").addEventListener("click", selectBestMapForCurrentGps);
document.getElementById("map-package-select").addEventListener("change", selectMapPackage);
document.getElementById("field-sos").addEventListener("click", () => showView("sos"));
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
document.getElementById("browser-gps").addEventListener("click", activateGpsReal);
document.getElementById("config-save").addEventListener("click", saveMissionDraft);
document.getElementById("config-validate").addEventListener("click", validateMissionConfig);
document.getElementById("config-activate").addEventListener("click", activateMissionConfig);
document.getElementById("plan-save").addEventListener("click", saveMissionPlan);
document.getElementById("plan-validate").addEventListener("click", validateMissionPlan);
document.getElementById("plan-publish").addEventListener("click", publishMissionPlanCot);
document.getElementById("plan-zoom-in").addEventListener("click", () => planOfflineMap.zoomIn());
document.getElementById("plan-zoom-out").addEventListener("click", () => planOfflineMap.zoomOut());
document.getElementById("plan-fit-route").addEventListener("click", () => {
  if (!planOfflineMap.fitPlan(activePlan())) toast("No hay puntos validos para encuadrar");
});
document.getElementById("plan-add-mode").addEventListener("click", togglePlanAddMode);
document.getElementById("plan-add-gps").addEventListener("click", addPlanWaypointFromGps);
document.getElementById("plan-move-selected").addEventListener("click", togglePlanMoveMode);
document.getElementById("plan-remove-selected").addEventListener("click", removeSelectedPlanWaypoint);
document.getElementById("plan-apply-selected").addEventListener("click", applySelectedPlanWaypoint);
document.getElementById("plan-move-up").addEventListener("click", () => reorderSelectedPlanWaypoint("up"));
document.getElementById("plan-move-down").addEventListener("click", () => reorderSelectedPlanWaypoint("down"));
document.getElementById("plan-coverage-from-selected").addEventListener("click", createCoverageFromSelectedWaypoint);
document.getElementById("plan-waypoint-list").addEventListener("click", selectPlanWaypointFromList);
document.getElementById("plan-layer-route").addEventListener("change", (event) => planOfflineMap.setPlanLayerVisibility("route", event.target.checked));
document.getElementById("plan-layer-points").addEventListener("change", (event) => planOfflineMap.setPlanLayerVisibility("points", event.target.checked));
document.getElementById("plan-layer-coverage").addEventListener("change", (event) => planOfflineMap.setPlanLayerVisibility("coverage", event.target.checked));
document.getElementById("air-move-form").addEventListener("submit", moveAir);
document.getElementById("air-rth").addEventListener("click", returnAirHome);
document.getElementById("air-forbidden").addEventListener("click", testForbiddenAirCommand);
document.querySelectorAll(".touch-keyboard button").forEach((button) => {
  button.addEventListener("click", () => handleTouchKeyboard(button));
});

showView("overview");
initialize();
setInterval(tickAirEnduranceClock, 1000);
setInterval(refreshGpsFreshness, 1000);
setInterval(checkClientBuild, 30_000);

async function initialize() {
  registerServiceWorker();
  await checkClientBuild();
  const session = await loadJson(endpoints.session, { silentAuth: true });
  if (session?.session) {
    setSession(session.session);
    await refresh();
    scheduleAutoRefresh();
    return;
  }
  showLogin();
}

async function checkClientBuild() {
  try {
    const response = await fetch("/command/build.json", { cache: "no-store" });
    if (!response.ok) return;
    const manifest = await response.json();
    if (manifest.build === CLIENT_BUILD) return;
    if (planDraftDirty) {
      toast("Actualizacion disponible. Guarde o descarte el borrador antes de recargar.");
      return;
    }
    window.location.reload();
  } catch {
    // El control de version no bloquea una operacion offline activa.
  }
}

async function refresh() {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = performRefresh();
  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

async function performRefresh() {
  const sessionPayload = await loadJson(endpoints.session, { silentAuth: true });
  if (!sessionPayload?.session) return false;
  setSession(sessionPayload.session);
  state.session = sessionPayload;

  const mapsPayload = await loadMapStatusResilient();
  if (mapsPayload && !mapsPayload.error) {
    state.maps = mapsPayload;
  } else if (!state.maps) {
    state.maps = mapsPayload;
  }

  const settled = await Promise.allSettled(
    Object.entries(endpoints)
      .filter(([key]) => ![
          "session",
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
          "operationRetention",
          "maps",
          "mapsDiagnostics",
          "mapsPrepare",
          "locationRecord",
          "locationAudit",
          "securityAuditExport"
        ].includes(key))
        .map(async ([key, url]) => {
          const started = performance.now();
          const payload = await loadJson(url);
          if (key === "systemHealth" && payload && !payload.error) {
            payload.localLatencyMs = Math.round(performance.now() - started);
          }
          return [key, payload];
        })
  );
  for (const result of settled) {
    if (result.status !== "fulfilled") continue;
    const [key, payload] = result.value;
    if (payload && !payload.error) {
      state[key] = payload;
    } else if (!(key in state)) {
      state[key] = payload;
    }
  }
  await renderAll();
  return true;
}

async function loadJson(url, { silentAuth = false } = {}) {
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (response.status === 401) {
      handleSessionExpired(silentAuth);
      return { error: 401, reason: "auth_required", url };
    }
    if (response.status === 429) {
      return {
        error: 429,
        reason: "rate_limited",
        retryAfter: response.headers.get("retry-after"),
        url
      };
    }
    if (!response.ok) {
      return { error: response.status, reason: `http_${response.status}`, url };
    }
    return await response.json();
  } catch (error) {
    return { error: "network_error", reason: error.message, url };
  }
}

async function loadMapStatusResilient() {
  let lastFailure = null;
  for (const delayMs of MAP_STATUS_RETRY_DELAYS_MS) {
    if (delayMs > 0) await delay(delayMs);
    const payload = await loadJson(endpoints.maps);
    if (payload && !payload.error && payload.offlineReady === true && payload.activeMap?.type === "PMTILES") {
      return payload;
    }
    if (payload && !payload.error) return payload;
    lastFailure = payload;
  }
  return state.maps?.offlineReady ? state.maps : lastFailure;
}

function handleSessionExpired(silentAuth) {
  if (!currentSession) {
    showLogin();
    return;
  }
  clearSession();
  setLoginStatus("La sesion local vencio o el servidor se reinicio. Ingrese nuevamente.");
  if (!silentAuth) toast("Sesion requerida o expirada");
}

async function renderAll() {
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
  renderCompass();
  renderLocationStatus();
  await renderMapStatus();
  renderMissionConfig();
  renderPlan();
  if (currentView === "plan") await syncPlanOfflineMap();
  renderVoiceStatus();
  renderVideoStatus();
  renderLinksStatus();
  renderModulesStatus();
  renderSosStatus();
  if (!offlineMap.isActive()) {
    mapAdapter.render(state.mission?.records ?? [], state.maps);
  }
  offlineMap.renderRecords(state.mission?.records ?? []);
  renderSecurity();
  renderSystemHealth();
  renderAudit();
  renderEvents();
  renderOfflineSync();
  renderOperationHistory();
  renderAuditConsole();
  renderFieldValidation();
  renderDeploymentDrill();
  renderReleaseReadiness();
}

function renderFieldValidation() {
  const campaign = state.fieldValidation?.campaign;
  const summary = campaign?.summary ?? { pass: 0, pending: 10, fail: 0, blocked: 0, ready: false };
  setText("field-campaign-status", humanizePolicyStep(campaign?.status ?? "NOT_STARTED"));
  setText("field-pass", String(summary.pass ?? 0));
  setText("field-pending", String(summary.pending ?? 0));
  setText("field-fail", String(summary.fail ?? 0));
  setText("field-blocked", String(summary.blocked ?? 0));
  setText("field-readiness-note", summary.ready
    ? "Todos los controles tienen evidencia. La campana puede cerrarse."
    : `${summary.pass ?? 0}/${summary.total ?? 10} controles aprobados. No declarar despliegue validado.`);
  const checks = campaign?.checks ?? [];
  setHtml("field-check-list", checks.length ? checks.map((check) => `
    <article class="field-check-row" data-field-check="${escapeHtml(check.id)}">
      <div class="field-check-title">
        <span class="badge ${check.status === "PASS" ? "ok" : check.status === "FAIL" ? "bad" : "warn"}">${escapeHtml(check.status)}</span>
        <strong>${escapeHtml(check.label)}</strong>
        <small>${escapeHtml(check.kind)}</small>
      </div>
      <select data-field-status aria-label="Estado ${escapeHtml(check.label)}">
        ${["PENDING", "PASS", "FAIL", "BLOCKED"].map((status) => `<option value="${status}"${status === check.status ? " selected" : ""}>${status}</option>`).join("")}
      </select>
      <input data-field-note maxlength="500" value="${escapeHtml(check.note ?? "")}" placeholder="Evidencia, dispositivo, resultado y observacion">
      <button class="button" type="button" data-field-save>Guardar</button>
      <small class="field-check-meta">${escapeHtml(check.updatedAt ?? "Sin ejecutar")} / ${escapeHtml(check.updatedBy ?? "--")}</small>
    </article>`).join("") : '<div class="item">Inicie una campana de validacion.</div>');
  const gps = locationState.current;
  setHtml("field-live-evidence", `
    <span><small>Viewport</small><strong>${window.innerWidth} x ${window.innerHeight}</strong></span>
    <span><small>Navegador</small><strong>${escapeHtml(navigator.userAgentData?.platform ?? navigator.platform ?? "--")}</strong></span>
    <span><small>GPS</small><strong>${escapeHtml(locationState.mode)} / ${gps ? `${gps.lat.toFixed(5)}, ${gps.lon.toFixed(5)}` : "sin lectura"}</strong></span>
    <span><small>Precision</small><strong>${gps?.accuracy ? `${Math.round(gps.accuracy)} m` : "--"}</strong></span>
    <span><small>Brujula</small><strong>${escapeHtml(compassState.mode)} / ${formatHeading(compassState.heading)}</strong></span>
    <span><small>Central</small><strong>${escapeHtml(state.sync?.mode ?? "LOCAL_ONLY")}</strong></span>`);
}

async function startFieldValidation() {
  const response = await postJson("/v1/field-validation/start", {
    deviceLabel: document.getElementById("field-device-label").value
  });
  toast(response.ok ? "Campana de campo iniciada" : `No se pudo iniciar: ${response.error}`);
  await refresh();
}

async function runAutomaticFieldValidation() {
  const response = await postJson("/v1/field-validation/automatic", {});
  toast(response.ok ? "Checks automaticos completados" : `Checks rechazados: ${response.error}`);
  await refresh();
}

async function saveFieldCheck(event) {
  const button = event.target.closest("[data-field-save]");
  if (!button) return;
  const row = button.closest("[data-field-check]");
  const id = row.dataset.fieldCheck;
  const status = row.querySelector("[data-field-status]").value;
  const note = row.querySelector("[data-field-note]").value;
  const evidence = {
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    platform: navigator.userAgentData?.platform ?? navigator.platform ?? "unknown",
    gpsMode: locationState.mode,
    gpsAccuracy: locationState.current?.accuracy ?? "none",
    compassMode: compassState.mode,
    syncMode: state.sync?.mode ?? "LOCAL_ONLY"
  };
  const response = await postJson(`/v1/field-validation/checks/${encodeURIComponent(id)}`, {
    status,
    note,
    evidence,
    source: "PHYSICAL"
  }, { method: "PATCH" });
  toast(response.ok ? "Evidencia registrada" : `Registro rechazado: ${response.error}`);
  await refresh();
}

async function completeFieldValidation() {
  const response = await postJson("/v1/field-validation/complete", {});
  toast(response.ok ? "Validacion de campo cerrada" : `Campana incompleta: ${response.summary?.pass ?? 0}/${response.summary?.total ?? 10}`);
  await refresh();
}

function renderDeploymentDrill() {
  const drill = state.deploymentDrill?.drill;
  const summary = drill?.summary ?? { pass: 0, pending: 11, fail: 0, blocked: 0, total: 11, ready: false };
  setText("drill-status", humanizePolicyStep(drill?.status ?? "NOT_STARTED"));
  setText("drill-pass", String(summary.pass ?? 0));
  setText("drill-pending", String(summary.pending ?? 0));
  setText("drill-fail", String(summary.fail ?? 0));
  setText("drill-blocked", String(summary.blocked ?? 0));
  setText("drill-note", summary.ready
    ? "Las once puertas tienen evidencia. El ensayo puede cerrarse."
    : `${summary.pass ?? 0}/${summary.total ?? 11} puertas aprobadas. La validacion fisica no se infiere desde datos demo.`);

  const steps = drill?.steps ?? [];
  setHtml("drill-step-list", steps.length ? steps.map((step) => {
    const automatic = step.kind === "AUTOMATED";
    const source = step.kind === "EXTERNAL" ? "EXTERNAL" : "PHYSICAL";
    return `
      <article class="field-check-row drill-step-row" data-drill-step="${escapeHtml(step.id)}" data-drill-source="${source}">
        <div class="field-check-title">
          <span class="badge ${step.status === "PASS" ? "ok" : step.status === "FAIL" ? "bad" : "warn"}">${escapeHtml(step.status)}</span>
          <strong>${escapeHtml(step.label)}</strong>
          <small>${escapeHtml(step.kind)}</small>
        </div>
        <select data-drill-status aria-label="Estado ${escapeHtml(step.label)}"${automatic ? " disabled" : ""}>
          ${["PENDING", "PASS", "FAIL", "BLOCKED"].map((status) => `<option value="${status}"${status === step.status ? " selected" : ""}>${status}</option>`).join("")}
        </select>
        <input data-drill-note maxlength="700" value="${escapeHtml(step.note ?? "")}" placeholder="Equipo, prueba, resultado y observacion"${automatic ? " disabled" : ""}>
        <button class="button" type="button" data-drill-save${automatic ? " disabled" : ""}>${automatic ? "Automatico" : "Guardar"}</button>
        <small class="field-check-meta">${escapeHtml(step.updatedAt ?? "Sin ejecutar")} / ${escapeHtml(step.updatedBy ?? "--")}</small>
      </article>`;
  }).join("") : '<div class="item">Inicie un ensayo integral para crear la lista de puertas.</div>');

  const evidence = currentDeviceEvidence();
  setHtml("drill-live-evidence", `
    <span><small>Viewport</small><strong>${escapeHtml(evidence.viewport)}</strong></span>
    <span><small>Plataforma</small><strong>${escapeHtml(evidence.platform)}</strong></span>
    <span><small>GPS</small><strong>${escapeHtml(evidence.gpsMode)} / ${evidence.latitude ?? "--"}, ${evidence.longitude ?? "--"}</strong></span>
    <span><small>Precision</small><strong>${evidence.accuracy ? `${Math.round(evidence.accuracy)} m` : "--"}</strong></span>
    <span><small>Brujula</small><strong>${escapeHtml(evidence.compassMode)} / ${formatHeading(evidence.heading ?? 0)}</strong></span>
    <span><small>Red / central</small><strong>${evidence.online ? "ONLINE" : "OFFLINE"} / ${escapeHtml(evidence.centralMode)}</strong></span>`);
}

function currentDeviceEvidence() {
  const gps = locationState.current;
  return {
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    platform: navigator.userAgentData?.platform ?? navigator.platform ?? "unknown",
    userAgent: navigator.userAgent,
    gpsMode: locationState.mode,
    latitude: Number.isFinite(gps?.lat) ? Number(gps.lat.toFixed(7)) : null,
    longitude: Number.isFinite(gps?.lon) ? Number(gps.lon.toFixed(7)) : null,
    accuracy: Number.isFinite(gps?.accuracy) ? Number(gps.accuracy) : null,
    compassMode: compassState.mode,
    heading: Number.isFinite(compassState.heading) ? Number(compassState.heading) : null,
    compassAccuracy: Number.isFinite(compassState.accuracy) ? Number(compassState.accuracy) : null,
    online: navigator.onLine,
    centralMode: state.sync?.mode ?? state.deploymentDrill?.sync?.mode ?? "LOCAL_ONLY",
    capturedAt: new Date().toISOString()
  };
}

async function startDeploymentDrill() {
  const response = await postJson("/v1/deployment-drill/start", {
    label: document.getElementById("drill-label").value
  });
  toast(response.ok ? "Ensayo integral iniciado" : `No se pudo iniciar: ${response.error}`);
  await refresh();
}

async function runDeploymentDrillAutomatic() {
  const response = await postJson("/v1/deployment-drill/automatic", {});
  toast(response.ok ? "Puertas automaticas evaluadas" : `Evaluacion rechazada: ${response.error}`);
  await refresh();
}

async function saveDeploymentDrillStep(event) {
  const button = event.target.closest("[data-drill-save]");
  if (!button || button.disabled) return;
  const row = button.closest("[data-drill-step]");
  const response = await postJson(`/v1/deployment-drill/steps/${encodeURIComponent(row.dataset.drillStep)}`, {
    status: row.querySelector("[data-drill-status]").value,
    note: row.querySelector("[data-drill-note]").value,
    source: row.dataset.drillSource,
    evidence: currentDeviceEvidence()
  }, { method: "PATCH" });
  toast(response.ok ? "Evidencia del ensayo registrada" : `Evidencia rechazada: ${response.error}`);
  await refresh();
}

async function completeDeploymentDrill() {
  const response = await postJson("/v1/deployment-drill/complete", {});
  toast(response.ok
    ? "Ensayo integral cerrado"
    : `Ensayo incompleto: ${response.summary?.pass ?? 0}/${response.summary?.total ?? 11}`);
  await refresh();
}

function renderReleaseReadiness() {
  const payload = state.releaseStatus;
  const report = payload?.report;
  const latest = payload?.custody?.latest;
  const candidate = payload?.custody?.candidates?.[0];
  setText("release-status", report?.status ?? "SIN PREFLIGHT");
  setText("release-score", String(report?.score ?? 0));
  setText("release-declaration", report?.declaration ?? "Ejecute el preflight del canal deseado.");
  setText("release-last", latest ? `${latest.channel} / ${latest.status}` : "--");
  setText("release-latest-candidate", candidate ? `${candidate.channel} / ${candidate.id}` : "--");
  setHtml("release-check-list", (report?.checks ?? []).map((check) => `
    <article class="release-check-row ${check.status.toLowerCase()}">
      <span class="badge ${check.status === "PASS" ? "ok" : check.required ? "bad" : "warn"}">${escapeHtml(check.status)}</span>
      <div><strong>${escapeHtml(check.label)}</strong><small>${escapeHtml(check.detail)}</small></div>
      <em>${check.required ? "OBLIGATORIO" : "NO REQUERIDO"}</em>
    </article>`).join("") || '<div class="item">Sin evaluacion disponible.</div>');
}

async function refreshReleaseStatus() {
  const channel = document.getElementById("release-channel").value;
  const payload = await loadJson(`${endpoints.releaseStatus}?channel=${encodeURIComponent(channel)}`);
  if (payload && !payload.error) state.releaseStatus = payload;
  renderReleaseReadiness();
}

async function runReleasePreflight() {
  const channel = document.getElementById("release-channel").value;
  const response = await postJson("/v1/release/preflight", { channel });
  toast(response.ok ? `Preflight ${response.report.status}` : `Preflight rechazado: ${response.error}`);
  await refreshReleaseStatus();
}

async function createReleaseCandidate() {
  const response = await postJson("/v1/release/candidates", {});
  toast(response.ok ? `Candidato ${response.candidate.id} creado` : `Liberacion bloqueada: ${response.error}`);
  await refreshReleaseStatus();
}

async function createRecoverySnapshot() {
  const response = await postJson("/v1/recovery/snapshots", {});
  if (!response.ok) return toast(`Snapshot rechazado: ${response.error}`);
  lastRecoverySnapshot = response.manifest;
  setText("recovery-package", response.manifest.packageName);
  setText("recovery-sha", response.manifest.sha256.slice(0, 16));
  setText("recovery-integrity", "CREADO / SIN VERIFICAR");
  toast("Snapshot local creado sin credenciales");
}

async function verifyRecoverySnapshot() {
  if (!lastRecoverySnapshot?.packageName) return toast("Primero genere un snapshot en esta sesion");
  const response = await postJson("/v1/recovery/snapshots/verify", { packageName: lastRecoverySnapshot.packageName });
  setText("recovery-integrity", response.ok ? "INTEGRO" : "FALLO");
  toast(response.ok ? "Snapshot verificado por SHA-256" : `Verificacion fallida: ${response.error ?? "hash_mismatch"}`);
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

function renderLocationStatus() {
  const backend = state.location ?? {};
  const latest = locationState.current ?? backend.latest ?? null;
  const isReal = isFreshGpsSample(latest) && locationState.mode === GPS_STATUS.TRACKING;
  const labels = {
    [GPS_STATUS.OFF]: "GPS APAGADO",
    [GPS_STATUS.REQUESTING_PERMISSION]: "GPS SOLICITANDO PERMISO",
    [GPS_STATUS.ACQUIRING]: "GPS ADQUIRIENDO",
    [GPS_STATUS.TRACKING]: "GPS REAL ACTIVO",
    [GPS_STATUS.STALE]: "GPS STALE",
    [GPS_STATUS.DENIED]: "GPS DENEGADO",
    [GPS_STATUS.UNAVAILABLE]: "GPS NO DISPONIBLE",
    [GPS_STATUS.INSECURE_CONTEXT]: "GPS CONTEXTO INSEGURO",
    [GPS_STATUS.ERROR]: "GPS ERROR",
    [GPS_STATUS.SIMULATED]: "GPS SIMULADO"
  };
  const gpsLabel = labels[locationState.mode] ?? "GPS NO DISPONIBLE";
  setText("gps-status", gpsLabel);
  setText("map-gps-mode", gpsLabel);
  setText("gps-source-state", isReal ? "GPS REAL" : locationState.mode);
  setText("gps-permission-state", locationState.permission);
  setText("gps-lat", latest?.lat != null ? formatCoord(latest.lat) : "--");
  setText("gps-lon", latest?.lon != null ? formatCoord(latest.lon) : "--");
  setText("gps-accuracy", latest?.accuracy != null ? `${Math.round(latest.accuracy)} m` : "--");
  const age = latest ? sampleAgeMs(latest) : Infinity;
  setText("gps-timestamp", latest?.timestamp ? `${formatTime(latest.timestamp)} / ${Number.isFinite(age) ? `${Math.round(age / 1000)} s` : "--"}` : latest?.createdAt ? formatTime(latest.createdAt) : "--");
  setText("gps-follow-state", `${locationState.cameraMode}${locationState.follow ? " / ON" : " / OFF"}`);
  setText("gps-secure-state", `${locationState.secureContext} / ${locationState.support}`);
  setText("gps-error-state", locationState.lastError);
  document.getElementById("gps-source-state").className = `badge ${isReal ? "ok" : [GPS_STATUS.DENIED, GPS_STATUS.UNAVAILABLE, GPS_STATUS.INSECURE_CONTEXT, GPS_STATUS.ERROR].includes(locationState.mode) ? "bad" : "warn"}`;
  setText("gps-camera-mode", locationState.cameraMode.replace("_", " "));
  renderGpsCoverage(latest);
}

function renderGpsCoverage(latest) {
  const warning = document.getElementById("map-coverage-warning");
  const bounds = activeMapBounds();
  if (!warning || !latest || !bounds || pointInBounds(latest, bounds)) {
    warning?.classList.add("is-hidden");
    return;
  }
  warning.classList.remove("is-hidden");
  setText("map-coverage-distance", `Distancia aproximada al limite: ${distanceToBoundsKm(latest, bounds).toFixed(1)} km`);
}

async function renderMapStatus() {
  let maps = state.maps;
  if (!maps || maps.error) maps = await loadMapStatusResilient();
  if (!maps || maps.error) {
    maps = state.maps ?? {};
  } else {
    state.maps = maps;
  }
  const offlineReady = Boolean(maps.offlineReady);
  const prepared = maps.activePreparedMap ?? maps.preparedMaps?.[0] ?? null;
  const missionMap = document.getElementById("mission-map");
  if (offlineReady && maps.activeMap?.type === "PMTILES") {
    operationalGeoJsonCache = null;
    operationalGeoJsonUrl = "";
    missionMap?.classList.add("expects-offline-map");
  } else {
    missionMap?.classList.remove("expects-offline-map");
    await loadOperationalGeoJson(maps);
  }
  let active = false;
  let mapLoadReason = "";
  if (offlineReady && maps.activeMap?.type === "PMTILES") {
    setText("map-renderer-mode", "PMTILES");
    setText("map-offline-mode", "CARGANDO MAPA OFFLINE");
    setText("map-offline-state", "PMTILES ACTIVO");
    const loaded = await loadOfflineMapResilient(offlineMap, maps);
    active = loaded.ok;
    if (!active && loaded.reason) {
      console.warn("TRILYNK offline map fallback", loaded.reason);
      maps.lastClientError = loaded.reason;
      mapLoadReason = loaded.reason;
      missionMap?.classList.remove("expects-offline-map");
      offlineMap.destroy();
      await loadOperationalGeoJson(maps);
    }
  } else {
    offlineMap.destroy();
    if (!offlineReady) await auditMapEvent("offline_map_fallback_demo", { reason: "no_offline_file" });
  }
  const diagnostics = offlineMap.diagnostics();
  if (currentSession?.role === "admin") {
    serverMapDiagnostics = await loadJson(endpoints.mapsDiagnostics);
  } else {
    serverMapDiagnostics = null;
  }
  const renderer = active ? "MAPA REAL" : operationalGeoJsonCache ? "BA GEOJSON" : "TOPO DEMO";
  setText("map-renderer-mode", renderer);
  setText("view-subtitle", active ? "Mapa operativo offline - PMTiles" : operationalGeoJsonCache ? "Capa operativa local - GeoJSON" : "Mapa operativo local - DEMO");
  setText("map-description", active
    ? "Cartografia vectorial offline PMTiles con registros reales del Core/Edge."
    : operationalGeoJsonCache
      ? "Capa operativa GeoJSON local; cartografia base PMTiles no disponible."
      : "Representacion topografica DEMO con registros reales del Core/Edge.");
  setText("map-base-legend", active ? "Cartografia PMTiles offline" : operationalGeoJsonCache ? "Capa GeoJSON local" : "Terreno GPS DEMO");
  setText("map-offline-mode", active ? "MAPA REAL ACTIVO" : operationalGeoJsonCache ? "CAPA BUENOS AIRES ACTIVA" : offlineReady ? "MAPA REAL CON ERROR" : "MAPA OFFLINE NO CARGADO");
  setText("map-offline-state", active ? "PMTILES ACTIVO" : operationalGeoJsonCache ? "GEOJSON LOCAL" : offlineReady ? "FALLBACK DEMO" : "SIN MAPA OFFLINE");
  setText("map-active-name", offlineReady
    ? `${maps.activeMap?.name ?? "offline"} / ${maps.activeMap?.type ?? "--"} / ${active ? "MapLibre" : `FALLBACK: ${mapLoadReason || diagnostics.lastError || maps.lastClientError || maps.renderer || "--"}`}`
    : operationalGeoJsonCache
      ? `${maps.operationalGeoJson?.name ?? "buenos-aires"} / capa operativa local / PMTiles pendiente`
      : "GPS opera sobre mapa demo. Cargue PMTiles/MBTiles en edge/data/maps.");
  const webGlLabel = diagnostics.webgl == null ? "--" : diagnostics.webgl ? "SI" : "NO";
  setText("map-diagnostics", offlineReady
    ? `Renderer: ${diagnostics.renderer} / Source: ${diagnostics.source} / WebGL: ${webGlLabel} / Carga: ${diagnostics.loaded ? "OK" : active ? "INICIADA" : "ERROR"}`
    : "Renderer: DEMO / Source: NONE / WebGL: -- / Carga: SIN MAPA");
  setText("map-client-diagnostics", [
    `Navegador: ${diagnostics.browser ?? "--"}`,
    `MapLibre: ${diagnostics.mapLibreSupported == null ? "--" : diagnostics.mapLibreSupported ? "SI" : "NO"}`,
    `Canvas: ${diagnostics.container ? `${diagnostics.container.width}x${diagnostics.container.height}` : "--"}`,
    `Seguro: ${diagnostics.secureContext ? "SI" : "NO"}`
  ].join(" / "));
  setText("map-server-diagnostics", serverMapDiagnostics?.error
    ? `Servidor: SIN ACCESO (${serverMapDiagnostics.error})`
    : serverMapDiagnostics
      ? `Servidor: ${serverMapDiagnostics.serverReady ? "LISTO" : "NO LISTO"} / Header: ${serverMapDiagnostics.archive?.headerValid ? "PMTILES v3 OK" : "--"} / Range: ${serverMapDiagnostics.archive?.rangeSupported ? "SI" : "NO"}`
      : "Servidor: diagnostico disponible para admin");
  setText("map-prepared-name", prepared ? `${prepared.name ?? prepared.slug} / ${prepared.status ?? "--"}` : "SIN ZONA");
  setText("map-prepared-estimate", prepared?.estimated
    ? `${prepared.estimated.areaKm2} km2 / ${prepared.estimated.weightRangeMb} / riesgo ${prepared.estimated.riskLevel}`
    : "Prepare una zona; luego confirme descarga/generacion PMTiles.");
  const layers = prepared?.layers ?? maps.manifest?.preparedMaps?.[0]?.layers ?? [];
  setHtml("map-layer-list", layers.length > 0
    ? layers.slice(0, 12).map((layer) => `<span>${escapeHtml(layer)}</span>`).join("")
    : "<span>sin capas preparadas</span>");
  renderMapCatalog(maps);
}

function renderMapCatalog(maps) {
  const select = document.getElementById("map-package-select");
  if (!select) return;
  const validation = validateMapCatalog(maps.catalog);
  const packages = validation.ok ? maps.catalog.packages : [];
  const selected = maps.selectedMapId || sessionStorage.getItem("trilynk.map.package") || maps.catalog?.activeId || "";
  select.innerHTML = packages.length
    ? packages.map((entry) => `<option value="${escapeHtml(entry.id)}"${entry.id === selected ? " selected" : ""}>${escapeHtml(entry.name)} / ${(entry.sizeBytes / 1024 / 1024).toFixed(1)} MB / z${entry.minZoom}-${entry.maxZoom} / ${escapeHtml(entry.status)}</option>`).join("")
    : "<option value=\"\">Catalogo no disponible</option>";
  select.disabled = packages.length === 0;
}

function activeMapBounds() {
  const prepared = state.maps?.activePreparedMap;
  if (prepared?.bbox) return prepared.bbox;
  const selected = (state.maps?.catalog?.packages ?? []).find((entry) => entry.id === document.getElementById("map-package-select")?.value)
    ?? verifiedFallback(state.maps?.catalog, state.maps?.catalog?.activeId);
  return selected?.bounds ? { west: selected.bounds[0], south: selected.bounds[1], east: selected.bounds[2], north: selected.bounds[3] } : null;
}

async function selectMapPackage(event) {
  const id = event.currentTarget.value;
  if (!id) return toast("Paquete no disponible");
  const result = await postJson(endpoints.mapsActivate, { packageId: id });
  if (!result.ok) {
    toast(`Paquete rechazado: ${result.error ?? "integridad no verificada"}`);
    renderMapCatalog(state.maps ?? {});
    return;
  }
  sessionStorage.setItem("trilynk.map.package", id);
  toast(`Paquete activo: ${result.package.name}`);
  await refresh();
}

async function selectBestMapForCurrentGps() {
  if (!locationState.current) return toast("No hay posicion GPS para seleccionar cobertura");
  const best = smallestVerifiedMapForPoint(state.maps?.catalog, locationState.current);
  if (!best) return toast("Ningun paquete verificado cubre esta ubicacion");
  const select = document.getElementById("map-package-select");
  if (select) select.value = best.id;
  await selectMapPackage({ currentTarget: { value: best.id } });
}

async function loadOfflineMapResilient(adapter, maps) {
  let result = { ok: false, reason: "map_load_not_started" };
  for (const delayMs of MAP_RENDER_RETRY_DELAYS_MS) {
    if (delayMs > 0) await delay(delayMs);
    result = await adapter.load(maps);
    if (result.ok) return result;
  }
  return result;
}

function renderCompass() {
  const heading = normalizeHeading(compassState.heading) ?? 0;
  const delta = shortestHeadingDelta(0, heading) ?? 0;
  const statusClass = compassState.mode === "SENSOR_REAL" ? "ok" : compassState.mode === "DEMO_MANUAL" ? "warn" : "bad";
  setText("compass-heading", formatHeading(heading));
  setText("compass-cardinal", headingCardinal(heading));
  setText("compass-status", compassState.status);
  setText("compass-north-type", compassState.north);
  setText("compass-accuracy", compassState.accuracy == null ? "--" : `${Math.round(compassState.accuracy)} deg`);
  setText("compass-source", compassState.source);
  setText("compass-note", compassState.mode === "SENSOR_REAL"
    ? "Lectura entregada por el navegador. Validacion fisica pendiente."
    : compassState.mode === "DEMO_MANUAL"
      ? "DEMO / SIN SENSOR FISICO: rumbo manual para entrenamiento visual."
      : "Sin sensor fisico disponible o sin permiso del navegador.");
  document.getElementById("compass-status").className = `badge ${statusClass}`;
  document.getElementById("compass-needle").style.transform = `translate(-50%, -92%) rotate(${delta}deg)`;
  document.getElementById("compass-face").style.setProperty("--heading", `${heading}deg`);
  document.getElementById("compass-heading-input").value = String(Math.round(heading));
  document.querySelectorAll(".map-compass").forEach((element) => {
    element.style.setProperty("--map-heading", `${heading}deg`);
    const label = element.querySelector("span");
    if (label) label.textContent = headingCardinal(heading);
  });
}

async function activateCompass() {
  if (!("DeviceOrientationEvent" in window)) {
    setCompassMode({
      mode: "DEMO_MANUAL",
      status: "DEMO MANUAL",
      source: "DeviceOrientationEvent ausente",
      north: "PENDIENTE"
    });
    await auditCompass("compass_sensor_not_supported");
    toast("Sensor no soportado en este navegador. Brújula queda en DEMO manual.");
    return;
  }
  try {
    if (typeof DeviceOrientationEvent.requestPermission === "function") {
      const permission = await DeviceOrientationEvent.requestPermission();
      compassState.permission = permission;
      if (permission !== "granted") {
        setCompassMode({
          mode: "DEMO_MANUAL",
          status: "DEMO MANUAL",
          source: "permiso denegado",
          north: "PENDIENTE"
        });
        await auditCompass("compass_permission_denied");
        toast("Permiso de brújula denegado. Queda en DEMO manual.");
        return;
      }
    }
    if (compassState.listener) {
      window.removeEventListener("deviceorientationabsolute", compassState.listener);
      window.removeEventListener("deviceorientation", compassState.listener);
    }
    compassState.listener = handleDeviceOrientation;
    window.addEventListener("deviceorientationabsolute", compassState.listener, true);
    window.addEventListener("deviceorientation", compassState.listener, true);
    setCompassMode({
      mode: "SENSOR_REAL",
      status: "SENSOR REAL",
      source: "esperando sensor",
      north: "PENDIENTE"
    });
    await auditCompass("compass_sensor_activated");
  } catch (error) {
    setCompassMode({
      mode: "DEMO_MANUAL",
      status: "DEMO MANUAL",
      source: error.message,
      north: "PENDIENTE"
    });
    await auditCompass("compass_permission_error");
    toast("No se pudo activar sensor. Brújula queda en DEMO manual.");
  }
}

function handleDeviceOrientation(event) {
  const reading = compassHeadingFromDeviceOrientation(event);
  if (reading.heading == null) return;
  setCompassMode({
    mode: "SENSOR_REAL",
    status: "SENSOR REAL",
    heading: reading.heading,
    accuracy: reading.accuracy,
    source: reading.source,
    north: reading.north
  });
}

async function enableCompassDemo() {
  if (compassState.listener) {
    window.removeEventListener("deviceorientationabsolute", compassState.listener);
    window.removeEventListener("deviceorientation", compassState.listener);
    compassState.listener = null;
  }
  setCompassMode({
    mode: "DEMO_MANUAL",
    status: "DEMO MANUAL",
    heading: Number(document.getElementById("compass-heading-input").value),
    accuracy: null,
    source: "slider manual",
    north: "PENDIENTE"
  });
  await auditCompass("compass_demo_enabled");
}

function updateCompassDemoHeading(event) {
  if (compassState.mode !== "DEMO_MANUAL") {
    compassState.mode = "DEMO_MANUAL";
    compassState.status = "DEMO MANUAL";
    compassState.source = "slider manual";
    compassState.north = "PENDIENTE";
  }
  setCompassMode({
    heading: Number(event.currentTarget.value),
    accuracy: null
  });
}

function setCompassMode(update) {
  const previous = normalizeHeading(compassState.heading) ?? 0;
  Object.assign(compassState, update);
  compassState.heading = normalizeHeading(compassState.heading) ?? 0;
  compassState.lastDelta = shortestHeadingDelta(previous, compassState.heading) ?? 0;
  renderCompass();
}

async function auditCompass(event) {
  if (!csrfToken) return;
  await postJson(endpoints.compassAudit, {
    event,
    mode: compassState.mode,
    heading: normalizeHeading(compassState.heading),
    source: compassState.source,
    north: compassState.north
  });
}

function renderSystemHealth() {
  const health = state.systemHealth ?? {};
  const readiness = health.readiness ?? {};
  const api = health.api ?? {};
  const storage = health.storage ?? {};
  const audit = health.audit ?? {};
  const exports = health.exports ?? {};
  const session = health.session ?? {};
  const firewall = health.firewall ?? {};
  const latency = Number.isFinite(health.localLatencyMs) ? `${health.localLatencyMs} ms` : "--";
  setText("system-readiness-state", readiness.status ?? "--");
  setText("system-readiness-score", readiness.score == null ? "--" : `${readiness.score}%`);
  setText("system-api-state", api.status ?? "--");
  setText("system-latency", latency);
  setText("system-storage-state", storage.ok ? "OK" : storage.status ?? "--");
  setText("system-audit-state", audit.integrity?.ok ? "INTEGRA" : "REVISAR");
  setText("system-export-state", exports.retention?.pendingVerification == null
    ? "--"
    : `${exports.retention.pendingVerification} pendientes`);
  setText("system-session-state", session.active ? `${session.username} / ${session.role}` : "SIN SESION");
  setText("system-firewall-state", firewall.mode ?? "--");
  renderItemList("system-health-checks", readiness.checks ?? [], (check) => `
    <div class="health-check ${check.status === "OK" ? "ok" : check.status === "WARN" ? "warn" : "bad"}">
      <strong>${escapeHtml(check.status ?? "--")}</strong>
      <span>${escapeHtml(check.name ?? "--")}</span>
      <small>${escapeHtml(check.detail ?? "--")}</small>
    </div>
  `);
  renderItemList("system-health-alerts", readiness.alerts ?? [], (alert) => `
    <div class="health-alert ${alert.severity === "CRITICAL" ? "bad" : "warn"}">
      <strong>${escapeHtml(alert.severity ?? "INFO")}</strong>
      <span>${escapeHtml(alert.message ?? "--")}</span>
    </div>
  `);
}

async function refreshSystemHealth() {
  const started = performance.now();
  const payload = await loadJson(endpoints.systemHealth);
  if (payload && !payload.error) {
    payload.localLatencyMs = Math.round(performance.now() - started);
  }
  state.systemHealth = payload;
  renderSystemHealth();
  toast("Salud del sistema actualizada");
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
  if (!planDraftDirty) planDraft = structuredClone(state.missionPlan?.plan ?? {});
  const plan = activePlan();
  const metrics = plan.metrics ?? {};
  const waypoints = plan.waypoints ?? [];
  const validation = plan.validation ?? {};
  setText("plan-status-badge", plan.status ?? "PLAN");
  setText("plan-cot-ribbon", plan.lastCotUid ? `CoT: ${plan.lastCotUid.slice(0, 18)}...` : "CoT: NO PUBLICADO");
  setText("plan-name", `PLAN: ${plan.name ?? "RUTA NORTE"}`);
  setText("plan-distance", `${metrics.distanceKm ?? "8.6"} km`);
  setText("plan-time", formatMinutes(metrics.estimatedMinutes ?? 130));
  setText("plan-record-count", String(waypoints.length || Math.max(4, state.mission?.records?.length ?? 0)));
  setText("plan-elevation", metrics.elevationSource === "MEASURED" ? `${metrics.elevationGainM} m` : "NO CALC.");
  setText("plan-risk", metrics.risk ?? "MEDIO");
  setText("plan-users-state", `${state.security?.operators?.length ?? "--"} OPS`);
  setText("plan-relay-state", state.lora?.status ?? "--");
  setText("plan-link-state", state.ip?.status ?? "--");
  setText("plan-validation-state", validation.ok ? (plan.status ?? "VALIDATED") : "PEND.");
  setText("plan-points-layer-state", `${waypoints.length} ACTIVOS`);
  setText("plan-coverage-layer-state", `${plan.coverageZones?.length ?? 0} ACTIVAS`);
  setText("plan-note", plan.lastCotUid
    ? `Ultimo CoT publicado: ${plan.lastCotUid}`
    : plan.validation?.errors?.length
      ? `Pendiente: ${plan.validation.errors.join(", ")}`
      : "Plan persistente local. Validar antes de publicar CoT.");
  if (selectedPlanWaypointId && !waypoints.some((point) => point.id === selectedPlanWaypointId)) {
    selectedPlanWaypointId = null;
    planMoveMode = false;
  }
  setHtml("plan-waypoint-list", waypoints.map((point, index) => `
    <button class="plan-list-item${point.id === selectedPlanWaypointId ? " is-selected" : ""}" type="button" data-plan-waypoint-id="${escapeHtml(point.id)}">
      <strong>${index + 1}</strong><span>${escapeHtml(point.label)}</span><small>${escapeHtml(point.role)}</small>
    </button>
  `).join(""));
  renderPlanSegments(waypoints);
  renderPlanValidation(plan);
  planOfflineMap.renderPlan(plan, { selectedWaypointId: selectedPlanWaypointId });
  updatePlanEditState();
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
  const plan = activePlan();
  const metrics = calculatePlanMetrics(plan.waypoints ?? [], plan.metrics ?? {});
  const response = await postJson(endpoints.missionPlan, {
    description: plan.description ?? "Ruta local de campo con cobertura tactica.",
    waypoints: plan.waypoints ?? [],
    coverageZones: plan.coverageZones ?? [],
    metrics
  }, { method: "PATCH" });
  if (response.ok) {
    planDraftDirty = false;
    planDraft = null;
    planAddMode = false;
    planMoveMode = false;
  }
  toast(response.ok ? "Plan persistido en backend" : `Plan no guardado: ${response.error}`);
  await refresh();
}

function activePlan() {
  return planDraft ?? state.missionPlan?.plan ?? {};
}

function togglePlanAddMode() {
  if (!planOfflineMap.isActive()) {
    toast("Edicion bloqueada: el mapa real no esta operativo");
    return;
  }
  planAddMode = !planAddMode;
  if (planAddMode) planMoveMode = false;
  updatePlanEditState();
}

function addPlanWaypointFromMap(coordinate) {
  if (planMoveMode) {
    moveSelectedPlanWaypoint(coordinate);
    return;
  }
  if (!planAddMode) return;
  appendPlanWaypoint(coordinate);
  planAddMode = false;
  updatePlanEditState();
}

function addPlanWaypointFromGps() {
  if (!locationState.current?.lat || !locationState.current?.lon) {
    toast("GPS real sin lectura util. Active GPS y espere una posicion.");
    return;
  }
  appendPlanWaypoint(locationState.current);
}

function appendPlanWaypoint(coordinate) {
  const lat = Number(coordinate?.lat);
  const lon = Number(coordinate?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    toast("Coordenada rechazada");
    return;
  }
  const current = activePlan();
  const points = Array.isArray(current.waypoints) ? current.waypoints : [];
  const role = document.getElementById("plan-point-role").value;
  const label = document.getElementById("plan-point-label").value.trim() || `Punto ${points.length + 1}`;
  const result = appendWaypoint(current, {
    id: `wp-${Date.now().toString(36)}`,
    label: label.slice(0, 80),
    role,
    lat,
    lon
  });
  if (!result.ok) {
    toast(result.error === "waypoint_limit" ? "Limite operativo: 64 puntos por ruta" : "Punto rechazado");
    return;
  }
  result.plan.metrics = calculatePlanMetrics(result.plan.waypoints, result.plan.metrics ?? {});
  planDraft = result.plan;
  planDraftDirty = true;
  selectedPlanWaypointId = result.plan.waypoints[result.index].id;
  renderPlan();
  toast(`Punto ${result.index + 1} agregado. Guarde el plan para persistirlo.`);
}

function selectPlanWaypointFromList(event) {
  const item = event.target.closest("[data-plan-waypoint-id]");
  if (!item) return;
  selectedPlanWaypointId = item.dataset.planWaypointId;
  planMoveMode = false;
  const point = (activePlan().waypoints ?? []).find((candidate) => candidate.id === selectedPlanWaypointId);
  if (point) {
    document.getElementById("plan-point-label").value = point.label ?? "Punto";
    document.getElementById("plan-point-role").value = point.role ?? "CHECKPOINT";
    document.getElementById("plan-point-lat").value = Number(point.lat).toFixed(5);
    document.getElementById("plan-point-lon").value = Number(point.lon).toFixed(5);
  }
  renderPlan();
}

function applySelectedPlanWaypoint() {
  if (!selectedPlanWaypointId) return toast("Seleccione primero un punto");
  const result = updateWaypoint(activePlan(), selectedPlanWaypointId, {
    label: document.getElementById("plan-point-label").value,
    role: document.getElementById("plan-point-role").value,
    lat: document.getElementById("plan-point-lat").value.replace(",", "."),
    lon: document.getElementById("plan-point-lon").value.replace(",", ".")
  });
  if (!result.ok) return toast(`Datos rechazados: ${result.error}`);
  acceptPlanDraft(result.plan);
  toast("Punto actualizado en el borrador");
}

function reorderSelectedPlanWaypoint(direction) {
  if (!selectedPlanWaypointId) return toast("Seleccione primero un punto");
  const result = reorderWaypoint(activePlan(), selectedPlanWaypointId, direction);
  if (!result.ok) return toast(result.error === "route_boundary" ? "El punto ya esta en el limite de la ruta" : "No se pudo reordenar");
  acceptPlanDraft(result.plan);
  toast("Orden de ruta actualizado");
}

function createCoverageFromSelectedWaypoint() {
  const point = (activePlan().waypoints ?? []).find((candidate) => candidate.id === selectedPlanWaypointId);
  if (!point) return toast("Seleccione el punto central de la cobertura");
  const result = upsertCoverageZone(activePlan(), {
    id: `coverage-${point.id}`,
    label: document.getElementById("plan-coverage-label").value,
    center: point,
    radiusKm: document.getElementById("plan-coverage-radius").value,
    transport: document.getElementById("plan-coverage-transport").value
  });
  if (!result.ok) return toast(`Cobertura rechazada: ${result.error}`);
  acceptPlanDraft(result.plan);
  toast("Cobertura creada sobre el punto seleccionado");
}

function acceptPlanDraft(plan) {
  plan.metrics = calculatePlanMetrics(plan.waypoints ?? [], plan.metrics ?? {});
  planDraft = plan;
  planDraftDirty = true;
  renderPlan();
}

function togglePlanMoveMode() {
  if (!selectedPlanWaypointId) {
    toast("Seleccione primero un punto de la lista");
    return;
  }
  if (!planOfflineMap.isActive()) {
    toast("Movimiento bloqueado: el mapa real no esta operativo");
    return;
  }
  planMoveMode = !planMoveMode;
  if (planMoveMode) planAddMode = false;
  updatePlanEditState();
}

function moveSelectedPlanWaypoint(coordinate) {
  const result = moveWaypoint(activePlan(), selectedPlanWaypointId, coordinate);
  if (!result.ok) {
    toast("No se pudo mover el punto seleccionado");
    planMoveMode = false;
    updatePlanEditState();
    return;
  }
  result.plan.metrics = calculatePlanMetrics(result.plan.waypoints, result.plan.metrics ?? {});
  planDraft = result.plan;
  planDraftDirty = true;
  planMoveMode = false;
  renderPlan();
  toast(`Punto ${result.index + 1} movido. Guarde el plan para persistirlo.`);
}

function removeSelectedPlanWaypoint() {
  if (!selectedPlanWaypointId) {
    toast("Seleccione primero el punto que desea quitar");
    return;
  }
  const result = removeWaypoint(activePlan(), selectedPlanWaypointId);
  if (!result.ok) {
    toast(result.error === "minimum_route_waypoints"
      ? "La ruta debe conservar al menos dos puntos"
      : "No se pudo quitar el punto seleccionado");
    return;
  }
  result.plan.metrics = calculatePlanMetrics(result.plan.waypoints, result.plan.metrics ?? {});
  planDraft = result.plan;
  planDraftDirty = true;
  planMoveMode = false;
  selectedPlanWaypointId = result.plan.waypoints[Math.min(result.index, result.plan.waypoints.length - 1)]?.id ?? null;
  renderPlan();
  toast("Punto seleccionado quitado del borrador");
}

function calculatePlanMetrics(points, previous) {
  let distanceKm = 0;
  for (let index = 1; index < points.length; index += 1) {
    distanceKm += haversineKm(points[index - 1], points[index]);
  }
  const roundedDistance = Math.round(distanceKm * 100) / 100;
  return {
    ...previous,
    distanceKm: roundedDistance,
    estimatedMinutes: Math.max(1, Math.round((roundedDistance / 4) * 60))
  };
}

function renderPlanSegments(points) {
  const segments = routeSegments(points);
  setHtml("plan-segment-list", segments.length
    ? segments.map((segment) => `
      <span><strong>${segment.index}</strong>${escapeHtml(segment.fromId)} &gt; ${escapeHtml(segment.toId)}<em>${segment.distanceKm.toFixed(2)} km / ${segment.cumulativeKm.toFixed(2)} km</em></span>
    `).join("")
    : "<span>Ruta sin tramos medibles</span>");
}

function renderPlanValidation(plan) {
  const points = plan.waypoints ?? [];
  const routeOk = points.length >= 2;
  const rolesOk = points.some((point) => point.role === "START") && points.some((point) => point.role === "END");
  const coverageOk = (plan.coverageZones ?? []).length > 0;
  setValidationRow("plan-route-validation-row", "plan-route-validation", routeOk, routeOk ? `${points.length} PUNTOS` : "MIN. 2");
  setValidationRow("plan-roles-validation-row", "plan-roles-validation", rolesOk, rolesOk ? "OK" : "REVISAR");
  setValidationRow("plan-coverage-validation-row", "plan-coverage-validation", coverageOk, coverageOk ? `${plan.coverageZones.length} ACTIVA` : "SIN ZONA");
  setValidationRow("plan-draft-validation-row", "plan-draft-validation", !planDraftDirty, planDraftDirty ? "SIN GUARDAR" : "PERSISTIDO");
  setText("plan-cot-validation", plan.lastCotUid ? "PUBLICADO" : plan.status === "VALIDATED" ? "LISTO" : "NO ENVIADA");
}

function setValidationRow(rowId, valueId, ok, text) {
  setText(valueId, text);
  const row = document.getElementById(rowId);
  row?.classList.toggle("ok", ok);
  row?.classList.toggle("warn", !ok);
}

function haversineKm(left, right) {
  const radiusKm = 6371.0088;
  const toRad = (value) => Number(value) * Math.PI / 180;
  const lat1 = toRad(left.lat);
  const lat2 = toRad(right.lat);
  const deltaLat = lat2 - lat1;
  const deltaLon = toRad(right.lon) - toRad(left.lon);
  const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return 2 * radiusKm * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function updatePlanEditState() {
  setText("plan-edit-state", planMoveMode
    ? "TOQUE NUEVA POSICION"
    : planAddMode
      ? "TOQUE MAPA"
      : planDraftDirty
        ? "CAMBIOS SIN GUARDAR"
        : selectedPlanWaypointId
          ? "PUNTO SELECCIONADO"
          : "EDICION OFF");
  const button = document.getElementById("plan-add-mode");
  const moveButton = document.getElementById("plan-move-selected");
  const removeButton = document.getElementById("plan-remove-selected");
  const applyButton = document.getElementById("plan-apply-selected");
  const upButton = document.getElementById("plan-move-up");
  const downButton = document.getElementById("plan-move-down");
  const coverageButton = document.getElementById("plan-coverage-from-selected");
  button.classList.toggle("is-active", planAddMode);
  button.textContent = planAddMode ? "Cancelar punto" : "Agregar en mapa";
  moveButton.classList.toggle("is-active", planMoveMode);
  moveButton.textContent = planMoveMode ? "Cancelar mover" : "Mover seleccionado";
  moveButton.disabled = !selectedPlanWaypointId;
  removeButton.disabled = !selectedPlanWaypointId;
  applyButton.disabled = !selectedPlanWaypointId;
  coverageButton.disabled = !selectedPlanWaypointId;
  const points = activePlan().waypoints ?? [];
  const selectedIndex = points.findIndex((point) => point.id === selectedPlanWaypointId);
  upButton.disabled = selectedIndex <= 0;
  downButton.disabled = selectedIndex < 0 || selectedIndex >= points.length - 1;
  document.querySelector(".plan-map")?.classList.toggle("is-editing", planAddMode || planMoveMode);
}

async function syncPlanOfflineMap() {
  if (planMapSyncInFlight) return planMapSyncInFlight;
  planMapSyncInFlight = performPlanOfflineMapSync();
  try {
    return await planMapSyncInFlight;
  } finally {
    planMapSyncInFlight = null;
  }
}

async function performPlanOfflineMapSync() {
  const maps = state.maps;
  const ready = Boolean(maps?.offlineReady && maps?.activeMap?.type === "PMTILES");
  const fallback = document.getElementById("plan-map-fallback");
  if (!ready) {
    planOfflineMap.destroy();
    fallback?.classList.add("is-visible");
    setPlanMapHealth(false, "SIN MAPA OFFLINE");
    return false;
  }
  setText("plan-map-mode", "CARGANDO PMTILES");
  setText("plan-map-health", "MAPA: CARGANDO");
  const result = await loadOfflineMapResilient(planOfflineMap, maps);
  if (!result.ok) {
    fallback?.classList.add("is-visible");
    setPlanMapHealth(false, `ERROR: ${result.reason ?? "carga"}`);
    return false;
  }
  fallback?.classList.remove("is-visible");
  setPlanMapHealth(true, "PMTILES OPERATIVO");
  planOfflineMap.renderPlan(activePlan(), { selectedWaypointId: selectedPlanWaypointId });
  planOfflineMap.updateOperator(locationState.current);
  requestAnimationFrame(() => planOfflineMap.fitPlan(activePlan()));
  return true;
}

function setPlanMapHealth(ok, detail) {
  setText("plan-map-mode", ok ? "MAPA REAL" : "FALLBACK");
  setText("plan-map-health", `MAPA: ${detail}`);
  setText("plan-map-validation", ok ? "REAL_UNVERIFIED" : "ERROR");
  setText("plan-offline-validation", ok ? "PMTILES ACTIVO" : "NO DISPONIBLE");
  document.getElementById("plan-map-validation-row")?.classList.toggle("ok", ok);
  document.getElementById("plan-map-validation-row")?.classList.toggle("bad", !ok);
  document.getElementById("plan-offline-validation-row")?.classList.toggle("ok", ok);
  document.getElementById("plan-offline-validation-row")?.classList.toggle("bad", !ok);
  updatePlanEditState();
}

async function validateMissionPlan() {
  if (planDraftDirty) {
    toast("Guarde el borrador antes de validar el plan");
    return;
  }
  const response = await postJson(endpoints.missionPlanValidate, {});
  toast(response.ok ? "Plan validado por backend" : `Plan invalido: ${(response.validation?.errors ?? []).join(", ")}`);
  await refresh();
}

async function publishMissionPlanCot() {
  if (planDraftDirty) {
    toast("Publicacion bloqueada: guarde y valide el borrador primero");
    return;
  }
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
      map.querySelectorAll(".map-point,.map-label,.geojson-layer,.geojson-label").forEach((node) => node.remove());
      const operatorRecord = locationState.current ? [{
        label: "Operador GPS real",
        type: "GPS",
        source: "browser-gps",
        lat: locationState.current.lat,
        lon: locationState.current.lon
      }] : [];
      const operational = operationalGeoJsonCache;
      const prepared = state.maps?.activePreparedMap ?? state.maps?.preparedMaps?.[0] ?? null;
      const bounds = operational?.bbox ?? prepared?.bbox ?? mapBounds([...records, ...operatorRecord]);
      setText("map-lat-north", `LAT ${formatCoord(bounds.north)}`);
      setText("map-lat-south", `LAT ${formatCoord(bounds.south)}`);
      setText("map-lon-west", `LON ${formatCoord(bounds.west)}`);
      setText("map-lon-east", `LON ${formatCoord(bounds.east)}`);
      renderOperationalGeoJson(map, bounds, operational);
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
      renderOperatorOverlay(map, bounds);
    }
  };
}

async function loadOperationalGeoJson(maps) {
  const url = maps?.operationalGeoJson?.url;
  if (!url) {
    operationalGeoJsonCache = null;
    operationalGeoJsonUrl = "";
    return;
  }
  if (operationalGeoJsonCache && operationalGeoJsonUrl === url) return;
  try {
    const data = await loadJson(url);
    operationalGeoJsonCache = {
      ...data,
      bbox: geoJsonBounds(data)
    };
    operationalGeoJsonUrl = url;
  } catch (error) {
    console.warn("TRILYNK operational GeoJSON unavailable", error);
    operationalGeoJsonCache = null;
  }
}

function renderOperationalGeoJson(map, bounds, collection) {
  if (!collection?.features?.length) return;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.classList.add("geojson-layer");
  svg.setAttribute("viewBox", "0 0 1000 1000");
  svg.setAttribute("preserveAspectRatio", "none");
  for (const feature of collection.features) {
    const geometry = feature.geometry ?? {};
    if (geometry.type === "LineString") {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", svgPathForLine(geometry.coordinates, bounds));
      path.setAttribute("class", `geojson-line ${geoLayerClass(feature)}`);
      svg.append(path);
    } else if (geometry.type === "Polygon") {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", svgPathForLine(geometry.coordinates[0], bounds, true));
      path.setAttribute("class", `geojson-polygon ${geoLayerClass(feature)}`);
      svg.append(path);
    } else if (geometry.type === "Point") {
      const [lon, lat] = geometry.coordinates;
      const projected = projectToMap({ lat, lon }, bounds);
      const marker = document.createElement("div");
      marker.className = `geojson-label ${geoLayerClass(feature)}`;
      marker.style.left = `${projected.x}%`;
      marker.style.top = `${projected.y}%`;
      marker.textContent = feature.properties?.name ?? feature.properties?.layer ?? "POI";
      map.append(marker);
    }
  }
  map.append(svg);
}

function svgPathForLine(coordinates = [], bounds, close = false) {
  const commands = coordinates.map(([lon, lat], index) => {
    const point = projectToSvg({ lat, lon }, bounds);
    return `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`;
  });
  return `${commands.join(" ")}${close ? " Z" : ""}`;
}

function projectToSvg(location, bounds) {
  return {
    x: Math.round(normalizeCoord(location.lon, bounds.west, bounds.east) * 1000),
    y: Math.round((1 - normalizeCoord(location.lat, bounds.south, bounds.north)) * 1000)
  };
}

function projectToMap(location, bounds) {
  return {
    x: normalizeCoord(location.lon, bounds.west, bounds.east) * 100,
    y: (1 - normalizeCoord(location.lat, bounds.south, bounds.north)) * 100
  };
}

function geoLayerClass(feature) {
  return `layer-${String(feature.properties?.layer ?? "poi").replace(/[^a-z0-9_-]/gi, "-").toLowerCase()}`;
}

function geoJsonBounds(collection) {
  const coords = [];
  for (const feature of collection.features ?? []) {
    collectCoordinates(feature.geometry, coords);
  }
  const lons = coords.map(([lon]) => Number(lon)).filter(Number.isFinite);
  const lats = coords.map(([, lat]) => Number(lat)).filter(Number.isFinite);
  if (!lons.length || !lats.length) return null;
  return paddedBounds(Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons));
}

function collectCoordinates(geometry, output) {
  if (!geometry) return;
  if (geometry.type === "Point") {
    output.push(geometry.coordinates);
  } else if (geometry.type === "LineString") {
    output.push(...geometry.coordinates);
  } else if (geometry.type === "Polygon") {
    for (const ring of geometry.coordinates) output.push(...ring);
  }
}

function renderOperatorOverlay(map, bounds) {
  const marker = document.getElementById("operator-position");
  const accuracy = document.getElementById("operator-accuracy");
  if (!marker || !accuracy) return;
  if (!locationState.current) {
    marker.classList.add("is-hidden");
    accuracy.classList.add("is-hidden");
    return;
  }
  const x = normalizeCoord(locationState.current.lon, bounds.west, bounds.east) * 100;
  const y = (1 - normalizeCoord(locationState.current.lat, bounds.south, bounds.north)) * 100;
  marker.style.left = `${x}%`;
  marker.style.top = `${y}%`;
  marker.classList.remove("is-hidden");
  const precision = Math.max(34, Math.min(180, Number(locationState.current.accuracy ?? 35) * 0.9));
  accuracy.style.left = `${x}%`;
  accuracy.style.top = `${y}%`;
  accuracy.style.width = `${precision}px`;
  accuracy.style.height = `${precision}px`;
  accuracy.classList.remove("is-hidden");
  map.dataset.operatorSource = "browser-gps";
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

function renderOfflineSync() {
  const sync = state.sync ?? {};
  const counts = sync.summary?.counts ?? {};
  const transport = sync.transport ?? {};
  const certificate = transport.clientCertificate ?? {};
  setText("sync-mode", sync.mode ?? "LOCAL_ONLY");
  setText("sync-pending", String(counts.PENDING ?? 0));
  setText("sync-retry", String(counts.RETRY ?? 0));
  setText("sync-delivered", String(counts.DELIVERED ?? 0));
  setText("sync-conflicts", String(counts.CONFLICT ?? 0));
  setText("sync-failed", String((counts.FAILED ?? 0) + (counts.BLOCKED ?? 0)));
  setText("sync-due", String(sync.summary?.due ?? 0));
  setText("sync-target", transport.target ?? "NO CONFIGURADO");
  setText("sync-tls", transport.tls ?? "--");
  setText("sync-mtls", transport.mutualTls ? "ACTIVO" : "--");
  setText("sync-cert", certificate.validNow ? `VALIDO / ${formatTimestamp(certificate.validTo)}` : sync.centralConfigured ? "NO VALIDO" : "--");
  setText("sync-last-attempt", transport.lastAttempt
    ? `${sync.schedulerActive ? "AUTO" : "MANUAL"} / ${transport.lastAttempt.ok ? "OK" : "FALLO"} / ${formatTimestamp(transport.lastAttempt.at)}`
    : sync.schedulerActive ? "AUTO / EN ESPERA" : "--");
  setText("sync-notice", !sync.centralConfigured
    ? "Operacion LOCAL ONLY: la cola queda persistida y no se pierde al reiniciar. Configure un central antes de transmitir."
    : !sync.centralReady
      ? `Gateway configurado pero NO LISTO: ${transport.configurationError ?? "certificado fuera de vigencia"}. La cola no se transmite.`
      : "Gateway TAK listo: TLS 1.3 + mTLS y recibos idempotentes obligatorios.");
  const entries = sync.entries ?? [];
  setHtml("sync-entry-list", entries.length ? entries.map((entry) => {
    const retryable = ["FAILED", "RETRY"].includes(entry.status) || (entry.status === "BLOCKED" && entry.payloadStored);
    const conflict = entry.status === "CONFLICT";
    return `<article class="sync-entry">
      <span><strong>${escapeHtml(entry.eventId ?? entry.id)}</strong><small>${escapeHtml(entry.id)} / intento ${entry.attemptCount ?? 0}</small></span>
      <span class="badge ${entry.status === "DELIVERED" ? "ok" : conflict || entry.status === "FAILED" ? "bad" : "warn"}">${escapeHtml(entry.status ?? "PENDING")}</span>
      ${retryable ? `<button class="button" type="button" data-sync-action="retry" data-sync-id="${escapeHtml(entry.id)}">Reintentar</button>` : ""}
      ${conflict ? `<button class="button" type="button" data-sync-action="keep" data-sync-id="${escapeHtml(entry.id)}">Conservar local</button><button class="button danger" type="button" data-sync-action="remote" data-sync-id="${escapeHtml(entry.id)}">Aceptar central</button>` : ""}
    </article>`;
  }).join("") : '<div class="item">Cola vacia</div>');
}

async function runOfflineSync() {
  const response = await postJson("/v1/sync/run", {});
  toast(response.ok
    ? `Sincronizacion completada: ${response.processed ?? 0} elementos`
    : response.error === "central_not_configured"
      ? "Central no configurado. La cola local permanece protegida."
      : response.error === "central_not_ready"
        ? "Gateway central no listo. Revise certificados y configuracion; la cola permanece protegida."
      : `Sincronizacion no disponible: ${response.error ?? "error"}`);
  await refresh();
}

async function handleSyncEntryAction(event) {
  const button = event.target.closest("[data-sync-action]");
  if (!button) return;
  const id = encodeURIComponent(button.dataset.syncId);
  const action = button.dataset.syncAction;
  const response = action === "retry"
    ? await postJson(`/v1/sync/outbox/${id}/retry`, {})
    : await postJson(`/v1/sync/conflicts/${id}/resolve`, {
        strategy: action === "keep" ? "KEEP_LOCAL" : "ACCEPT_REMOTE"
      });
  toast(response.ok ? "Estado de sincronizacion actualizado" : `Accion rechazada: ${response.error}`);
  await refresh();
}

function renderAuditConsole() {
  const audit = state.securityAudit ?? {};
  const integrity = audit.integrity ?? {};
  const summary = audit.summary ?? {};
  setText("audit-chain-state", integrity.ok ? "INTEGRA" : "FALLO");
  setText("audit-entry-count", String(summary.total ?? integrity.entries ?? "--"));
  setText("audit-critical-count", String(summary.critical ?? "--"));
  setText("audit-warning-count", String(summary.warning ?? "--"));
  setText("audit-last-hash", String(integrity.lastHash ?? "--").slice(0, 18));
  const latestCritical = summary.latestCritical;
  setText("audit-critical-alert", latestCritical
    ? `CRITICA: ${latestCritical.event} / ${latestCritical.reason ?? latestCritical.actor ?? "--"} / ${formatMissionTime(latestCritical.at)}`
    : "Sin alertas criticas recientes");
  renderAuditEventOptions(summary.events ?? []);
  renderItemList("audit-console-list", audit.entries ?? [], (entry) => `
    <div class="audit-entry ${entry.severity?.toLowerCase() ?? "info"}">
      <div class="item-head">
        <strong>${escapeHtml(entry.event ?? "--")}</strong>
        <span class="badge ${entry.severity === "CRITICAL" ? "bad" : entry.severity === "WARNING" ? "warn" : "ok"}">${escapeHtml(entry.severity ?? "INFO")}</span>
      </div>
      <div>${escapeHtml(entry.actor ?? entry.username ?? entry.method ?? "--")} ${escapeHtml(entry.path ?? entry.packageName ?? entry.reason ?? "")}</div>
      <small>${escapeHtml(entry.at ?? "--")} / hash ${escapeHtml(String(entry.hash ?? "--").slice(0, 18))} / prev ${escapeHtml(String(entry.previousHash ?? "--").slice(0, 18))}</small>
    </div>
  `);
}

function renderAuditEventOptions(events) {
  const select = document.getElementById("audit-event-filter");
  if (!select) return;
  const current = select.value;
  const options = ['<option value="">Todos los eventos</option>']
    .concat(events.map((event) => `<option value="${escapeHtml(event)}">${escapeHtml(event)}</option>`));
  select.innerHTML = options.join("");
  select.value = events.includes(current) ? current : "";
}

async function refreshAuditConsole() {
  const event = document.getElementById("audit-event-filter").value;
  const severity = document.getElementById("audit-severity-filter").value;
  const params = new URLSearchParams({ limit: "160" });
  if (event) params.set("event", event);
  if (severity) params.set("severity", severity);
  state.securityAudit = await loadJson(`${endpoints.securityAudit}?${params.toString()}`);
  renderAuditConsole();
  toast("Auditoria filtrada");
}

function exportAuditLog() {
  window.open(endpoints.securityAuditExport, "_blank", "noopener");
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

async function activateGpsReal() {
  locationState.support = "geolocation" in navigator ? "SOPORTADO" : "NO SOPORTADO";
  locationState.secureContext = window.isSecureContext ? "SEGURO" : "NO SEGURO";
  if (!navigator.geolocation) {
    locationState.mode = gpsStatusAfterEvent(locationState.mode, "NOT_SUPPORTED");
    locationState.permission = "NO SOPORTADO";
    locationState.source = "unavailable";
    locationState.lastError = "navigator.geolocation ausente";
    await auditLocation("gps_not_supported", { reason: "navigator.geolocation ausente" });
    renderLocationStatus();
    toast("GPS del navegador no disponible en este equipo");
    return;
  }
  if (!window.isSecureContext) {
    locationState.mode = gpsStatusAfterEvent(locationState.mode, "INSECURE");
    locationState.permission = "BLOQUEADO";
    locationState.lastError = "contexto no seguro";
    await auditLocation("gps_insecure_context", { reason: "window.isSecureContext=false" });
    renderLocationStatus();
    toast("GPS bloqueado: el navegador exige contexto seguro. Usa http://127.0.0.1 o HTTPS.");
    return;
  }
  locationState.mode = gpsStatusAfterEvent(locationState.mode, "ACTIVATE");
  locationState.source = "browser-gps";
  locationState.lastError = "esperando lectura del navegador";
  renderLocationStatus();
  await updateGeoPermission();
  if (locationState.permission === "DENIED") {
    locationState.mode = gpsStatusAfterEvent(locationState.mode, "PERMISSION_DENIED");
    renderLocationStatus();
    toast("Permiso GPS denegado. Habilitalo en la configuracion del navegador.");
    return;
  }
  locationState.mode = gpsStatusAfterEvent(locationState.mode, "PERMISSION_GRANTED");
  if (locationState.watchId != null) {
    toast("GPS real ya esta activo");
    return;
  }
  navigator.geolocation.getCurrentPosition(handleGpsPosition, handleGpsError, {
    enableHighAccuracy: true,
    maximumAge: 0,
    timeout: 12000
  });
  await auditLocation("gps_activation_requested", { permission: locationState.permission });
  locationState.watchId = navigator.geolocation.watchPosition(handleGpsPosition, handleGpsError, {
    enableHighAccuracy: true,
    maximumAge: 3000,
    timeout: 10000
  });
  toast("GPS real solicitado. Autoriza ubicacion si el navegador lo pide.");
}

async function updateGeoPermission() {
  if (!navigator.permissions?.query) {
    locationState.permission = "CONSULTA NO DISPONIBLE";
    return;
  }
  try {
    const result = await navigator.permissions.query({ name: "geolocation" });
    locationState.permission = result.state.toUpperCase();
  } catch {
    locationState.permission = "PENDIENTE";
  }
}

function handleGpsPosition(position) {
  locationState.mode = gpsStatusAfterEvent(locationState.mode, "POSITION");
  locationState.permission = "GRANTED";
  locationState.source = "browser-gps";
  locationState.lastError = "--";
  locationState.current = {
    lat: position.coords.latitude,
    lon: position.coords.longitude,
    accuracy: position.coords.accuracy,
    altitude: position.coords.altitude,
    heading: position.coords.heading,
    speed: position.coords.speed,
    timestamp: new Date(position.timestamp).toISOString(),
    source: "browser-gps"
  };
  renderLocationStatus();
  mapAdapter.render(state.mission?.records ?? []);
  offlineMap.updateOperator(locationState.current);
  if (locationState.cameraMode === CAMERA_MODE.RUMBO_ARRIBA && Number.isFinite(Number(locationState.current.heading))) {
    offlineMap.setBearing(locationState.current.heading);
  } else if (locationState.cameraMode === CAMERA_MODE.RUMBO_ARRIBA) {
    locationState.cameraMode = CAMERA_MODE.SEGUIR;
    locationState.follow = true;
    toast("Rumbo GPS no disponible; seguimiento norte-arriba activo");
  }
  if (locationState.follow) {
    centerOnOperator({ silent: true });
  }
}

async function handleGpsError(error) {
  locationState.mode = gpsStatusAfterEvent(locationState.mode, error.code === error.PERMISSION_DENIED ? "PERMISSION_DENIED" : "FAILURE");
  locationState.source = "unavailable";
  locationState.permission = error.code === error.PERMISSION_DENIED ? "DENIED" : locationState.permission;
  locationState.lastError = gpsErrorLabel(error);
  const event = error.code === error.PERMISSION_DENIED ? "gps_permission_denied" : "gps_error";
  await auditLocation(event, { reason: error.message, permission: locationState.permission });
  renderLocationStatus();
  toast(error.code === error.PERMISSION_DENIED ? "Permiso GPS denegado" : `No se pudo obtener GPS real: ${locationState.lastError}`);
}

async function diagnoseGps() {
  locationState.support = "geolocation" in navigator ? "SOPORTADO" : "NO SOPORTADO";
  locationState.secureContext = window.isSecureContext ? "SEGURO" : "NO SEGURO";
  await updateGeoPermission();
  const details = [
    `secure=${locationState.secureContext}`,
    `api=${locationState.support}`,
    `permiso=${locationState.permission}`,
    `origen=${window.location.origin}`,
    `error=${locationState.lastError}`
  ].join(" / ");
  locationState.lastError = details;
  await auditLocation("gps_diagnostic_requested", { reason: details });
  renderLocationStatus();
  toast(details);
}

function gpsErrorLabel(error) {
  if (!error) return "error desconocido";
  if (error.code === error.PERMISSION_DENIED) return "permiso denegado";
  if (error.code === error.POSITION_UNAVAILABLE) return "posicion no disponible en Windows/dispositivo";
  if (error.code === error.TIMEOUT) return "timeout sin lectura GPS";
  return error.message || "error GPS desconocido";
}

function centerOnOperator({ silent = false } = {}) {
  if (!locationState.current) {
    if (!silent) toast("No hay ubicacion GPS real para centrar");
    return;
  }
  const bounds = activeMapBounds();
  if (bounds && !pointInBounds(locationState.current, bounds)) {
    renderGpsCoverage(locationState.current);
    if (!silent) toast(`GPS valido fuera de cobertura offline (${distanceToBoundsKm(locationState.current, bounds).toFixed(1)} km)`);
    return;
  }
  if (!locationState.follow) locationState.cameraMode = CAMERA_MODE.CENTRAR;
  if (!offlineMap.center(locationState.current)) {
    mapAdapter.render([...(state.mission?.records ?? []), {
      label: "Operador",
      type: "GPS",
      source: "browser-gps",
      lat: locationState.current.lat,
      lon: locationState.current.lon
    }]);
  }
  if (!silent) toast("Mapa centrado en el operador");
}

function toggleGpsFollow() {
  locationState.follow = !locationState.follow;
  locationState.cameraMode = locationState.follow ? CAMERA_MODE.SEGUIR : CAMERA_MODE.LIBRE;
  renderLocationStatus();
  toast(locationState.follow ? "Seguimiento de operador activado" : "Seguimiento de operador detenido");
  if (locationState.follow) centerOnOperator({ silent: true });
}

function cycleGpsCameraMode() {
  const modes = [CAMERA_MODE.LIBRE, CAMERA_MODE.CENTRAR, CAMERA_MODE.SEGUIR, CAMERA_MODE.RUMBO_ARRIBA];
  locationState.cameraMode = modes[(modes.indexOf(locationState.cameraMode) + 1) % modes.length];
  locationState.follow = [CAMERA_MODE.SEGUIR, CAMERA_MODE.RUMBO_ARRIBA].includes(locationState.cameraMode);
  if (locationState.cameraMode !== CAMERA_MODE.LIBRE) centerOnOperator({ silent: true });
  renderLocationStatus();
  toast(`Camara GPS: ${locationState.cameraMode.replace("_", " ")}`);
}

function suspendGpsFollowByUser() {
  if (!locationState.follow) return;
  locationState.follow = false;
  locationState.cameraMode = CAMERA_MODE.LIBRE;
  renderLocationStatus();
  toast("Seguimiento suspendido por exploracion manual. Pulsa Seguir para reanudar.");
}

function refreshGpsFreshness() {
  if (locationState.mode === GPS_STATUS.TRACKING && !isFreshGpsSample(locationState.current)) {
    locationState.mode = gpsStatusAfterEvent(locationState.mode, "SAMPLE_STALE");
    locationState.follow = false;
    locationState.cameraMode = CAMERA_MODE.LIBRE;
    locationState.lastError = "muestra GPS vencida";
    renderLocationStatus();
  }
}

async function registerCurrentGps() {
  if (!locationState.current) {
    toast("Activa GPS real antes de registrar punto");
    return;
  }
  const response = await postJson(endpoints.locationRecord, {
    label: "GPS operador",
    lat: locationState.current.lat,
    lon: locationState.current.lon,
    accuracy: locationState.current.accuracy,
    timestamp: locationState.current.timestamp,
    source: "browser-gps",
    permission: locationState.permission
  });
  toast(response.ok ? "Punto GPS real registrado" : `GPS rechazado: ${response.error}`);
  await refresh();
}

async function auditLocation(event, extra = {}) {
  if (!csrfToken) return;
  await postJson(endpoints.locationAudit, {
    event,
    mode: locationState.mode,
    source: locationState.source,
    permission: locationState.permission,
    ...extra
  });
}

async function auditMapEvent(event, extra = {}) {
  if (!csrfToken) return;
  await postJson(endpoints.locationAudit, {
    event,
    mode: state.maps?.mode,
    source: state.maps?.activeMap?.name ?? "none",
    ...extra
  });
}

async function prepareCurrentOfflineMap() {
  const location = locationState.current ?? state.location?.latest ?? { lat: -34.6037, lon: -58.3816 };
  if (!currentSession?.permissions?.includes("mission:configure")) {
    toast("Preparar mapas requiere supervisor/admin");
    return;
  }
  const name = window.prompt("Nombre de la zona offline", "sector-operativo-trilynk");
  if (!name) return;
  const radius = Number(window.prompt("Radio de cobertura en km", "10"));
  if (!Number.isFinite(radius) || radius <= 0) {
    toast("Radio invalido");
    return;
  }
  const response = await postJson(endpoints.mapsPrepare, {
    name,
    center: {
      lat: location.lat,
      lon: location.lon
    },
    radiusKm: radius,
    minZoom: 6,
    maxZoom: 14,
    layers: [
      "base",
      "roads",
      "water",
      "buildings",
      "poi",
      "boundaries",
      "mission_boundaries",
      "waypoints",
      "coverage_zones",
      "hazards",
      "sos",
      "gps_records",
      "mission_route",
      "operator_position"
    ]
  });
  if (!response.ok) {
    toast(`Mapa offline rechazado: ${response.error}`);
    return;
  }
  toast(`Zona preparada: ${response.plan.fileName}. Falta generar/colocar PMTiles.`);
  await refresh();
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
  try {
    const response = await fetch(url, {
      method,
      headers: {
        "content-type": "application/json",
        ...(csrfToken ? { "x-csrf-token": csrfToken } : {})
      },
      body: JSON.stringify(body)
    });
    if (response.status === 401) {
      handleSessionExpired(false);
      return { error: "auth_required" };
    }
    if (response.status === 403) {
      toast("Accion bloqueada por seguridad o rol");
    }
    if (response.status === 423) {
      toast("Modo mision cerrada activo");
    }
    if (response.status === 429) {
      toast("Demasiadas solicitudes. Reintentando de forma controlada.");
      return { error: "rate_limited" };
    }
    return await response.json();
  } catch (error) {
    toast("Servidor local temporalmente no disponible");
    return { error: "network_error", detail: error.message };
  }
}

async function login(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const button = event.currentTarget.querySelector("button[type='submit']");
  button.disabled = true;
  button.textContent = "Verificando...";
  try {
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
      const detail = body.lockedUntil ? ` hasta ${formatTime(body.lockedUntil)}` : "";
      setLoginStatus(loginErrorText(body.error, detail));
      toast(loginErrorText(body.error, detail));
      return;
    }
    setSession(body.session);
    event.currentTarget.reset();
    hideLogin();
    setLoginStatus("");
    toast("Sesion iniciada");
    await refresh();
    scheduleAutoRefresh();
  } catch (error) {
    setLoginStatus(`Login no disponible: ${error.message}`);
    toast("Login no disponible. Revise servidor local.");
  } finally {
    button.disabled = false;
    button.textContent = "Iniciar sesion";
  }
}

function loginErrorText(error, detail = "") {
  if (error === "operator_locked") return `Operador bloqueado temporalmente${detail}`;
  if (error === "invalid_credentials") return "Usuario o clave local incorrectos";
  if (error === "auth_required") return "Sesion requerida";
  return `Login rechazado: ${error ?? "error desconocido"}`;
}

function setLoginStatus(message) {
  const target = document.getElementById("login-status");
  if (target) target.textContent = message;
}

function createOfflineMapGuard({ containerId = "offline-map-layer", onMapClick = null, onUserPan = null } = {}) {
  let runtime = null;
  let importFailure = "";
  let importAttempt = 0;
  let lastImportFailureAt = 0;
  const fallback = {
    async load() {
      if (runtime) return runtime.load(...arguments);
      if (importFailure && Date.now() - lastImportFailureAt < 500) {
        return { ok: false, reason: importFailure };
      }
      try {
        importAttempt += 1;
        const module = await import(`./offline-map.js?v=${CLIENT_BUILD}&r=${importAttempt}`);
        runtime = module.createOfflineMapRuntime({
          containerId,
          onEvent: auditMapEvent,
          onMapClick,
          onUserPan
        });
        importFailure = "";
        lastImportFailureAt = 0;
        return runtime.load(...arguments);
      } catch (error) {
        console.warn("TRILYNK offline map disabled", error);
        importFailure = error.message;
        lastImportFailureAt = Date.now();
        await auditMapEvent("offline_map_module_failed", { reason: error.message });
        return { ok: false, reason: error.message };
      }
    },
    updateOperator(location) {
      runtime?.updateOperator(location);
    },
    center(location) {
      return runtime?.center(location) ?? false;
    },
    zoomIn() {
      return runtime?.zoomIn() ?? false;
    },
    zoomOut() {
      return runtime?.zoomOut() ?? false;
    },
    resize() {
      return runtime?.resize() ?? false;
    },
    setBearing(bearing) {
      return runtime?.setBearing(bearing) ?? false;
    },
    renderRecords(records) {
      runtime?.renderRecords(records);
    },
    renderPlan(plan, options) {
      runtime?.renderPlan(plan, options);
    },
    fitPlan(plan) {
      return runtime?.fitPlan(plan) ?? false;
    },
    setPlanLayerVisibility(layer, visible) {
      return runtime?.setPlanLayerVisibility(layer, visible) ?? false;
    },
    isActive() {
      return runtime?.isActive() ?? false;
    },
    diagnostics() {
      return runtime?.diagnostics() ?? {
        active: false,
        loaded: false,
        renderer: "DEMO",
        source: "NONE",
        mapName: null,
        lastError: importFailure,
        webgl: null,
        mapLibreSupported: null,
        secureContext: window.isSecureContext,
        browser: "--",
        container: null
      };
    },
    destroy() {
      runtime?.destroy();
    }
  };
  return fallback;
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
  state = {};
  serverMapDiagnostics = null;
  offlineMap.destroy();
  planOfflineMap.destroy();
  if (locationState.watchId != null && navigator.geolocation) navigator.geolocation.clearWatch(locationState.watchId);
  locationState.watchId = null;
  locationState.mode = GPS_STATUS.OFF;
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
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
  currentView = name;
  responsiveShell.setActiveView(name);
  const titles = {
    overview: ["OPERACION CONDOR 01", "Mapa operativo local"],
    operations: ["COMUNICACIONES", "Canales, mensajes, PTT y senalizacion multimedia."],
    air: ["CONTROL DE DRONES", "Telemetria y comandos de simulacion."],
    logs: ["EVENTOS", "Registro local y cola de salida."],
    field: ["VALIDACION DE CAMPO", "Hardware, dispositivos, perdida de red, cola y central autorizado."],
    drill: ["ENSAYO DE DESPLIEGUE", "Tablet, celular, corte WAN, cola y central TAK autorizado."],
    release: ["LIBERACION CONTROLADA", "Preflight, recuperacion y bloqueo de despliegue por evidencia."],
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
  if (name === "plan" && currentSession) {
    requestAnimationFrame(() => syncPlanOfflineMap());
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

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.register("/command/service-worker.js", { scope: "/command/" }).catch((error) => {
    console.warn("TRILYNK PWA service worker no disponible", error);
  });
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

