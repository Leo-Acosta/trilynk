export const SHELL_PROFILES = Object.freeze({
  PHONE_LANDSCAPE: "phone-landscape",
  PHONE_PORTRAIT: "phone-portrait",
  TABLET: "tablet",
  COMMAND: "command"
});

export function selectLayoutProfile({ width, height, touch = false }) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return SHELL_PROFILES.COMMAND;
  if (w > h && h <= 520 && w <= 1100) return SHELL_PROFILES.PHONE_LANDSCAPE;
  if (w <= 560) return SHELL_PROFILES.PHONE_PORTRAIT;
  if (w <= 1180 || (touch && w <= 1366)) return SHELL_PROFILES.TABLET;
  return SHELL_PROFILES.COMMAND;
}

export function resolveShellMode({ manualMode = "", profile }) {
  if (manualMode === "CAMPO" || manualMode === "COMANDO") return manualMode;
  return profile === SHELL_PROFILES.PHONE_LANDSCAPE || profile === SHELL_PROFILES.PHONE_PORTRAIT
    ? "CAMPO"
    : "COMANDO";
}

export function createResponsiveShell({ onLayout = () => {}, onMapResize = () => {} } = {}) {
  const storageKey = "trilynk.shell.mode";
  let manualMode = sessionStorage.getItem(storageKey) ?? "";
  let timer = null;
  let observer = null;

  function apply() {
    const profile = selectLayoutProfile({
      width: window.innerWidth,
      height: window.innerHeight,
      touch: matchMedia("(pointer: coarse)").matches
    });
    const mode = resolveShellMode({ manualMode, profile });
    document.body.dataset.shellProfile = profile;
    document.body.dataset.shellMode = mode;
    document.querySelectorAll("[data-shell-mode]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.shellMode === mode);
      button.setAttribute("aria-pressed", String(button.dataset.shellMode === mode));
    });
    onLayout({ profile, mode });
    clearTimeout(timer);
    timer = setTimeout(onMapResize, 120);
  }

  function setMode(mode) {
    if (mode !== "CAMPO" && mode !== "COMANDO") return;
    manualMode = mode;
    sessionStorage.setItem(storageKey, mode);
    closePanels();
    apply();
  }

  function toggleNavigation(force) {
    const open = typeof force === "boolean" ? force : !document.body.classList.contains("nav-open");
    document.body.classList.toggle("nav-open", open);
  }

  function toggleContext(force) {
    const open = typeof force === "boolean" ? force : !document.body.classList.contains("context-open");
    document.body.classList.toggle("context-open", open);
  }

  function closePanels() {
    document.body.classList.remove("nav-open", "context-open");
  }

  document.querySelectorAll("[data-shell-mode]").forEach((button) => button.addEventListener("click", () => setMode(button.dataset.shellMode)));
  document.getElementById("shell-nav-toggle")?.addEventListener("click", () => toggleNavigation());
  document.getElementById("shell-context-toggle")?.addEventListener("click", () => toggleContext());
  document.getElementById("shell-backdrop")?.addEventListener("click", closePanels);
  document.querySelectorAll(".nav-button").forEach((button) => button.addEventListener("click", closePanels));
  window.addEventListener("resize", apply, { passive: true });
  window.addEventListener("orientationchange", apply, { passive: true });
  if (typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(onMapResize, 120);
    });
    const main = document.querySelector(".main");
    if (main) observer.observe(main);
  }
  apply();
  return { apply, setMode, closePanels, destroy() { observer?.disconnect(); window.removeEventListener("resize", apply); window.removeEventListener("orientationchange", apply); } };
}
