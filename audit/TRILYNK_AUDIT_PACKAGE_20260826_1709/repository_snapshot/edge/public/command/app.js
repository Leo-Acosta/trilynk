import {
  compassHeadingFromDeviceOrientation,
  formatHeading,
  headingCardinal,
  normalizeHeading,
  normalizeScreenOrientation,
  shortestHeadingDelta
} from "./compass-math.js";
import {
  appendCompassSample,
  COMPASS_STATUS,
  evaluateCompassHealth
} from "./compass-domain.js";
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
  buildGpsObservation,
  CAMERA_MODE,
  distanceToBoundsKm,
  evaluateCoverage,
  evaluateGpsHealth,
  GPS_STATUS,
  GPS_THRESHOLDS,
  gpsStatusAfterEvent,
  isFreshGpsSample,
  pointInBounds,
  sampleAgeMs
} from "./gps-domain.js";
import { smallestVerifiedMapForPoint, validateMapCatalog, verifiedFallback } from "./map-catalog.js";
import {
  createMapWorkspace,
  loadMapWorkspace,
  MAP_PREPARATION_STATES,
  saveMapWorkspace,
  transitionMapPreparation,
  workspacePreparationRequest
} from "./map-workspace.js";
import {
  estimateClockObservation,
  evaluatePntConfidence,
  PNT_STATUS
} from "./pnt-domain.js";
import { CONTEXT_ACTION_IDS, deriveContextCapabilities } from "./context-actions.js";
import {
  createPwaLifecycleController,
  evaluateUpdateReadiness
} from "./pwa-lifecycle.js";

const CLIENT_BUILD = "gate-17-5-operator-dedupe-1";
const MAP_WORKSPACE_KEY = "trilynk.map.workspace.v1";
const ATTACHMENT_MAX_BYTES = 50 * 1024 * 1024;
const ATTACHMENT_CHUNK_BYTES = 128 * 1024;
const VOICE_NOTE_MAX_DURATION_MS = 60_000;
const VIDEO_MESSAGE_MAX_DURATION_MS = 60_000;
const PTT_HEARTBEAT_MS = 5_000;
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
  mediaHealth: "/v1/media/health-check",
  mediaSessions: "/v1/media/sessions",
  ptt: "/v1/ptt/status",
  pttAcquire: "/v1/ptt/floor/acquire",
  pttHeartbeat: "/v1/ptt/floor/heartbeat",
  pttRelease: "/v1/ptt/floor/release",
  audioCalls: "/v1/audio/calls",
  chat: "/v1/chat/messages",
  chatConversations: "/v1/chat/conversations",
  chatAttachments: "/v1/chat/attachments",
  mission: "/v1/mission/records",
  entities: "/v1/mission/entities?includePlan=true",
  maps: "/v1/maps/status",
  mapsDiagnostics: "/v1/maps/diagnostics",
  mapsPrepare: "/v1/maps/prepare",
  mapsActivate: "/v1/maps/activate",
  mapsVerify: "/v1/maps/verify",
  mapsRollback: "/v1/maps/rollback",
  location: "/v1/location/status",
  locationRecord: "/v1/location/records",
  locationAudit: "/v1/location/audit",
  security: "/v1/security/status",
  systemHealth: "/v1/system/health",
  compassAudit: "/v1/compass/audit",
  pntStatus: "/v1/pnt/status",
  pntAudit: "/v1/pnt/audit",
  communications: "/v1/communications/status",
  communicationsEvaluate: "/v1/communications/evaluate",
  securityAudit: "/v1/security/audit",
  securityAuditExport: "/v1/security/audit/export",
  securityObservability: "/v1/security/observability",
  modules: "/v1/modules/status",
  air: "/v1/air/status",
  telemetry: "/v1/air/telemetry",
  airAudit: "/v1/air/audit",
  events: "/v1/events",
  outbox: "/v1/outbox",
  sync: "/v1/sync/status",
  fieldValidation: "/v1/field-validation",
  deploymentDrill: "/v1/deployment-drill",
  releaseStatus: "/v1/release/status",
  continuumReadiness: "/v1/continuum/readiness",
  devices: "/v1/devices"
};

let autoRefresh = true;
let refreshTimer = null;
let refreshInFlight = null;
let state = {};
let mapWorkspace = loadMapWorkspace(localStorage, MAP_WORKSPACE_KEY);
let mapPreparationCancelled = false;
let chatKindFilter = "";
let chatSearchQuery = "";
let conversationTypeFilter = "";
let selectedConversationId = "mission";
let csrfToken = "";
let currentSession = null;
let airEnduranceSnapshot = null;
let lastOperationExport = null;
let selectedOperationExport = null;
let lastVerifiedOperation = null;
let operationalGeoJsonCache = null;
let operationalGeoJsonUrl = "";
const pendingUiActions = new Set();
const voiceNoteState = {
  state: "IDLE",
  recorder: null,
  stream: null,
  chunks: [],
  startedAt: 0,
  durationMs: 0,
  mimeType: null,
  timer: null,
  autoStop: null,
  discard: false,
  file: null,
  previewUrl: "",
  operationId: 0
};
const videoMessageState = {
  state: "IDLE",
  recorder: null,
  stream: null,
  chunks: [],
  startedAt: 0,
  durationMs: 0,
  mimeType: null,
  timer: null,
  autoStop: null,
  discard: false,
  file: null,
  previewUrl: "",
  thumbnailUrl: "",
  facingMode: "environment",
  resolution: "--",
  operationId: 0
};
const pttClientState = {
  state: "IDLE",
  leaseId: null,
  leaseToken: null,
  heartbeat: null,
  pointerId: null,
  requestInFlight: false,
  holdRequested: false
};
const audioCallState = {
  call: null,
  peer: null,
  localStream: null,
  remoteStream: null,
  signalCursor: 0,
  pendingIce: [],
  pendingOffer: null,
  pollTimer: null,
  statsTimer: null,
  reconnectTimer: null,
  reconnectAttempts: 0,
  lastStats: null,
  metrics: null,
  mediaOperationId: 0,
  mediaRequestPending: false,
  detail: "Disponible entre operadores autenticados en la red IP local."
};
const physicalProbeState = restorePhysicalProbeState();

async function runUiActionOnce(key, buttonIds, action) {
  if (pendingUiActions.has(key)) {
    toast("Accion en curso. Espere la confirmacion local.");
    return null;
  }

  const buttons = buttonIds
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  pendingUiActions.add(key);
  buttons.forEach((button) => {
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
  });

  try {
    return await action();
  } finally {
    pendingUiActions.delete(key);
    buttons.forEach((button) => {
      button.disabled = false;
      button.removeAttribute("aria-busy");
    });
  }
}
let serverMapDiagnostics = null;
let currentView = "overview";
let planDraft = null;
let planDraftDirty = false;
let planAddMode = false;
let planMoveMode = false;
let selectedPlanWaypointId = null;
let selectedEntityId = null;
let contextActionPanelOpen = false;
let contextActionReturnFocus = null;
let pwaStatusPanelOpen = false;
let pwaStatusReturnFocus = null;
let pwaRuntimeState = {};
let cartographySearchResults = [];
const enabledEntityLayers = new Set(["OPERATOR", "TEAM", "RELAY", "VEHICLE", "SENSOR", "ASSET", "TRACKS"]);
let lastRecoverySnapshot = null;
let planMapSyncInFlight = null;
let communicationsEvaluationInFlight = null;
const compassState = {
  heading: 0,
  mode: "DEMO_MANUAL",
  status: COMPASS_STATUS.DEMO,
  accuracy: null,
  north: "PENDIENTE",
  source: "slider manual",
  permission: "PENDIENTE",
  quality: "DEMO",
  confidence: "NINGUNA",
  screenAngle: 0,
  lastReading: null,
  acquisitionStartedAt: null,
  samples: [],
  requested: false,
  paused: false,
  watchdog: null,
  lastAuditStatus: null,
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
  secureContext: window.isSecureContext ? "SEGURO" : "NO SEGURO",
  quality: "SIN MUESTRA",
  confidence: "NINGUNA",
  coverage: { status: "SIN COBERTURA CONFIGURADA", inside: null, distanceKm: null },
  movement: { distanceMeters: 0, totalDistanceMeters: 0, speed: null, heading: null, moved: false },
  consecutiveErrors: 0,
  lastTransition: null,
  acquisitionTimer: null,
  fallbackTimer: null,
  activationId: 0
};
const pntState = {
  time: null,
  assessment: null,
  lastAuditKey: null
};
const mapAdapter = createDemoMapAdapter("mission-map");
const offlineMap = createOfflineMapGuard({
  containerId: "offline-map-layer",
  onUserPan: suspendGpsFollowByUser,
  onEntitySelect: selectOperationalEntity,
  onFeatureInspect: renderCartographyFeatureDetail,
  onViewportChange: persistSharedMapViewport
});
const planOfflineMap = createOfflineMapGuard({
  containerId: "plan-offline-map-layer",
  onMapClick: addPlanWaypointFromMap,
  onViewportChange: persistSharedMapViewport
});
const configOfflineMap = createOfflineMapGuard({
  containerId: "config-offline-map-layer",
  onViewportChange: persistSharedMapViewport
});
const sosOfflineMap = createOfflineMapGuard({
  containerId: "sos-offline-map-layer",
  onViewportChange: persistSharedMapViewport
});
const responsiveShell = createResponsiveShell({
  onMapResize: () => {
    offlineMap.resize();
    planOfflineMap.resize();
    configOfflineMap.resize();
    sosOfflineMap.resize();
  }
});
const pwaLifecycle = createPwaLifecycleSafely();

function createPwaLifecycleSafely() {
  try {
    return createPwaLifecycleController({
      build: CLIENT_BUILD,
      captureSnapshot: capturePwaRuntimeSnapshot,
      onRestore: restorePwaRuntimeSnapshot,
      onState: renderPwaRuntimeState,
      onUpdateReady: () => toast("Actualizacion PWA lista. Revise el estado antes de aplicarla."),
      updateReadiness: () => evaluateUpdateReadiness({
        planDraftDirty,
        voiceRecording: voiceNoteState.state === "RECORDING",
        pttHeld: !["IDLE", "RELEASED", "EXPIRED"].includes(pttClientState.state),
        callActive: Boolean(audioCallState.call && !["ENDED", "FAILED"].includes(audioCallState.call.state))
      })
    });
  } catch (error) {
    console.error("TRILYNK PWA lifecycle isolated during bootstrap", error);
    document.body.dataset.pwaLifecycle = "ISOLATED";
    return {
      start: () => null,
      persist: () => null,
      requestInstall: async () => ({ accepted: false, reason: "PWA_LIFECYCLE_UNAVAILABLE" }),
      activateUpdate: () => ({ accepted: false, reason: "PWA_LIFECYCLE_UNAVAILABLE" }),
      state: () => ({ isolated: true })
    };
  }
}

document.body.dataset.runtimeBootstrap = "NAVIGATION_READY";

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
document.querySelectorAll("[data-conversation-type]").forEach((button) => {
  button.addEventListener("click", () => {
    conversationTypeFilter = button.dataset.conversationType;
    document.querySelectorAll("[data-conversation-type]").forEach((candidate) => candidate.classList.toggle("is-active", candidate === button));
    renderConversations();
  });
});
document.querySelectorAll("[data-message-pane-target]").forEach((button) => {
  button.addEventListener("click", () => setMessagePane(button.dataset.messagePaneTarget));
});
document.querySelectorAll("[data-composer-toggle]").forEach((button) => {
  button.addEventListener("click", () => toggleComposerTool(button.dataset.composerToggle));
});
document.getElementById("message-search-input").addEventListener("input", (event) => {
  chatSearchQuery = event.currentTarget.value.trim().toLocaleLowerCase("es");
  renderChat();
});
document.getElementById("message-input").addEventListener("input", saveCurrentMessageDraft);
document.querySelectorAll("[data-entity-layer]").forEach((input) => {
  input.addEventListener("change", () => {
    if (input.checked) enabledEntityLayers.add(input.dataset.entityLayer);
    else enabledEntityLayers.delete(input.dataset.entityLayer);
    renderOperationalEntities();
  });
});
document.getElementById("refresh").addEventListener("click", refresh);
document.getElementById("context-action-toggle").addEventListener("click", (event) => openContextActionPanel({ trigger: event.currentTarget }));
document.getElementById("context-action-close").addEventListener("click", () => closeContextActionPanel({ restoreFocus: true }));
document.getElementById("context-action-list").addEventListener("click", handleContextAction);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && contextActionPanelOpen) {
    event.preventDefault();
    closeContextActionPanel({ restoreFocus: true });
  } else if (event.key === "Escape" && pwaStatusPanelOpen) {
    event.preventDefault();
    closePwaStatusPanel({ restoreFocus: true });
  }
});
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
document.getElementById("compass-calibrate").addEventListener("click", requestCompassCalibration);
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
document.getElementById("map-preparation-cancel").addEventListener("click", cancelMapPreparation);
document.getElementById("map-package-verify").addEventListener("click", verifySelectedMapPackage);
document.getElementById("map-package-activate").addEventListener("click", activateSelectedMapPackage);
document.getElementById("map-package-rollback").addEventListener("click", rollbackMapPackage);
document.getElementById("map-zone-use-view").addEventListener("click", useCurrentMapViewForZone);
document.getElementById("map-zone-use-gps").addEventListener("click", useCurrentGpsForZone);
document.getElementById("map-zone-mode").addEventListener("change", updateMapZoneForm);
document.getElementById("map-keep-view").addEventListener("click", () => { locationState.follow = false; locationState.cameraMode = CAMERA_MODE.LIBRE; renderLocationStatus(); });
document.getElementById("map-auto-package").addEventListener("click", selectBestMapForCurrentGps);
document.getElementById("map-package-select").addEventListener("change", renderSelectedMapPackage);
document.getElementById("cartography-search-form").addEventListener("submit", searchCartography);
document.getElementById("cartography-density").addEventListener("change", (event) => {
  offlineMap.setLabelDensity(event.currentTarget.value);
  planOfflineMap.setLabelDensity(event.currentTarget.value);
  mapWorkspace = createMapWorkspace({ ...mapWorkspace, labelDensity: event.currentTarget.value });
  persistMapWorkspace();
  renderCartographyDiagnostics();
});
document.querySelectorAll("[data-cartography-layer]").forEach((input) => {
  input.addEventListener("change", () => {
    const group = input.dataset.cartographyLayer;
    offlineMap.setCartographyLayerVisibility(group, input.checked);
    planOfflineMap.setCartographyLayerVisibility(group, input.checked);
    mapWorkspace = createMapWorkspace({ ...mapWorkspace, layers: { ...mapWorkspace.layers, [group]: input.checked } });
    persistMapWorkspace();
    renderCartographyDiagnostics();
  });
});
initializeMapWorkspaceControls();
document.getElementById("field-sos").addEventListener("click", () => showView("sos"));
document.getElementById("sos-form").addEventListener("submit", sendSos);
document.getElementById("sos-form-secondary").addEventListener("submit", sendSos);
document.getElementById("sos-open-map").addEventListener("click", () => showView("overview"));
document.getElementById("config-open-map").addEventListener("click", () => showView("overview"));
document.getElementById("sos-fill-gps").addEventListener("click", fillSosDemoGps);
document.getElementById("sos-cancel").addEventListener("click", cancelSosVisual);
document.getElementById("chat-form").addEventListener("submit", sendChatMessage);
document.getElementById("conversation-form").addEventListener("submit", createConversation);
document.getElementById("conversation-list").addEventListener("click", selectConversation);
document.getElementById("chat-messages").addEventListener("click", recordMessageReceipt);
document.getElementById("attachment-form").addEventListener("submit", uploadSecureAttachment);
document.getElementById("attachment-list").addEventListener("click", handleAttachmentAction);
document.getElementById("voice-note-toggle").addEventListener("click", toggleVoiceNoteRecording);
document.getElementById("voice-note-pause").addEventListener("click", toggleVoiceNotePause);
document.getElementById("voice-note-send").addEventListener("click", sendVoiceNoteDraft);
document.getElementById("voice-note-cancel").addEventListener("click", discardVoiceNoteRecording);
document.getElementById("video-message-toggle").addEventListener("click", toggleVideoMessageCapture);
document.getElementById("video-message-pause").addEventListener("click", toggleVideoMessagePause);
document.getElementById("video-message-camera").addEventListener("click", switchVideoMessageCamera);
document.getElementById("video-message-send").addEventListener("click", sendVideoMessageDraft);
document.getElementById("video-message-cancel").addEventListener("click", discardVideoMessage);
document.getElementById("audio-call-start").addEventListener("click", startAudioCall);
document.getElementById("audio-call-answer").addEventListener("click", answerAudioCall);
document.getElementById("audio-call-end").addEventListener("click", () => endAudioCall("operator_hangup"));
document.getElementById("mission-record-form").addEventListener("submit", addMissionRecord);
document.getElementById("open-chat").addEventListener("click", focusChat);
document.getElementById("quick-text").addEventListener("click", sendQuickText);
configurePttButton(document.getElementById("quick-audio"));
document.getElementById("quick-video").addEventListener("click", openVideoMessageRecorder);
document.getElementById("quick-audio-video").addEventListener("click", createAudioSession);
document.getElementById("quick-video-map").addEventListener("click", openVideoOnMap);
document.getElementById("pwa-status-toggle").addEventListener("click", togglePwaStatusPanel);
document.getElementById("pwa-status-close").addEventListener("click", closePwaStatusPanel);
document.getElementById("pwa-install").addEventListener("click", installPrivatePwa);
document.getElementById("pwa-apply-update").addEventListener("click", applyPwaUpdate);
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
document.getElementById("air-link-loss").addEventListener("click", () => setSimulatedAirLink(false));
document.getElementById("air-link-reconnect").addEventListener("click", () => setSimulatedAirLink(true));
document.querySelectorAll(".touch-keyboard button").forEach((button) => {
  button.addEventListener("click", () => handleTouchKeyboard(button));
});

let restoredRuntime = null;
try {
  restoredRuntime = pwaLifecycle.start();
} catch (error) {
  console.error("TRILYNK PWA lifecycle isolated during startup", error);
  document.body.dataset.pwaLifecycle = "ISOLATED";
  pwaRuntimeState = {
    ...pwaRuntimeState,
    lifecycle: "DEGRADED",
    recoveryWarning: "Lifecycle PWA aislado. La consola operativa continua disponible."
  };
}
physicalProbeState.durableStateRestored = Boolean(restoredRuntime);
capturePhysicalOrientation();
showView(restoredRuntime?.view ?? "overview");
initialize();
document.body.dataset.runtimeBootstrap = "READY";
setInterval(tickAirEnduranceClock, 1000);
setInterval(refreshGpsFreshness, 1000);
setInterval(refreshPntConfidence, 1000);
setInterval(pollAudioCallDiscovery, 2000);
setInterval(checkClientBuild, 30_000);
compassState.watchdog = setInterval(refreshCompassFreshness, 1000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    if (physicalProbeState.suspendObserved) physicalProbeState.resumeObserved = true;
    physicalProbeState.lastResumeAt = new Date().toISOString();
    persistPhysicalProbeState();
    refreshGpsFreshness();
    resumeCompassAfterVisibility();
  } else {
    physicalProbeState.suspendObserved = true;
    physicalProbeState.lastSuspendAt = new Date().toISOString();
    persistPhysicalProbeState();
    persistCriticalStateForLifecycle("visibility_hidden");
    pauseCompassForVisibility();
    releasePttFloor({ reason: "visibility_hidden", silent: true });
    if (["RECORDING", "PAUSED"].includes(voiceNoteState.state)) stopVoiceNoteRecording({ discard: false, reason: "visibility_hidden" });
    if (["PREVIEW", "RECORDING", "PAUSED"].includes(videoMessageState.state)) discardVideoMessage();
    if (audioCallState.call && !["ENDED", "FAILED"].includes(audioCallState.call.state)) {
      endAudioCall("visibility_hidden");
    }
  }
});
window.addEventListener("orientationchange", () => { handleCompassScreenRotation(); capturePhysicalOrientation(); }, { passive: true });
screen.orientation?.addEventListener?.("change", () => { handleCompassScreenRotation(); capturePhysicalOrientation(); });
window.addEventListener("offline", () => { physicalProbeState.wanOfflineObserved = true; persistPhysicalProbeState(); });
window.addEventListener("online", () => { if (physicalProbeState.wanOfflineObserved) physicalProbeState.recovered = true; persistPhysicalProbeState(); });
window.addEventListener("pagehide", () => {
  persistCriticalStateForLifecycle("pagehide");
  releaseCompassResources();
  releasePttFloor({ reason: "pagehide", silent: true, keepalive: true });
  releaseVoiceNoteResources();
  releaseVideoMessageResources();
  cleanupAudioCallMedia();
});

async function initialize() {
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
    if (navigator.serviceWorker?.controller) {
      navigator.serviceWorker.ready.then((registration) => registration.update()).catch(() => {});
      toast("Actualizacion detectada. Se descargara sin interrumpir esta operacion.");
      return;
    }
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
  physicalProbeState.localCoreReachable = true;
  persistPhysicalProbeState();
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
          "compassAudit",
          "pntAudit",
          "communicationsEvaluate",
          "mediaHealth",
          "pttAcquire",
          "pttHeartbeat",
          "pttRelease",
          "securityAuditExport"
        ].includes(key))
        .map(async ([key, url]) => {
          const requestedAt = new Date().toISOString();
          const started = performance.now();
          const payload = await loadJson(url);
          const receivedAt = new Date().toISOString();
          if (key === "systemHealth" && payload && !payload.error) {
            payload.localLatencyMs = Math.round(performance.now() - started);
          }
          if (key === "pntStatus" && payload && !payload.error) {
            payload.clientRequestedAt = requestedAt;
            payload.clientReceivedAt = receivedAt;
            payload.roundTripMs = Math.round(performance.now() - started);
            pntState.time = estimateClockObservation({
              serverObservedAt: payload.observedAt,
              clientRequestedAt: requestedAt,
              clientReceivedAt: receivedAt,
              source: payload.timeSource
            });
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
  renderConversations();
  renderChat();
  renderOperationalSummary();
  renderCompass();
  renderLocationStatus();
  refreshPntConfidence({ audit: false });
  await refreshCommunicationsArchitecture();
  await renderMapStatus();
  renderMissionConfig();
  renderPlan();
  if (currentView === "plan") await syncPlanOfflineMap();
  renderVoiceStatus();
  renderVideoStatus();
  renderLinksStatus();
  renderDeviceRegistry();
  renderModulesStatus();
  renderSosStatus();
  if (currentView === "settings") await syncConfigOfflineMap();
  if (currentView === "sos") await syncSosOfflineMap();
  if (!offlineMap.isActive()) {
    mapAdapter.render(state.mission?.records ?? [], state.maps);
  }
  offlineMap.renderRecords(state.mission?.records ?? []);
  renderOperationalEntities();
  renderSecurity();
  renderSystemHealth();
  renderAudit();
  renderEvents();
  renderOfflineSync();
  renderOperationHistory();
  renderAuditConsole();
  renderPrivacyObservability();
  renderFieldValidation();
  renderDeploymentDrill();
  renderReleaseReadiness();
}

function renderFieldValidation() {
  const campaign = state.fieldValidation?.campaign;
  const summary = campaign?.summary ?? { pass: 0, pending: 15, fail: 0, blocked: 0, ready: false };
  setText("field-campaign-status", humanizePolicyStep(campaign?.status ?? "NOT_STARTED"));
  setText("field-pass", String(summary.pass ?? 0));
  setText("field-pending", String(summary.pending ?? 0));
  setText("field-fail", String(summary.fail ?? 0));
  setText("field-blocked", String(summary.blocked ?? 0));
  setText("field-readiness-note", summary.ready
    ? "Todos los controles tienen evidencia. La campana puede cerrarse."
    : `${summary.pass ?? 0}/${summary.total ?? 15} controles aprobados. No declarar despliegue validado.`);
  const checks = campaign?.checks ?? [];
  setHtml("field-check-list", checks.length ? checks.map((check) => {
    const automatic = check.kind === "AUTOMATED";
    return `
    <article class="field-check-row" data-field-check="${escapeHtml(check.id)}" data-field-kind="${escapeHtml(check.kind)}">
      <div class="field-check-title">
        <span class="badge ${check.status === "PASS" ? "ok" : check.status === "FAIL" ? "bad" : "warn"}">${escapeHtml(check.status)}</span>
        <strong>${escapeHtml(check.label)}</strong>
        <small>${escapeHtml(check.kind)}</small>
      </div>
      <select data-field-status aria-label="Estado ${escapeHtml(check.label)}"${automatic ? " disabled" : ""}>
        ${["PENDING", "PASS", "FAIL", "BLOCKED"].map((status) => `<option value="${status}"${status === check.status ? " selected" : ""}>${status}</option>`).join("")}
      </select>
      <input data-field-note maxlength="500" value="${escapeHtml(check.note ?? "")}" placeholder="Evidencia, dispositivo, resultado y observacion"${automatic ? " disabled" : ""}>
      <button class="button" type="button" data-field-save${automatic ? " disabled" : ""}>${automatic ? "Automatico" : "Guardar"}</button>
      <small class="field-check-meta">${escapeHtml(check.updatedAt ?? "Sin ejecutar")} / ${escapeHtml(check.updatedBy ?? "--")}</small>
    </article>`;
  }).join("") : '<div class="item">Inicie una campana de validacion.</div>');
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
  if (!button || button.disabled) return;
  const row = button.closest("[data-field-check]");
  const id = row.dataset.fieldCheck;
  const status = row.querySelector("[data-field-status]").value;
  const note = row.querySelector("[data-field-note]").value;
  const evidence = currentDeviceEvidence();
  const response = await postJson(`/v1/field-validation/checks/${encodeURIComponent(id)}`, {
    status,
    note,
    evidence,
    source: row.dataset.fieldKind === "EXTERNAL" ? "EXTERNAL" : "PHYSICAL"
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
  const summary = drill?.summary ?? { pass: 0, pending: 16, fail: 0, blocked: 0, total: 16, ready: false };
  setText("drill-status", humanizePolicyStep(drill?.status ?? "NOT_STARTED"));
  setText("drill-pass", String(summary.pass ?? 0));
  setText("drill-pending", String(summary.pending ?? 0));
  setText("drill-fail", String(summary.fail ?? 0));
  setText("drill-blocked", String(summary.blocked ?? 0));
  setText("drill-note", summary.ready
    ? "Las dieciseis puertas tienen evidencia. El ensayo puede cerrarse."
    : `${summary.pass ?? 0}/${summary.total ?? 16} puertas aprobadas. La validacion fisica no se infiere desde datos demo.`);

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
  const deviceClass = classifyPhysicalDevice();
  const syncCounts = state.sync?.summary?.counts ?? {};
  const audioConnected = audioCallState.peer?.connectionState === "connected";
  return {
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    platform: navigator.userAgentData?.platform ?? navigator.platform ?? "unknown",
    userAgent: navigator.userAgent,
    deviceClass,
    orientation: screen.orientation?.type ?? (window.innerWidth >= window.innerHeight ? "landscape" : "portrait"),
    observedOrientations: [...physicalProbeState.observedOrientations].join(","),
    secureContext: window.isSecureContext,
    standalone: window.matchMedia?.("(display-mode: standalone)")?.matches === true,
    serviceWorkerControlled: Boolean(navigator.serviceWorker?.controller),
    gpsMode: locationState.mode,
    latitude: Number.isFinite(gps?.lat) ? Number(gps.lat.toFixed(7)) : null,
    longitude: Number.isFinite(gps?.lon) ? Number(gps.lon.toFixed(7)) : null,
    accuracy: Number.isFinite(gps?.accuracy) ? Number(gps.accuracy) : null,
    compassMode: compassState.mode,
    heading: Number.isFinite(compassState.heading) ? Number(compassState.heading) : null,
    compassAccuracy: Number.isFinite(compassState.accuracy) ? Number(compassState.accuracy) : null,
    online: navigator.onLine,
    suspendObserved: physicalProbeState.suspendObserved,
    resumeObserved: physicalProbeState.resumeObserved,
    durableStateRestored: physicalProbeState.durableStateRestored,
    localCoreReachable: physicalProbeState.localCoreReachable,
    wanOfflineObserved: physicalProbeState.wanOfflineObserved,
    recovered: physicalProbeState.recovered,
    queuedOperations: Number(syncCounts.PENDING ?? 0) + Number(syncCounts.RETRY ?? 0),
    duplicates: Number(syncCounts.CONFLICT ?? 0),
    lost: Number(syncCounts.FAILED ?? 0),
    audioMode: audioConnected && audioCallState.metrics ? "REAL" : "UNVERIFIED",
    bidirectional: audioConnected && Number(audioCallState.metrics?.bitrateKbps ?? 0) > 0,
    peerCount: audioConnected ? 2 : 1,
    deviceCount: Number(sessionStorage.getItem("trilynk.physical.deviceCount") ?? 1),
    centralMode: state.sync?.mode ?? state.deploymentDrill?.sync?.mode ?? "LOCAL_ONLY",
    capturedAt: new Date().toISOString()
  };
}

function classifyPhysicalDevice() {
  const shortest = Math.min(window.screen?.width ?? window.innerWidth, window.screen?.height ?? window.innerHeight);
  const touch = navigator.maxTouchPoints > 0;
  if (!touch) return "NOTEBOOK";
  return shortest >= 600 ? "TABLET" : "PHONE";
}

function restorePhysicalProbeState() {
  try {
    const saved = JSON.parse(sessionStorage.getItem("trilynk.physical.probe") ?? "{}");
    return { observedOrientations: new Set(saved.observedOrientations ?? []), suspendObserved: false, resumeObserved: false, durableStateRestored: false, localCoreReachable: false, wanOfflineObserved: false, recovered: false, ...saved, observedOrientations: new Set(saved.observedOrientations ?? []) };
  } catch {
    return { observedOrientations: new Set(), suspendObserved: false, resumeObserved: false, durableStateRestored: false, localCoreReachable: false, wanOfflineObserved: false, recovered: false };
  }
}

function capturePhysicalOrientation() {
  physicalProbeState.observedOrientations.add(screen.orientation?.type ?? (window.innerWidth >= window.innerHeight ? "landscape" : "portrait"));
  persistPhysicalProbeState();
}

function persistPhysicalProbeState() {
  try {
    sessionStorage.setItem("trilynk.physical.probe", JSON.stringify({ ...physicalProbeState, observedOrientations: [...physicalProbeState.observedOrientations] }));
  } catch {
    // La evidencia en memoria sigue disponible aunque el navegador limite sessionStorage.
  }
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
  const selected = payload?.selectedPreflight;
  const validity = payload?.selectedPreflightValidity;
  const selectedIsValid = validity?.ok === true;
  setText("release-status", report?.decision === "GO" ? "GO" : report ? "NO-GO" : "SIN PREFLIGHT");
  setText("release-score", String(report?.score ?? 0));
  setText("release-declaration", report?.declaration ?? "Ejecute el preflight del canal deseado.");
  setText("release-last", selected ? `${selected.channel} / ${selected.status}` : "SIN PREFLIGHT DEL CANAL");
  setText("release-validity", selectedIsValid ? formatReleaseValidity(selected.expiresAt) : humanizeReleaseError(validity?.error));
  setText("release-seal", selected?.sealSha256 ? selected.sealSha256.slice(0, 16) : "--");
  setText("release-scope", report?.scope ?? "--");
  setText("release-latest-candidate", candidate ? `${candidate.channel} / ${candidate.id}` : "--");
  setText("release-field-warning", report?.channel === "development"
    ? "El GO local habilita pruebas, no un despliegue privado de campo."
    : report?.channel === "pilot" && report?.decision !== "GO"
      ? "NO-GO: complete la matriz fisica aplicable de GATE 15 antes de liberar."
      : report?.channel === "production" ? "Produccion exige ademas central TAK y firma externa verificables." : "");
  document.getElementById("release-candidate").disabled = !selectedIsValid;
  setHtml("release-check-list", (report?.checks ?? []).map((check) => `
    <article class="release-check-row ${check.status.toLowerCase()}">
      <span class="badge ${check.status === "PASS" ? "ok" : check.required ? "bad" : "warn"}">${escapeHtml(check.status)}</span>
      <div><strong>${escapeHtml(check.label)}</strong><small>${escapeHtml(check.detail)}</small></div>
      <em>${check.required ? "OBLIGATORIO" : "NO REQUERIDO"}</em>
    </article>`).join("") || '<div class="item">Sin evaluacion disponible.</div>');
  renderContinuumReadiness();
}

function renderContinuumReadiness() {
  const report = state.continuumReadiness?.report;
  setText("continuum-status", report?.decision ?? "SIN EVALUAR");
  setText("continuum-score", `${report?.score ?? 0}% / confianza ${Math.round((report?.confidence ?? 0) * 100)}%`);
  setText("continuum-declaration", report?.declaration ?? "La evaluacion se carga desde evidencia de Campo y Ensayo.");
  setText("continuum-next", report?.nextAuthorizedSubgates?.length ? report.nextAuthorizedSubgates.join(" + ") : "BLOQUEADO");
  setHtml("continuum-check-list", (report?.dimensions ?? []).map((dimension) => `
    <article class="release-check-row ${dimension.status.toLowerCase()}">
      <span class="badge ${dimension.status === "PASS" ? "ok" : dimension.status === "PENDING" ? "warn" : "bad"}">${escapeHtml(dimension.status)}</span>
      <div><strong>${escapeHtml(dimension.label)}</strong><small>${escapeHtml(dimension.detail)}</small></div>
      <em>${escapeHtml(dimension.action)}</em>
    </article>`).join("") || '<div class="item">Sin evidencia de prerrequisitos.</div>');
}

async function refreshReleaseStatus() {
  const channel = document.getElementById("release-channel").value;
  const [payload, continuum] = await Promise.all([
    loadJson(`${endpoints.releaseStatus}?channel=${encodeURIComponent(channel)}`),
    loadJson(endpoints.continuumReadiness)
  ]);
  if (payload && !payload.error) state.releaseStatus = payload;
  if (continuum && !continuum.error) state.continuumReadiness = continuum;
  renderReleaseReadiness();
}

async function runReleasePreflight() {
  const channel = document.getElementById("release-channel").value;
  const response = await postJson("/v1/release/preflight", { channel });
  toast(response.ok ? `Preflight ${response.report.status}` : `Preflight rechazado: ${response.error}`);
  await refreshReleaseStatus();
}

async function createReleaseCandidate() {
  const channel = document.getElementById("release-channel").value;
  const preflightId = state.releaseStatus?.selectedPreflight?.id;
  if (!preflightId) return toast("Ejecute un preflight vigente para este canal");
  const response = await postJson("/v1/release/candidates", { channel, preflightId });
  toast(response.ok ? `Candidato ${response.candidate.id} creado` : `Liberacion bloqueada: ${response.error}`);
  await refreshReleaseStatus();
}

function formatReleaseValidity(expiresAt) {
  const remainingMs = Date.parse(expiresAt) - Date.now();
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return "CADUCADO";
  return `${Math.max(1, Math.ceil(remainingMs / 60000))} MIN`;
}

function humanizeReleaseError(error) {
  return ({
    release_preflight_required: "NO EJECUTADO",
    release_preflight_expired: "CADUCADO",
    release_preflight_integrity_failed: "SELLO INVALIDO",
    release_evidence_changed: "EVIDENCIA CAMBIO",
    release_context_changed: "CONTEXTO CAMBIO",
    release_channel_mismatch: "CANAL DISTINTO",
    release_preflight_blocked: "NO-GO"
  })[error] ?? "NO VIGENTE";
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

function renderOperationalEntities() {
  const all = Array.isArray(state.entities?.entities) ? state.entities.entities : [];
  const localOperatorId = currentSession && locationState.current
    ? `operator:${currentSession.username}`
    : null;
  const visible = all.filter((entity) => {
    // The live browser marker owns the authenticated operator while GPS is active.
    if (localOperatorId && entity.id === localOperatorId) return false;
    const layer = ["WAYPOINT", "CHECKPOINT"].includes(entity.type) ? "WAYPOINT" : entity.type;
    return enabledEntityLayers.has(layer);
  });
  const live = all.filter((entity) => entity.status === "LIVE").length;
  setText("entity-live-count", `${live} LIVE`);
  offlineMap.renderEntities(visible, {
    showTracks: enabledEntityLayers.has("TRACKS"),
    selectedEntityId
  });
  const selected = all.find((entity) => entity.id === selectedEntityId);
  renderOperationalEntityDetail(selected);
  renderContextActionPanel();
}

function selectOperationalEntity(entityId) {
  selectedEntityId = entityId;
  renderOperationalEntities();
  openContextActionPanel({ trigger: document.activeElement });
}

function selectedOperationalEntity() {
  return (state.entities?.entities ?? []).find((entity) => entity.id === selectedEntityId) ?? null;
}

function currentContextCapabilities() {
  return deriveContextCapabilities({
    entity: selectedOperationalEntity(),
    session: currentSession,
    links: {
      ip: state.ip?.status,
      lora: state.lora?.status
    },
    taskModuleAvailable: false
  });
}

function renderContextActionPanel() {
  const model = currentContextCapabilities();
  const entity = selectedOperationalEntity();
  setText("context-action-title", model.context.entityName.toUpperCase());
  setText("context-action-subtitle", entity
    ? `${entity.type} · ${entity.source} · ${entity.status}`
    : "Seleccione un operador o activo verificable en el mapa.");
  setHtml("context-action-evidence", `
    <span>ESTADO<strong>${escapeHtml(model.context.entityStatus)}</strong></span>
    <span>RUTA<strong>${escapeHtml(model.context.transportMode)}</strong></span>
    <span>PROCEDENCIA<strong>${escapeHtml(String(entity?.source ?? "NONE"))}</strong></span>
    <span>PNT<strong>${escapeHtml(String(entity?.confidence?.label ?? "NINGUNA"))}</strong></span>`);
  setHtml("context-action-list", model.actions.map((item) => `
    <button class="context-action-item" type="button" data-context-action="${escapeHtml(item.id)}" ${item.enabled ? "" : "disabled"} aria-describedby="context-action-help-${escapeHtml(item.id)}">
      <strong>${escapeHtml(item.label)}</strong>
      <span class="context-action-state">${item.enabled ? "DISPONIBLE" : "BLOQUEADO"}</span>
      <small id="context-action-help-${escapeHtml(item.id)}">${escapeHtml(item.detail)}</small>
    </button>`).join(""));
  const toggle = document.getElementById("context-action-toggle");
  toggle?.setAttribute("aria-expanded", String(contextActionPanelOpen));
  if (toggle) toggle.disabled = !entity;
}

function openContextActionPanel({ trigger = null } = {}) {
  if (!selectedOperationalEntity()) {
    renderContextActionPanel();
    toast("Seleccione primero un operador o activo verificable en el mapa.");
    return;
  }
  contextActionReturnFocus = trigger instanceof HTMLElement ? trigger : document.activeElement;
  contextActionPanelOpen = true;
  const panel = document.getElementById("context-action-panel");
  panel.hidden = false;
  renderContextActionPanel();
  requestAnimationFrame(() => panel.querySelector("button:not(:disabled)")?.focus({ preventScroll: true }));
}

function closeContextActionPanel({ restoreFocus = false } = {}) {
  contextActionPanelOpen = false;
  const panel = document.getElementById("context-action-panel");
  panel.hidden = true;
  document.getElementById("context-action-toggle")?.setAttribute("aria-expanded", "false");
  if (restoreFocus && contextActionReturnFocus?.isConnected) contextActionReturnFocus.focus({ preventScroll: true });
}

function handleContextAction(event) {
  const button = event.target.closest("[data-context-action]");
  if (!button || button.disabled) return;
  const actionId = button.dataset.contextAction;
  const model = currentContextCapabilities();
  const action = model.actions.find((candidate) => candidate.id === actionId);
  const entity = selectedOperationalEntity();
  if (!action?.enabled || !entity) return;

  if (actionId === CONTEXT_ACTION_IDS.CLOSE) return closeContextActionPanel({ restoreFocus: true });
  closeContextActionPanel();
  if (actionId === CONTEXT_ACTION_IDS.LOCATION) {
    showView("overview");
    offlineMap.center(entity);
    toast(`${entity.name}: ${action.detail}`);
    return;
  }
  if (actionId === CONTEXT_ACTION_IDS.MESSAGE) {
    showView("operations");
    const input = document.getElementById("message-input");
    if (!input.value.trim()) input.value = `@${entity.name} `;
    const brief = document.querySelector('#chat-form input[name="allowBriefFallback"]');
    brief.checked = model.context.transportMode === "LORA_ONLY";
    saveCurrentMessageDraft();
    input.focus({ preventScroll: true });
    toast("Mensaje preparado; revise y confirme antes de enviar.");
    return;
  }
  if (actionId === CONTEXT_ACTION_IDS.CALL) {
    showView("operations");
    setInputValue("audio-call-target", entity.name);
    document.getElementById("audio-call-start")?.focus({ preventScroll: true });
    toast("Destino cargado; la llamada aun no fue iniciada.");
    return;
  }
  if (actionId === CONTEXT_ACTION_IDS.FILE) {
    showView("operations");
    const transfer = document.getElementById("attachment-transfer");
    transfer.open = true;
    document.getElementById("attachment-file")?.focus({ preventScroll: true });
    toast("Transferencia preparada; seleccione y confirme el archivo.");
    return;
  }
  if (actionId === CONTEXT_ACTION_IDS.SOS) {
    showView("sos");
    toast("Gestion SOS abierta; ninguna alerta fue transmitida.");
  }
}

function renderOperationalEntityDetail(entity) {
  if (!entity) {
    setHtml("entity-detail", `
      <strong>SIN TELEMETRIA VERIFICADA</strong>
      <small>Toque una entidad para ver identidad, fuente, vigencia y trazabilidad. Active PLAN para ver puntos planificados.</small>`);
    return;
  }
  const ageSeconds = Math.max(0, Math.round(Number(entity.ageMs ?? 0) / 1000));
  const accuracy = entity.accuracy == null ? "NO APLICA" : `${Math.round(Number(entity.accuracy))} m`;
  const heading = entity.heading == null ? "--" : `${Math.round(Number(entity.heading))} deg`;
  const speed = entity.speed == null ? "--" : `${Number(entity.speed).toFixed(1)} m/s`;
  setHtml("entity-detail", `
    <div class="entity-detail-title">
      <strong>${escapeHtml(String(entity.name))}</strong>
      <span class="entity-state state-${escapeHtml(String(entity.status).toLowerCase())}">${escapeHtml(String(entity.status))}</span>
    </div>
    <dl>
      <div><dt>Identidad</dt><dd>${escapeHtml(String(entity.id))} / ${escapeHtml(String(entity.type))}</dd></div>
      <div><dt>Procedencia</dt><dd>${escapeHtml(String(entity.source))} / ${escapeHtml(String(entity.transport ?? "NONE"))}</dd></div>
      <div><dt>Posicion</dt><dd>${Number(entity.lat).toFixed(6)}, ${Number(entity.lon).toFixed(6)}</dd></div>
      <div><dt>Precision / edad</dt><dd>${accuracy} / ${ageSeconds} s</dd></div>
      <div><dt>Rumbo / velocidad</dt><dd>${heading} / ${speed}</dd></div>
      <div><dt>Confianza PNT</dt><dd>${escapeHtml(String(entity.confidence?.label ?? "NINGUNA"))} / ${Number(entity.confidence?.score ?? 0)}%</dd></div>
      <div><dt>Confirmacion</dt><dd>${escapeHtml(String(entity.confirmedAt ?? "--"))}</dd></div>
      <div><dt>Historial</dt><dd>${entity.history?.length ?? 0} observaciones</dd></div>
    </dl>`);
}

function renderLocationStatus() {
  const backend = state.location ?? {};
  const latest = locationState.current ?? backend.latest ?? null;
  const isReal = isFreshGpsSample(latest) && [GPS_STATUS.TRACKING, GPS_STATUS.DEGRADED].includes(locationState.mode);
  const labels = {
    [GPS_STATUS.OFF]: "GPS APAGADO",
    [GPS_STATUS.REQUESTING_PERMISSION]: "GPS SOLICITANDO PERMISO",
    [GPS_STATUS.ACQUIRING]: "GPS ADQUIRIENDO",
    [GPS_STATUS.TRACKING]: "GPS REAL ACTIVO",
    [GPS_STATUS.DEGRADED]: "GPS DEGRADADO",
    [GPS_STATUS.STALE]: "GPS UBICACION OBSOLETA",
    [GPS_STATUS.LOST]: "GPS SENAL PERDIDA",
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
  setText("gps-signal-state", labels[locationState.mode] ?? locationState.mode);
  setText("gps-quality-state", `${locationState.quality} / ${locationState.confidence}`);
  setText("gps-motion-state", formatGpsMotion(locationState.movement));
  setText("gps-coverage-state", formatGpsCoverage(locationState.coverage));
  setText("gps-follow-state", `${locationState.cameraMode}${locationState.follow ? " / ON" : " / OFF"}`);
  setText("gps-secure-state", `${locationState.secureContext} / ${locationState.support}`);
  setText("gps-error-state", locationState.lastError);
  document.getElementById("gps-source-state").className = `badge ${locationState.mode === GPS_STATUS.TRACKING ? "ok" : [GPS_STATUS.DENIED, GPS_STATUS.UNAVAILABLE, GPS_STATUS.INSECURE_CONTEXT, GPS_STATUS.ERROR, GPS_STATUS.LOST].includes(locationState.mode) ? "bad" : "warn"}`;
  document.getElementById("gps-signal-state")?.closest("span")?.classList.toggle("bad", [GPS_STATUS.LOST, GPS_STATUS.ERROR, GPS_STATUS.DENIED].includes(locationState.mode));
  document.getElementById("gps-coverage-state")?.closest("span")?.classList.toggle("bad", locationState.coverage.inside === false);
  setText("gps-camera-mode", locationState.cameraMode.replace("_", " "));
  renderGpsCoverage(latest);
}

function formatGpsMotion(movement = {}) {
  const speed = Number.isFinite(movement.speed) ? `${(movement.speed * 3.6).toFixed(1)} km/h` : "SIN VELOCIDAD";
  const heading = Number.isFinite(movement.heading) ? `${Math.round(movement.heading)} deg` : "SIN RUMBO";
  return `${movement.moved ? "MOVIMIENTO" : "ESTABLE"} / ${speed} / ${heading}`;
}

function formatGpsCoverage(coverage = {}) {
  if (coverage.inside == null) return "SIN MAPA ACTIVO";
  return coverage.inside ? "DENTRO DEL MAPA" : `FUERA / ${coverage.distanceKm.toFixed(1)} km`;
}

function renderGpsCoverage(latest) {
  const warning = document.getElementById("map-coverage-warning");
  const bounds = activeMapBounds();
  locationState.coverage = evaluateCoverage(latest, bounds);
  if (!warning || !latest || locationState.coverage.inside !== false) {
    warning?.classList.add("is-hidden");
    return;
  }
  warning.classList.remove("is-hidden");
  setText("map-coverage-distance", `Distancia aproximada al limite: ${locationState.coverage.distanceKm.toFixed(1)} km`);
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
  renderCartographyDiagnostics();
}

function renderMapCatalog(maps) {
  const select = document.getElementById("map-package-select");
  if (!select) return;
  const validation = validateMapCatalog(maps.catalog);
  const packages = validation.ok ? maps.catalog.packages : [];
  const selected = mapWorkspace.activePackageId || maps.selectedMapId || sessionStorage.getItem("trilynk.map.package") || maps.catalog?.activeId || "";
  select.innerHTML = packages.length
    ? packages.map((entry) => `<option value="${escapeHtml(entry.id)}"${entry.id === selected ? " selected" : ""}>${escapeHtml(entry.name)} / ${(entry.sizeBytes / 1024 / 1024).toFixed(1)} MB / z${entry.minZoom}-${entry.maxZoom} / ${escapeHtml(entry.status)}</option>`).join("")
    : "<option value=\"\">Catalogo no disponible</option>";
  select.disabled = packages.length === 0;
  mapWorkspace = createMapWorkspace({ ...mapWorkspace, activePackageId: maps.catalog?.activeId || selected || null });
  persistMapWorkspace();
  renderSelectedMapPackage();
  renderMapPreparationState();
}

function renderSelectedMapPackage() {
  const select = document.getElementById("map-package-select");
  const target = document.getElementById("map-package-detail");
  const entry = (state.maps?.catalog?.packages ?? []).find((candidate) => candidate.id === select?.value);
  if (!target) return;
  if (!entry) {
    target.textContent = "Catalogo cartografico no disponible.";
    return;
  }
  const source = typeof entry.source === "string" ? entry.source : entry.source?.name ?? "--";
  target.innerHTML = `
    <strong>${escapeHtml(entry.name)}</strong>
    <span>${(Number(entry.sizeBytes) / 1024 / 1024).toFixed(1)} MB · z${escapeHtml(entry.minZoom)}-${escapeHtml(entry.maxZoom)} · ${escapeHtml(entry.status)}</span>
    <small>${escapeHtml(entry.file)} · fuente ${escapeHtml(source)} · licencia ${escapeHtml(entry.license ?? "--")}</small>
    <small>SHA-256 ${escapeHtml(String(entry.sha256 ?? "--").slice(0, 20))}…</small>`;
}

function searchCartography(event) {
  event.preventDefault();
  const query = document.getElementById("cartography-search-input")?.value?.trim() ?? "";
  const target = document.getElementById("cartography-search-results");
  if (query.length < 2) {
    cartographySearchResults = [];
    if (target) target.innerHTML = "<small>Escriba al menos dos caracteres.</small>";
    return;
  }
  cartographySearchResults = offlineMap.searchLocal(query);
  if (!target) return;
  if (!cartographySearchResults.length) {
    target.innerHTML = "<small>Sin coincidencias en las teselas cargadas de la vista actual.</small>";
    return;
  }
  target.innerHTML = cartographySearchResults.slice(0, 12).map((result, index) => `
    <button type="button" data-cartography-result="${index}">
      <strong>${escapeHtml(result.name)}</strong>
      <small>${escapeHtml(result.kindLabel)} · ${escapeHtml(result.sourceLayer)}</small>
    </button>
  `).join("");
  target.querySelectorAll("[data-cartography-result]").forEach((button) => {
    button.addEventListener("click", () => {
      const result = cartographySearchResults[Number(button.dataset.cartographyResult)];
      if (!result) return;
      offlineMap.focusSearchResult(result);
      renderCartographyFeatureDetail(result);
    });
  });
}

function renderCartographyFeatureDetail(feature) {
  const target = document.getElementById("cartography-feature-detail");
  if (!target || !feature) return;
  const coordinate = Array.isArray(feature.coordinate)
    ? `${Number(feature.coordinate[1]).toFixed(5)}, ${Number(feature.coordinate[0]).toFixed(5)}`
    : "--";
  target.innerHTML = `
    <strong>${escapeHtml(feature.name || "SIN NOMBRE")}</strong>
    <span>${escapeHtml(feature.kindLabel || feature.kind || "Sin clasificar")}</span>
    <small>Capa: ${escapeHtml(feature.sourceLayer || "--")} · ${escapeHtml(feature.provenance || "--")}</small>
    <small>Coordenada consultada: ${escapeHtml(coordinate)}</small>
  `;
}

function renderCartographyDiagnostics() {
  const diagnostics = offlineMap.diagnostics();
  const active = diagnostics.active && diagnostics.source === "PMTILES";
  const source = document.getElementById("cartography-source-state");
  if (source) {
    source.textContent = active ? "PMTILES OFFLINE" : "FALLBACK";
    source.className = `badge ${active ? "ok" : "warn"}`;
  }
}

function activeMapBounds() {
  const prepared = state.maps?.activePreparedMap;
  if (prepared?.bbox) return prepared.bbox;
  const selected = (state.maps?.catalog?.packages ?? []).find((entry) => entry.id === document.getElementById("map-package-select")?.value)
    ?? verifiedFallback(state.maps?.catalog, state.maps?.catalog?.activeId);
  return selected?.bounds ? { west: selected.bounds[0], south: selected.bounds[1], east: selected.bounds[2], north: selected.bounds[3] } : null;
}

async function activateSelectedMapPackage() {
  const id = document.getElementById("map-package-select")?.value;
  if (!id) return toast("Paquete no disponible");
  const result = await postJson(endpoints.mapsActivate, { packageId: id });
  if (!result.ok) {
    toast(`Paquete rechazado: ${result.error ?? "integridad no verificada"}`);
    renderMapCatalog(state.maps ?? {});
    return;
  }
  sessionStorage.setItem("trilynk.map.package", id);
  mapWorkspace = createMapWorkspace({ ...mapWorkspace, activePackageId: id });
  persistMapWorkspace();
  toast(`Paquete activo: ${result.package.name}`);
  await refresh();
}

async function verifySelectedMapPackage() {
  const packageId = document.getElementById("map-package-select")?.value;
  if (!packageId) return toast("Paquete no disponible");
  const result = await postJson(endpoints.mapsVerify, { packageId });
  if (!result.ok) return toast(`Verificacion fallida: ${result.error ?? "integridad invalida"}`);
  toast(`PMTiles verificado: ${result.package.name}`);
  await refresh();
}

async function rollbackMapPackage() {
  const result = await postJson(endpoints.mapsRollback, {});
  if (!result.ok) return toast(`No se pudo restaurar: ${result.error ?? "sin paquete anterior"}`);
  mapWorkspace = createMapWorkspace({ ...mapWorkspace, activePackageId: result.package.id });
  persistMapWorkspace();
  toast(`Mapa restaurado: ${result.package.name}`);
  await refresh();
}

async function selectBestMapForCurrentGps() {
  if (!locationState.current) return toast("No hay posicion GPS para seleccionar cobertura");
  const best = smallestVerifiedMapForPoint(state.maps?.catalog, locationState.current);
  if (!best) return toast("Ningun paquete verificado cubre esta ubicacion");
  const select = document.getElementById("map-package-select");
  if (select) select.value = best.id;
  renderSelectedMapPackage();
  await activateSelectedMapPackage();
}

async function loadOfflineMapResilient(adapter, maps) {
  let result = { ok: false, reason: "map_load_not_started" };
  for (const delayMs of MAP_RENDER_RETRY_DELAYS_MS) {
    if (delayMs > 0) await delay(delayMs);
    result = await adapter.load(maps);
    if (result.ok) {
      adapter.setViewport(mapWorkspace.camera);
      return result;
    }
  }
  return result;
}

function renderCompass() {
  const heading = normalizeHeading(compassState.heading) ?? 0;
  const delta = shortestHeadingDelta(0, heading) ?? 0;
  const healthy = compassState.status === COMPASS_STATUS.TRACKING;
  const caution = [COMPASS_STATUS.DEMO, COMPASS_STATUS.ACQUIRING, COMPASS_STATUS.CALIBRATION_REQUIRED, COMPASS_STATUS.STALE].includes(compassState.status);
  const statusClass = healthy ? "ok" : caution ? "warn" : "bad";
  setText("compass-heading", compassState.heading == null ? "--- deg" : formatHeading(heading));
  setText("compass-cardinal", compassState.heading == null ? "--" : headingCardinal(heading));
  setText("compass-status", compassState.status);
  setText("compass-north-type", compassState.north);
  setText("compass-accuracy", compassState.accuracy == null ? "--" : `${Math.round(compassState.accuracy)} deg`);
  setText("compass-source", compassState.source);
  setText("compass-quality", `${compassState.quality} / ${compassState.confidence}`);
  setText("compass-rotation", `${compassState.screenAngle} deg`);
  const ageMs = compassState.lastReading ? Math.max(0, Date.now() - compassState.lastReading.timestamp) : Infinity;
  setText("compass-age", Number.isFinite(ageMs) ? `${(ageMs / 1000).toFixed(1)} s` : "--");
  setText("compass-calibration", compassState.status === COMPASS_STATUS.CALIBRATION_REQUIRED || compassState.status === COMPASS_STATUS.INTERFERENCE
    ? "REQUERIDA"
    : compassState.mode === "SENSOR_REAL" ? "ESTABLE" : "--");
  const notes = {
    [COMPASS_STATUS.TRACKING]: "Lectura fisica vigente del navegador. Validacion de campo pendiente hasta GATE 15.",
    [COMPASS_STATUS.CALIBRATION_REQUIRED]: "Calibre moviendo el equipo en figura de ocho, lejos de metal, imanes y corriente.",
    [COMPASS_STATUS.INTERFERENCE]: "Rumbo inestable: aleje el equipo de metal, parlantes, motores y cableado energizado.",
    [COMPASS_STATUS.STALE]: "La ultima lectura esta obsoleta; no usar para orientar una decision.",
    [COMPASS_STATUS.LOST]: "El sensor dejo de entregar lecturas. Reactive o revise permisos y ciclo de vida.",
    [COMPASS_STATUS.ACQUIRING]: "Esperando la primera lectura fisica valida del dispositivo.",
    [COMPASS_STATUS.DEMO]: "DEMO / SIN SENSOR FISICO: rumbo manual para entrenamiento visual."
  };
  setText("compass-note", notes[compassState.status] ?? "Sensor no disponible, sin permiso o en contexto no seguro.");
  document.getElementById("compass-status").className = `badge ${statusClass}`;
  document.getElementById("compass-needle").style.transform = `translate(-50%, -92%) rotate(${delta}deg)`;
  document.getElementById("compass-face").style.setProperty("--heading", `${heading}deg`);
  if (compassState.mode === "DEMO_MANUAL") {
    document.getElementById("compass-heading-input").value = String(Math.round(heading));
  }
  document.querySelectorAll(".map-compass").forEach((element) => {
    element.style.setProperty("--map-heading", `${heading}deg`);
    const label = element.querySelector("span");
    if (label) label.textContent = compassState.heading == null ? "--" : headingCardinal(heading);
  });
}

async function activateCompass() {
  compassState.requested = true;
  compassState.paused = false;
  compassState.screenAngle = currentCompassScreenAngle();
  if (!window.isSecureContext) {
    setCompassMode({ mode: "UNAVAILABLE", status: COMPASS_STATUS.INSECURE_CONTEXT, source: "HTTPS requerido", north: "PENDIENTE", heading: null });
    await auditCompass("compass_insecure_context");
    toast("La brujula fisica requiere HTTPS o localhost seguro.");
    return;
  }
  if (!("DeviceOrientationEvent" in window)) {
    setCompassMode({
      mode: "UNAVAILABLE",
      status: COMPASS_STATUS.UNAVAILABLE,
      source: "DeviceOrientationEvent ausente",
      north: "PENDIENTE",
      heading: null
    });
    await auditCompass("compass_sensor_not_supported");
    toast("Sensor no soportado. Puede activar DEMO manual de forma explicita.");
    return;
  }
  try {
    setCompassMode({ mode: "SENSOR_PENDING", status: COMPASS_STATUS.REQUESTING_PERMISSION, source: "solicitando permiso", heading: null });
    if (typeof DeviceOrientationEvent.requestPermission === "function") {
      const permission = await DeviceOrientationEvent.requestPermission();
      compassState.permission = permission;
      if (permission !== "granted") {
        setCompassMode({
          mode: "UNAVAILABLE",
          status: COMPASS_STATUS.DENIED,
          source: "permiso denegado",
          north: "PENDIENTE",
          heading: null
        });
        await auditCompass("compass_permission_denied");
        toast("Permiso de brujula denegado. DEMO sigue disponible por separado.");
        return;
      }
    } else {
      compassState.permission = "NO SOLICITADO POR API";
    }
    compassState.samples = [];
    compassState.lastReading = null;
    compassState.acquisitionStartedAt = Date.now();
    attachCompassListeners();
    setCompassMode({
      mode: "SENSOR_PENDING",
      status: COMPASS_STATUS.ACQUIRING,
      source: "esperando sensor",
      north: "PENDIENTE",
      quality: "SIN LECTURA",
      confidence: "NINGUNA",
      heading: null
    });
    await auditCompass("compass_sensor_activated");
  } catch (error) {
    setCompassMode({
      mode: "UNAVAILABLE",
      status: COMPASS_STATUS.ERROR,
      source: error.message,
      north: "PENDIENTE",
      heading: null
    });
    await auditCompass("compass_permission_error");
    toast("No se pudo activar el sensor. Revise permiso, HTTPS y compatibilidad.");
  }
}

function handleDeviceOrientation(event) {
  const reading = compassHeadingFromDeviceOrientation(event, currentCompassScreenAngle());
  if (reading.heading == null) return;
  if (!reading.absolute && compassState.lastReading?.absolute && Date.now() - compassState.lastReading.timestamp < 1_500) return;
  const observed = { ...reading, timestamp: Date.now() };
  compassState.lastReading = observed;
  compassState.samples = appendCompassSample(compassState.samples, observed);
  const health = evaluateCompassHealth({ sample: observed, samples: compassState.samples });
  setCompassMode({
    mode: "SENSOR_REAL",
    status: health.status,
    heading: reading.heading,
    accuracy: reading.accuracy,
    source: reading.source,
    north: reading.north,
    screenAngle: reading.screenAngle,
    quality: health.quality,
    confidence: health.confidence
  });
  auditCompassTransition(health.status);
}

async function enableCompassDemo() {
  compassState.requested = false;
  compassState.paused = false;
  detachCompassListeners();
  setCompassMode({
    mode: "DEMO_MANUAL",
    status: COMPASS_STATUS.DEMO,
    heading: Number(document.getElementById("compass-heading-input").value),
    accuracy: null,
    source: "slider manual",
    north: "PENDIENTE",
    quality: "DEMO",
    confidence: "NINGUNA",
    lastReading: null,
    acquisitionStartedAt: null,
    samples: []
  });
  await auditCompass("compass_demo_enabled");
}

function updateCompassDemoHeading(event) {
  if (compassState.mode !== "DEMO_MANUAL") {
    compassState.requested = false;
    detachCompassListeners();
    compassState.mode = "DEMO_MANUAL";
    compassState.status = COMPASS_STATUS.DEMO;
    compassState.source = "slider manual";
    compassState.north = "PENDIENTE";
    compassState.quality = "DEMO";
    compassState.confidence = "NINGUNA";
  }
  setCompassMode({
    heading: Number(event.currentTarget.value),
    accuracy: null
  });
}

function setCompassMode(update) {
  const previous = normalizeHeading(compassState.heading) ?? 0;
  Object.assign(compassState, update);
  compassState.heading = normalizeHeading(compassState.heading);
  compassState.lastDelta = compassState.heading == null ? 0 : shortestHeadingDelta(previous, compassState.heading) ?? 0;
  renderCompass();
}

function currentCompassScreenAngle() {
  return normalizeScreenOrientation(screen.orientation?.angle ?? window.orientation ?? 0);
}

function attachCompassListeners() {
  detachCompassListeners();
  compassState.listener = handleDeviceOrientation;
  window.addEventListener("deviceorientationabsolute", compassState.listener, true);
  window.addEventListener("deviceorientation", compassState.listener, true);
}

function detachCompassListeners() {
  if (!compassState.listener) return;
  window.removeEventListener("deviceorientationabsolute", compassState.listener, true);
  window.removeEventListener("deviceorientation", compassState.listener, true);
  compassState.listener = null;
}

function refreshCompassFreshness() {
  if (!compassState.requested || compassState.mode === "DEMO_MANUAL" || compassState.paused) return;
  const health = evaluateCompassHealth({
    sample: compassState.lastReading,
    samples: compassState.samples,
    acquisitionStartedAt: compassState.acquisitionStartedAt
  });
  setCompassMode({ status: health.status, quality: health.quality, confidence: health.confidence });
  auditCompassTransition(health.status);
}

function auditCompassTransition(status) {
  if (compassState.lastAuditStatus === status) return;
  compassState.lastAuditStatus = status;
  void auditCompass(`compass_status_${String(status).toLowerCase().replaceAll(" ", "_")}`);
}

async function requestCompassCalibration() {
  if (!compassState.requested) {
    toast("Active SENSOR antes de iniciar la calibracion fisica.");
    return;
  }
  compassState.samples = [];
  compassState.lastReading = null;
  compassState.acquisitionStartedAt = Date.now();
  compassState.lastAuditStatus = null;
  setCompassMode({
    mode: "SENSOR_PENDING",
    status: COMPASS_STATUS.ACQUIRING,
    heading: null,
    accuracy: null,
    quality: "CALIBRANDO",
    confidence: "NINGUNA",
    source: "reinicio de calibracion"
  });
  await auditCompass("compass_calibration_requested");
  toast("Calibracion iniciada: mueva el equipo en figura de ocho lejos de metal y motores.");
}

function handleCompassScreenRotation() {
  const previous = compassState.screenAngle;
  compassState.screenAngle = currentCompassScreenAngle();
  if (previous !== compassState.screenAngle && compassState.requested) {
    compassState.samples = [];
    compassState.lastReading = null;
    compassState.acquisitionStartedAt = Date.now();
    setCompassMode({ mode: "SENSOR_PENDING", status: COMPASS_STATUS.ACQUIRING, heading: null, source: "rotacion de pantalla" });
    void auditCompass("compass_screen_rotated");
  } else {
    renderCompass();
  }
}

function pauseCompassForVisibility() {
  if (!compassState.requested) return;
  compassState.paused = true;
  detachCompassListeners();
  setCompassMode({ status: COMPASS_STATUS.STALE, quality: "PAUSADA", confidence: "BAJA", source: "aplicacion en segundo plano" });
}

function resumeCompassAfterVisibility() {
  if (!compassState.requested || !compassState.paused) return;
  compassState.paused = false;
  compassState.samples = [];
  compassState.lastReading = null;
  compassState.acquisitionStartedAt = Date.now();
  attachCompassListeners();
  setCompassMode({ mode: "SENSOR_PENDING", status: COMPASS_STATUS.ACQUIRING, heading: null, source: "reanudando sensor" });
  void auditCompass("compass_sensor_resumed");
}

function releaseCompassResources() {
  detachCompassListeners();
  if (compassState.watchdog) clearInterval(compassState.watchdog);
  compassState.watchdog = null;
}

async function auditCompass(event) {
  if (!csrfToken) return;
  await postJson(endpoints.compassAudit, {
    event,
    mode: compassState.mode,
    status: compassState.status,
    heading: normalizeHeading(compassState.heading),
    accuracy: compassState.accuracy,
    quality: compassState.quality,
    confidence: compassState.confidence,
    source: compassState.source,
    north: compassState.north,
    screenAngle: compassState.screenAngle,
    observedAt: compassState.lastReading?.timestamp ? new Date(compassState.lastReading.timestamp).toISOString() : null
  });
}

function refreshPntConfidence({ audit = true } = {}) {
  const assessment = evaluatePntConfidence({
    gps: {
      status: locationState.mode,
      source: locationState.source,
      sample: locationState.current
    },
    compass: {
      mode: compassState.mode,
      status: compassState.status,
      heading: compassState.heading,
      accuracy: compassState.accuracy,
      source: compassState.source,
      north: compassState.north,
      absolute: compassState.lastReading?.absolute === true,
      timestamp: compassState.lastReading?.timestamp ?? null
    },
    time: pntState.time
  });
  pntState.assessment = assessment;
  renderPntConfidence(assessment);
  if (!audit || !currentSession || !csrfToken) return assessment;
  const auditKey = [
    assessment.status,
    assessment.confidence,
    assessment.position.available,
    assessment.position.stale,
    assessment.navigation.available,
    assessment.navigation.stale,
    assessment.timing.available,
    assessment.timing.conflicting
  ].join(":");
  if (auditKey !== pntState.lastAuditKey) {
    pntState.lastAuditKey = auditKey;
    void auditPntTransition(assessment);
  }
  return assessment;
}

function renderPntConfidence(assessment = pntState.assessment) {
  if (!assessment) return;
  const labels = {
    [PNT_STATUS.TRUSTED]: "CONFIANZA ALTA",
    [PNT_STATUS.DEGRADED]: "DEGRADADO",
    [PNT_STATUS.STALE]: "OBSOLETO",
    [PNT_STATUS.CONFLICTING]: "CONFLICTO",
    [PNT_STATUS.UNAVAILABLE]: "NO DISPONIBLE",
    [PNT_STATUS.SIMULATED]: "SIMULADO"
  };
  const badge = document.getElementById("pnt-status");
  if (badge) {
    badge.textContent = labels[assessment.status] ?? assessment.status;
    badge.className = `badge ${assessment.status === PNT_STATUS.TRUSTED ? "ok" : [PNT_STATUS.DEGRADED, PNT_STATUS.STALE, PNT_STATUS.SIMULATED].includes(assessment.status) ? "warn" : "bad"}`;
  }
  const gauge = document.getElementById("pnt-gauge");
  if (gauge) gauge.style.setProperty("--pnt-score", `${assessment.score * 3.6}deg`);
  setText("pnt-score", `${assessment.score}`);
  setText("pnt-confidence", assessment.confidence);
  setText("pnt-position-score", `${assessment.position.score}%`);
  setText("pnt-navigation-score", `${assessment.navigation.score}%`);
  setText("pnt-time-score", `${assessment.timing.score}%`);
  setPntBar("pnt-position-bar", assessment.position.score);
  setPntBar("pnt-navigation-bar", assessment.navigation.score);
  setPntBar("pnt-time-bar", assessment.timing.score);
  setText("pnt-sources", `${shortSource(assessment.position.source)} / ${shortSource(assessment.navigation.source)} / ${shortSource(assessment.timing.source)}`);
  setText("pnt-ages", `${formatPntAge(assessment.position.ageMs)} / ${formatPntAge(assessment.navigation.ageMs)} / ${formatPntAge(assessment.timing.ageMs)}`);
  setText("pnt-uncertainty", `${formatUncertainty(assessment.uncertainty.horizontalMeters, "m")} / ${formatUncertainty(assessment.uncertainty.headingDegrees, "deg")} / ${formatUncertainty(assessment.uncertainty.timeMilliseconds, "ms")}`);
  setText("pnt-validation", assessment.validationState);
  const reasons = document.getElementById("pnt-reasons");
  if (reasons) {
    const entries = assessment.reasons.length ? assessment.reasons.slice(0, 3) : ["sin_alertas_pnt"];
    reasons.innerHTML = entries.map((reason) => `<li>${escapeHtml(pntReasonLabel(reason))}</li>`).join("");
  }
}

function setPntBar(id, value) {
  const bar = document.getElementById(id);
  if (bar) bar.style.width = `${Math.max(0, Math.min(100, Number(value) || 0))}%`;
}

function formatPntAge(value) {
  if (!Number.isFinite(Number(value))) return "--";
  return Number(value) < 1_000 ? `${Math.round(Number(value))} ms` : `${(Number(value) / 1_000).toFixed(Number(value) < 10_000 ? 1 : 0)} s`;
}

function formatUncertainty(value, unit) {
  return Number.isFinite(Number(value)) ? `+/-${Math.round(Number(value))} ${unit}` : "--";
}

function shortSource(value) {
  const source = String(value ?? "none");
  if (source === "browser-gps") return "GPS";
  if (source === "edge-local-clock") return "EDGE";
  if (source.includes("deviceorientation")) return "SENSOR";
  if (source.includes("manual")) return "DEMO";
  return source === "none" ? "--" : source.slice(0, 12).toUpperCase();
}

function pntReasonLabel(reason) {
  const labels = {
    position_unavailable: "Posicion no disponible",
    position_stale: "Posicion obsoleta",
    position_signal_lost: "Senal GPS perdida",
    position_implausible_jump: "Salto de posicion improbable",
    heading_unavailable: "Rumbo no disponible",
    heading_stale: "Rumbo obsoleto",
    heading_signal_lost: "Sensor de rumbo sin lectura",
    heading_relative_only: "Rumbo relativo, no norte absoluto",
    heading_accuracy_unknown: "Precision de rumbo desconocida",
    course_unavailable_without_motion: "Course no disponible sin movimiento",
    time_source_unavailable: "Referencia horaria no disponible",
    time_observation_stale: "Referencia horaria obsoleta",
    sin_alertas_pnt: "Fuentes coherentes dentro de politica"
  };
  if (labels[reason]) return labels[reason];
  if (reason.startsWith("position_accuracy_")) return `Incertidumbre GPS: ${reason.replace("position_accuracy_", "")}`;
  if (reason.startsWith("heading_accuracy_")) return `Incertidumbre de rumbo: ${reason.replace("heading_accuracy_", "")}`;
  if (reason.startsWith("course_heading_conflict_")) return `Course y rumbo difieren ${reason.replace("course_heading_conflict_", "")}`;
  if (reason.startsWith("clock_offset_")) return `Reloj divergente: ${reason.replace("clock_offset_", "")}`;
  if (reason.startsWith("time_uncertainty_")) return `Incertidumbre temporal: ${reason.replace("time_uncertainty_", "")}`;
  return reason.replaceAll("_", " ");
}

async function auditPntTransition(assessment) {
  await postJson(endpoints.pntAudit, {
    event: "pnt_confidence_transition",
    policyVersion: assessment.policyVersion,
    status: assessment.status,
    score: assessment.score,
    confidence: assessment.confidence,
    validationState: assessment.validationState,
    assessedAt: assessment.assessedAt,
    positionSource: assessment.position.source,
    navigationSource: assessment.navigation.source,
    timeSource: assessment.timing.source,
    positionAgeMs: assessment.position.ageMs,
    navigationAgeMs: assessment.navigation.ageMs,
    timeAgeMs: assessment.timing.ageMs,
    horizontalUncertaintyMeters: assessment.uncertainty.horizontalMeters,
    headingUncertaintyDegrees: assessment.uncertainty.headingDegrees,
    timeUncertaintyMs: assessment.uncertainty.timeMilliseconds,
    reasons: assessment.reasons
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
  const activeMap = state.maps?.activeMap;
  const mapReady = Boolean(state.maps?.offlineReady && activeMap?.type === "PMTILES");
  setInputValue("config-area-label", area.label ?? "ZONA OPERATIVA SIN NOMBRE");
  setInputValue("config-map-base", mapReady ? `${activeMap.name ?? "PMTiles"} / OFFLINE` : area.mapBase ?? "SIN CARTOGRAFIA VALIDADA");
  setInputValue("config-lat", center.lat == null ? "--" : Number(center.lat).toFixed(5));
  setInputValue("config-lon", center.lon == null ? "--" : Number(center.lon).toFixed(5));
  setInputValue("config-gps-source", locationState.current ? `GPS NAVEGADOR / ${locationState.mode}` : area.gpsSource ?? "SIN POSICION OBSERVADA");
  setText("config-status", config.status ?? "DRAFT");
  setText("config-operators-count", String(state.security?.operators?.length ?? "--"));
  setText("config-records-count", String(state.mission?.records?.length ?? "--"));
  setText("config-primary-link", config.networks?.primary ?? state.ip?.status ?? "--");
  setText("config-backup-link", config.networks?.backup ?? state.lora?.status ?? "--");
  setText("config-security-state", config.security?.mode ?? state.security?.firewall?.mode ?? "--");
  setText("config-note", missionConfigNote(config));
  setText("config-map-state", mapReady ? "MAPA OFFLINE DISPONIBLE" : "SIN MAPA OPERATIVO");
  setText("config-map-name", mapReady ? activeMap.name ?? "PMTiles activo" : "Revise el mapa operativo");
}

function renderPlan() {
  if (!planDraftDirty) planDraft = structuredClone(state.missionPlan?.plan ?? {});
  const plan = activePlan();
  const metrics = plan.metrics ?? {};
  const waypoints = plan.waypoints ?? [];
  const validation = plan.validation ?? {};
  setText("plan-status-badge", plan.status ?? "PLAN");
  setText("plan-cot-ribbon", plan.lastCotUid ? `CoT: ${plan.lastCotUid.slice(0, 18)}...` : "CoT: NO PUBLICADO");
  setText("plan-name", `PLAN: ${plan.name || "SIN PLAN"}`);
  setText("plan-distance", `${metrics.distanceKm ?? 0} km`);
  setText("plan-time", metrics.estimatedMinutes == null ? "SIN RUTA" : formatMinutes(metrics.estimatedMinutes));
  setText("plan-record-count", String(waypoints.length));
  setText("plan-elevation", metrics.elevationSource === "MEASURED" ? `${metrics.elevationGainM} m` : "NO CALC.");
  setText("plan-risk", metrics.risk ?? "NO EVALUADO");
  setText("plan-users-state", `${state.security?.operators?.length ?? "--"} OPS`);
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
  setHtml("plan-waypoint-list", waypoints.length ? waypoints.map((point, index) => `
    <button class="plan-list-item${point.id === selectedPlanWaypointId ? " is-selected" : ""}" type="button" data-plan-waypoint-id="${escapeHtml(point.id)}">
      <strong>${index + 1}</strong><span>${escapeHtml(point.label)}</span><small>${escapeHtml(point.role)}</small>
    </button>
  `).join("") : '<span class="empty-operator-state">Sin puntos persistidos.</span>');
  renderPlanSegments(waypoints);
  renderPlanValidation(plan);
  planOfflineMap.renderPlan(plan, { selectedWaypointId: selectedPlanWaypointId });
  updatePlanEditState();
}

function renderVoiceStatus() {
  setText("voice-ip-state", state.ip?.status ?? "--");
  setText("voice-lora-state", state.lora?.status ?? "--");
  const floor = state.ptt?.floor ?? state.media?.pttFloor ?? {};
  const ownFloor = floor.operatorId && floor.operatorId === operatorId();
  const effectiveState = pttClientState.state !== "IDLE" ? pttClientState.state : floor.state ?? "IDLE";
  setText("voice-ptt-state", effectiveState === "GRANTED" ? "TURNO" : effectiveState);
  setText("ptt-floor-label", effectiveState === "GRANTED" ? (ownFloor || pttClientState.leaseId ? "TURNO PROPIO" : "OCUPADO") : effectiveState === "REQUESTING_FLOOR" ? "SOLICITANDO" : "TURNO LIBRE");
  setText("ptt-floor-state", effectiveState === "GRANTED" ? "HOLD" : "PTT");
  setText("ptt-floor-detail", effectiveState === "GRANTED"
    ? `${floor.transportType ?? "HALOW_IP"} · lease ${formatDurationMs(floor.remainingMs)} · SOLO TURNO / SIN AUDIO`
    : "Mantener para solicitar turno. Solo señalizacion: PTT no transporta audio.");
  const button = document.getElementById("quick-audio");
  button?.classList.toggle("is-requesting", effectiveState === "REQUESTING_FLOOR");
  button?.classList.toggle("is-granted", effectiveState === "GRANTED" && (ownFloor || pttClientState.leaseId));
  button?.classList.toggle("is-busy", effectiveState === "GRANTED" && !ownFloor && !pttClientState.leaseId);
  button?.classList.toggle("is-failed", effectiveState === "FAILED");
  if (button) button.disabled = effectiveState === "GRANTED" && !ownFloor && !pttClientState.leaseId;
  setText("voice-ack-state", state.chat?.messages?.length ? "REG." : "LOCAL");
  setText("voice-session-state", currentSession ? "ACTIVA" : "NO");
  setText("voice-csrf-state", csrfToken ? "ACTIVO" : "NO");
  renderVoiceNoteRecorder();
  reconcileAudioCalls();
  renderAudioCallStatus();
}

function renderVideoStatus() {
  const policy = state.media?.videoTransportPolicy ?? {};
  const source = state.media?.operationalSource ?? state.media?.sources?.[0] ?? {};
  const sourceState = source.state ?? "OFFLINE";
  const realOperational = sourceState === "REAL";
  const primaryTransport = realOperational ? (source.transport || policy.primaryTransport || "NONE") : "NONE";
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
  setText("video-source-state", sourceState);
  setText("video-source-identity", source.identity ?? "SIN FUENTE");
  setText("video-source-origin", `${source.sourceType ?? "OFFLINE"} / ${source.origin ?? "NONE"}`);
  setText("video-source-protocol", `Protocolo: ${source.protocol ?? "NONE"}`);
  setText("video-source-age", `Antiguedad: ${formatAgeMs(source.ageMs)}`);
  setText("video-resolution", source.resolution ? `Resolucion ${source.resolution}` : "RESOLUCION --");
  setText("video-bitrate", source.bitrateKbps == null ? "SIN TELEMETRIA" : `${source.bitrateKbps} kbps`);
  setText("video-latency", source.latencyMs == null ? "SIN TELEMETRIA" : `${source.latencyMs} ms`);
  setText("video-packet-loss", source.packetLossPercent == null ? "SIN TELEMETRIA" : `${source.packetLossPercent}%`);
  setText("video-encryption", source.encrypted == null ? "NO APLICA" : source.encrypted ? "ACTIVO" : "NO");
  setText("video-encryption-state", source.encrypted === true ? "CIFRADO ACTIVO" : "NO APLICA");
  setText("video-recording", source.localRecording ?? "OFF");
  setText("video-recording-state", `GRABACION ${source.localRecording ?? "OFF"}`);
  setText("video-record-state", `GRABACION ${source.localRecording ?? "OFF"}`);
  setText("video-record-log", source.localRecording ?? "OFF");
  setText("video-local-record-policy", source.localRecording ?? "OFF");
  setText("video-real-source", realOperational ? "CONECTADA" : "NO CONECT.");
  const healthLabel = realOperational ? "OPERATIVO" : sourceState === "DEMO" ? "DEMO / NO OPERATIVO" : sourceState;
  setText("video-health-state", healthLabel);
  setText("video-route-state", `RUTA ${primaryTransport}`);
  setText("video-local-session", currentSession ? "ACTIVA" : "NO");
  setText("video-csrf-state", csrfToken ? "ACTIVO" : "NO");
  setText("video-ip-check", state.ip?.status ?? "--");
  setText("video-halow-lane", `${primaryTransport} ${state.ip?.status ?? "--"}`);
  setText("video-lora-lane", `${backupTransport} ${loraFallback}`);
  setText("video-halow-log", ipAvailable ? "OK" : "REV.");
  setText("video-log-time", new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }));
  setText("video-log-result", realOperational && ipAvailable ? `OK/${safeDegradation} PASOS` : healthLabel);
}

function renderLinksStatus() {
  const architecture = state.communications ?? {};
  const transports = architecture.transports ?? [];
  const routes = architecture.routes ?? {};
  const halow = transports.find((transport) => transport.id === "HALOW_IP") ?? {};
  const lora = transports.find((transport) => transport.id === "LORA") ?? {};
  const backhaul = transports.find((transport) => transport.id === "BACKHAUL_IP") ?? {};
  const sosRoute = routes.SOS ?? {};
  const videoRoute = routes.VIDEO ?? {};
  const degradation = Object.values(routes).filter((route) => route.status !== "READY");
  const mediaPlane = halow.limits?.mediaPlane ?? "SIN TELEMETRIA";
  const health = architecture.status === "OPERATIONAL" ? "OPERATIVO" : architecture.status === "SIMULATED" ? "SIMULADO / NO VALIDADO" : "SIN RUTA OBSERVADA";

  setText("links-health-state", health);
  setText("links-halow-state", communicationStateLabel(halow));
  setText("links-lora-state", communicationStateLabel(lora));
  setText("links-backhaul-state", communicationStateLabel(backhaul));
  setText("links-halow-latency", metricOrUnknown(halow.metrics?.latencyMs, "ms"));
  setText("links-halow-capacity", metricOrUnknown(halow.metrics?.capacityMbps, "Mbps"));
  setText("links-halow-video", decisionLabel(videoRoute));
  setText("links-lora-payload", `${lora.limits?.maxPayloadBytes ?? "--"} B`);
  setText("links-lora-fallback", "SOS / POS / TEXTO BREVE");
  setText("links-lora-video", lora.capabilities?.VIDEO === false ? "BLOQUEADO" : "--");
  setText("links-vpn-state", backhaul.configured ? "SIN OBSERVACION" : "NO CONFIG.");
  setText("links-video-primary", videoRoute.primary ?? "NINGUNA");
  setText("links-video-decision", decisionLabel(videoRoute));
  setText("links-primary-route", sosRoute.primary ?? "OUTBOX");
  setText("links-backup-route", sosRoute.fallback?.join(" / ") || "OUTBOX");
  setText("links-media-plane", mediaPlane);
  setText("links-policy-state", architecture.policyVersion ?? "--");
  setText("links-pnt-state", `${String(architecture.pnt?.status ?? "unavailable").toUpperCase()} / ${architecture.pnt?.score ?? "--"}`);
  setText("links-pnt-uncertainty", metricOrUnknown(architecture.pnt?.horizontalUncertaintyMeters, "m"));
  setText("links-firewall-state", state.security?.firewall?.mode ?? "--");
  setText("links-session-state", currentSession ? "ACTIVA" : "NO");
  setText("links-csrf-state", csrfToken ? "ACTIVO" : "NO");
  setText("links-log-time", new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }));
  setText("links-log-result", health);
  setText("links-ip-log", communicationStateLabel(halow));
  setText("links-lora-log", communicationStateLabel(lora));
  const halowMeter = document.getElementById("links-halow-meter");
  const loraMeter = document.getElementById("links-lora-meter");
  if (halowMeter) halowMeter.style.width = halow.available ? "55%" : "0%";
  if (loraMeter) loraMeter.style.width = lora.available ? "55%" : "0%";
  setHtml("links-capability-matrix", Object.values(routes).map(renderCapabilityDecision).join("") || '<div class="traffic-row"><span>Sin evaluacion</span><strong>--</strong><strong>--</strong><em>--</em></div>');
  setHtml("links-degradation-list", degradation.length
    ? degradation.map((route, index) => `<span><strong>${index + 1}</strong>${escapeHtml(route.payload)}: ${escapeHtml(decisionLabel(route))} / ${escapeHtml(humanizePolicyStep(route.semanticMode ?? "--"))}</span>`).join("")
    : '<span><strong>0</strong>Sin politica reportada</span>');
}

function renderDeviceRegistry() {
  const registry = state.devices ?? {};
  const devices = registry.devices ?? [];
  const connected = devices.filter((device) => device.state === "CONECTADO").length;
  const configured = devices.filter((device) => device.configured).length;
  setText("device-registry-summary", `${connected} CON. / ${configured} CONFIG.`);
  setHtml("device-registry-list", devices.length
    ? devices.map((device) => `<div class="device-registry-row">
        <span><strong>${escapeHtml(device.name)}</strong><small>${escapeHtml(device.type)} / ${escapeHtml(device.adapter)}</small></span>
        <em class="device-state device-state-${escapeHtml(String(device.state).toLowerCase())}">${escapeHtml(operationalStateLabel(device.state))}</em>
        <small>${escapeHtml(device.evidence ?? "SIN EVIDENCIA")}</small>
      </div>`).join("")
    : '<div class="item">Registro de dispositivos no disponible</div>');
}

async function refreshCommunicationsArchitecture() {
  if (!csrfToken || !pntState.assessment) return state.communications;
  if (communicationsEvaluationInFlight) return communicationsEvaluationInFlight;
  communicationsEvaluationInFlight = postJson(endpoints.communicationsEvaluate, { pnt: pntState.assessment });
  try {
    const assessment = await communicationsEvaluationInFlight;
    if (assessment?.policyVersion) state.communications = assessment;
    return state.communications;
  } finally {
    communicationsEvaluationInFlight = null;
  }
}

function renderCapabilityDecision(route) {
  const routeName = route.primary ?? (route.status === "OUTBOX" ? "OUTBOX" : "NINGUNA");
  const fallback = route.fallback?.join(" / ") || "--";
  return `<div class="traffic-row">
    <span>${escapeHtml(route.payload)}</span>
    <strong>${escapeHtml(routeName)}</strong>
    <strong>${escapeHtml(fallback)}</strong>
    <em class="decision-${escapeHtml(String(route.status).toLowerCase())}">${escapeHtml(decisionLabel(route))}</em>
  </div>`;
}

function decisionLabel(route = {}) {
  const labels = { READY: "LISTO", DEGRADED: "DEGRADADO", OUTBOX: "COLA LOCAL", BLOCKED: "BLOQUEADO" };
  return labels[route.status] ?? "--";
}

function communicationStateLabel(transport = {}) {
  const labels = {
    AVAILABLE_SIMULATED: "SIMULADO",
    CONFIGURED_UNOBSERVED: "SIN OBSERVACION",
    NOT_CONFIGURED: "NO CONFIG.",
    UNAVAILABLE: "NO DISPONIBLE"
  };
  return labels[transport.state] ?? "--";
}

function metricOrUnknown(value, unit) {
  return Number.isFinite(Number(value)) ? `${Number(value)} ${unit}` : "SIN TELEMETRIA";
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
  setText("sos-gps-state", locationState.current ? locationState.mode : "SIN POSICION");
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
  if (locationState.current) {
    const form = document.getElementById("sos-form-secondary");
    if (form && document.activeElement !== form.elements.lat && document.activeElement !== form.elements.lon) {
      form.elements.lat.value = Number(locationState.current.lat).toFixed(6);
      form.elements.lon.value = Number(locationState.current.lon).toFixed(6);
    }
  }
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
    estimatedMinutes: roundedDistance > 0 ? Math.max(1, Math.round((roundedDistance / 4) * 60)) : null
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

async function syncContextOfflineMap(mapGuard, { runtimeId, center = null, records = [] } = {}) {
  const runtime = document.getElementById(runtimeId);
  const maps = state.maps;
  const ready = Boolean(maps?.offlineReady && maps?.activeMap?.type === "PMTILES");
  if (!ready) {
    mapGuard.destroy();
    runtime?.classList.add("is-visible", "is-error");
    if (runtime) runtime.textContent = "MAPA OFFLINE NO DISPONIBLE";
    return false;
  }
  runtime?.classList.add("is-visible");
  runtime?.classList.remove("is-error");
  if (runtime) runtime.textContent = "CARGANDO CARTOGRAFIA OFFLINE";
  const loaded = await loadOfflineMapResilient(mapGuard, maps);
  if (!loaded.ok) {
    runtime?.classList.add("is-error");
    if (runtime) runtime.textContent = `ERROR DE MAPA: ${loaded.reason ?? "carga"}`;
    return false;
  }
  mapGuard.renderRecords(records);
  mapGuard.updateOperator(locationState.current);
  const target = locationState.current ?? center;
  if (target && Number.isFinite(Number(target.lat)) && Number.isFinite(Number(target.lon))) mapGuard.center(target);
  runtime?.classList.remove("is-visible", "is-error");
  requestAnimationFrame(() => mapGuard.resize());
  return true;
}

async function syncConfigOfflineMap() {
  const center = state.missionConfig?.config?.area?.center ?? null;
  const activeMap = state.maps?.activeMap;
  const loaded = await syncContextOfflineMap(configOfflineMap, {
    runtimeId: "config-map-runtime",
    center,
    records: state.mission?.records ?? []
  });
  setText("config-map-state", loaded ? "MAPA OFFLINE ACTIVO" : "SIN MAPA OPERATIVO");
  setText("config-map-name", loaded ? activeMap?.name ?? "PMTiles activo" : "Revise el mapa operativo");
  if (loaded) setInputValue("config-map-base", `${activeMap?.name ?? "PMTiles"} / OFFLINE`);
  return loaded;
}

async function syncSosOfflineMap() {
  const form = document.getElementById("sos-form-secondary");
  const formCenter = form ? { lat: Number(form.elements.lat.value), lon: Number(form.elements.lon.value) } : null;
  return syncContextOfflineMap(sosOfflineMap, {
    runtimeId: "sos-map-runtime",
    center: locationState.current ?? formCenter,
    records: (state.mission?.records ?? []).filter((record) => record.type === "SOS")
  });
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
  document.getElementById("ip-chip").textContent = operationalStateLabel(state.ip);
  document.getElementById("ip-detail").textContent = state.ip?.transportId ?? "Transporte principal";
  document.getElementById("lora-chip").textContent = operationalStateLabel(state.lora);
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
  setText("link-status", `IP ${operationalStateLabel(state.ip)} / LoRa ${operationalStateLabel(state.lora)}`);
  setText("gps-status", "GPS DEMO");
}

function operationalStateLabel(source) {
  const value = source?.operationalState ?? source?.state ?? source?.status ?? "NO_CONFIGURADO";
  const labels = {
    CONNECTED: "CONECTADO",
    AVAILABLE: "CAPACIDAD",
    AVAILABLE_SIMULATED: "SIMULADO",
    SIMULATED: "SIMULADO",
    SIMULADO: "SIMULADO",
    NOT_CONFIGURED: "NO CONFIG.",
    NO_CONFIGURADO: "NO CONFIG.",
    DISCONNECTED: "DESCONECTADO",
    DESCONECTADO: "DESCONECTADO",
    DEGRADED: "DEGRADADO",
    DEGRADADO: "DEGRADADO"
  };
  return labels[value] ?? String(value).replaceAll("_", " ");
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
  const telemetryState = telemetry.state ?? "OFFLINE";
  const operationalMapEligible = telemetry.operationalMapEligible === true;
  setText("air-mode-chip", telemetryState);
  setText("air-flight-state", `${telemetryState} / ${connected}`);
  setText("air-source-identity", telemetry.vehicleId ?? "AIR SIN IDENTIDAD");
  setText("air-source-origin", `${telemetry.source ?? "OFFLINE"} / ${telemetry.adapterId ?? "UNCONFIGURED"}`);
  setText("air-vehicle-id", telemetry.vehicleId ?? "--");
  setText("air-telemetry-source", telemetry.source ?? "--");
  setText("air-telemetry-state", telemetryState);
  setText("air-telemetry-protocol", telemetry.protocol ?? "--");
  setText("air-telemetry-mode", telemetry.mode ?? "--");
  setText("air-battery", telemetry.batteryPercent == null ? "--" : `${telemetry.batteryPercent}%`);
  airEnduranceSnapshot = buildEnduranceSnapshot(endurance);
  tickAirEnduranceClock();
  setText("air-endurance-source", endurance.source ? humanizePolicyStep(endurance.source) : "--");
  setText("air-total-clock", formatDuration(endurance.totalRemainingSeconds));
  setText("air-reserve-state", endurance.reserveState ? `${endurance.reserveState} / ${endurance.reservePercent}%` : "--");
  setText("air-altitude", point.alt == null ? "--" : `${point.alt} m`);
  setText("air-accuracy", telemetry.accuracy == null ? "SIN TELEMETRIA" : `${telemetry.accuracy} m`);
  setText("air-speed", telemetry.speed == null ? "SIN TELEMETRIA" : `${telemetry.speed} m/s`);
  setText("air-heading", telemetry.heading == null ? "SIN TELEMETRIA" : `${telemetry.heading} deg`);
  setText("air-age", formatAgeMs(telemetry.ageMs));
  setText("air-pnt-state", `${telemetry.pnt?.label ?? "NINGUNA"} / ${telemetry.pnt?.score ?? 0}`);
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
  setHtml("air-map-evidence", operationalMapEligible
    ? `<strong>LIVE / POSICION VERIFICADA</strong><span>${escapeHtml(telemetry.vehicleId ?? "AIR")} / ${escapeHtml(telemetry.source ?? "--")}</span>`
    : `<strong>${escapeHtml(telemetryState)} / OCULTO DEL MAPA OPERATIVO</strong><span>${escapeHtml(telemetry.degradationReason ?? "Se requiere posicion LIVE desde un adaptador autorizado.")}</span>`);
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

function formatAgeMs(value) {
  if (!Number.isFinite(Number(value))) return "--";
  const seconds = Math.max(0, Math.round(Number(value) / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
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

function renderConversations() {
  const conversations = state.chatConversations?.conversations ?? [{ id: "mission", type: "ROOM", label: "Mision general", members: [], messageCount: state.chat?.messages?.length ?? 0 }];
  if (!conversations.some((conversation) => conversation.id === selectedConversationId)) selectedConversationId = conversations[0]?.id ?? "mission";
  const visible = conversations.filter((conversation) => !conversationTypeFilter || conversation.type === conversationTypeFilter);
  setHtml("conversation-list", visible.length ? visible.map((conversation) => `
    <button class="channel-item ${conversation.id === selectedConversationId ? "is-active" : ""}" type="button" data-conversation-id="${escapeHtml(conversation.id)}">
      <span class="conversation-kind">${escapeHtml(conversation.type ?? "ROOM")}</span>
      <strong>${escapeHtml(conversation.label ?? conversation.id)}</strong>
      <span>${conversation.members?.length ? `${conversation.members.length} miembros` : "Sala operativa abierta"}</span>
      <small>${conversation.messageCount ?? 0} msg</small>
    </button>`).join("") : '<div class="item">Sin conversaciones de este tipo.</div>');
  const active = conversations.find((conversation) => conversation.id === selectedConversationId) ?? conversations[0];
  setText("conversation-title", `${active?.type ?? "ROOM"}: ${String(active?.label ?? "Mision general").toUpperCase()}`);
  setText("conversation-meta", active?.members?.length
    ? `${active.members.length} miembros / persistencia local / ruta automatica.`
    : "Sala abierta / persistencia local / ruta automatica.");
}

function renderChat() {
  const target = document.getElementById("chat-messages");
  const shouldStickToLatest = !target?.children.length || target.scrollHeight - target.scrollTop - target.clientHeight < 80;
  const selectedCanonicalId = canonicalConversationId(selectedConversationId);
  const messages = (state.chat?.messages ?? [])
    .filter((message) => messageConversationId(message) === selectedCanonicalId)
    .filter((message) => !chatKindFilter || message.kind === chatKindFilter)
    .filter((message) => !chatSearchQuery || messageSearchText(message).includes(chatSearchQuery));
  const content = messages.length ? messages.map((message) => {
    const delivery = message.delivery ?? {};
    const presentation = messageDeliveryPresentation(message);
    return `
      <article class="chat-message delivery-${presentation.key.toLowerCase()} ${message.priority === "P0_EMERGENCY" ? "urgent" : ""}">
        <div class="message-head"><strong>${escapeHtml(message.sender)} / ${escapeHtml(message.kind ?? "TEXT")}</strong><span class="badge ${presentation.badge}">${escapeHtml(presentation.label)}</span></div>
        <div class="message-body">${escapeHtml(message.text)}</div>
        ${message.attachment ? renderAttachmentCard(message.attachment) : ""}
        ${delivery.degraded ? `<small class="warn-text">LoRa breve confirmado: ${escapeHtml(delivery.transmittedText ?? "--")}</small>` : ""}
        <div class="message-provenance">
          <span>${escapeHtml(message.priority ?? "--")}</span>
          <span>RUTA ${escapeHtml(delivery.primary ?? message.transport ?? "OUTBOX")}</span>
          <span>ORIGEN ${escapeHtml(message.source ?? "SESION LOCAL")}</span>
          <time>${escapeHtml(formatTimestamp(message.createdAt))}</time>
        </div>
        <div class="receipt-actions">
          <button type="button" data-message-receipt="RECEIVED" data-message-id="${escapeHtml(message.id)}">Recibido</button>
          <button type="button" data-message-receipt="READ" data-message-id="${escapeHtml(message.id)}">Leido</button>
        </div>
      </article>`;
  }).join("") : `<div class="chat-empty"><strong>${chatSearchQuery ? "SIN COINCIDENCIAS" : "SIN MENSAJES"}</strong><span>${chatSearchQuery ? "Cambie la busqueda o los filtros." : "El compositor esta listo. El primer envio quedara persistido localmente."}</span></div>`;
  setHtml("chat-messages", content);
  if (shouldStickToLatest && target) target.scrollTop = target.scrollHeight;
  const queued = messages.filter((message) => ["LOCAL_QUEUED", "LOCAL_FILE_QUEUED"].includes(message.delivery?.state)).length;
  setHtml("message-delivery-strip", `<span>LOCAL-FIRST</span><strong>${queued} EN COLA</strong><span>${state.sync?.centralReady ? "CENTRAL LISTO" : "SIN ACK EXTERNO"}</span>`);
  renderAttachments();
  restoreCurrentMessageDraft();
}

function messageConversationId(message) {
  return canonicalConversationId(message?.conversationId ?? message?.channel);
}

function canonicalConversationId(candidate) {
  const value = String(candidate ?? "").trim();
  if (!value || ["general", "mission-general", "mission_general", "room:mission"].includes(value.toLowerCase())) return "mission";
  return value;
}

function messageSearchText(message) {
  return [message.sender, message.text, message.kind, message.attachment?.fileName]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase("es");
}

function messageDeliveryPresentation(message) {
  const deliveryState = String(message.delivery?.state ?? message.status ?? "LOCAL").toUpperCase();
  const outbox = (state.outbox?.outbox ?? []).find((entry) => entry.id === message.delivery?.outboxId || entry.eventId === message.id);
  const outboxState = String(outbox?.status ?? "").toUpperCase();
  const hasRead = message.receipts?.some((receipt) => receipt.state === "READ");
  const hasReceived = message.receipts?.some((receipt) => receipt.state === "RECEIVED");
  if (hasRead || hasReceived) return { key: "CONFIRMED", label: hasRead ? "LEIDO LOCAL" : "RECIBIDO LOCAL", badge: "ok" };
  if (outboxState === "DELIVERED" && outbox?.receipt) return { key: "CONFIRMED", label: "CONFIRMADO EXTERNO", badge: "ok" };
  if (["FAILED", "BLOCKED", "CONFLICT"].includes(outboxState) || deliveryState.includes("FAILED")) return { key: "FAILED", label: "FALLIDO", badge: "bad" };
  if (outboxState === "RETRY" || deliveryState.includes("RETRY")) return { key: "RETRYING", label: "REINTENTANDO", badge: "warn" };
  if (deliveryState.includes("FRAGMENT")) return { key: "FRAGMENTING", label: "FRAGMENTANDO", badge: "warn" };
  if (outboxState === "DELIVERED" || deliveryState.includes("SENT")) return { key: "SENT", label: "ENVIADO", badge: "ok" };
  if (["PENDING", "RETRY"].includes(outboxState) || deliveryState.includes("QUEUED")) return { key: "QUEUED", label: "EN COLA", badge: "warn" };
  return { key: "LOCAL", label: "LOCAL", badge: "" };
}

function renderAttachmentCard(attachment) {
  const hash = String(attachment.sha256 ?? "");
  const isVoiceNote = attachment.messageKind === "VOICE_NOTE" && String(attachment.mimeType ?? "").startsWith("audio/");
  const isVideoMessage = attachment.messageKind === "VIDEO_MESSAGE" && String(attachment.mimeType ?? "").startsWith("video/");
  const mediaLabel = isVoiceNote ? "Nota de voz" : isVideoMessage ? "Mensaje de video" : attachment.fileName ?? "Archivo";
  return `<div class="message-attachment">
    <div><strong>${escapeHtml(mediaLabel)}</strong><small>${isVoiceNote || isVideoMessage ? `${formatDurationMs(attachment.durationMs)} · ` : ""}${formatBytes(attachment.sizeBytes)} · SHA ${escapeHtml(hash.slice(0, 12))}...</small></div>
    ${isVoiceNote && attachment.downloadUrl ? `<audio controls preload="metadata" src="${escapeHtml(attachment.downloadUrl)}"></audio>` : ""}
    ${isVideoMessage && attachment.downloadUrl ? `<video controls playsinline preload="metadata" src="${escapeHtml(attachment.downloadUrl)}"></video>` : ""}
    ${attachment.downloadUrl ? `<a class="button secondary" href="${escapeHtml(attachment.downloadUrl)}" download>Descargar</a>` : ""}
  </div>`;
}

function renderAttachments() {
  const selectedCanonicalId = canonicalConversationId(selectedConversationId);
  const attachments = (state.chatAttachments?.attachments ?? [])
    .filter((attachment) => canonicalConversationId(attachment.conversationId) === selectedCanonicalId);
  setHtml("attachment-list", attachments.length ? attachments.map((attachment) => `
    <article class="attachment-row">
      <div><strong>${escapeHtml(attachment.fileName)}</strong><small>${formatBytes(attachment.sizeBytes)} · ${escapeHtml(attachment.mimeType)}</small></div>
      <div class="attachment-integrity"><span class="badge ${attachment.status === "COMPLETE" ? "ok" : attachment.status === "QUARANTINED" ? "bad" : "warn"}">${escapeHtml(attachment.status)}</span><code>${escapeHtml(String(attachment.sha256).slice(0, 16))}...</code></div>
      <progress max="${attachment.chunkCount}" value="${attachment.receivedChunks?.length ?? 0}"></progress>
      ${attachment.status === "COMPLETE"
        ? `<a class="button secondary" href="/v1/chat/attachments/${encodeURIComponent(attachment.id)}/content" download>Descargar</a>`
        : `<button class="button danger" type="button" data-attachment-cancel="${escapeHtml(attachment.id)}">Cancelar</button>`}
    </article>`).join("") : '<div class="item">Sin adjuntos en esta conversacion.</div>');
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
  if (offlineMap.isActive()) {
    marker.classList.add("is-hidden");
    accuracy.classList.add("is-hidden");
    return;
  }
  if (!locationState.current) {
    marker.classList.add("is-hidden");
    accuracy.classList.add("is-hidden");
    return;
  }
  const x = normalizeCoord(locationState.current.lon, bounds.west, bounds.east) * 100;
  const y = (1 - normalizeCoord(locationState.current.lat, bounds.south, bounds.north)) * 100;
  marker.style.left = `${x}%`;
  marker.style.top = `${y}%`;
  marker.dataset.gpsStatus = locationState.mode;
  accuracy.dataset.gpsStatus = locationState.mode;
  marker.classList.remove("is-hidden");
  const precision = Math.max(34, Math.min(180, Number(locationState.current.accuracy ?? 35) * 0.9));
  accuracy.style.left = `${x}%`;
  accuracy.style.top = `${y}%`;
  accuracy.style.width = `${precision}px`;
  accuracy.style.height = `${precision}px`;
  accuracy.classList.remove("is-hidden");
  map.dataset.operatorSource = "browser-gps";
  map.dataset.gpsStatus = locationState.mode;
}

function mapBounds(records) {
  const fallbackLat = <REDACTED_COORDINATE>;
  const fallbackLon = <REDACTED_COORDINATE>;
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

function renderPrivacyObservability() {
  const payload = state.securityObservability ?? {};
  const privacy = payload.privacy ?? {};
  const metrics = payload.observability ?? {};
  const integrity = payload.audit?.integrity ?? {};
  const risks = privacy.risks ?? [];
  setText("privacy-operational-state", privacy.operationalStatus ?? "SIN DATOS");
  setText("obs-request-count", String(metrics.requests ?? "--"));
  setText("obs-average-latency", Number.isFinite(metrics.averageDurationMs) ? `${metrics.averageDurationMs} ms` : "--");
  setText("obs-server-errors", String(metrics.statusClasses?.["5xx"] ?? "--"));
  setText("obs-inflight", String(metrics.inFlight ?? "--"));
  setText("obs-audit-state", integrity.ok ? "INTEGRA" : "REVISAR");

  const controls = [
    ["CSRF en mutaciones", privacy.session?.csrfRequiredForMutation],
    ["Cookie HttpOnly", privacy.session?.httpOnlyCookie],
    ["SameSite Strict", privacy.session?.sameSite === "Strict"],
    ["Auditoria encadenada", privacy.storage?.auditAppendOnlyHashChain],
    ["Secretos fuera de auditoria", privacy.storage?.secretsPersistedInAudit === false],
    ["Payloads fuera de metricas", metrics.privacy?.bodiesCollected === false]
  ];
  setHtml("privacy-control-list", controls.map(([label, active]) => `
    <div class="health-check ${active ? "ready" : "blocked"}">
      <span>${escapeHtml(label)}</span><strong>${active ? "ACTIVO" : "REVISAR"}</strong>
    </div>
  `).join(""));
  setHtml("privacy-risk-list", risks.length ? risks.map((risk) => `
    <div class="health-alert warning"><strong>${escapeHtml(humanizePrivacyRisk(risk))}</strong></div>
  `).join("") : '<div class="health-alert ready"><strong>Sin limites declarados</strong></div>');
}

function humanizePrivacyRisk(risk) {
  return ({
    DEFAULT_LOCAL_CREDENTIALS: "Cambiar credenciales locales iniciales",
    LOCAL_HTTP_NO_TLS: "HTTP local sin TLS",
    DATA_AT_REST_NOT_ENCRYPTED: "Datos locales sin cifrado en reposo"
  })[risk] ?? String(risk).replaceAll("_", " ");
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
  toast(response.accepted ? "SOS persistido y aceptado por la cola local; entrega externa pendiente" : `SOS rechazado: ${response.error}`);
  await refresh();
  if (currentView === "sos") await syncSosOfflineMap();
}

function fillSosDemoGps() {
  const form = document.getElementById("sos-form-secondary");
  if (!locationState.current) {
    toast("No existe una posicion GPS observada. Active GPS real antes de completar SOS.");
    return;
  }
  form.elements.lat.value = Number(locationState.current.lat).toFixed(6);
  form.elements.lon.value = Number(locationState.current.lon).toFixed(6);
  toast("Posicion GPS actual cargada en SOS");
  syncSosOfflineMap();
}

function cancelSosVisual() {
  queueLocationAudit("sos_cancel_requested", { reason: "operator_local_cancel" });
  toast("Solicitud de cancelacion registrada localmente; no confirma revocacion externa");
}

function configurePttButton(button) {
  if (!button) return;
  button.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || button.disabled) return;
    event.preventDefault();
    pttClientState.pointerId = event.pointerId;
    pttClientState.holdRequested = true;
    button.setPointerCapture?.(event.pointerId);
    acquirePttFloor();
  });
  const releasePointer = (event) => {
    if (pttClientState.pointerId != null && event.pointerId !== pttClientState.pointerId) return;
    event.preventDefault();
    pttClientState.pointerId = null;
    pttClientState.holdRequested = false;
    releasePttFloor({ reason: event.type });
  };
  button.addEventListener("pointerup", releasePointer);
  button.addEventListener("pointercancel", releasePointer);
  button.addEventListener("lostpointercapture", () => {
    pttClientState.holdRequested = false;
    if (pttClientState.leaseId && pttClientState.state !== "RELEASING") releasePttFloor({ reason: "pointer_capture_lost" });
  });
  button.addEventListener("keydown", (event) => {
    if (!["Enter", " "].includes(event.key) || event.repeat) return;
    event.preventDefault();
    pttClientState.holdRequested = true;
    acquirePttFloor();
  });
  button.addEventListener("keyup", (event) => {
    if (!["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    pttClientState.holdRequested = false;
    releasePttFloor({ reason: "keyboard_release" });
  });
}

async function acquirePttFloor() {
  if (pttClientState.requestInFlight || pttClientState.leaseId) return;
  pttClientState.requestInFlight = true;
  pttClientState.state = "REQUESTING_FLOOR";
  renderVoiceStatus();
  const result = await postJson(endpoints.pttAcquire, {
    operatorId: operatorId(),
    transportType: "HALOW_IP",
    requestedLeaseMs: 15_000,
    idempotencyKey: `ptt-${operatorId()}-${Date.now()}`
  });
  pttClientState.requestInFlight = false;
  if (!result.ok || !result.lease) {
    pttClientState.state = result.error === "ptt_floor_busy" ? "GRANTED" : "FAILED";
    if (result.floor) state.ptt = { floor: result.floor };
    renderVoiceStatus();
    toast(result.error === "ptt_floor_busy" ? "PTT ocupado por otro operador" : `PTT rechazado: ${result.error ?? "sin ruta IP"}`);
    return;
  }
  pttClientState.state = "GRANTED";
  pttClientState.leaseId = result.lease.leaseId;
  pttClientState.leaseToken = result.lease.leaseToken;
  state.ptt = { floor: result.floor };
  clearInterval(pttClientState.heartbeat);
  pttClientState.heartbeat = setInterval(heartbeatPttFloor, PTT_HEARTBEAT_MS);
  renderVoiceStatus();
  if (!pttClientState.holdRequested) {
    await releasePttFloor({ reason: "released_before_grant", silent: true });
    return;
  }
  toast("Turno PTT concedido. Solo señalizacion; use Llamada IP para audio.");
}

async function heartbeatPttFloor() {
  if (!pttClientState.leaseId) return;
  const result = await postJson(endpoints.pttHeartbeat, {
    operatorId: operatorId(),
    leaseId: pttClientState.leaseId,
    leaseToken: pttClientState.leaseToken
  });
  if (!result.ok) {
    clearPttClientState("FAILED");
    toast("Turno PTT perdido; se cerró en modo seguro.");
    return;
  }
  state.ptt = { floor: result.floor };
  renderVoiceStatus();
}

async function releasePttFloor({ reason = "operator_release", silent = false, keepalive = false } = {}) {
  pttClientState.holdRequested = false;
  if (pttClientState.state === "RELEASING") return;
  if (pttClientState.requestInFlight && !pttClientState.leaseId) {
    pttClientState.state = "IDLE";
    renderVoiceStatus();
    return;
  }
  if (!pttClientState.leaseId) return;
  const request = {
    operatorId: operatorId(),
    leaseId: pttClientState.leaseId,
    leaseToken: pttClientState.leaseToken,
    reason
  };
  pttClientState.state = "RELEASING";
  renderVoiceStatus();
  const result = await postJson(endpoints.pttRelease, request, { keepalive });
  clearPttClientState(result.ok ? "IDLE" : "FAILED");
  if (result.floor) state.ptt = { floor: result.floor };
  renderVoiceStatus();
  if (!silent) toast(result.ok ? "Turno PTT liberado" : "No se confirmó la liberación; el lease expirará automáticamente.");
}

function clearPttClientState(nextState = "IDLE") {
  clearInterval(pttClientState.heartbeat);
  pttClientState.heartbeat = null;
  pttClientState.leaseId = null;
  pttClientState.leaseToken = null;
  pttClientState.pointerId = null;
  pttClientState.requestInFlight = false;
  pttClientState.holdRequested = false;
  pttClientState.state = nextState;
}

async function toggleVoiceNoteRecording() {
  if (["RECORDING", "PAUSED"].includes(voiceNoteState.state)) return stopVoiceNoteRecording({ discard: false, reason: "operator_stop" });
  if (voiceNoteState.state !== "IDLE" && voiceNoteState.state !== "FAILED") return;
  await startVoiceNoteRecording();
}

async function startVoiceNoteRecording() {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    voiceNoteState.state = "FAILED";
    renderVoiceNoteRecorder("Micrófono no disponible: use HTTPS o localhost y un navegador compatible.");
    return toast("Nota de voz no soportada en este contexto.");
  }
  const operationId = ++voiceNoteState.operationId;
  voiceNoteState.state = "REQUESTING_PERMISSION";
  renderVoiceNoteRecorder("Solicitando permiso de micrófono...");
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    if (operationId !== voiceNoteState.operationId) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    const mimeType = preferredVoiceMimeType();
    const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    voiceNoteState.stream = stream;
    voiceNoteState.recorder = recorder;
    voiceNoteState.mimeType = baseMimeType(recorder.mimeType || mimeType || "audio/webm");
    voiceNoteState.chunks = [];
    voiceNoteState.startedAt = Date.now();
    voiceNoteState.durationMs = 0;
    voiceNoteState.discard = false;
    recorder.addEventListener("dataavailable", (event) => {
      if (event.data?.size) voiceNoteState.chunks.push(event.data);
    });
    recorder.addEventListener("stop", () => finalizeVoiceNote(operationId), { once: true });
    recorder.addEventListener("error", () => failVoiceNote("Error del grabador local."), { once: true });
    recorder.start(1000);
    voiceNoteState.state = "RECORDING";
    voiceNoteState.timer = setInterval(updateVoiceNoteClock, 250);
    voiceNoteState.autoStop = setTimeout(() => stopVoiceNoteRecording({ discard: false, reason: "duration_limit" }), VOICE_NOTE_MAX_DURATION_MS);
    renderVoiceNoteRecorder("Grabando localmente. Detenga para revisar antes de enviar.");
  } catch (error) {
    releaseVoiceNoteResources();
    voiceNoteState.state = "FAILED";
    renderVoiceNoteRecorder(error.name === "NotAllowedError" ? "Permiso de micrófono denegado." : `Micrófono no disponible: ${error.message}`);
    toast(error.name === "NotAllowedError" ? "Permiso de micrófono denegado" : "No se pudo iniciar el micrófono");
  }
}

function stopVoiceNoteRecording({ discard = false, reason }) {
  if (!["RECORDING", "PAUSED"].includes(voiceNoteState.state) || !voiceNoteState.recorder) return;
  voiceNoteState.durationMs = Math.min(VOICE_NOTE_MAX_DURATION_MS, Math.max(100, Date.now() - voiceNoteState.startedAt));
  voiceNoteState.discard = discard;
  voiceNoteState.state = discard ? "DISCARDING" : "PROCESSING";
  clearVoiceNoteTimers();
  renderVoiceNoteRecorder(discard ? "Descartando nota local..." : `Finalizando por ${reason}; preparando revision...`);
  voiceNoteState.recorder.stop();
}

function discardVoiceNoteRecording() {
  if (["RECORDING", "PAUSED"].includes(voiceNoteState.state)) return stopVoiceNoteRecording({ discard: true, reason: "operator_discard" });
  resetVoiceNoteState();
  renderVoiceNoteRecorder("Nota descartada; no se guardo ni transmitio.");
}

async function finalizeVoiceNote(operationId) {
  if (operationId !== voiceNoteState.operationId) return releaseVoiceNoteResources();
  const discard = voiceNoteState.discard;
  const mimeType = baseMimeType(voiceNoteState.mimeType || "audio/webm");
  const durationMs = voiceNoteState.durationMs;
  const chunks = [...voiceNoteState.chunks];
  releaseVoiceNoteResources();
  if (discard) {
    resetVoiceNoteState();
    renderVoiceNoteRecorder("Nota descartada; no se guardó ni transmitió.");
    return;
  }
  const blob = new Blob(chunks, { type: mimeType });
  if (!blob.size) return failVoiceNote("La grabación quedó vacía y fue descartada.");
  const extension = voiceExtension(mimeType);
  const file = new File([blob], `nota-voz-${new Date().toISOString().replace(/[:.]/g, "-")}.${extension}`, { type: mimeType, lastModified: Date.now() });
  voiceNoteState.file = file;
  voiceNoteState.previewUrl = URL.createObjectURL(blob);
  voiceNoteState.state = "REVIEW";
  const preview = document.getElementById("voice-note-preview");
  preview.src = voiceNoteState.previewUrl;
  preview.hidden = false;
  renderVoiceNoteRecorder("Revise el audio. Nada se envia hasta pulsar Enviar audio.");
}

function toggleVoiceNotePause() {
  const recorder = voiceNoteState.recorder;
  if (!recorder) return;
  if (voiceNoteState.state === "RECORDING") {
    voiceNoteState.durationMs = Math.min(VOICE_NOTE_MAX_DURATION_MS, Date.now() - voiceNoteState.startedAt);
    recorder.pause();
    voiceNoteState.state = "PAUSED";
    clearVoiceNoteTimers();
    renderVoiceNoteRecorder("Grabacion pausada. Puede reanudar, detener o descartar.");
  } else if (voiceNoteState.state === "PAUSED") {
    recorder.resume();
    voiceNoteState.startedAt = Date.now() - voiceNoteState.durationMs;
    voiceNoteState.state = "RECORDING";
    voiceNoteState.timer = setInterval(updateVoiceNoteClock, 250);
    voiceNoteState.autoStop = setTimeout(() => stopVoiceNoteRecording({ discard: false, reason: "duration_limit" }), VOICE_NOTE_MAX_DURATION_MS - voiceNoteState.durationMs);
    renderVoiceNoteRecorder("Grabacion reanudada.");
  }
}

async function sendVoiceNoteDraft() {
  if (voiceNoteState.state !== "REVIEW" || !voiceNoteState.file) return;
  voiceNoteState.state = "UPLOADING";
  renderVoiceNoteRecorder("Fragmentando, verificando SHA-256 y guardando en cola IP...");
  try {
    await uploadAttachmentFile(voiceNoteState.file, {
      caption: `Nota de voz · ${formatDurationMs(voiceNoteState.durationMs)}`,
      messageKind: "VOICE_NOTE",
      durationMs: voiceNoteState.durationMs
    });
    resetVoiceNoteState();
    renderVoiceNoteRecorder("Nota verificada y persistida en la cola IP.");
  } catch (error) {
    voiceNoteState.state = "FAILED";
    renderVoiceNoteRecorder(`Nota detenida: ${humanizeAttachmentError(error.message)}`);
  }
}

function failVoiceNote(detail) {
  releaseVoiceNoteResources();
  voiceNoteState.state = "FAILED";
  renderVoiceNoteRecorder(detail);
  toast(detail);
}

function releaseVoiceNoteResources() {
  clearVoiceNoteTimers();
  voiceNoteState.stream?.getTracks().forEach((track) => track.stop());
  voiceNoteState.stream = null;
  voiceNoteState.recorder = null;
  voiceNoteState.chunks = [];
}

function clearVoiceNoteTimers() {
  clearInterval(voiceNoteState.timer);
  clearTimeout(voiceNoteState.autoStop);
  voiceNoteState.timer = null;
  voiceNoteState.autoStop = null;
}

function resetVoiceNoteState() {
  releaseVoiceNoteResources();
  if (voiceNoteState.previewUrl) URL.revokeObjectURL(voiceNoteState.previewUrl);
  const preview = document.getElementById("voice-note-preview");
  if (preview) { preview.removeAttribute("src"); preview.hidden = true; preview.load(); }
  voiceNoteState.state = "IDLE";
  voiceNoteState.startedAt = 0;
  voiceNoteState.durationMs = 0;
  voiceNoteState.mimeType = null;
  voiceNoteState.discard = false;
  voiceNoteState.file = null;
  voiceNoteState.previewUrl = "";
  setText("voice-note-size", "0 B");
}

function updateVoiceNoteClock() {
  if (voiceNoteState.state !== "RECORDING") return;
  voiceNoteState.durationMs = Math.min(VOICE_NOTE_MAX_DURATION_MS, Date.now() - voiceNoteState.startedAt);
  setText("voice-note-time", `${formatDurationMs(voiceNoteState.durationMs)} / 01:00`);
  setText("voice-note-size", formatBytes(voiceNoteState.file?.size ?? voiceNoteState.chunks.reduce((sum, chunk) => sum + chunk.size, 0)));
}

function renderVoiceNoteRecorder(detail = null) {
  const panel = document.getElementById("voice-note-recorder");
  const toggle = document.getElementById("voice-note-toggle");
  const cancel = document.getElementById("voice-note-cancel");
  const pause = document.getElementById("voice-note-pause");
  const send = document.getElementById("voice-note-send");
  if (!panel || !toggle || !cancel) return;
  panel.classList.toggle("is-recording", voiceNoteState.state === "RECORDING");
  setText("voice-note-state", voiceNoteState.state === "IDLE" ? "LISTA" : voiceNoteState.state);
  setText("voice-note-time", `${formatDurationMs(voiceNoteState.durationMs)} / 01:00`);
  if (detail) setText("voice-note-detail", detail);
  toggle.textContent = ["RECORDING", "PAUSED"].includes(voiceNoteState.state) ? "Detener y revisar" : "Grabar nota";
  toggle.disabled = !["IDLE", "FAILED", "RECORDING", "PAUSED"].includes(voiceNoteState.state);
  pause.textContent = voiceNoteState.state === "PAUSED" ? "Reanudar" : "Pausar";
  pause.disabled = !["RECORDING", "PAUSED"].includes(voiceNoteState.state);
  send.disabled = voiceNoteState.state !== "REVIEW";
  cancel.disabled = !["RECORDING", "PAUSED", "REVIEW", "FAILED"].includes(voiceNoteState.state);
}

function preferredVoiceMimeType() {
  return ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"]
    .find((type) => MediaRecorder.isTypeSupported?.(type)) ?? "";
}

function baseMimeType(value) {
  return String(value ?? "audio/webm").split(";")[0].toLowerCase();
}

function voiceExtension(mimeType) {
  return ({ "audio/ogg": "ogg", "audio/mp4": "m4a" })[mimeType] ?? "webm";
}

function openVideoMessageRecorder() {
  showView("operations");
  const panel = document.getElementById("video-message-recorder");
  panel.open = true;
  panel.scrollIntoView({ block: "nearest", behavior: "smooth" });
  document.getElementById("video-message-toggle").focus({ preventScroll: true });
}

async function toggleVideoMessageCapture() {
  if (["RECORDING", "PAUSED"].includes(videoMessageState.state)) return stopVideoMessageRecording({ discard: false, reason: "operator_stop" });
  if (videoMessageState.state === "PREVIEW") return startVideoMessageRecording();
  if (["IDLE", "FAILED"].includes(videoMessageState.state)) await openVideoMessageCamera();
}

async function openVideoMessageCamera() {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    videoMessageState.state = "FAILED";
    return renderVideoMessageRecorder("Camara no disponible: use HTTPS o localhost y un navegador compatible.");
  }
  const operationId = ++videoMessageState.operationId;
  videoMessageState.state = "REQUESTING_PERMISSION";
  renderVideoMessageRecorder("Solicitando permisos de camara y microfono...");
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: { facingMode: { ideal: videoMessageState.facingMode }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } }
    });
    if (operationId !== videoMessageState.operationId) return stream.getTracks().forEach((track) => track.stop());
    videoMessageState.stream = stream;
    const settings = stream.getVideoTracks()[0]?.getSettings?.() ?? {};
    videoMessageState.resolution = settings.width && settings.height ? `${settings.width}x${settings.height}` : "DISPOSITIVO";
    videoMessageState.state = "PREVIEW";
    const preview = document.getElementById("video-message-preview");
    preview.controls = false;
    preview.muted = true;
    preview.srcObject = stream;
    await preview.play().catch(() => {});
    renderVideoMessageRecorder("Vista previa local. Pulse Grabar video cuando este listo.");
  } catch (error) {
    releaseVideoMessageResources();
    videoMessageState.state = "FAILED";
    renderVideoMessageRecorder(error.name === "NotAllowedError" ? "Permiso de camara o microfono denegado." : `Camara no disponible: ${error.message}`);
  }
}

function startVideoMessageRecording() {
  if (videoMessageState.state !== "PREVIEW" || !videoMessageState.stream) return;
  const mimeType = preferredVideoMimeType();
  const options = { videoBitsPerSecond: 900_000, audioBitsPerSecond: 64_000 };
  if (mimeType) options.mimeType = mimeType;
  try {
    const recorder = new MediaRecorder(videoMessageState.stream, options);
    const operationId = videoMessageState.operationId;
    videoMessageState.recorder = recorder;
    videoMessageState.mimeType = baseMimeType(recorder.mimeType || mimeType || "video/webm");
    videoMessageState.chunks = [];
    videoMessageState.startedAt = Date.now();
    videoMessageState.durationMs = 0;
    videoMessageState.discard = false;
    recorder.addEventListener("dataavailable", (event) => { if (event.data?.size) videoMessageState.chunks.push(event.data); });
    recorder.addEventListener("stop", () => finalizeVideoMessage(operationId), { once: true });
    recorder.addEventListener("error", () => failVideoMessage("Error del grabador de video local."), { once: true });
    recorder.start(1000);
    videoMessageState.state = "RECORDING";
    videoMessageState.timer = setInterval(updateVideoMessageClock, 250);
    videoMessageState.autoStop = setTimeout(() => stopVideoMessageRecording({ discard: false, reason: "duration_limit" }), VIDEO_MESSAGE_MAX_DURATION_MS);
    renderVideoMessageRecorder("Grabando video local. Detenga para revisar antes de enviar.");
  } catch (error) {
    failVideoMessage(`No se pudo iniciar la grabacion: ${error.message}`);
  }
}

function stopVideoMessageRecording({ discard = false, reason }) {
  if (!["RECORDING", "PAUSED"].includes(videoMessageState.state) || !videoMessageState.recorder) return;
  videoMessageState.durationMs = Math.min(VIDEO_MESSAGE_MAX_DURATION_MS, Math.max(100, Date.now() - videoMessageState.startedAt));
  videoMessageState.discard = discard;
  videoMessageState.state = discard ? "DISCARDING" : "PROCESSING";
  clearVideoMessageTimers();
  renderVideoMessageRecorder(discard ? "Descartando clip local..." : `Finalizando por ${reason}; preparando revision...`);
  videoMessageState.recorder.stop();
}

function toggleVideoMessagePause() {
  const recorder = videoMessageState.recorder;
  if (!recorder) return;
  if (videoMessageState.state === "RECORDING") {
    videoMessageState.durationMs = Math.min(VIDEO_MESSAGE_MAX_DURATION_MS, Date.now() - videoMessageState.startedAt);
    recorder.pause();
    videoMessageState.state = "PAUSED";
    clearVideoMessageTimers();
  } else if (videoMessageState.state === "PAUSED") {
    recorder.resume();
    videoMessageState.startedAt = Date.now() - videoMessageState.durationMs;
    videoMessageState.state = "RECORDING";
    videoMessageState.timer = setInterval(updateVideoMessageClock, 250);
    videoMessageState.autoStop = setTimeout(() => stopVideoMessageRecording({ discard: false, reason: "duration_limit" }), VIDEO_MESSAGE_MAX_DURATION_MS - videoMessageState.durationMs);
  }
  renderVideoMessageRecorder(videoMessageState.state === "PAUSED" ? "Grabacion pausada." : "Grabacion reanudada.");
}

async function finalizeVideoMessage(operationId) {
  if (operationId !== videoMessageState.operationId) return releaseVideoMessageResources();
  const discard = videoMessageState.discard;
  const mimeType = baseMimeType(videoMessageState.mimeType || "video/webm");
  const chunks = [...videoMessageState.chunks];
  releaseVideoMessageResources();
  if (discard) return resetVideoMessageState("Clip descartado; no se guardo ni transmitio.");
  const blob = new Blob(chunks, { type: mimeType });
  if (!blob.size) return failVideoMessage("La grabacion quedo vacia y fue descartada.");
  const extension = mimeType === "video/mp4" ? "mp4" : "webm";
  videoMessageState.file = new File([blob], `video-${new Date().toISOString().replace(/[:.]/g, "-")}.${extension}`, { type: mimeType, lastModified: Date.now() });
  videoMessageState.previewUrl = URL.createObjectURL(blob);
  videoMessageState.state = "REVIEW";
  const preview = document.getElementById("video-message-preview");
  preview.srcObject = null;
  preview.src = videoMessageState.previewUrl;
  preview.controls = true;
  preview.muted = false;
  videoMessageState.thumbnailUrl = await createLocalVideoThumbnail(preview);
  if (videoMessageState.thumbnailUrl) preview.poster = videoMessageState.thumbnailUrl;
  renderVideoMessageRecorder("Revise el video. Nada se envia hasta pulsar Enviar video.");
}

async function createLocalVideoThumbnail(video) {
  try {
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("thumbnail_timeout")), 3000);
        video.addEventListener("loadeddata", () => { clearTimeout(timeout); resolve(); }, { once: true });
        video.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("thumbnail_decode_failed")); }, { once: true });
        video.load();
      });
    }
    const sourceWidth = video.videoWidth || 640;
    const sourceHeight = video.videoHeight || 480;
    const width = Math.min(480, sourceWidth);
    const height = Math.max(1, Math.round(width * sourceHeight / sourceWidth));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d", { alpha: false })?.drawImage(video, 0, 0, width, height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.78));
    return blob?.size ? URL.createObjectURL(blob) : "";
  } catch {
    return "";
  }
}

async function sendVideoMessageDraft() {
  if (videoMessageState.state !== "REVIEW" || !videoMessageState.file) return;
  videoMessageState.state = "UPLOADING";
  renderVideoMessageRecorder("Fragmentando, verificando SHA-256 y guardando en cola IP...");
  try {
    await uploadAttachmentFile(videoMessageState.file, { caption: `Mensaje de video · ${formatDurationMs(videoMessageState.durationMs)}`, messageKind: "VIDEO_MESSAGE", durationMs: videoMessageState.durationMs });
    resetVideoMessageState("Video verificado y persistido en la cola IP.");
  } catch (error) {
    videoMessageState.state = "FAILED";
    renderVideoMessageRecorder(`Video detenido: ${humanizeAttachmentError(error.message)}`);
  }
}

function discardVideoMessage() {
  if (["RECORDING", "PAUSED"].includes(videoMessageState.state) && videoMessageState.recorder) {
    return stopVideoMessageRecording({ discard: true, reason: "operator_discard" });
  }
  videoMessageState.operationId += 1;
  resetVideoMessageState("Clip descartado; camara y microfono liberados.");
}

async function switchVideoMessageCamera() {
  if (videoMessageState.state !== "PREVIEW") return;
  videoMessageState.facingMode = videoMessageState.facingMode === "environment" ? "user" : "environment";
  releaseVideoMessageResources();
  videoMessageState.state = "IDLE";
  await openVideoMessageCamera();
}

function releaseVideoMessageResources() {
  clearVideoMessageTimers();
  videoMessageState.stream?.getTracks().forEach((track) => track.stop());
  videoMessageState.stream = null;
  videoMessageState.recorder = null;
  videoMessageState.chunks = [];
  const preview = document.getElementById("video-message-preview");
  if (preview?.srcObject) preview.srcObject = null;
}

function resetVideoMessageState(detail = null) {
  releaseVideoMessageResources();
  if (videoMessageState.previewUrl) URL.revokeObjectURL(videoMessageState.previewUrl);
  if (videoMessageState.thumbnailUrl) URL.revokeObjectURL(videoMessageState.thumbnailUrl);
  const preview = document.getElementById("video-message-preview");
  if (preview) { preview.removeAttribute("src"); preview.removeAttribute("poster"); preview.controls = false; preview.muted = true; preview.load(); }
  videoMessageState.state = "IDLE";
  videoMessageState.startedAt = 0;
  videoMessageState.durationMs = 0;
  videoMessageState.mimeType = null;
  videoMessageState.file = null;
  videoMessageState.previewUrl = "";
  videoMessageState.thumbnailUrl = "";
  videoMessageState.resolution = "--";
  videoMessageState.discard = false;
  renderVideoMessageRecorder(detail);
}

function clearVideoMessageTimers() {
  clearInterval(videoMessageState.timer);
  clearTimeout(videoMessageState.autoStop);
  videoMessageState.timer = null;
  videoMessageState.autoStop = null;
}

function updateVideoMessageClock() {
  if (videoMessageState.state !== "RECORDING") return;
  videoMessageState.durationMs = Math.min(VIDEO_MESSAGE_MAX_DURATION_MS, Date.now() - videoMessageState.startedAt);
  renderVideoMessageRecorder();
}

function renderVideoMessageRecorder(detail = null) {
  const stateKey = videoMessageState.state;
  const panel = document.getElementById("video-message-recorder");
  if (!panel) return;
  panel.classList.toggle("is-recording", stateKey === "RECORDING");
  setText("video-message-state", stateKey === "IDLE" ? "LISTA" : stateKey);
  setText("video-message-time", `${formatDurationMs(videoMessageState.durationMs)} / 01:00`);
  setText("video-message-size", formatBytes(videoMessageState.file?.size ?? videoMessageState.chunks.reduce((sum, chunk) => sum + chunk.size, 0)));
  setText("video-message-resolution", videoMessageState.resolution);
  setText("video-message-thumbnail-state", videoMessageState.thumbnailUrl ? "MINIATURA LOCAL" : "MINIATURA --");
  if (detail) setText("video-message-detail", detail);
  const toggle = document.getElementById("video-message-toggle");
  toggle.textContent = stateKey === "PREVIEW" ? "Grabar video" : ["RECORDING", "PAUSED"].includes(stateKey) ? "Detener y revisar" : "Abrir camara";
  toggle.disabled = !["IDLE", "FAILED", "PREVIEW", "RECORDING", "PAUSED"].includes(stateKey);
  const pause = document.getElementById("video-message-pause");
  pause.textContent = stateKey === "PAUSED" ? "Reanudar" : "Pausar";
  pause.disabled = !["RECORDING", "PAUSED"].includes(stateKey);
  document.getElementById("video-message-camera").disabled = stateKey !== "PREVIEW";
  document.getElementById("video-message-send").disabled = stateKey !== "REVIEW";
  document.getElementById("video-message-cancel").disabled = !["PREVIEW", "RECORDING", "PAUSED", "REVIEW", "FAILED"].includes(stateKey);
}

function failVideoMessage(detail) {
  releaseVideoMessageResources();
  videoMessageState.state = "FAILED";
  renderVideoMessageRecorder(detail);
  toast(detail);
}

function preferredVideoMimeType() {
  return ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((type) => MediaRecorder.isTypeSupported?.(type)) ?? "";
}

function formatDurationMs(value) {
  const seconds = Math.max(0, Math.ceil(Number(value ?? 0) / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function reconcileAudioCalls() {
  const calls = state.audioCalls?.calls ?? [];
  if (audioCallState.call) {
    const updated = calls.find((call) => call.id === audioCallState.call.id);
    if (updated) audioCallState.call = updated;
    return;
  }
  const candidate = calls.find((call) => !["ENDED", "FAILED"].includes(call.state));
  if (!candidate) return;
  audioCallState.call = candidate;
  audioCallState.detail = candidate.direction === "INCOMING"
    ? `Llamada entrante de ${candidate.peerId}. Revise identidad antes de atender.`
    : `Llamando a ${candidate.peerId}; esperando respuesta autenticada.`;
  startAudioSignalPolling();
}

async function pollAudioCallDiscovery() {
  if (!currentSession) return;
  const payload = await loadJson(endpoints.audioCalls, { silentAuth: true });
  if (!payload?.ok) return;
  state.audioCalls = payload;
  reconcileAudioCalls();
  renderAudioCallStatus();
  if (audioCallState.call) await pollAudioSignals();
}

async function startAudioCall() {
  if (audioCallState.call && !["ENDED", "FAILED"].includes(audioCallState.call.state)) return toast("Ya existe una llamada en curso.");
  const targetId = document.getElementById("audio-call-target").value.trim();
  if (!targetId || targetId === operatorId()) return toast("Indique otro operador autenticado.");
  if (!supportsAudioCalls()) return toast("WebRTC o micrófono no disponibles en este contexto seguro.");
  try {
    await acquireAudioCallMedia();
    const result = await postJson(endpoints.audioCalls, {
      targetId,
      transportType: "HALOW_IP",
      idempotencyKey: uniqueClientId("call")
    });
    if (!result.ok || !result.call) throw new Error(result.error ?? "call_create_failed");
    audioCallState.call = result.call;
    await createAudioPeer();
    const offer = await audioCallState.peer.createOffer();
    await audioCallState.peer.setLocalDescription(offer);
    await postAudioSignal("OFFER", audioCallState.peer.localDescription.toJSON());
    audioCallState.detail = `Llamando a ${targetId} por IP local; esperando aceptación.`;
    startAudioSignalPolling();
    renderAudioCallStatus();
  } catch (error) {
    cleanupAudioCallMedia({ preserveCall: false });
    audioCallState.detail = `Llamada detenida: ${error.message}`;
    renderAudioCallStatus();
    toast("No se pudo iniciar la llamada IP.");
  }
}

async function answerAudioCall() {
  const call = audioCallState.call;
  if (!call || call.direction !== "INCOMING" || call.state !== "RINGING") return;
  if (!supportsAudioCalls()) return toast("WebRTC o micrófono no disponibles en este contexto seguro.");
  try {
    await acquireAudioCallMedia();
    await createAudioPeer();
    await pollAudioSignals();
    if (audioCallState.pendingOffer && !audioCallState.peer.remoteDescription) {
      await audioCallState.peer.setRemoteDescription(audioCallState.pendingOffer);
      audioCallState.pendingOffer = null;
      await flushPendingAudioIce();
    }
    if (!audioCallState.peer.remoteDescription) throw new Error("offer_not_received");
    const answer = await audioCallState.peer.createAnswer();
    await audioCallState.peer.setLocalDescription(answer);
    await postAudioSignal("ANSWER", audioCallState.peer.localDescription.toJSON());
    await reportAudioCallState("CONNECTING");
    audioCallState.detail = `Conectando audio con ${call.peerId}.`;
    startAudioSignalPolling();
    renderAudioCallStatus();
  } catch (error) {
    await endAudioCall(`answer_failed:${error.message}`, { signal: false, failed: true });
  }
}

function supportsAudioCalls() {
  return window.isSecureContext && typeof RTCPeerConnection !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
}

async function acquireAudioCallMedia() {
  if (audioCallState.localStream?.active) return audioCallState.localStream;
  if (audioCallState.mediaRequestPending) throw new Error("microphone_request_pending");
  const operationId = ++audioCallState.mediaOperationId;
  audioCallState.mediaRequestPending = true;
  audioCallState.detail = "Solicitando permiso de micrófono para audio bidireccional...";
  renderAudioCallStatus();
  let timeoutId;
  const request = navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: false
  }).then((stream) => {
    if (operationId !== audioCallState.mediaOperationId) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error("microphone_request_cancelled");
    }
    return stream;
  });
  try {
    const stream = await Promise.race([
      request,
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error("microphone_permission_timeout")), 20_000);
      })
    ]);
    audioCallState.localStream = stream;
    return stream;
  } catch (error) {
    if (operationId === audioCallState.mediaOperationId) audioCallState.mediaOperationId += 1;
    throw error;
  } finally {
    clearTimeout(timeoutId);
    audioCallState.mediaRequestPending = false;
    renderAudioCallStatus();
  }
}

async function createAudioPeer() {
  if (audioCallState.peer) return audioCallState.peer;
  const peer = new RTCPeerConnection({ iceServers: [], iceCandidatePoolSize: 0 });
  audioCallState.peer = peer;
  audioCallState.remoteStream = new MediaStream();
  document.getElementById("audio-call-remote").srcObject = audioCallState.remoteStream;
  audioCallState.localStream.getAudioTracks().forEach((track) => peer.addTrack(track, audioCallState.localStream));
  peer.addEventListener("track", (event) => event.streams[0]?.getTracks().forEach((track) => audioCallState.remoteStream.addTrack(track)));
  peer.addEventListener("icecandidate", (event) => {
    if (event.candidate) postAudioSignal("ICE", event.candidate.toJSON());
  });
  peer.addEventListener("connectionstatechange", handleAudioConnectionState);
  return peer;
}

async function handleAudioConnectionState() {
  const connectionState = audioCallState.peer?.connectionState;
  if (connectionState === "connected") {
    audioCallState.reconnectAttempts = 0;
    clearTimeout(audioCallState.reconnectTimer);
    await reportAudioCallState("ACTIVE");
    startAudioStats();
    audioCallState.detail = `Audio bidireccional activo con ${audioCallState.call?.peerId}.`;
  } else if (["disconnected", "failed"].includes(connectionState)) {
    await reportAudioCallState("RECONNECTING", { reason: connectionState });
    scheduleAudioReconnect();
    audioCallState.detail = `Enlace ${connectionState}; reconexión controlada en curso.`;
  } else if (connectionState === "closed") {
    stopAudioStats();
  }
  renderAudioCallStatus();
}

function scheduleAudioReconnect() {
  if (!audioCallState.call || audioCallState.reconnectTimer || audioCallState.reconnectAttempts >= 3) {
    if (audioCallState.reconnectAttempts >= 3) endAudioCall("reconnect_exhausted", { signal: false, failed: true });
    return;
  }
  const delay = 1000 * (2 ** audioCallState.reconnectAttempts++);
  audioCallState.reconnectTimer = setTimeout(async () => {
    audioCallState.reconnectTimer = null;
    if (audioCallState.call?.direction !== "OUTGOING" || !audioCallState.peer) return;
    try {
      const offer = await audioCallState.peer.createOffer({ iceRestart: true });
      await audioCallState.peer.setLocalDescription(offer);
      await postAudioSignal("RENEGOTIATE", audioCallState.peer.localDescription.toJSON());
    } catch {
      scheduleAudioReconnect();
    }
  }, delay);
}

function startAudioSignalPolling() {
  clearInterval(audioCallState.pollTimer);
  audioCallState.pollTimer = setInterval(pollAudioSignals, 800);
  pollAudioSignals();
}

async function pollAudioSignals() {
  if (!audioCallState.call) return;
  const payload = await loadJson(`/v1/audio/calls/${encodeURIComponent(audioCallState.call.id)}/signals?after=${audioCallState.signalCursor}`, { silentAuth: true });
  if (payload?.error === "call_not_found") {
    audioCallState.detail = "La señalización se reinició o la sesión dejó de existir; audio cerrado en modo seguro.";
    cleanupAudioCallMedia({ preserveCall: false });
    renderAudioCallStatus();
    return;
  }
  if (!payload?.ok) return;
  for (const signal of payload.signals ?? []) {
    audioCallState.signalCursor = Math.max(audioCallState.signalCursor, signal.sequence);
    await handleAudioSignal(signal);
  }
}

async function handleAudioSignal(signal) {
  if (signal.type === "HANGUP") return endAudioCall("peer_hangup", { signal: false });
  if (!audioCallState.peer && ["OFFER", "RENEGOTIATE"].includes(signal.type)) {
    audioCallState.pendingOffer = signal.payload;
    return;
  }
  if (signal.type === "ANSWER") {
    await audioCallState.peer?.setRemoteDescription(signal.payload);
    await flushPendingAudioIce();
  } else if (["OFFER", "RENEGOTIATE"].includes(signal.type)) {
    await audioCallState.peer.setRemoteDescription(signal.payload);
    await flushPendingAudioIce();
    if (signal.type === "RENEGOTIATE") {
      const answer = await audioCallState.peer.createAnswer();
      await audioCallState.peer.setLocalDescription(answer);
      await postAudioSignal("ANSWER", audioCallState.peer.localDescription.toJSON());
    }
  } else if (signal.type === "ICE") {
    if (audioCallState.peer?.remoteDescription) await audioCallState.peer.addIceCandidate(signal.payload);
    else audioCallState.pendingIce.push(signal.payload);
  }
}

async function flushPendingAudioIce() {
  while (audioCallState.pendingIce.length && audioCallState.peer?.remoteDescription) {
    await audioCallState.peer.addIceCandidate(audioCallState.pendingIce.shift());
  }
}

async function postAudioSignal(type, payload) {
  if (!audioCallState.call) return { ok: false, error: "call_not_found" };
  return postJson(`/v1/audio/calls/${encodeURIComponent(audioCallState.call.id)}/signals`, {
    type,
    payload,
    clientSignalId: uniqueClientId(`signal-${type.toLowerCase()}`)
  });
}

async function reportAudioCallState(callState, { reason = null } = {}) {
  if (!audioCallState.call) return;
  const encrypted = callState === "ACTIVE" && await audioEncryptionConnected();
  const result = await postJson(`/v1/audio/calls/${encodeURIComponent(audioCallState.call.id)}/state`, {
    state: callState,
    reason,
    metrics: audioCallState.metrics,
    encryptionValidated: encrypted
  });
  if (result.call) audioCallState.call = result.call;
}

async function audioEncryptionConnected() {
  if (!audioCallState.peer) return false;
  const stats = await audioCallState.peer.getStats();
  return [...stats.values()].some((entry) => entry.type === "transport" && entry.dtlsState === "connected");
}

function startAudioStats() {
  stopAudioStats();
  collectAudioStats();
  audioCallState.statsTimer = setInterval(collectAudioStats, 5000);
}

function stopAudioStats() {
  clearInterval(audioCallState.statsTimer);
  audioCallState.statsTimer = null;
  audioCallState.lastStats = null;
}

async function collectAudioStats() {
  if (!audioCallState.peer) return;
  const reports = await audioCallState.peer.getStats();
  let inbound = null;
  let pair = null;
  for (const report of reports.values()) {
    if (report.type === "inbound-rtp" && report.kind === "audio") inbound = report;
    if (report.type === "candidate-pair" && report.state === "succeeded" && report.nominated) pair = report;
  }
  const received = Number(inbound?.packetsReceived ?? 0);
  const lost = Number(inbound?.packetsLost ?? 0);
  const total = received + Math.max(0, lost);
  let bitrateKbps = null;
  if (inbound && audioCallState.lastStats) {
    const elapsed = (inbound.timestamp - audioCallState.lastStats.timestamp) / 1000;
    if (elapsed > 0) bitrateKbps = Math.max(0, ((inbound.bytesReceived - audioCallState.lastStats.bytesReceived) * 8) / elapsed / 1000);
  }
  if (inbound) audioCallState.lastStats = { timestamp: inbound.timestamp, bytesReceived: inbound.bytesReceived };
  audioCallState.metrics = {
    rttMs: pair?.currentRoundTripTime != null ? pair.currentRoundTripTime * 1000 : null,
    jitterMs: inbound?.jitter != null ? inbound.jitter * 1000 : null,
    packetLossPercent: total > 0 ? Math.max(0, lost) * 100 / total : 0,
    bitrateKbps,
    audioLevel: inbound?.audioLevel ?? null
  };
  await reportAudioCallState("ACTIVE");
  renderAudioCallStatus();
}

async function endAudioCall(reason = "operator_hangup", { signal = true, failed = false } = {}) {
  if (!audioCallState.call) return cleanupAudioCallMedia({ preserveCall: false });
  if (signal) await postAudioSignal("HANGUP", null);
  await reportAudioCallState(failed ? "FAILED" : "ENDED", { reason });
  audioCallState.detail = failed ? `Llamada fallida: ${reason}` : "Llamada finalizada y micrófono liberado.";
  cleanupAudioCallMedia({ preserveCall: true });
  renderAudioCallStatus();
  setTimeout(() => {
    if (["ENDED", "FAILED"].includes(audioCallState.call?.state)) {
      audioCallState.call = null;
      renderAudioCallStatus();
    }
  }, 1500);
}

function cleanupAudioCallMedia({ preserveCall = false } = {}) {
  audioCallState.mediaOperationId += 1;
  audioCallState.mediaRequestPending = false;
  clearInterval(audioCallState.pollTimer);
  clearTimeout(audioCallState.reconnectTimer);
  stopAudioStats();
  audioCallState.pollTimer = null;
  audioCallState.reconnectTimer = null;
  audioCallState.peer?.close();
  audioCallState.localStream?.getTracks().forEach((track) => track.stop());
  audioCallState.remoteStream?.getTracks().forEach((track) => track.stop());
  audioCallState.peer = null;
  audioCallState.localStream = null;
  audioCallState.remoteStream = null;
  audioCallState.pendingIce = [];
  audioCallState.pendingOffer = null;
  audioCallState.signalCursor = 0;
  audioCallState.metrics = null;
  audioCallState.reconnectAttempts = 0;
  const remote = document.getElementById("audio-call-remote");
  if (remote) remote.srcObject = null;
  if (!preserveCall) audioCallState.call = null;
}

function renderAudioCallStatus() {
  const call = audioCallState.call;
  const secureAudio = window.isSecureContext && Boolean(navigator.mediaDevices?.getUserMedia);
  const status = call?.state ?? "SIN LLAMADA";
  setText("audio-call-state", status);
  setText("audio-call-peer", call?.peerId ?? "--");
  setText("audio-call-transport", call ? `${call.transportType} · ${call.direction}` : "RUTA --");
  setText("audio-call-encryption", call?.encryption?.validated ? "DTLS-SRTP VALIDADO" : "DTLS-SRTP PENDIENTE");
  setText("audio-call-detail", secureAudio
    ? audioCallState.detail
    : "MICROFONO BLOQUEADO: requiere HTTPS y permiso del navegador. Mensajes de texto siguen operativos por HTTP local.");
  setText("audio-call-rtt", formatAudioMetric(audioCallState.metrics?.rttMs, "ms"));
  setText("audio-call-jitter", formatAudioMetric(audioCallState.metrics?.jitterMs, "ms"));
  setText("audio-call-loss", formatAudioMetric(audioCallState.metrics?.packetLossPercent, "%"));
  setText("audio-call-bitrate", formatAudioMetric(audioCallState.metrics?.bitrateKbps, "kb/s"));
  const panel = document.querySelector(".audio-call-panel");
  panel?.classList.toggle("is-active", status === "ACTIVE");
  panel?.classList.toggle("is-degraded", ["CONNECTING", "RECONNECTING", "RINGING"].includes(status));
  panel?.classList.toggle("is-failed", status === "FAILED");
  const terminal = !call || ["ENDED", "FAILED"].includes(status);
  document.getElementById("audio-call-start").disabled = !secureAudio || !terminal || audioCallState.mediaRequestPending;
  document.getElementById("audio-call-answer").disabled = !(call?.direction === "INCOMING" && status === "RINGING");
  document.getElementById("audio-call-end").disabled = terminal;
}

function formatAudioMetric(value, suffix) {
  return Number.isFinite(Number(value)) ? `${Number(value).toFixed(value >= 10 ? 0 : 1)} ${suffix}` : "--";
}

function uniqueClientId(prefix) {
  return `${prefix}-${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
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
    text: "Solicitud PTT señalizada por IP · turno sin transporte de audio",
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
  toast(state.media?.operationalSource?.mapEligible
    ? "Camara operativa abierta en mapa"
    : "No hay camara operativa con posicion verificable");
}

async function verifyVideoLink() {
  await runUiActionOnce("video-health", ["video-reconnect"], async () => {
    const response = await postJson(endpoints.mediaHealth, {});
    if (response?.sources) {
      state.media = { ...state.media, ...response };
      renderVideoStatus();
    }
    toast(response?.operationalSource
      ? "Fuente de video operativa verificada"
      : "Sin fuente real: demo aislado y media bloqueada");
  });
}

function focusChat() {
  const creator = document.getElementById("conversation-create");
  creator.open = !creator.open;
  (creator.open ? creator.querySelector("input[name='label']") : document.getElementById("message-input"))?.focus();
  toast(creator.open ? "Editor de conversacion abierto" : "Chat listo para escribir");
}

function selectConversation(event) {
  const button = event.target.closest("[data-conversation-id]");
  if (!button) return;
  saveCurrentMessageDraft();
  selectedConversationId = button.dataset.conversationId;
  renderConversations();
  renderChat();
  setMessagePane("timeline");
}

function setMessagePane(pane) {
  const normalized = ["conversations", "timeline", "comms"].includes(pane) ? pane : "timeline";
  const view = document.getElementById("view-operations");
  if (view) view.dataset.messagePane = normalized;
  document.querySelectorAll("[data-message-pane-target]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.messagePaneTarget === normalized);
  });
}

function toggleComposerTool(id) {
  const tool = document.getElementById(id);
  if (!tool) return;
  const nextOpen = !tool.open;
  document.querySelectorAll(".composer-dock details[open]").forEach((candidate) => {
    if (candidate !== tool) {
      if (candidate.id === "voice-note-recorder" && voiceNoteState.state !== "IDLE") discardVoiceNote();
      if (candidate.id === "video-message-recorder" && videoMessageState.state !== "IDLE") discardVideoMessage();
      candidate.removeAttribute("open");
    }
  });
  if (!nextOpen && id === "voice-note-recorder" && voiceNoteState.state !== "IDLE") discardVoiceNote();
  if (!nextOpen && id === "video-message-recorder" && videoMessageState.state !== "IDLE") discardVideoMessage();
  tool.open = nextOpen;
  if (id === "touch-keyboard" && nextOpen) document.getElementById("message-input")?.focus();
}

function messageDraftKey() {
  return `trilynk.message-draft.${selectedConversationId}`;
}

function saveCurrentMessageDraft() {
  const input = document.getElementById("message-input");
  if (!input) return;
  try {
    if (input.value) sessionStorage.setItem(messageDraftKey(), input.value);
    else sessionStorage.removeItem(messageDraftKey());
  } catch {
    // Session storage can be unavailable in hardened browser modes.
  }
}

function restoreCurrentMessageDraft() {
  const input = document.getElementById("message-input");
  if (!input || input === document.activeElement || input.value) return;
  try {
    input.value = sessionStorage.getItem(messageDraftKey()) ?? "";
  } catch {
    input.value = "";
  }
}

function clearCurrentMessageDraft() {
  try {
    sessionStorage.removeItem(messageDraftKey());
  } catch {
    // The sent message is already persisted by the backend.
  }
}

async function createConversation(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const type = String(form.get("type") ?? "ROOM");
  const members = String(form.get("members") ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  const response = await postJson(endpoints.chatConversations, { type, label: form.get("label"), members });
  if (!response.ok || !response.conversation) {
    toast(`Conversacion rechazada: ${response.error ?? "error local"}`);
    return;
  }
  selectedConversationId = response.conversation.id;
  event.currentTarget.reset();
  document.getElementById("conversation-create").open = false;
  toast(`${type} creado y persistido`);
  await refresh();
}

async function recordMessageReceipt(event) {
  const button = event.target.closest("[data-message-receipt]");
  if (!button) return;
  const response = await postJson(`/v1/chat/messages/${encodeURIComponent(button.dataset.messageId)}/receipts`, { state: button.dataset.messageReceipt });
  toast(response.ok ? `Estado ${button.dataset.messageReceipt.toLowerCase()} registrado` : `No se pudo registrar: ${response.error}`);
  if (response.ok) await refresh();
}

async function uploadSecureAttachment(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type='submit']");
  const file = form.elements.file.files?.[0];
  if (!file) return toast("Seleccione un archivo");
  button.disabled = true;
  try {
    const completed = await uploadAttachmentFile(file, { caption: new FormData(form).get("caption") });
    form.reset();
    toast(completed.duplicate ? "Adjunto ya verificado; duplicado suprimido" : "Adjunto verificado y guardado en cola IP");
  } catch (error) {
    setAttachmentProgress(`TRANSFERENCIA DETENIDA · ${humanizeAttachmentError(error.message)}`, null, true);
    toast(`Adjunto no completado: ${humanizeAttachmentError(error.message)}`);
  } finally {
    button.disabled = false;
  }
}

async function uploadAttachmentFile(file, { caption = "", messageKind = "FILE", durationMs = null } = {}) {
  if (!file || file.size < 1 || file.size > ATTACHMENT_MAX_BYTES) throw new Error("attachment_size_out_of_range");
  setAttachmentProgress(`Calculando SHA-256 de ${file.name}...`, 0);
  const wholeBuffer = await file.arrayBuffer();
  const fileSha256 = await sha256Hex(wholeBuffer);
  const mimeType = inferAttachmentMime(file);
  const conversationKey = selectedConversationId.replace(/[^a-zA-Z0-9._:@-]/g, "-").slice(0, 24);
  const prefix = messageKind === "VOICE_NOTE" ? "voice" : messageKind === "VIDEO_MESSAGE" ? "video" : "file";
  const init = await postJson(endpoints.chatAttachments, {
    conversationId: selectedConversationId,
    fileName: file.name,
    mimeType,
    sizeBytes: file.size,
    sha256: fileSha256,
    chunkSize: ATTACHMENT_CHUNK_BYTES,
    caption,
    messageKind,
    durationMs,
    requestedTransport: "AUTO",
    idempotencyKey: `${prefix}-${fileSha256.slice(0, 32)}-${conversationKey}`
  });
  if (!init.ok || !init.attachment) throw new Error(init.error ?? "attachment_initialization_failed");
  const attachment = init.attachment;
  const received = new Set(attachment.receivedChunks ?? []);
  for (let index = 0; index < attachment.chunkCount; index += 1) {
    if (received.has(index)) continue;
    const start = index * attachment.chunkSize;
    const chunkBuffer = await file.slice(start, Math.min(start + attachment.chunkSize, file.size)).arrayBuffer();
    const chunkSha256 = await sha256Hex(chunkBuffer);
    const uploaded = await postJson(`${endpoints.chatAttachments}/${encodeURIComponent(attachment.id)}/chunks/${index}`, {
      dataBase64: bytesToBase64(new Uint8Array(chunkBuffer)),
      sha256: chunkSha256
    });
    if (!uploaded.ok) throw new Error(uploaded.error ?? `chunk_${index}_failed`);
    const fragmentLabel = messageKind === "VOICE_NOTE" ? "Audio" : messageKind === "VIDEO_MESSAGE" ? "Video" : "Fragmento";
    setAttachmentProgress(`${fragmentLabel} ${index + 1}/${attachment.chunkCount} verificado`, (index + 1) / attachment.chunkCount);
  }
  const completed = await postJson(`${endpoints.chatAttachments}/${encodeURIComponent(attachment.id)}/complete`, {});
  if (!completed.ok) throw new Error(completed.error ?? "attachment_completion_failed");
  setAttachmentProgress(`INTEGRIDAD OK · SHA-256 ${fileSha256.slice(0, 16)}...`, 1);
  toast(messageKind === "VOICE_NOTE"
    ? "Nota de voz verificada y guardada en cola IP"
    : messageKind === "VIDEO_MESSAGE"
      ? "Mensaje de video verificado y guardado en cola IP"
      : "Adjunto verificado y guardado en cola IP");
  await refresh();
  return completed;
}

async function handleAttachmentAction(event) {
  const button = event.target.closest("[data-attachment-cancel]");
  if (!button) return;
  const result = await postJson(`${endpoints.chatAttachments}/${encodeURIComponent(button.dataset.attachmentCancel)}/cancel`, {});
  toast(result.ok ? "Transferencia incompleta cancelada" : `No se pudo cancelar: ${result.error}`);
  if (result.ok) await refresh();
}

function setAttachmentProgress(label, fraction = null, failed = false) {
  const target = document.getElementById("attachment-progress");
  target.classList.toggle("is-failed", failed);
  target.innerHTML = `<span>${escapeHtml(label)}</span>${fraction === null ? "" : `<progress max="1" value="${fraction}"></progress>`}`;
}

async function sha256Hex(buffer) {
  if (!globalThis.crypto?.subtle) throw new Error("sha256_not_supported");
  const digest = await globalThis.crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

function bytesToBase64(bytes) {
  let binary = "";
  const block = 8192;
  for (let offset = 0; offset < bytes.length; offset += block) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + block));
  }
  return btoa(binary);
}

function inferAttachmentMime(file) {
  if (file.type) return baseMimeType(file.type);
  const extension = file.name.split(".").pop()?.toLowerCase();
  return ({ csv: "text/plain", log: "text/plain", txt: "text/plain", geojson: "application/geo+json", json: "application/geo+json", gpx: "application/gpx+xml", zip: "application/zip", webm: "video/webm", ogg: "audio/ogg", m4a: "audio/mp4", mp4: "video/mp4" })[extension] ?? "application/octet-stream";
}

function humanizeAttachmentError(error) {
  return ({
    files_forbidden_over_lora: "LoRa no admite archivos",
    attachment_type_not_allowed: "tipo de archivo no permitido",
    attachment_extension_mismatch: "extension y tipo no coinciden",
    attachment_size_out_of_range: "tamano fuera del limite",
    chunk_sha256_mismatch: "fallo SHA-256 de fragmento",
    assembled_sha256_mismatch: "fallo SHA-256 final",
    attachment_chunks_missing: "faltan fragmentos",
    insufficient_attachment_storage: "almacenamiento local insuficiente",
    sha256_not_supported: "SHA-256 no disponible en este contexto"
  })[error] ?? error;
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
  saveCurrentMessageDraft();
  input.focus();
}

async function sendQuickText() {
  await postJson("/v1/chat/messages", {
    sender: operatorId(),
    text: "Mensaje rapido: estado operativo confirmado",
    conversationId: selectedConversationId,
    idempotencyKey: createClientMessageKey(),
    kind: "TEXT",
    priority: "P2_OPERATIONAL",
    transport: "HALOW_IP"
  });
  toast("Mensaje rapido enviado");
  await refresh();
}

async function sendChatMessage(event) {
  event.preventDefault();
  const formElement = event.currentTarget;
  const submitButton = formElement.querySelector('button[type="submit"]');
  const form = new FormData(event.currentTarget);
  const text = String(form.get("text") ?? "").trim();
  if (!text) {
    toast("Escribi un mensaje antes de enviar");
    return;
  }
  submitButton.disabled = true;
  submitButton.textContent = "ENVIANDO";
  setText("chat-operation-status", "PERSISTIENDO MENSAJE LOCALMENTE");
  try {
    const response = await postJson("/v1/chat/messages", {
      sender: operatorId(),
      text,
      conversationId: selectedConversationId,
      idempotencyKey: createClientMessageKey(),
      kind: "TEXT",
      priority: form.get("priority"),
      allowBriefFallback: form.get("allowBriefFallback") === "on"
    });
    if (!response.accepted) {
      const detail = response.error === "lora_brief_fallback_confirmation_required"
        ? "LoRa requiere confirmar mensaje breve"
        : `Mensaje rechazado: ${response.error ?? "ruta no disponible"}`;
      setText("chat-operation-status", detail.toUpperCase());
      toast(detail);
      return;
    }
    formElement.reset();
    clearCurrentMessageDraft();
    setText("chat-operation-status", response.duplicate ? "DUPLICADO SUPRIMIDO" : "MENSAJE GUARDADO EN COLA LOCAL");
    toast(response.duplicate ? "Duplicado suprimido" : "Mensaje guardado y encolado");
    await refresh();
  } catch (error) {
    setText("chat-operation-status", `ERROR LOCAL: ${error.message ?? "SIN RESPUESTA"}`);
    toast("No se pudo persistir el mensaje. El borrador se conserva.");
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Enviar";
  }
}

function createClientMessageKey() {
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `msg-${random}`;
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
    queueLocationAudit("gps_not_supported", { reason: "navigator.geolocation ausente" });
    renderLocationStatus();
    toast("GPS del navegador no disponible en este equipo");
    return;
  }
  if (!window.isSecureContext) {
    locationState.mode = gpsStatusAfterEvent(locationState.mode, "INSECURE");
    locationState.permission = "BLOQUEADO";
    locationState.lastError = "contexto no seguro";
    queueLocationAudit("gps_insecure_context", { reason: "window.isSecureContext=false" });
    renderLocationStatus();
    toast("GPS bloqueado: el navegador exige contexto seguro. Usa http://<REDACTED_PRIVATE_IP>.1 o HTTPS.");
    return;
  }
  if (locationState.watchId != null && isFreshGpsSample(locationState.current)) {
    toast("GPS real ya esta activo");
    return;
  }
  locationState.activationId += 1;
  const activationId = locationState.activationId;
  clearGpsAcquisitionTimers();
  if (locationState.watchId != null) {
    navigator.geolocation.clearWatch(locationState.watchId);
    locationState.watchId = null;
  }
  locationState.mode = gpsStatusAfterEvent(locationState.mode, "ACTIVATE");
  locationState.source = "browser-gps";
  locationState.lastError = "esperando lectura del navegador";
  locationState.consecutiveErrors = 0;
  locationState.quality = "ADQUIRIENDO";
  locationState.confidence = "NINGUNA";
  renderLocationStatus();
  await updateGeoPermission();
  if (locationState.permission === "DENIED") {
    locationState.mode = gpsStatusAfterEvent(locationState.mode, "PERMISSION_DENIED");
    renderLocationStatus();
    toast("Permiso GPS denegado. Habilitalo en la configuracion del navegador.");
    return;
  }
  locationState.mode = gpsStatusAfterEvent(locationState.mode, "PERMISSION_GRANTED");
  const acceptPosition = (position) => {
    if (activationId !== locationState.activationId) return;
    handleGpsPosition(position);
  };
  const acceptError = (channel) => (error) => {
    if (activationId !== locationState.activationId) return;
    handleGpsError(error, { channel });
  };
  locationState.watchId = navigator.geolocation.watchPosition(acceptPosition, acceptError("seguimiento"), {
    enableHighAccuracy: true,
    maximumAge: 5000,
    timeout: 20000
  });
  navigator.geolocation.getCurrentPosition(acceptPosition, acceptError("lectura precisa"), {
    enableHighAccuracy: true,
    maximumAge: 5000,
    timeout: 15000
  });
  locationState.fallbackTimer = window.setTimeout(() => {
    if (activationId !== locationState.activationId || isFreshGpsSample(locationState.current)) return;
    locationState.lastError = "reintentando con precision equilibrada";
    renderLocationStatus();
    navigator.geolocation.getCurrentPosition(acceptPosition, acceptError("lectura equilibrada"), {
      enableHighAccuracy: false,
      maximumAge: 30000,
      timeout: 15000
    });
  }, 8000);
  locationState.acquisitionTimer = window.setTimeout(() => {
    if (activationId !== locationState.activationId || isFreshGpsSample(locationState.current)) return;
    locationState.mode = locationState.current ? evaluateGpsHealth(locationState.current).status : GPS_STATUS.ERROR;
    locationState.quality = locationState.current ? evaluateGpsHealth(locationState.current).quality : "SIN LECTURA";
    locationState.confidence = locationState.current ? evaluateGpsHealth(locationState.current).confidence : "NINGUNA";
    locationState.lastError = "sin lectura GPS nueva luego de 30 s; revise ubicacion del sistema";
    queueLocationAudit("gps_acquisition_timeout", { reason: locationState.lastError });
    renderLocationStatus();
    toast("GPS sin lectura nueva. Abra Diagnostico y revise el servicio de ubicacion.");
  }, 30000);
  queueLocationAudit("gps_activation_requested", { permission: locationState.permission });
  toast("GPS real solicitado. Autoriza ubicacion si el navegador lo pide.");
}

async function updateGeoPermission() {
  if (!navigator.permissions?.query) {
    locationState.permission = "CONSULTA NO DISPONIBLE";
    return;
  }
  try {
    const result = await Promise.race([
      navigator.permissions.query({ name: "geolocation" }),
      new Promise((resolve) => window.setTimeout(() => resolve(null), 1500))
    ]);
    locationState.permission = result?.state ? result.state.toUpperCase() : "CONSULTA LENTA";
  } catch {
    locationState.permission = "PENDIENTE";
  }
}

function handleGpsPosition(position) {
  clearGpsAcquisitionTimers();
  const previousMode = locationState.mode;
  const previousCoverage = locationState.coverage;
  let observation;
  try {
    observation = buildGpsObservation(position, locationState.current);
  } catch (error) {
    handleGpsError({ code: 2, POSITION_UNAVAILABLE: 2, PERMISSION_DENIED: 1, TIMEOUT: 3, message: error.message });
    return;
  }
  locationState.mode = observation.operationalStatus;
  locationState.permission = "GRANTED";
  locationState.source = "browser-gps";
  locationState.lastError = "--";
  locationState.current = observation;
  locationState.quality = observation.quality;
  locationState.confidence = observation.confidence;
  locationState.consecutiveErrors = 0;
  locationState.movement = {
    distanceMeters: observation.distanceMeters,
    totalDistanceMeters: locationState.movement.totalDistanceMeters + (observation.moved && !observation.suspect ? observation.distanceMeters : 0),
    speed: observation.speed,
    heading: observation.heading,
    moved: observation.moved
  };
  locationState.coverage = evaluateCoverage(observation, activeMapBounds());
  if ([GPS_STATUS.STALE, GPS_STATUS.LOST, GPS_STATUS.ERROR].includes(previousMode)) {
    queueLocationAudit("gps_signal_recovered", { previousMode, accuracy: observation.accuracy });
  } else if (previousMode !== locationState.mode) {
    queueLocationAudit("gps_quality_changed", { previousMode, quality: observation.quality, accuracy: observation.accuracy });
  }
  if (previousCoverage.inside !== locationState.coverage.inside && locationState.coverage.inside != null) {
    queueLocationAudit(locationState.coverage.inside ? "gps_coverage_entered" : "gps_coverage_exited", {
      distanceKm: locationState.coverage.distanceKm,
      map: state.maps?.activeMap?.name ?? "none"
    });
  }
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

function handleGpsError(error, { channel = "geolocalizacion" } = {}) {
  const denied = error.code === error.PERMISSION_DENIED;
  locationState.consecutiveErrors += 1;
  if (denied) {
    clearGpsAcquisitionTimers();
    locationState.mode = gpsStatusAfterEvent(locationState.mode, "PERMISSION_DENIED");
    locationState.source = "unavailable";
    if (locationState.watchId != null) navigator.geolocation.clearWatch(locationState.watchId);
    locationState.watchId = null;
  } else if (!locationState.current) {
    locationState.mode = locationState.acquisitionTimer == null
      ? gpsStatusAfterEvent(locationState.mode, "FAILURE")
      : GPS_STATUS.ACQUIRING;
  } else {
    const health = evaluateGpsHealth(locationState.current);
    locationState.mode = health.status;
    locationState.quality = health.quality;
    locationState.confidence = health.confidence;
  }
  locationState.permission = error.code === error.PERMISSION_DENIED ? "DENIED" : locationState.permission;
  locationState.lastError = `${channel}: ${gpsErrorLabel(error)}`;
  const event = denied ? "gps_permission_denied" : "gps_signal_error";
  queueLocationAudit(event, { reason: locationState.lastError, permission: locationState.permission });
  renderLocationStatus();
  if (denied) toast("Permiso GPS denegado");
}

function clearGpsAcquisitionTimers() {
  if (locationState.acquisitionTimer != null) window.clearTimeout(locationState.acquisitionTimer);
  if (locationState.fallbackTimer != null) window.clearTimeout(locationState.fallbackTimer);
  locationState.acquisitionTimer = null;
  locationState.fallbackTimer = null;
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
  queueLocationAudit("gps_diagnostic_requested", { reason: details });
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
  if (!locationState.current || ![GPS_STATUS.TRACKING, GPS_STATUS.DEGRADED, GPS_STATUS.STALE, GPS_STATUS.LOST].includes(locationState.mode)) return;
  const health = evaluateGpsHealth(locationState.current);
  const previousMode = locationState.mode;
  locationState.mode = health.status;
  locationState.quality = health.quality;
  locationState.confidence = health.confidence;
  if ([GPS_STATUS.STALE, GPS_STATUS.LOST].includes(locationState.mode)) {
    locationState.follow = false;
    locationState.cameraMode = CAMERA_MODE.LIBRE;
    locationState.lastError = locationState.mode === GPS_STATUS.LOST
      ? `sin lectura GPS por ${GPS_THRESHOLDS.lostAfterMs / 1000} s o mas`
      : "muestra GPS obsoleta";
  }
  if (previousMode !== locationState.mode) {
    const event = locationState.mode === GPS_STATUS.LOST ? "gps_signal_lost" : locationState.mode === GPS_STATUS.STALE ? "gps_sample_stale" : "gps_quality_changed";
    queueLocationAudit(event, { previousMode, ageMs: health.ageMs });
  }
  locationState.current.operationalStatus = locationState.mode;
  offlineMap.updateOperator(locationState.current);
  planOfflineMap.updateOperator(locationState.current);
  renderLocationStatus();
}

async function registerCurrentGps() {
  if (!locationState.current) {
    toast("Activa GPS real antes de registrar punto");
    return;
  }
  if ([GPS_STATUS.STALE, GPS_STATUS.LOST].includes(locationState.mode)) {
    toast("Registro bloqueado: la ultima ubicacion GPS esta obsoleta o perdida");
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
    observedAt: locationState.current?.timestamp ?? null,
    ageMs: locationState.current ? sampleAgeMs(locationState.current) : null,
    lat: locationState.current?.lat ?? null,
    lon: locationState.current?.lon ?? null,
    accuracy: locationState.current?.accuracy ?? null,
    quality: locationState.quality,
    confidence: locationState.confidence,
    coverage: locationState.coverage.status,
    ...extra
  });
}

function queueLocationAudit(event, extra = {}) {
  if (locationState.lastTransition === `${event}:${locationState.mode}:${locationState.coverage.status}`) return;
  locationState.lastTransition = `${event}:${locationState.mode}:${locationState.coverage.status}`;
  void auditLocation(event, extra).catch((error) => console.warn("TRILYNK GPS audit deferred", error));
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
  if (!currentSession?.permissions?.includes("mission:configure")) {
    toast("Preparar mapas requiere supervisor/admin");
    return;
  }
  mapPreparationCancelled = false;
  try {
    updateMapWorkspaceFromForm();
    mapWorkspace = transitionMapPreparation(mapWorkspace, MAP_PREPARATION_STATES.CALCULANDO, { startedAt: new Date().toISOString() });
    renderMapPreparationState();
    const viewport = offlineMap.getViewport();
    const request = workspacePreparationRequest(mapWorkspace, viewport?.bbox ?? null);
    request.name = document.getElementById("map-zone-name")?.value?.trim() || request.name;
    request.minZoom = 6;
    request.maxZoom = 14;
    request.layers = Array.from(new Set([
      ...request.layers,
      "base", "mission_boundaries", "waypoints", "coverage_zones", "hazards",
      "sos", "gps_records", "mission_route", "operator_position"
    ]));
    if (mapPreparationCancelled) return;
    mapWorkspace = transitionMapPreparation(mapWorkspace, MAP_PREPARATION_STATES.PREPARANDO);
    renderMapPreparationState();
    const response = await postJson(endpoints.mapsPrepare, request);
    if (mapPreparationCancelled) return;
    if (!response.ok) throw new Error(response.error ?? "map_prepare_failed");
    mapWorkspace = transitionMapPreparation(mapWorkspace, MAP_PREPARATION_STATES.VERIFICANDO);
    renderMapPreparationState();
    const estimate = response.plan?.estimated;
    const totalBytes = estimateWeightUpperBytes(estimate?.weightRangeMb);
    const totalTiles = Number(estimate?.approximateTileCount ?? 0);
    const isReady = response.files?.pmtilesExists === true;
    mapWorkspace = transitionMapPreparation(
      mapWorkspace,
      isReady ? MAP_PREPARATION_STATES.LISTO : MAP_PREPARATION_STATES.PREPARANDO,
      {
        progress: isReady ? 100 : 45,
        bytesProcessed: isReady ? totalBytes : 0,
        totalBytes,
        tilesProcessed: isReady ? totalTiles : 0,
        totalTiles,
        availableBytes: response.storage?.availableBytes ?? null,
        error: isReady ? null : "Plan preparado. Falta importar o generar el PMTiles autorizado; el mapa activo no cambio."
      }
    );
    renderMapPreparationState(estimate);
    toast(isReady
      ? `PMTiles detectado: ${response.plan.fileName}. Verifique el paquete antes de activarlo.`
      : `Plan creado para ${response.plan.fileName}; falta el archivo PMTiles y no se modifico el mapa activo.`);
    await refresh();
  } catch (error) {
    mapWorkspace = transitionMapPreparation(mapWorkspace, MAP_PREPARATION_STATES.ERROR, { error: error.message });
    renderMapPreparationState();
    toast(`Mapa offline rechazado: ${error.message}`);
  }
}

function cancelMapPreparation() {
  mapPreparationCancelled = true;
  mapWorkspace = transitionMapPreparation(mapWorkspace, MAP_PREPARATION_STATES.CANCELADO);
  renderMapPreparationState();
  toast("Preparacion cancelada; el mapa activo no fue modificado");
}

function updateMapZoneForm() {
  const mode = document.getElementById("map-zone-mode")?.value ?? "VIEW";
  document.getElementById("map-zone-radius")?.closest("label")?.classList.toggle("is-hidden", mode !== "RADIUS");
  document.getElementById("map-zone-bbox")?.closest("label")?.classList.toggle("is-hidden", !["BBOX", "RECTANGLE"].includes(mode));
  document.getElementById("map-zone-polygon")?.closest("label")?.classList.toggle("is-hidden", mode !== "POLYGON");
}

function updateMapWorkspaceFromForm() {
  const mode = document.getElementById("map-zone-mode")?.value ?? "VIEW";
  const radiusKm = Number(document.getElementById("map-zone-radius")?.value ?? 10);
  const bbox = parseCoordinateSeries(document.getElementById("map-zone-bbox")?.value, 4);
  const polygon = parsePolygon(document.getElementById("map-zone-polygon")?.value);
  mapWorkspace = createMapWorkspace({
    ...mapWorkspace,
    zone: { ...mapWorkspace.zone, mode, radiusKm, bbox, polygon }
  });
  persistMapWorkspace();
}

function useCurrentMapViewForZone() {
  const viewport = offlineMap.getViewport();
  if (!viewport?.bbox) return toast("Abra el mapa real antes de capturar la vista");
  document.getElementById("map-zone-mode").value = "VIEW";
  document.getElementById("map-zone-bbox").value = viewport.bbox.map((value) => Number(value).toFixed(6)).join(",");
  mapWorkspace = createMapWorkspace({ ...mapWorkspace, camera: viewport, zone: { ...mapWorkspace.zone, mode: "VIEW", bbox: viewport.bbox } });
  persistMapWorkspace();
  updateMapZoneForm();
  toast("Vista cartografica capturada");
}

function useCurrentGpsForZone() {
  const location = locationState.current ?? state.location?.latest;
  if (!location || !Number.isFinite(Number(location.lat)) || !Number.isFinite(Number(location.lon))) return toast("GPS sin posicion valida");
  document.getElementById("map-zone-mode").value = "RADIUS";
  mapWorkspace = createMapWorkspace({ ...mapWorkspace, zone: { ...mapWorkspace.zone, mode: "RADIUS", center: { lat: Number(location.lat), lon: Number(location.lon) } } });
  persistMapWorkspace();
  updateMapZoneForm();
  toast("Centro GPS aplicado a la zona");
}

function renderMapPreparationState(estimate = null) {
  persistMapWorkspace();
  const preparation = mapWorkspace.preparation;
  const activeOfflineMap = Boolean(state.maps?.offlineReady && state.maps?.activeMap?.type === "PMTILES");
  const managerState = preparation.state === "PENDIENTE" && activeOfflineMap ? "MAPA ACTIVO" : preparation.state;
  setText("map-manager-state", managerState);
  const badge = document.getElementById("map-manager-state");
  if (badge) badge.className = `badge ${activeOfflineMap || preparation.state === "LISTO" ? "ok" : preparation.state === "ERROR" ? "danger" : "warn"}`;
  const progress = document.getElementById("map-preparation-progress");
  if (progress) progress.value = preparation.progress;
  setText("map-preparation-bytes", `${formatBytes(preparation.bytesProcessed)} / ${preparation.totalBytes ? formatBytes(preparation.totalBytes) : "--"}`);
  setText("map-preparation-tiles", `${preparation.tilesProcessed} / ${preparation.totalTiles || "--"}`);
  const elapsedMs = preparation.startedAt ? Math.max(0, Date.now() - Date.parse(preparation.startedAt)) : 0;
  setText("map-preparation-elapsed", formatDurationShort(elapsedMs));
  setText("map-preparation-space", preparation.availableBytes == null ? "--" : formatBytes(preparation.availableBytes));
  setText("map-preparation-error", preparation.error ?? "");
  if (estimate) setText("map-prepared-estimate", `${estimate.areaKm2} km2 / ${estimate.weightRangeMb} / riesgo ${estimate.riskLevel}`);
}

function initializeMapWorkspaceControls() {
  document.getElementById("map-zone-mode").value = mapWorkspace.zone.mode;
  document.getElementById("map-zone-radius").value = String(mapWorkspace.zone.radiusKm);
  document.getElementById("map-zone-bbox").value = mapWorkspace.zone.bbox?.join(",") ?? "";
  document.getElementById("map-zone-polygon").value = mapWorkspace.zone.polygon.map((point) => point.join(",")).join("; ");
  document.getElementById("cartography-density").value = mapWorkspace.labelDensity;
  document.querySelectorAll("[data-cartography-layer]").forEach((input) => {
    const persisted = mapWorkspace.layers[input.dataset.cartographyLayer];
    if (typeof persisted === "boolean") input.checked = persisted;
  });
  updateMapZoneForm();
  renderMapPreparationState();
}

function persistMapWorkspace() {
  saveMapWorkspace(localStorage, MAP_WORKSPACE_KEY, mapWorkspace);
}

function persistSharedMapViewport(viewport) {
  if (!viewport?.center) return;
  mapWorkspace = createMapWorkspace({ ...mapWorkspace, camera: viewport });
  persistMapWorkspace();
}

function parseCoordinateSeries(value, count) {
  const values = String(value ?? "").split(",").map((item) => Number(item.trim()));
  return values.length === count && values.every(Number.isFinite) ? values : null;
}

function parsePolygon(value) {
  const points = String(value ?? "").split(";").map((pair) => parseCoordinateSeries(pair, 2)).filter(Boolean);
  return points.length >= 3 ? points : [];
}

function estimateWeightUpperBytes(weightRange) {
  const values = String(weightRange ?? "").match(/[\d.]+/g)?.map(Number).filter(Number.isFinite) ?? [];
  return values.length ? Math.round(Math.max(...values) * 1024 * 1024) : 0;
}

function formatDurationShort(milliseconds) {
  const seconds = Math.floor(Math.max(0, Number(milliseconds) || 0) / 1000);
  if (seconds < 60) return `${seconds} s`;
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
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

async function setSimulatedAirLink(connected) {
  await runUiActionOnce("air-link-transition", ["air-link-loss", "air-link-reconnect"], async () => {
    const response = await postJson("/v1/air/commands", {
      type: "SET_SIMULATED_LINK",
      mode: "SIMULATED",
      confirmation: true,
      connected,
      reason: connected ? "Reconexión controlada de banco demo" : "Perdida controlada de enlace demo"
    });
    toast(response.accepted
      ? connected ? "Enlace demo reconectado" : "Enlace demo perdido y auditado"
      : `Cambio de enlace rechazado: ${response.auditEntry?.reason ?? response.error}`);
    await refresh();
  });
}

async function postJson(url, body, { method = "POST", keepalive = false } = {}) {
  try {
    const response = await fetch(url, {
      method,
      headers: {
        "content-type": "application/json",
        ...(csrfToken ? { "x-csrf-token": csrfToken } : {})
      },
      body: JSON.stringify(body),
      keepalive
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
  const formElement = event.currentTarget;
  const form = new FormData(formElement);
  const button = formElement.querySelector("button[type='submit']");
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
    formElement.reset();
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

function createOfflineMapGuard({ containerId = "offline-map-layer", onMapClick = null, onUserPan = null, onEntitySelect = null, onFeatureInspect = null, onViewportChange = null } = {}) {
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
          onUserPan,
          onEntitySelect,
          onFeatureInspect,
          onViewportChange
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
    renderEntities(entities, options) {
      runtime?.renderEntities(entities, options);
    },
    fitPlan(plan) {
      return runtime?.fitPlan(plan) ?? false;
    },
    setPlanLayerVisibility(layer, visible) {
      return runtime?.setPlanLayerVisibility(layer, visible) ?? false;
    },
    setCartographyLayerVisibility(group, visible) {
      return runtime?.setCartographyLayerVisibility(group, visible) ?? false;
    },
    setLabelDensity(value) {
      return runtime?.setLabelDensity(value) ?? "MEDIA";
    },
    searchLocal(query, limit) {
      return runtime?.searchLocal(query, limit) ?? [];
    },
    focusSearchResult(result) {
      return runtime?.focusSearchResult(result) ?? false;
    },
    getViewport() {
      return runtime?.getViewport() ?? null;
    },
    setViewport(viewport) {
      return runtime?.setViewport(viewport) ?? false;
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
  clearPttClientState("IDLE");
  cleanupAudioCallMedia();
  releaseVoiceNoteResources();
  voiceNoteState.operationId += 1;
  voiceNoteState.state = "IDLE";
  resetVideoMessageState();
  currentSession = null;
  csrfToken = "";
  state = {};
  selectedEntityId = null;
  serverMapDiagnostics = null;
  offlineMap.destroy();
  planOfflineMap.destroy();
  configOfflineMap.destroy();
  sosOfflineMap.destroy();
  if (locationState.watchId != null && navigator.geolocation) navigator.geolocation.clearWatch(locationState.watchId);
  clearGpsAcquisitionTimers();
  locationState.activationId += 1;
  locationState.watchId = null;
  locationState.mode = GPS_STATUS.OFF;
  locationState.current = null;
  locationState.quality = "SIN MUESTRA";
  locationState.confidence = "NINGUNA";
  locationState.coverage = { status: "SIN COBERTURA CONFIGURADA", inside: null, distanceKm: null };
  locationState.movement = { distanceMeters: 0, totalDistanceMeters: 0, speed: null, heading: null, moved: false };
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
  if (contextActionPanelOpen) closeContextActionPanel();
  if (pwaStatusPanelOpen) closePwaStatusPanel();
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
    saveCurrentMessageDraft();
    releasePttFloor({ reason: "view_changed", silent: true });
    if (voiceNoteState.state !== "IDLE") discardVoiceNote();
    if (videoMessageState.state !== "IDLE") discardVideoMessage();
    document.querySelectorAll(".touch-keyboard[open]").forEach((keyboard) => {
      keyboard.removeAttribute("open");
    });
  }
  if (name === "operations") setMessagePane("timeline");
  if (name === "overview" && currentSession) {
    requestAnimationFrame(() => renderMapStatus());
  }
  if (name === "settings" && currentSession) {
    requestAnimationFrame(() => syncConfigOfflineMap());
  }
  if (name === "plan" && currentSession) {
    requestAnimationFrame(() => syncPlanOfflineMap());
  }
  if (name === "sos" && currentSession) {
    requestAnimationFrame(() => syncSosOfflineMap());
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

function capturePwaRuntimeSnapshot() {
  return {
    view: currentView,
    conversationId: selectedConversationId,
    mapPackageId: sessionStorage.getItem("trilynk.map.package") ?? "",
    planDraftDirty
  };
}

function restorePwaRuntimeSnapshot(snapshot) {
  selectedConversationId = snapshot.conversationId || "mission";
  if (snapshot.mapPackageId) sessionStorage.setItem("trilynk.map.package", snapshot.mapPackageId);
  if (snapshot.planDraftDirty) {
    pwaRuntimeState.recoveryWarning = "El proceso anterior tenia un plan sin guardar. Verifique el backend antes de continuar.";
  }
}

function renderPwaRuntimeState(runtime = {}) {
  pwaRuntimeState = { ...pwaRuntimeState, ...runtime };
  setText("pwa-lifecycle-state", pwaRuntimeState.lifecycle ?? "INICIANDO");
  setText("pwa-network-state", pwaRuntimeState.online === false ? "OFFLINE" : "LOCAL / ONLINE");
  setText("pwa-secure-state", pwaRuntimeState.secureContext ? "SEGURO" : "NO SEGURO");
  setText("pwa-display-state", pwaRuntimeState.standalone ? "STANDALONE" : "NAVEGADOR");
  setText("pwa-worker-state", pwaRuntimeState.serviceWorker ?? (pwaRuntimeState.controlled ? "CONTROLADO" : "PENDIENTE"));
  setText("pwa-build-state", CLIENT_BUILD);
  const install = document.getElementById("pwa-install");
  const update = document.getElementById("pwa-apply-update");
  if (install) install.disabled = !pwaRuntimeState.installAvailable;
  if (update) update.disabled = !pwaRuntimeState.updateAvailable;
  const readiness = evaluateUpdateReadiness({
    planDraftDirty,
    voiceRecording: voiceNoteState.state === "RECORDING",
    pttHeld: !["IDLE", "RELEASED", "EXPIRED"].includes(pttClientState.state),
    callActive: Boolean(audioCallState.call && !["ENDED", "FAILED"].includes(audioCallState.call.state))
  });
  const notes = [
    pwaRuntimeState.recoveryWarning,
    pwaRuntimeState.updateAvailable ? "Actualizacion descargada y en espera de confirmacion." : null,
    readiness.ready ? null : `Actualizacion bloqueada: ${readiness.blockers.join(", ")}.`,
    !pwaRuntimeState.secureContext ? "Instalacion y sensores requieren HTTPS con certificado confiable o localhost." : null
  ].filter(Boolean);
  setText("pwa-runtime-note", notes.join(" ") || "Core/Edge conserva datos persistentes; la PWA guarda solo contexto visual no secreto.");
  document.getElementById("pwa-status-toggle")?.classList.toggle("has-update", Boolean(pwaRuntimeState.updateAvailable));
}

function togglePwaStatusPanel(event) {
  if (pwaStatusPanelOpen) return closePwaStatusPanel({ restoreFocus: true });
  pwaStatusReturnFocus = event?.currentTarget instanceof HTMLElement ? event.currentTarget : document.activeElement;
  pwaStatusPanelOpen = true;
  const panel = document.getElementById("pwa-status-panel");
  panel.hidden = false;
  document.getElementById("pwa-status-toggle")?.setAttribute("aria-expanded", "true");
  renderPwaRuntimeState(pwaRuntimeState);
  requestAnimationFrame(() => panel.querySelector("button:not(:disabled)")?.focus({ preventScroll: true }));
}

function closePwaStatusPanel({ restoreFocus = false } = {}) {
  pwaStatusPanelOpen = false;
  document.getElementById("pwa-status-panel").hidden = true;
  document.getElementById("pwa-status-toggle")?.setAttribute("aria-expanded", "false");
  if (restoreFocus && pwaStatusReturnFocus?.isConnected) pwaStatusReturnFocus.focus({ preventScroll: true });
}

async function installPrivatePwa() {
  const result = await pwaLifecycle.requestInstall();
  toast(result.accepted ? "Instalacion privada aceptada" : `Instalacion no iniciada: ${result.reason}`);
}

function applyPwaUpdate() {
  const result = pwaLifecycle.activateUpdate();
  if (!result.accepted) {
    toast(result.reason === "OPERATION_BUSY"
      ? `Actualizacion bloqueada: ${(result.blockers ?? []).join(", ")}`
      : "No hay una actualizacion lista para aplicar");
    renderPwaRuntimeState(pwaRuntimeState);
    return;
  }
  toast("Actualizacion verificada en activacion. La consola se recargara una sola vez.");
}

function persistCriticalStateForLifecycle(reason) {
  saveCurrentMessageDraft();
  pwaLifecycle.persist(reason);
  if (planDraftDirty && currentSession) void persistPlanDraftForLifecycle();
}

async function persistPlanDraftForLifecycle() {
  const plan = activePlan();
  const metrics = calculatePlanMetrics(plan.waypoints ?? [], plan.metrics ?? {});
  try {
    const response = await fetch(endpoints.missionPlan, {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        ...(csrfToken ? { "x-csrf-token": csrfToken } : {})
      },
      body: JSON.stringify({
        description: plan.description ?? "Ruta local de campo con cobertura tactica.",
        waypoints: plan.waypoints ?? [],
        coverageZones: plan.coverageZones ?? [],
        metrics
      }),
      keepalive: true
    });
    if (response.ok) planDraftDirty = false;
  } catch {
    pwaRuntimeState.recoveryWarning = "Plan pendiente: Core/Edge no confirmo la persistencia al suspender.";
  }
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

function formatTime(value) {
  return formatMissionTime(value);
}

function formatTimestamp(value) {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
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

