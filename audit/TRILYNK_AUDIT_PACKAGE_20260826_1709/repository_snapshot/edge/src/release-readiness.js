import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export const RELEASE_CHANNELS = Object.freeze(["development", "pilot", "production"]);
export const PREFLIGHT_VALIDITY_MS = 15 * 60 * 1000;

const REQUIREMENTS = Object.freeze({
  development: ["build-identity", "local-api", "offline-map", "audit-chain", "outbox-readable"],
  pilot: ["build-identity", "local-api", "offline-map", "audit-chain", "outbox-readable", "verified-export", "field-validation"],
  production: ["build-identity", "local-api", "offline-map", "audit-chain", "outbox-readable", "verified-export", "field-validation", "central-link", "release-signature"]
});

export function evaluateReleaseReadiness({ channel = "development", facts = {}, generatedAt = new Date().toISOString() } = {}) {
  if (!RELEASE_CHANNELS.includes(channel)) throw new Error("invalid_release_channel");
  const generatedAtMs = Date.parse(generatedAt);
  if (!Number.isFinite(generatedAtMs)) throw new Error("invalid_preflight_timestamp");
  const definitions = [
    ["build-identity", "Build identificado y reproducible", facts.buildIdentity === true, facts.buildIdentityDetail],
    ["local-api", "API y almacenamiento local", facts.localApi === true, facts.localApiDetail],
    ["offline-map", "Cartografia PMTiles offline", facts.offlineMap === true, facts.offlineMapDetail],
    ["audit-chain", "Cadena de auditoria integra", facts.auditChain === true, facts.auditDetail],
    ["outbox-readable", "Cola durable sin fallos ni conflictos", facts.outboxReadable === true, facts.outboxDetail],
    ["verified-export", "Paquete operativo verificado", facts.verifiedExport === true, facts.exportDetail],
    ["field-validation", "Campana de campo completada", facts.fieldValidation === true, facts.fieldDetail],
    ["central-link", "Central TAK autorizado listo", facts.centralLink === true, facts.centralDetail],
    ["release-signature", "Firma externa de produccion configurada", facts.releaseSignature === true, facts.signatureDetail]
  ];
  const required = new Set(REQUIREMENTS[channel]);
  const checks = definitions.map(([id, label, ok, detail]) => ({
    id,
    label,
    required: required.has(id),
    status: ok ? "PASS" : required.has(id) ? "BLOCKED" : "PENDING",
    detail: clean(detail) || (ok ? "Verificado" : "Sin evidencia suficiente")
  }));
  const blockers = checks.filter((check) => check.required && check.status !== "PASS");
  const passedRequired = checks.filter((check) => check.required && check.status === "PASS").length;
  const decision = blockers.length === 0 ? "GO" : "NO_GO";
  const scope = channel === "development" ? "LOCAL_DEVELOPMENT" : channel === "pilot" ? "PRIVATE_FIELD" : "PRODUCTION";
  return {
    schemaVersion: 2,
    channel,
    scope,
    generatedAt,
    expiresAt: new Date(generatedAtMs + PREFLIGHT_VALIDITY_MS).toISOString(),
    status: decision === "GO" ? "READY" : "BLOCKED",
    decision,
    score: Math.round((passedRequired / required.size) * 100),
    checks,
    blockers,
    evidenceSha256: sha256(canonical(checks.map(({ id, required: requiredCheck, status }) => ({ id, required: requiredCheck, status })))),
    contextSha256: sha256(canonical(facts.releaseContext ?? {})),
    declaration: releaseDeclaration({ channel, decision, blockers: blockers.length })
  };
}

export class ReleaseReadinessStore {
  constructor({ filePath = null } = {}) {
    this.filePath = filePath;
    this.state = { latest: null, history: [], candidates: [] };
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

  get() { return structuredClone(this.state); }

  async recordPreflight(report, actor) {
    const row = {
      ...report,
      id: `preflight-${crypto.randomUUID()}`,
      actor: clean(actor),
      recordedAt: new Date().toISOString()
    };
    row.sealSha256 = preflightSeal(row);
    this.state.latest = row;
    this.state.history = [row, ...this.state.history].slice(0, 30);
    await this.persist();
    return structuredClone(row);
  }

  findPreflight(preflightId) {
    const id = clean(preflightId);
    const report = this.state.history.find((entry) => entry.id === id) ?? null;
    return report ? structuredClone(report) : null;
  }

  validatePreflight(report, { channel, currentReport, now = Date.now() } = {}) {
    if (!report) return { ok: false, error: "release_preflight_required" };
    if (report.schemaVersion !== 2 || report.sealSha256 !== preflightSeal(report)) {
      return { ok: false, error: "release_preflight_integrity_failed" };
    }
    if (channel && report.channel !== channel) return { ok: false, error: "release_channel_mismatch" };
    if (!Number.isFinite(Date.parse(report.expiresAt)) || Date.parse(report.expiresAt) <= now) {
      return { ok: false, error: "release_preflight_expired" };
    }
    if (currentReport && currentReport.evidenceSha256 !== report.evidenceSha256) {
      return { ok: false, error: "release_evidence_changed" };
    }
    if (currentReport && currentReport.contextSha256 !== report.contextSha256) {
      return { ok: false, error: "release_context_changed" };
    }
    if (report.status !== "READY" || report.decision !== "GO") {
      return { ok: false, error: "release_preflight_blocked", report };
    }
    return { ok: true };
  }

  async createCandidate(report, actor, options = {}) {
    const validation = this.validatePreflight(report, options);
    if (!validation.ok) return { ...validation, report };
    const existing = this.state.candidates.find((entry) => entry.preflightId === report.id);
    if (existing) return { ok: true, candidate: structuredClone(existing), reused: true };
    const candidate = {
      id: `candidate-${crypto.randomUUID()}`,
      channel: report.channel,
      scope: report.scope,
      status: "CANDIDATE",
      createdAt: new Date().toISOString(),
      createdBy: clean(actor),
      preflightId: report.id,
      preflightSealSha256: report.sealSha256,
      evidenceSha256: report.evidenceSha256,
      contextSha256: report.contextSha256,
      declaration: report.channel === "development"
        ? "Candidato local; no apto para despliegue de campo"
        : report.channel === "pilot"
          ? "Candidato privado de campo sujeto a custodia y dispositivos autorizados"
          : "Candidato de produccion sujeto a firma externa y custodia"
    };
    candidate.sealSha256 = sha256(canonical(candidate));
    this.state.candidates = [candidate, ...this.state.candidates].slice(0, 20);
    await this.persist();
    return { ok: true, candidate: structuredClone(candidate) };
  }

  async persist() {
    if (!this.filePath) return;
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.tmp`;
    await fs.writeFile(temporary, `${JSON.stringify(this.state, null, 2)}\n`, "utf8");
    await fs.rename(temporary, this.filePath);
  }
}

export async function createRecoverySnapshot({ directory, actor, payload, createdAt = new Date().toISOString() }) {
  await fs.mkdir(directory, { recursive: true });
  const packageName = `trilynk-recovery-${Date.now()}.json`;
  const packagePath = path.join(directory, packageName);
  const body = { schemaVersion: 1, product: "TRILYNK Recovery Snapshot", createdAt, createdBy: actor, containsCredentials: false, payload };
  const serialized = `${canonical(body)}\n`;
  await fs.writeFile(packagePath, serialized, "utf8");
  const manifest = {
    schemaVersion: 1,
    packageName,
    createdAt,
    createdBy: actor,
    sha256: sha256(serialized),
    sizeBytes: Buffer.byteLength(serialized),
    restoreMode: "VERIFY_THEN_OFFLINE_RESTORE",
    excluded: ["operator credentials", "private keys", "client certificates"]
  };
  const manifestPath = `${packagePath}.manifest.json`;
  await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  return { packagePath, manifestPath, manifest };
}

export async function verifyRecoverySnapshot({ directory, packageName }) {
  const allowedRoot = path.resolve(directory);
  const filePath = path.resolve(allowedRoot, String(packageName ?? ""));
  if (!/^trilynk-recovery-\d+\.json$/.test(path.basename(filePath)) || !filePath.startsWith(`${allowedRoot}${path.sep}`)) {
    return { ok: false, error: "recovery_path_not_allowed" };
  }
  try {
    const [body, manifestBody] = await Promise.all([
      fs.readFile(filePath, "utf8"),
      fs.readFile(`${filePath}.manifest.json`, "utf8")
    ]);
    const manifest = JSON.parse(manifestBody);
    const actualSha256 = sha256(body);
    return { ok: actualSha256 === manifest.sha256, packageName: manifest.packageName, expectedSha256: manifest.sha256, actualSha256, manifest };
  } catch (error) {
    return { ok: false, error: error.code === "ENOENT" ? "recovery_snapshot_not_found" : "recovery_snapshot_invalid" };
  }
}

function normalizeState(value) {
  return {
    latest: value?.latest ?? null,
    history: Array.isArray(value?.history) ? value.history.slice(0, 30) : [],
    candidates: Array.isArray(value?.candidates) ? value.candidates.slice(0, 20) : []
  };
}

function preflightSeal(report) {
  const { sealSha256: _seal, ...unsigned } = report ?? {};
  return sha256(canonical(unsigned));
}

function releaseDeclaration({ channel, decision, blockers }) {
  if (decision !== "GO") {
    const label = channel === "pilot" ? "privado de campo" : channel === "production" ? "produccion" : "desarrollo local";
    return `NO-GO ${label}: faltan ${blockers} condiciones obligatorias`;
  }
  if (channel === "development") return "GO local: habilita pruebas de desarrollo, no despliegue de campo";
  if (channel === "pilot") return "GO privado de campo: evidencias obligatorias completas";
  return "GO produccion: preflight completo; requiere mantener custodia y firma";
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function sha256(value) { return crypto.createHash("sha256").update(value).digest("hex"); }
function clean(value) { return String(value ?? "").trim().slice(0, 300); }
