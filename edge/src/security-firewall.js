const SAFE_METHODS = new Set(["GET", "POST", "PATCH", "DELETE", "OPTIONS"]);
const MUTATING_PATHS = [
  /^\/v1\/auth\/login$/,
  /^\/v1\/auth\/logout$/,
  /^\/v1\/security\/mission-mode$/,
  /^\/v1\/security\/operators\/[^/]+\/passphrase$/,
  /^\/v1\/reports\/operation-export$/,
  /^\/v1\/reports\/operation-export\/files\/[^/]+$/,
  /^\/v1\/reports\/operation-export\/retention\/apply$/,
  /^\/v1\/reports\/operation-export\/verify$/,
  /^\/v1\/events$/,
  /^\/v1\/chat\/messages$/,
  /^\/v1\/mission\/config$/,
  /^\/v1\/mission\/config\/validate$/,
  /^\/v1\/mission\/config\/activate$/,
  /^\/v1\/mission\/config\/close$/,
  /^\/v1\/mission\/plan$/,
  /^\/v1\/mission\/plan\/validate$/,
  /^\/v1\/mission\/plan\/publish-cot$/,
  /^\/v1\/mission\/records$/,
  /^\/v1\/media\/sessions$/,
  /^\/v1\/media\/sessions\/[^/]+\/activate$/,
  /^\/v1\/media\/sessions\/[^/]+\/end$/,
  /^\/v1\/lora\/send$/,
  /^\/v1\/air\/commands$/
];

export class LocalFirewall {
  constructor({
    allowedHosts = ["127.0.0.1", "localhost"],
    maxRequestsPerMinute = 120,
    auditLog
  } = {}) {
    this.allowedHosts = new Set(allowedHosts);
    this.maxRequestsPerMinute = maxRequestsPerMinute;
    this.auditLog = auditLog;
    this.buckets = new Map();
  }

  inspect(req, url) {
    const remote = normalizeRemote(req.socket?.remoteAddress);
    const host = normalizeHost(req.headers.host);
    const method = req.method ?? "UNKNOWN";

    if (!SAFE_METHODS.has(method)) {
      return this.reject("method_not_allowed", 405, { method, remote, host, path: url.pathname });
    }
    if (!this.allowedHosts.has(host)) {
      return this.reject("host_not_allowed", 403, { method, remote, host, path: url.pathname });
    }
    if (remote !== "127.0.0.1" && remote !== "::1") {
      return this.reject("remote_not_loopback", 403, { method, remote, host, path: url.pathname });
    }
    if (["POST", "PATCH", "DELETE"].includes(method) && !MUTATING_PATHS.some((pattern) => pattern.test(url.pathname))) {
      return this.reject("mutation_path_not_allowed", 404, { method, remote, host, path: url.pathname });
    }
    const rate = this.checkRate(remote);
    if (!rate.ok) {
      return this.reject("rate_limited", 429, { method, remote, host, path: url.pathname });
    }
    this.auditLog?.record({
      event: "request_allowed",
      method,
      path: url.pathname,
      remote,
      host
    });
    return { ok: true };
  }

  status() {
    return {
      mode: "LOCAL_ONLY",
      allowedHosts: [...this.allowedHosts],
      maxRequestsPerMinute: this.maxRequestsPerMinute,
      allowedMethods: [...SAFE_METHODS],
      mutatingPaths: MUTATING_PATHS.map((pattern) => pattern.source)
    };
  }

  reject(reason, statusCode, context) {
    this.auditLog?.record({
      event: "request_blocked",
      reason,
      ...context
    });
    return { ok: false, reason, statusCode };
  }

  checkRate(remote) {
    const now = Date.now();
    const windowStart = now - 60_000;
    const bucket = (this.buckets.get(remote) ?? []).filter((stamp) => stamp > windowStart);
    if (bucket.length >= this.maxRequestsPerMinute) {
      this.buckets.set(remote, bucket);
      return { ok: false };
    }
    bucket.push(now);
    this.buckets.set(remote, bucket);
    return { ok: true };
  }
}

export function securityHeaders() {
  return {
    "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-resource-policy": "same-origin",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "permissions-policy": "camera=(), microphone=(), geolocation=(self), payment=(), usb=(), serial=()"
  };
}

function normalizeHost(hostHeader = "") {
  return hostHeader.split(":")[0].toLowerCase();
}

function normalizeRemote(remote = "") {
  if (remote === "::ffff:127.0.0.1") return "127.0.0.1";
  return remote;
}
