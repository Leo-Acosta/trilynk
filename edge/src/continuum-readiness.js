import crypto from "node:crypto";

export const CONTINUUM_POLICY_VERSION = "gate-17.0/prerequisites-v1";
export const CONTINUUM_VALIDITY_MS = 5 * 60 * 1000;
export const CONTINUUM_EVIDENCE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const DIMENSIONS = Object.freeze([
  {
    id: "software-baseline",
    label: "Baseline local verificable",
    action: "Ejecutar las puertas automaticas de Campo y Ensayo.",
    refs: [
      ["field", "local-api"], ["field", "offline-map"], ["field", "audit-chain"],
      ["field", "outbox-readable"], ["drill", "core-baseline"]
    ]
  },
  {
    id: "gps-physical",
    label: "GPS fisico en dispositivos de campo",
    action: "Validar GPS real en tablet y celular con evidencia fisica vigente.",
    refs: [["field", "gps-physical"], ["drill", "tablet-gps"], ["drill", "phone-gps"]]
  },
  {
    id: "compass-orientation",
    label: "Brujula y orientacion fisicas",
    action: "Validar brujula, vertical y horizontal en los dispositivos autorizados.",
    refs: [
      ["field", "compass-physical"], ["field", "tablet-rotation"], ["field", "phone-rotation"],
      ["drill", "tablet-compass"], ["drill", "tablet-rotation"], ["drill", "phone-rotation"]
    ]
  },
  {
    id: "mobile-continuity",
    label: "Continuidad movil y lifecycle Android",
    action: "Completar layout, suspension y reanudacion en tablet y celular reales.",
    refs: [
      ["field", "tablet-layout"], ["field", "phone-layout"], ["field", "android-suspend-resume"],
      ["drill", "tablet-layout"], ["drill", "phone-layout"], ["drill", "android-suspend-resume"]
    ]
  },
  {
    id: "network-recovery",
    label: "Corte de red y recuperacion durable",
    action: "Ensayar corte WAN, operaciones offline y recuperacion sin perdida ni duplicados.",
    refs: [
      ["field", "multi-device-lan"], ["field", "network-recovery"],
      ["drill", "multi-device-lan"], ["drill", "network-cut"],
      ["drill", "offline-operations"], ["drill", "queue-recovery"]
    ]
  },
  {
    id: "trusted-field-context",
    label: "Contexto de campo confiable",
    action: "Repetir las pruebas fisicas mediante HTTPS confiable y registrar secureContext.",
    refs: [
      ["field", "gps-physical"], ["field", "compass-physical"],
      ["drill", "tablet-gps"], ["drill", "phone-gps"], ["drill", "tablet-compass"]
    ],
    requireSecureContext: true
  }
]);

export function evaluateContinuumReadiness({
  fieldValidation = {},
  deploymentDrill = {},
  assessedAt = new Date().toISOString()
} = {}) {
  const assessedAtMs = Date.parse(assessedAt);
  if (!Number.isFinite(assessedAtMs)) throw new Error("invalid_continuum_assessment_timestamp");
  const sources = sourceIndex(fieldValidation, deploymentDrill);
  const dimensions = DIMENSIONS.map((definition) => evaluateDimension(definition, sources, assessedAtMs));
  const blockers = dimensions.filter((dimension) => dimension.status !== "PASS");
  const passed = dimensions.length - blockers.length;
  const known = dimensions.filter((dimension) => !["PENDING", "UNKNOWN"].includes(dimension.status)).length;
  const decision = blockers.length === 0 ? "GO" : "BLOCKED";
  const recommendedActions = [...new Set(blockers.map((dimension) => dimension.action))];
  const evidence = dimensions.map(({ id, status, evidenceAgeMs, refs }) => ({ id, status, evidenceAgeMs, refs }));
  return {
    schemaVersion: 1,
    gate: "17.0",
    policyVersion: CONTINUUM_POLICY_VERSION,
    level: decision === "GO" ? "READY" : "NOT_READY",
    decision,
    score: Math.round((passed / dimensions.length) * 100),
    confidence: Number((known / dimensions.length).toFixed(2)),
    dimensions,
    reasons: blockers.map((dimension) => `${dimension.id}:${dimension.status.toLowerCase()}`),
    blockingConditions: blockers.map(({ id, label, status, detail }) => ({ id, label, status, detail })),
    recommendedActions,
    assessedAt,
    validUntil: new Date(assessedAtMs + CONTINUUM_VALIDITY_MS).toISOString(),
    evidenceSha256: sha256(canonical(evidence)),
    declaration: decision === "GO"
      ? "GATE 17.0 GO: prerrequisitos fisicos y de continuidad verificados"
      : `GATE 17.0 BLOQUEADO: ${blockers.length} dimensiones sin evidencia suficiente`,
    nextAuthorizedSubgates: decision === "GO" ? ["17.1", "17.2"] : []
  };
}

function evaluateDimension(definition, sources, assessedAtMs) {
  const entries = definition.refs.map(([group, id]) => sources.get(`${group}:${id}`) ?? missing(group, id));
  const statuses = entries.map((entry) => entry.status);
  const hasPass = statuses.includes("PASS");
  const hasFailure = statuses.some((status) => ["FAIL", "BLOCKED"].includes(status));
  const timestamps = entries.map(evidenceTimestamp).filter(Number.isFinite);
  const futureEvidence = timestamps.some((timestamp) => timestamp > assessedAtMs + 5 * 60 * 1000);
  const secureContextMissing = definition.requireSecureContext && entries.some((entry) => entry.status === "PASS" && entry.evidence?.secureContext !== true);
  const oldestEvidence = timestamps.length ? Math.min(...timestamps) : null;
  const evidenceAgeMs = oldestEvidence == null ? null : Math.max(0, assessedAtMs - oldestEvidence);

  let status = "PENDING";
  let detail = `${entries.filter((entry) => entry.status === "PASS").length}/${entries.length} evidencias aprobadas`;
  if (futureEvidence) {
    status = "CONTRADICTED";
    detail = "Existe evidencia con timestamp futuro fuera de tolerancia";
  } else if (hasPass && hasFailure) {
    status = "CONTRADICTED";
    detail = "Fuentes equivalentes informan PASS y FAIL/BLOCKED";
  } else if (hasFailure) {
    status = "BLOCKED";
    detail = "Una o mas pruebas fisicas fallaron o quedaron bloqueadas";
  } else if (statuses.every((entry) => entry === "PASS") && secureContextMissing) {
    status = "BLOCKED";
    detail = "La evidencia no acredita un contexto HTTPS confiable";
  } else if (statuses.every((entry) => entry === "PASS") && evidenceAgeMs != null && evidenceAgeMs > CONTINUUM_EVIDENCE_MAX_AGE_MS) {
    status = "STALE";
    detail = "La evidencia fisica excede la vigencia de 30 dias";
  } else if (statuses.every((entry) => entry === "PASS")) {
    status = "PASS";
    detail = "Evidencia completa, coherente y vigente";
  }

  return {
    id: definition.id,
    label: definition.label,
    status,
    detail,
    action: definition.action,
    evidenceAgeMs,
    refs: entries.map(({ group, id, status: sourceStatus, updatedAt }) => ({ group, id, status: sourceStatus, updatedAt: updatedAt ?? null }))
  };
}

function sourceIndex(fieldValidation, deploymentDrill) {
  const index = new Map();
  for (const entry of fieldValidation?.checks ?? []) index.set(`field:${entry.id}`, { ...entry, group: "field" });
  for (const entry of deploymentDrill?.steps ?? []) index.set(`drill:${entry.id}`, { ...entry, group: "drill" });
  return index;
}

function evidenceTimestamp(entry) {
  const value = entry.evidence?.capturedAt ?? entry.updatedAt;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function missing(group, id) { return { group, id, status: "PENDING", evidence: null, updatedAt: null }; }
function sha256(value) { return crypto.createHash("sha256").update(value).digest("hex"); }
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}
