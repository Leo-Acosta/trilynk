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
  /^\/v1\/sync\/run$/,
  /^\/v1\/sync\/outbox\/[^/]+\/retry$/,
  /^\/v1\/sync\/conflicts\/[^/]+\/resolve$/,
  /^\/v1\/field-validation\/start$/,
  /^\/v1\/field-validation\/automatic$/,
  /^\/v1\/field-validation\/checks\/[^/]+$/,
  /^\/v1\/field-validation\/complete$/,
  /^\/v1\/release\/preflight$/,
  /^\/v1\/release\/candidates$/,
  /^\/v1\/recovery\/snapshots$/,
  /^\/v1\/recovery\/snapshots\/verify$/,
  /^\/v1\/deployment-drill\/start$/,
  /^\/v1\/deployment-drill\/automatic$/,
  /^\/v1\/deployment-drill\/steps\/[^/]+$/,
  /^\/v1\/deployment-drill\/complete$/,
  /^\/v1\/chat\/messages$/,
  /^\/v1\/chat\/conversations$/,
  /^\/v1\/chat\/messages\/[^/]+\/receipts$/,
  /^\/v1\/chat\/attachments$/,
  /^\/v1\/chat\/attachments\/[^/]+\/chunks\/\d+$/,
  /^\/v1\/chat\/attachments\/[^/]+\/(?:complete|cancel)$/,
  /^\/v1\/mission\/config$/,
  /^\/v1\/mission\/config\/validate$/,
  /^\/v1\/mission\/config\/activate$/,
  /^\/v1\/mission\/config\/close$/,
  /^\/v1\/mission\/plan$/,
  /^\/v1\/mission\/plan\/validate$/,
  /^\/v1\/mission\/plan\/publish-cot$/,
  /^\/v1\/maps\/prepare$/,
  /^\/v1\/maps\/activate$/,
  /^\/v1\/maps\/verify$/,
  /^\/v1\/maps\/rollback$/,
  /^\/v1\/mission\/records$/,
  /^\/v1\/mission\/entities$/,
  /^\/v1\/location\/records$/,
  /^\/v1\/location\/audit$/,
  /^\/v1\/compass\/audit$/,
  /^\/v1\/pnt\/audit$/,
  /^\/v1\/communications\/evaluate$/,
  /^\/v1\/media\/sessions$/,
  /^\/v1\/media\/sessions\/[^/]+\/activate$/,
  /^\/v1\/media\/sessions\/[^/]+\/end$/,
  /^\/v1\/media\/health-check$/,
  /^\/v1\/ptt\/floor\/(?:acquire|heartbeat|release)$/,
  /^\/v1\/audio\/calls$/,
  /^\/v1\/audio\/calls\/[^/]+\/(?:signals|state)$/,
  /^\/v1\/lora\/send$/,
  /^\/v1\/air\/commands$/
];

export class LocalFirewall {
  constructor({
    allowedHosts = ["<REDACTED_PRIVATE_IP>.1", "localhost"],
    maxRequestsPerMinute = 120,
    maxReadRequestsPerMinute = 600,
    maxAssetRequestsPerMinute = 1200,
    maxAttachmentChunksPerMinute = 600,
    auditLog
  } = {}) {
    this.allowedHosts = new Set(allowedHosts);
    this.maxRequestsPerMinute = maxRequestsPerMinute;
    this.maxReadRequestsPerMinute = maxReadRequestsPerMinute;
    this.maxAssetRequestsPerMinute = maxAssetRequestsPerMinute;
    this.maxAttachmentChunksPerMinute = maxAttachmentChunksPerMinute;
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
    if (remote !== "<REDACTED_PRIVATE_IP>.1" && remote !== "::1") {
      return this.reject("remote_not_loopback", 403, { method, remote, host, path: url.pathname });
    }
    if (["POST", "PATCH", "DELETE"].includes(method) && !MUTATING_PATHS.some((pattern) => pattern.test(url.pathname))) {
      return this.reject("mutation_path_not_allowed", 404, { method, remote, host, path: url.pathname });
    }
    const rateClass = this.rateClassFor(url.pathname, method);
    const rate = this.checkRate(remote, this.limitFor(rateClass), rateClass);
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
      maxReadRequestsPerMinute: this.maxReadRequestsPerMinute,
      maxAssetRequestsPerMinute: this.maxAssetRequestsPerMinute,
      maxAttachmentChunksPerMinute: this.maxAttachmentChunksPerMinute,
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

  rateClassFor(pathname, method) {
    if (method === "POST" && /^\/v1\/chat\/attachments\/[^/]+\/chunks\/\d+$/.test(pathname)) {
      return "attachment-chunk";
    }
    if (method === "GET" && (
      pathname === "/command" ||
      pathname.startsWith("/command/") ||
      pathname.startsWith("/vendor/") ||
      pathname.startsWith("/v1/maps/files/")
    )) {
      return "asset";
    }
    return method === "GET" ? "read" : "mutation";
  }

  limitFor(rateClass) {
    if (rateClass === "attachment-chunk") return this.maxAttachmentChunksPerMinute;
    if (rateClass === "asset") return this.maxAssetRequestsPerMinute;
    if (rateClass === "read") return this.maxReadRequestsPerMinute;
    return this.maxRequestsPerMinute;
  }

  checkRate(remote, limit = this.maxRequestsPerMinute, rateClass = "mutation") {
    const now = Date.now();
    const windowStart = now - 60_000;
    const bucketKey = `${remote}:${rateClass}`;
    const bucket = (this.buckets.get(bucketKey) ?? []).filter((stamp) => stamp > windowStart);
    if (bucket.length >= limit) {
      this.buckets.set(bucketKey, bucket);
      return { ok: false };
    }
    bucket.push(now);
    this.buckets.set(bucketKey, bucket);
    return { ok: true };
  }
}

export function securityHeaders() {
  return {
    "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; child-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-resource-policy": "same-origin",
    "origin-agent-cluster": "?1",
    "referrer-policy": "no-referrer",
    "x-robots-tag": "noindex, nofollow, noarchive",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "permissions-policy": "camera=(), microphone=(self), geolocation=(self), accelerometer=(self), magnetometer=(self), gyroscope=(self), payment=(), usb=(), serial=()"
  };
}

function normalizeHost(hostHeader = "") {
  return hostHeader.split(":")[0].toLowerCase();
}

function normalizeRemote(remote = "") {
  if (remote === "::ffff:<REDACTED_PRIVATE_IP>.1") return "<REDACTED_PRIVATE_IP>.1";
  return remote;
}
