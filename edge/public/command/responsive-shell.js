export const SHELL_PROFILES = Object.freeze({
  PHONE_LANDSCAPE: "phone-landscape",
  PHONE_PORTRAIT: "phone-portrait",
  TABLET: "tablet",
  COMMAND: "command"
});

export const SHELL_MODES = Object.freeze({
  FIELD: "CAMPO",
  COMMAND: "COMANDO"
});

export const SHELL_PANELS = Object.freeze({
  NONE: "none",
  NAVIGATION: "navigation",
  CONTEXT: "context",
  EDITOR: "editor"
});

const CONTEXT_TARGETS = Object.freeze({
  overview: "field-context-overview",
  plan: "field-context-plan"
});

export function selectLayoutProfile({ width, height, touch = false }) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return SHELL_PROFILES.COMMAND;
  const compactLandscape = w > h && h <= 540 && w <= 1180;
  if (compactLandscape) return SHELL_PROFILES.PHONE_LANDSCAPE;
  if (w <= 600 && h >= w) return SHELL_PROFILES.PHONE_PORTRAIT;
  if (w <= 1180 || (touch && w <= 1366)) return SHELL_PROFILES.TABLET;
  return SHELL_PROFILES.COMMAND;
}

export function resolveShellMode({ manualMode = "", profile }) {
  if (profile === SHELL_PROFILES.PHONE_LANDSCAPE || profile === SHELL_PROFILES.PHONE_PORTRAIT) {
    return SHELL_MODES.FIELD;
  }
  if (profile === SHELL_PROFILES.TABLET && manualMode !== SHELL_MODES.COMMAND) {
    return SHELL_MODES.FIELD;
  }
  if (manualMode === SHELL_MODES.FIELD || manualMode === SHELL_MODES.COMMAND) return manualMode;
  return SHELL_MODES.COMMAND;
}

export function contextTargetForView(view) {
  return CONTEXT_TARGETS[view] ?? "";
}

export function nextPanelState(current, action, contextAvailable = true, editorAvailable = false) {
  if (action === "CLOSE") return SHELL_PANELS.NONE;
  if (action === "TOGGLE_NAVIGATION") {
    return current === SHELL_PANELS.NAVIGATION ? SHELL_PANELS.NONE : SHELL_PANELS.NAVIGATION;
  }
  if (action === "TOGGLE_CONTEXT" && contextAvailable) {
    return current === SHELL_PANELS.CONTEXT ? SHELL_PANELS.NONE : SHELL_PANELS.CONTEXT;
  }
  if (action === "TOGGLE_EDITOR" && editorAvailable) {
    return current === SHELL_PANELS.EDITOR ? SHELL_PANELS.NONE : SHELL_PANELS.EDITOR;
  }
  if (action === "VIEW_WITHOUT_CONTEXT" && current === SHELL_PANELS.CONTEXT) return SHELL_PANELS.NONE;
  if (action === "VIEW_WITHOUT_EDITOR" && current === SHELL_PANELS.EDITOR) return SHELL_PANELS.NONE;
  return current;
}

export function viewportState({ layoutHeight, visualHeight, offsetTop = 0 }) {
  const layout = Number(layoutHeight);
  const visual = Number(visualHeight);
  const validLayout = Number.isFinite(layout) && layout > 0 ? layout : null;
  const validVisual = Number.isFinite(visual) && visual > 0 ? visual : null;
  const usableHeight = validLayout && validVisual
    ? Math.min(validLayout, validVisual)
    : validVisual ?? validLayout ?? 1;
  const keyboardOpen = Number.isFinite(layout) && layout > 0 && usableHeight < layout * 0.72;
  const boundedOffset = Math.min(Math.max(0, Number(offsetTop) || 0), Math.max(0, usableHeight - 1));
  return {
    usableHeight: Math.max(1, Math.round(usableHeight || 1)),
    offsetTop: Math.round(boundedOffset),
    keyboardOpen
  };
}

export function createResponsiveShell({
  onLayout = () => {},
  onMapResize = () => {},
  initialView = "overview",
  storage = globalThis.sessionStorage,
  resizeDelayMs = 120
} = {}) {
  const storageKey = "trilynk.shell.mode";
  let manualMode = storage?.getItem?.(storageKey) ?? "";
  let activeView = initialView;
  let activePanel = SHELL_PANELS.NONE;
  let timer = null;
  let observer = null;
  let lastTrigger = null;
  let destroyed = false;

  const navigationButton = document.getElementById("shell-nav-toggle");
  const contextButton = document.getElementById("shell-context-toggle");
  const planToolsButton = document.getElementById("shell-plan-tools-toggle");
  const mobileMoreButton = document.getElementById("mobile-more");
  const backdrop = document.getElementById("shell-backdrop");
  const sidebar = document.getElementById("shell-navigation");
  const planTools = document.getElementById("field-plan-tools");

  function contextAvailable() {
    return Boolean(contextTargetForView(activeView));
  }

  function scheduleMapResize() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      requestAnimationFrame(() => {
        if (!destroyed) onMapResize();
      });
    }, resizeDelayMs);
  }

  function applyViewport() {
    const metrics = viewportState({
      layoutHeight: window.innerHeight,
      visualHeight: window.visualViewport?.height,
      offsetTop: window.visualViewport?.offsetTop
    });
    document.documentElement.style.setProperty("--trilynk-viewport-height", `${metrics.usableHeight}px`);
    document.documentElement.style.setProperty("--trilynk-viewport-offset", `${metrics.offsetTop}px`);
    document.body.dataset.keyboardOpen = String(metrics.keyboardOpen);
  }

  function syncPanelDom({ restoreFocus = false } = {}) {
    const fieldMode = document.body.dataset.shellMode === SHELL_MODES.FIELD;
    const navigationOpen = fieldMode && activePanel === SHELL_PANELS.NAVIGATION;
    const contextOpen = fieldMode && activePanel === SHELL_PANELS.CONTEXT && contextAvailable();
    const editorOpen = fieldMode && activePanel === SHELL_PANELS.EDITOR && activeView === "plan";
    document.body.classList.toggle("nav-open", navigationOpen);
    document.body.classList.toggle("context-open", contextOpen);
    document.body.classList.toggle("plan-tools-open", editorOpen);
    document.body.dataset.activePanel = navigationOpen
      ? SHELL_PANELS.NAVIGATION
      : contextOpen
        ? SHELL_PANELS.CONTEXT
        : editorOpen
          ? SHELL_PANELS.EDITOR
        : SHELL_PANELS.NONE;
    navigationButton?.setAttribute("aria-expanded", String(navigationOpen));
    contextButton?.setAttribute("aria-expanded", String(contextOpen));
    contextButton?.toggleAttribute("hidden", !contextAvailable());
    contextButton?.setAttribute("aria-controls", contextTargetForView(activeView) || "");
    planToolsButton?.toggleAttribute("hidden", !(fieldMode && activeView === "plan"));
    planToolsButton?.setAttribute("aria-expanded", String(editorOpen));
    sidebar?.setAttribute("aria-hidden", String(fieldMode && !navigationOpen));
    planTools?.setAttribute("aria-hidden", String(fieldMode && !editorOpen));
    backdrop?.setAttribute("aria-hidden", String(!navigationOpen && !contextOpen && !editorOpen));
    document.querySelectorAll(".map-side, .plan-side").forEach((panel) => {
      const selected = panel.id === contextTargetForView(activeView);
      panel.setAttribute("aria-hidden", String(fieldMode && !(contextOpen && selected)));
    });
    if (restoreFocus && lastTrigger?.isConnected) lastTrigger.focus({ preventScroll: true });
  }

  function apply() {
    applyViewport();
    const profile = selectLayoutProfile({
      width: window.innerWidth,
      height: window.innerHeight,
      touch: matchMedia("(pointer: coarse)").matches
    });
    const mode = resolveShellMode({ manualMode, profile });
    document.body.dataset.shellProfile = profile;
    document.body.dataset.shellMode = mode;
    document.body.dataset.currentView = activeView;
    document.querySelectorAll("[data-shell-mode]").forEach((button) => {
      const selected = button.dataset.shellMode === mode;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    if (mode !== SHELL_MODES.FIELD) activePanel = SHELL_PANELS.NONE;
    syncPanelDom();
    onLayout({ profile, mode, activeView, activePanel });
    scheduleMapResize();
  }

  function setMode(mode) {
    if (mode !== SHELL_MODES.FIELD && mode !== SHELL_MODES.COMMAND) return;
    manualMode = mode;
    storage?.setItem?.(storageKey, mode);
    activePanel = SHELL_PANELS.NONE;
    apply();
  }

  function setActiveView(view) {
    activeView = view || "overview";
    activePanel = nextPanelState(activePanel, contextAvailable() ? "VIEW_WITH_CONTEXT" : "VIEW_WITHOUT_CONTEXT", contextAvailable());
    activePanel = nextPanelState(activePanel, activeView === "plan" ? "VIEW_WITH_EDITOR" : "VIEW_WITHOUT_EDITOR", contextAvailable(), activeView === "plan");
    document.body.dataset.currentView = activeView;
    syncPanelDom();
    scheduleMapResize();
  }

  function togglePanel(panel, trigger) {
    lastTrigger = trigger ?? document.activeElement;
    activePanel = nextPanelState(
      activePanel,
      panel === SHELL_PANELS.NAVIGATION
        ? "TOGGLE_NAVIGATION"
        : panel === SHELL_PANELS.EDITOR
          ? "TOGGLE_EDITOR"
          : "TOGGLE_CONTEXT",
      contextAvailable(),
      activeView === "plan"
    );
    syncPanelDom();
    scheduleMapResize();
  }

  function closePanels({ restoreFocus = false } = {}) {
    activePanel = SHELL_PANELS.NONE;
    syncPanelDom({ restoreFocus });
    scheduleMapResize();
  }

  function handleEscape(event) {
    if (event.key !== "Escape" || activePanel === SHELL_PANELS.NONE) return;
    event.preventDefault();
    closePanels({ restoreFocus: true });
  }

  navigationButton?.addEventListener("click", () => togglePanel(SHELL_PANELS.NAVIGATION, navigationButton));
  contextButton?.addEventListener("click", () => togglePanel(SHELL_PANELS.CONTEXT, contextButton));
  planToolsButton?.addEventListener("click", () => togglePanel(SHELL_PANELS.EDITOR, planToolsButton));
  mobileMoreButton?.addEventListener("click", () => togglePanel(SHELL_PANELS.NAVIGATION, mobileMoreButton));
  backdrop?.addEventListener("click", () => closePanels({ restoreFocus: true }));
  document.querySelectorAll("[data-shell-mode]").forEach((button) => button.addEventListener("click", () => setMode(button.dataset.shellMode)));
  document.querySelectorAll(".nav-button").forEach((button) => button.addEventListener("click", () => closePanels()));
  document.addEventListener("keydown", handleEscape);
  window.addEventListener("resize", apply, { passive: true });
  window.addEventListener("orientationchange", apply, { passive: true });
  window.visualViewport?.addEventListener("resize", apply, { passive: true });
  window.visualViewport?.addEventListener("scroll", applyViewport, { passive: true });

  if (typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(scheduleMapResize);
    const main = document.querySelector(".main");
    if (main) observer.observe(main);
  }

  apply();
  return {
    apply,
    setMode,
    setActiveView,
    closePanels,
    getState: () => ({ activeView, activePanel, manualMode, contextTarget: contextTargetForView(activeView) }),
    destroy() {
      destroyed = true;
      clearTimeout(timer);
      observer?.disconnect();
      document.removeEventListener("keydown", handleEscape);
      window.removeEventListener("resize", apply);
      window.removeEventListener("orientationchange", apply);
      window.visualViewport?.removeEventListener("resize", apply);
      window.visualViewport?.removeEventListener("scroll", applyViewport);
    }
  };
}
