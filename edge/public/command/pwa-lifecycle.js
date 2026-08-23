export const PWA_SNAPSHOT_KEY = "trilynk.pwa.runtime.v1";
export const PWA_SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const ALLOWED_VIEWS = new Set([
  "overview", "operations", "air", "logs", "field", "drill", "release",
  "settings", "plan", "video", "links", "modules", "sos"
]);

export function sanitizeRuntimeSnapshot(input = {}, now = Date.now()) {
  const savedAt = Number(input.savedAt ?? now);
  return {
    schemaVersion: 1,
    build: boundedText(input.build, 80),
    savedAt: Number.isFinite(savedAt) ? savedAt : now,
    reason: boundedText(input.reason, 40),
    view: ALLOWED_VIEWS.has(input.view) ? input.view : "overview",
    conversationId: boundedText(input.conversationId, 96) || "mission",
    mapPackageId: boundedText(input.mapPackageId, 120),
    planDraftDirty: input.planDraftDirty === true
  };
}

export function restoreRuntimeSnapshot(raw, { now = Date.now(), maxAgeMs = PWA_SNAPSHOT_MAX_AGE_MS } = {}) {
  if (!raw) return null;
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (parsed?.schemaVersion !== 1) return null;
    const snapshot = sanitizeRuntimeSnapshot(parsed, now);
    if (snapshot.savedAt > now + 60_000) return null;
    if (now - snapshot.savedAt > maxAgeMs) return null;
    return snapshot;
  } catch {
    return null;
  }
}

export function evaluateUpdateReadiness({
  planDraftDirty = false,
  voiceRecording = false,
  pttHeld = false,
  callActive = false
} = {}) {
  const blockers = [];
  if (planDraftDirty) blockers.push("PLAN_SIN_GUARDAR");
  if (voiceRecording) blockers.push("NOTA_DE_VOZ_ACTIVA");
  if (pttHeld) blockers.push("PTT_ACTIVO");
  if (callActive) blockers.push("LLAMADA_ACTIVA");
  return { ready: blockers.length === 0, blockers };
}

export function lifecycleState({ visibility = "visible", online = true, frozen = false, restoring = false } = {}) {
  if (restoring) return "RESTORING";
  if (frozen) return "FROZEN";
  if (visibility !== "visible") return "BACKGROUND";
  return online ? "ACTIVE" : "OFFLINE_ACTIVE";
}

export function createPwaLifecycleController({
  build,
  storage,
  captureSnapshot = () => ({}),
  onRestore = () => {},
  onState = () => {},
  onUpdateReady = () => {},
  updateReadiness = () => ({ ready: true, blockers: [] })
} = {}) {
  let registration = null;
  let waitingWorker = null;
  let installPrompt = null;
  let frozen = false;
  let reloading = false;
  let started = false;

  if (storage === undefined) {
    try { storage = globalThis.localStorage; } catch { storage = null; }
  }

  function persist(reason) {
    const snapshot = sanitizeRuntimeSnapshot({ ...captureSnapshot(), build, reason, savedAt: Date.now() });
    try { storage?.setItem?.(PWA_SNAPSHOT_KEY, JSON.stringify(snapshot)); } catch { /* storage is best effort */ }
    return snapshot;
  }

  function emit(extra = {}) {
    onState({
      lifecycle: lifecycleState({ visibility: document.visibilityState, online: navigator.onLine, frozen }),
      online: navigator.onLine,
      secureContext: window.isSecureContext,
      standalone: window.matchMedia?.("(display-mode: standalone)")?.matches === true,
      installAvailable: Boolean(installPrompt),
      updateAvailable: Boolean(waitingWorker),
      controlled: Boolean(navigator.serviceWorker?.controller),
      ...extra
    });
  }

  function setWaiting(worker) {
    waitingWorker = worker ?? null;
    emit();
    if (waitingWorker) onUpdateReady({ build });
  }

  async function register() {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) {
      emit({ serviceWorker: "UNAVAILABLE" });
      return null;
    }
    registration = await navigator.serviceWorker.register("/command/service-worker.js", { scope: "/command/" });
    if (registration.waiting) setWaiting(registration.waiting);
    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) setWaiting(worker);
      });
    });
    navigator.serviceWorker.addEventListener("message", (event) => {
      if (event.data?.type === "TRILYNK_UPDATE_READY") setWaiting(registration?.waiting);
    });
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    });
    emit({ serviceWorker: "READY" });
    return registration;
  }

  function start() {
    if (started) return restoreRuntimeSnapshot(storage?.getItem?.(PWA_SNAPSHOT_KEY));
    started = true;
    const restored = restoreRuntimeSnapshot(storage?.getItem?.(PWA_SNAPSHOT_KEY));
    if (restored) onRestore(restored);

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      installPrompt = event;
      emit();
    });
    window.addEventListener("appinstalled", () => {
      installPrompt = null;
      emit({ installed: true });
    });
    window.addEventListener("online", () => emit());
    window.addEventListener("offline", () => emit());
    window.addEventListener("pageshow", (event) => {
      frozen = false;
      emit({ restoredFromPageCache: event.persisted === true });
    });
    window.addEventListener("pagehide", () => persist("pagehide"));
    document.addEventListener("freeze", () => { frozen = true; persist("freeze"); emit(); });
    document.addEventListener("resume", () => { frozen = false; emit(); });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") persist("background");
      emit();
    });
    register().catch((error) => emit({ serviceWorker: "ERROR", error: String(error?.message ?? error) }));
    emit({ restored: Boolean(restored) });
    return restored;
  }

  async function requestInstall() {
    if (!installPrompt) return { accepted: false, reason: "INSTALL_PROMPT_UNAVAILABLE" };
    const prompt = installPrompt;
    installPrompt = null;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    emit();
    return { accepted: choice?.outcome === "accepted", reason: choice?.outcome ?? "dismissed" };
  }

  function activateUpdate() {
    const readiness = updateReadiness();
    if (!waitingWorker) return { accepted: false, reason: "NO_UPDATE" };
    if (!readiness.ready) return { accepted: false, reason: "OPERATION_BUSY", blockers: readiness.blockers };
    persist("before_update");
    waitingWorker.postMessage({ type: "TRILYNK_ACTIVATE_UPDATE", build });
    return { accepted: true, reason: "ACTIVATING" };
  }

  return { start, persist, requestInstall, activateUpdate, state: () => ({ registration, waitingWorker, installPrompt }) };
}

function boundedText(value, maxLength) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, maxLength);
}
