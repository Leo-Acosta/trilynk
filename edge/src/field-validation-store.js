import fs from "node:fs/promises";
import path from "node:path";
import { sanitizePhysicalEvidence, validatePhysicalEvidence } from "./physical-evidence.js";

export const FIELD_CHECKS = Object.freeze([
  { id: "local-api", label: "API local y almacenamiento", kind: "AUTOMATED" },
  { id: "offline-map", label: "Mapa PMTiles offline", kind: "AUTOMATED" },
  { id: "audit-chain", label: "Cadena de auditoria", kind: "AUTOMATED" },
  { id: "outbox-readable", label: "Cola durable legible", kind: "AUTOMATED" },
  { id: "gps-physical", label: "GPS real en campo", kind: "PHYSICAL" },
  { id: "compass-physical", label: "Brujula y orientacion real", kind: "PHYSICAL" },
  { id: "tablet-layout", label: "Operacion en tablet", kind: "PHYSICAL" },
  { id: "tablet-rotation", label: "Rotacion vertical y horizontal en tablet", kind: "PHYSICAL" },
  { id: "phone-layout", label: "Operacion en celular", kind: "PHYSICAL" },
  { id: "phone-rotation", label: "Rotacion vertical y horizontal en celular", kind: "PHYSICAL" },
  { id: "android-suspend-resume", label: "Suspension, reanudacion y estado durable Android", kind: "PHYSICAL" },
  { id: "audio-bidirectional", label: "Audio bidireccional entre dispositivos", kind: "PHYSICAL" },
  { id: "multi-device-lan", label: "Notebook, tablet y celular sobre LAN local", kind: "PHYSICAL" },
  { id: "network-recovery", label: "Perdida de red y recuperacion de cola", kind: "PHYSICAL" },
  { id: "authorized-central", label: "Central TAK autorizado con recibo", kind: "EXTERNAL" }
]);

const CHECK_STATUSES = new Set(["PENDING", "PASS", "FAIL", "BLOCKED"]);

export class FieldValidationStore {
  constructor({ filePath = null } = {}) {
    this.filePath = filePath;
    this.state = initialState();
  }

  async init() {
    if (!this.filePath) return;
    try {
      this.state = normalizeState(JSON.parse(await fs.readFile(this.filePath, "utf8")));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await this.persist();
    }
  }

  get() {
    return structuredClone({ ...this.state, summary: summarize(this.state.checks) });
  }

  async start({ actor, deviceLabel = "" }) {
    const now = new Date().toISOString();
    this.state = {
      id: `field-${Date.now()}`,
      status: "RUNNING",
      startedAt: now,
      completedAt: null,
      updatedAt: now,
      updatedBy: actor,
      deviceLabel: cleanText(deviceLabel, 80),
      checks: FIELD_CHECKS.map((definition) => ({ ...definition, status: "PENDING", note: "", evidence: null, updatedAt: null, updatedBy: null }))
    };
    await this.persist();
    return this.get();
  }

  async recordCheck(id, input, actor) {
    const check = this.state.checks.find((entry) => entry.id === id);
    if (!check) return { ok: false, error: "field_check_not_found" };
    const status = String(input.status ?? "").toUpperCase();
    if (!CHECK_STATUSES.has(status)) return { ok: false, error: "invalid_field_check_status" };
    const source = String(input.source ?? "MANUAL").toUpperCase();
    const note = cleanText(input.note, 500);
    if (status === "PASS" && check.kind !== "AUTOMATED") {
      const validation = validatePhysicalEvidence(check.id, source, input.evidence, note);
      if (!validation.ok) return validation;
    }
    Object.assign(check, {
      status,
      note,
      source,
      evidence: check.kind === "AUTOMATED" ? sanitizeEvidence(input.evidence) : sanitizePhysicalEvidence(input.evidence),
      updatedAt: new Date().toISOString(),
      updatedBy: actor
    });
    this.state.status = "RUNNING";
    this.state.completedAt = null;
    this.state.updatedAt = check.updatedAt;
    this.state.updatedBy = actor;
    await this.persist();
    return { ok: true, campaign: this.get(), check: structuredClone(check) };
  }

  async complete(actor) {
    const summary = summarize(this.state.checks);
    if (summary.pass !== summary.total) return { ok: false, error: "field_validation_incomplete", summary };
    this.state.status = "COMPLETED";
    this.state.completedAt = new Date().toISOString();
    this.state.updatedAt = this.state.completedAt;
    this.state.updatedBy = actor;
    await this.persist();
    return { ok: true, campaign: this.get() };
  }

  async persist() {
    if (!this.filePath) return;
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.tmp`;
    await fs.writeFile(temporary, `${JSON.stringify(this.state, null, 2)}\n`, "utf8");
    await fs.rename(temporary, this.filePath);
  }
}

function initialState() {
  return {
    id: null,
    status: "NOT_STARTED",
    startedAt: null,
    completedAt: null,
    updatedAt: null,
    updatedBy: null,
    deviceLabel: "",
    checks: FIELD_CHECKS.map((definition) => ({ ...definition, status: "PENDING", note: "", evidence: null, updatedAt: null, updatedBy: null }))
  };
}

function normalizeState(value) {
  const storedChecks = new Map((value?.checks ?? []).map((entry) => [entry.id, entry]));
  return {
    ...initialState(),
    ...value,
    checks: FIELD_CHECKS.map((definition) => ({
      ...definition,
      status: "PENDING",
      note: "",
      evidence: null,
      updatedAt: null,
      updatedBy: null,
      ...(storedChecks.get(definition.id) ?? {})
    }))
  };
}

function summarize(checks) {
  const summary = { total: checks.length, pass: 0, fail: 0, blocked: 0, pending: 0, ready: false };
  for (const check of checks) summary[check.status.toLowerCase()] += 1;
  summary.ready = summary.pass === summary.total;
  return summary;
}

function sanitizeEvidence(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return Object.fromEntries(Object.entries(value).slice(0, 20).map(([key, item]) => [cleanText(key, 60), cleanText(item, 300)]));
}

function cleanText(value, limit) {
  return String(value ?? "").trim().slice(0, limit);
}
