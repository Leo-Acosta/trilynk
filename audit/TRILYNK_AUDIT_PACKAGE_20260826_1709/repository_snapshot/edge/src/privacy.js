const SECRET_KEY_PATTERN = /(authorization|cookie|passphrase|password|secret|token|csrf|private.?key|client.?key|credential)/i;
const LOCATION_KEY_PATTERN = /^(lat|lon|latitude|longitude)$/i;
const MAX_STRING_LENGTH = 500;

export function sanitizeAuditEntry(value, { depth = 0 } = {}) {
  if (depth > 8) return "[MAX_DEPTH]";
  if (value == null || typeof value === "boolean" || typeof value === "number") return value;
  if (typeof value === "string") return sanitizeString(value);
  if (Array.isArray(value)) return value.slice(0, 100).map((item) => sanitizeAuditEntry(item, { depth: depth + 1 }));
  if (typeof value !== "object") return String(value);

  const sanitized = {};
  for (const [key, item] of Object.entries(value)) {
    if (SECRET_KEY_PATTERN.test(key)) {
      sanitized[key] = "[REDACTED]";
      continue;
    }
    if (LOCATION_KEY_PATTERN.test(key) && Number.isFinite(Number(item))) {
      sanitized[key] = roundCoordinate(Number(item));
      continue;
    }
    sanitized[key] = sanitizeAuditEntry(item, { depth: depth + 1 });
  }
  return sanitized;
}

export function privacyStatus({ authService, secureTransport = false } = {}) {
  const auth = authService?.securityPosture?.() ?? {};
  const risks = [];
  if (auth.defaultCredentialUsers > 0) risks.push("DEFAULT_LOCAL_CREDENTIALS");
  if (!secureTransport) risks.push("LOCAL_HTTP_NO_TLS");
  risks.push("DATA_AT_REST_NOT_ENCRYPTED");

  return {
    mode: "LOCAL_PRIVACY_ENFORCED",
    collection: {
      requestBodiesObserved: false,
      queryStringsObserved: false,
      preciseCoordinatesInAudit: false,
      coordinatePrecisionDecimals: 3,
      credentialsInAudit: false
    },
    session: {
      ttlMs: auth.sessionTtlMs ?? null,
      httpOnlyCookie: true,
      sameSite: "Strict",
      secureCookie: secureTransport,
      csrfRequiredForMutation: true,
      activeSessions: auth.activeSessions ?? 0
    },
    storage: {
      auditAppendOnlyHashChain: true,
      encryptionAtRest: "NOT_CONFIGURED",
      secretsPersistedInAudit: false
    },
    credentials: {
      source: auth.defaultCredentialUsers > 0 ? "DEFAULT_LOCAL_PRESENT" : "LOCAL_CONFIGURED",
      defaultCredentialUsers: auth.defaultCredentialUsers ?? 0
    },
    transport: secureTransport ? "TLS" : "LOCAL_HTTP",
    risks,
    operationalStatus: risks.length === 0 ? "HARDENED" : "DEGRADED_WITH_KNOWN_LIMITS"
  };
}

function sanitizeString(value) {
  const withoutControls = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  return withoutControls.length > MAX_STRING_LENGTH
    ? `${withoutControls.slice(0, MAX_STRING_LENGTH)}...[TRUNCATED]`
    : withoutControls;
}

function roundCoordinate(value) {
  return Number(value.toFixed(3));
}
