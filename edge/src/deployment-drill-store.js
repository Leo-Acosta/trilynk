import fs from "node:fs/promises";
import path from "node:path";

export const DRILL_STEPS = Object.freeze([
  { id: "core-baseline", label: "Baseline Core, PMTiles, auditoria y cola", kind: "AUTOMATED" },
  { id: "tablet-gps", label: "GPS real en tablet", kind: "PHYSICAL" },
  { id: "tablet-compass", label: "Brujula real en tablet", kind: "PHYSICAL" },
  { id: "tablet-layout", label: "Layout operativo en tablet", kind: "PHYSICAL" },
  { id: "phone-gps", label: "GPS real en celular", kind: "PHYSICAL" },
  { id: "phone-layout", label: "Layout operativo en celular", kind: "PHYSICAL" },
  { id: "network-cut", label: "Corte WAN conservando LAN local", kind: "PHYSICAL" },
  { id: "offline-operations", label: "Operaciones en cola durante corte", kind: "PHYSICAL" },
  { id: "queue-recovery", label: "Recuperacion sin perdida ni duplicados", kind: "AUTOMATED" },
  { id: "tak-receipt", label: "Recibo de central TAK autorizado", kind: "EXTERNAL" },
  { id: "final-integrity", label: "Integridad final y snapshot", kind: "AUTOMATED" }
]);

const STATUSES = new Set(["PENDING", "PASS", "FAIL", "BLOCKED"]);

export class DeploymentDrillStore {
  constructor({ filePath = null } = {}) {
    this.filePath = filePath;
    this.state = initialState();
  }

  async init() {
    if (!this.filePath) return;
    try { this.state = normalize(JSON.parse(await fs.readFile(this.filePath, "utf8"))); }
    catch (error) { if (error.code !== "ENOENT") throw error; await this.persist(); }
  }

  get() { return structuredClone({ ...this.state, summary: summarize(this.state.steps) }); }

  async start({ actor, label = "" }) {
    const now = new Date().toISOString();
    this.state = {
      id: `drill-${Date.now()}`,
      status: "RUNNING",
      label: clean(label, 100),
      startedAt: now,
      completedAt: null,
      updatedAt: now,
      updatedBy: actor,
      baseline: null,
      steps: DRILL_STEPS.map(stepState)
    };
    await this.persist();
    return this.get();
  }

  async record(id, input, actor) {
    const step = this.state.steps.find((entry) => entry.id === id);
    if (!step) return { ok: false, error: "drill_step_not_found" };
    const status = String(input.status ?? "").toUpperCase();
    if (!STATUSES.has(status)) return { ok: false, error: "invalid_drill_status" };
    const source = String(input.source ?? "MANUAL").toUpperCase();
    const evidence = sanitizeEvidence(input.evidence);
    if (status === "PASS") {
      const validation = validateEvidence(step, source, evidence, input.note);
      if (!validation.ok) return validation;
    }
    Object.assign(step, { status, source, evidence, note: clean(input.note, 700), updatedAt: new Date().toISOString(), updatedBy: actor });
    this.state.status = "RUNNING";
    this.state.completedAt = null;
    this.state.updatedAt = step.updatedAt;
    this.state.updatedBy = actor;
    if (id === "core-baseline" && status === "PASS") this.state.baseline = evidence;
    await this.persist();
    return { ok: true, drill: this.get(), step: structuredClone(step) };
  }

  async complete(actor) {
    const summary = summarize(this.state.steps);
    if (!summary.ready) return { ok: false, error: "deployment_drill_incomplete", summary };
    this.state.status = "COMPLETED";
    this.state.completedAt = new Date().toISOString();
    this.state.updatedAt = this.state.completedAt;
    this.state.updatedBy = actor;
    await this.persist();
    return { ok: true, drill: this.get() };
  }

  async persist() {
    if (!this.filePath) return;
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.tmp`;
    await fs.writeFile(temporary, `${JSON.stringify(this.state, null, 2)}\n`, "utf8");
    await fs.rename(temporary, this.filePath);
  }
}

function validateEvidence(step, source, evidence, note) {
  if (step.kind !== "AUTOMATED" && source === "AUTOMATED") return { ok: false, error: "real_evidence_required" };
  if (clean(note, 700).length < 6) return { ok: false, error: "drill_evidence_note_required" };
  if (["tablet-gps", "phone-gps"].includes(step.id)) {
    const accuracy = Number(evidence?.accuracy);
    if (evidence?.gpsMode !== "GPS_REAL" || !Number.isFinite(accuracy) || accuracy <= 0 || accuracy > 200) return { ok: false, error: "real_gps_evidence_required" };
  }
  if (step.id === "tablet-compass" && (evidence?.compassMode !== "SENSOR_REAL" || !Number.isFinite(Number(evidence?.heading)))) return { ok: false, error: "real_compass_evidence_required" };
  if (step.id === "tak-receipt" && (!evidence?.receiptId || !evidence?.idempotencyKey || evidence?.centralMode !== "CENTRAL_READY")) return { ok: false, error: "authorized_tak_receipt_required" };
  return { ok: true };
}

function initialState() { return { id: null, status: "NOT_STARTED", label: "", startedAt: null, completedAt: null, updatedAt: null, updatedBy: null, baseline: null, steps: DRILL_STEPS.map(stepState) }; }
function stepState(definition) { return { ...definition, status: "PENDING", source: null, evidence: null, note: "", updatedAt: null, updatedBy: null }; }
function normalize(value) { const saved = new Map((value?.steps ?? []).map((entry) => [entry.id, entry])); return { ...initialState(), ...value, steps: DRILL_STEPS.map((entry) => ({ ...stepState(entry), ...(saved.get(entry.id) ?? {}) })) }; }
function summarize(steps) { const result = { total: steps.length, pass: 0, fail: 0, blocked: 0, pending: 0, ready: false }; for (const step of steps) result[step.status.toLowerCase()] += 1; result.ready = result.pass === result.total; return result; }
function sanitizeEvidence(value) { if (!value || typeof value !== "object" || Array.isArray(value)) return null; return Object.fromEntries(Object.entries(value).slice(0, 30).map(([key, item]) => [clean(key, 60), typeof item === "number" ? item : clean(item, 300)])); }
function clean(value, limit) { return String(value ?? "").trim().slice(0, limit); }
