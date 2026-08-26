import crypto from "node:crypto";
import fs from "node:fs/promises";
import https from "node:https";
import tls from "node:tls";

const MAX_RECEIPT_BYTES = 64 * 1024;

export class TakGatewayTransport {
  constructor({ endpoint, cert, key, ca, serverPinSha256 = null, timeoutMs = 10_000, request = https.request, now = () => new Date(), certificateInfo = null }) {
    const url = new URL(endpoint);
    if (url.protocol !== "https:") throw new Error("tak_gateway_requires_https");
    if (!cert || !key || !ca) throw new Error("tak_gateway_requires_mtls_material");
    this.url = url;
    this.cert = cert;
    this.key = key;
    this.ca = ca;
    this.serverPinSha256 = normalizePin(serverPinSha256);
    this.timeoutMs = clampTimeout(timeoutMs);
    this.request = request;
    this.now = now;
    this.lastAttempt = null;
    this.clientCertificate = certificateInfo ?? certificateSummary(cert);
  }

  isReady() {
    const now = this.now();
    return new Date(this.clientCertificate.validFrom) <= now && now <= new Date(this.clientCertificate.validTo);
  }

  status() {
    return {
      adapter: "COT_HTTPS_RECEIPT_V1",
      ready: this.isReady(),
      target: `${this.url.hostname}:${this.url.port || 443}`,
      tls: "TLSv1.3",
      mutualTls: true,
      serverPinConfigured: Boolean(this.serverPinSha256),
      clientCertificate: { ...this.clientCertificate, validNow: this.isReady() },
      lastAttempt: this.lastAttempt
    };
  }

  async send({ idempotencyKey, eventId, payload, contentType, baseRevision }) {
    if (!this.isReady()) throw new Error("client_certificate_not_currently_valid");
    const startedAt = this.now().toISOString();
    try {
      const response = await requestReceipt({
        request: this.request,
        url: this.url,
        cert: this.cert,
        key: this.key,
        ca: this.ca,
        pin: this.serverPinSha256,
        timeoutMs: this.timeoutMs,
        idempotencyKey,
        eventId,
        payload,
        contentType,
        baseRevision
      });
      const receipt = validateReceipt(response, { idempotencyKey, eventId });
      this.lastAttempt = { ok: true, at: startedAt, statusCode: response.statusCode, receiptId: receipt.receiptId ?? null };
      return receipt;
    } catch (error) {
      this.lastAttempt = { ok: false, at: startedAt, error: safeError(error) };
      throw error;
    }
  }
}

export async function createTakGatewayTransport(config) {
  if (!config?.endpoint) return null;
  try {
    const [cert, key, ca] = await Promise.all([
      readRequiredFile(config.clientCertPath, "client_certificate"),
      readRequiredFile(config.clientKeyPath, "client_key"),
      readRequiredFile(config.caCertPath, "ca_certificate")
    ]);
    return new TakGatewayTransport({
      endpoint: config.endpoint,
      cert,
      key,
      ca,
      serverPinSha256: config.serverPinSha256,
      timeoutMs: config.timeoutMs
    });
  } catch (error) {
    return new UnavailableTakGatewayTransport(config.endpoint, safeError(error));
  }
}

class UnavailableTakGatewayTransport {
  constructor(endpoint, configurationError) {
    this.endpoint = endpoint;
    this.configurationError = configurationError;
  }

  isReady() { return false; }

  status() {
    return {
      adapter: "COT_HTTPS_RECEIPT_V1",
      ready: false,
      target: safeTarget(this.endpoint),
      tls: "TLSv1.3",
      mutualTls: true,
      configurationError: this.configurationError,
      lastAttempt: null
    };
  }

  async send() { throw new Error("tak_gateway_not_ready"); }
}

async function readRequiredFile(filePath, label) {
  if (!filePath) throw new Error(`tak_gateway_missing_${label}_path`);
  try {
    return await fs.readFile(filePath);
  } catch {
    throw new Error(`tak_gateway_unreadable_${label}`);
  }
}

function requestReceipt({ request, url, cert, key, ca, pin, timeoutMs, idempotencyKey, eventId, payload, contentType, baseRevision }) {
  return new Promise((resolve, reject) => {
    const body = Buffer.from(payload, "utf8");
    const req = request({
      protocol: "https:",
      hostname: url.hostname,
      port: url.port || 443,
      path: `${url.pathname}${url.search}`,
      method: "POST",
      cert,
      key,
      ca,
      minVersion: "TLSv1.3",
      rejectUnauthorized: true,
      servername: url.hostname,
      checkServerIdentity: (host, certificate) => verifyServerIdentity(host, certificate, pin),
      headers: {
        accept: "application/json",
        "content-type": contentType ?? "application/cot+xml",
        "content-length": body.length,
        "idempotency-key": idempotencyKey,
        "x-trilynk-event-id": eventId,
        ...(baseRevision == null ? {} : { "if-match": String(baseRevision) })
      }
    }, (res) => {
      const chunks = [];
      let size = 0;
      res.on("data", (chunk) => {
        size += chunk.length;
        if (size > MAX_RECEIPT_BYTES) {
          req.destroy(new Error("gateway_receipt_too_large"));
          return;
        }
        chunks.push(chunk);
      });
      res.on("end", () => resolve({ statusCode: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error("gateway_timeout")));
    req.on("error", reject);
    req.end(body);
  });
}

function verifyServerIdentity(host, certificate, pin) {
  const identityError = tls.checkServerIdentity(host, certificate);
  if (identityError) return identityError;
  if (!pin) return undefined;
  const actual = crypto.createHash("sha256").update(certificate.raw).digest("hex");
  return crypto.timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(pin, "hex"))
    ? undefined
    : new Error("tak_gateway_server_pin_mismatch");
}

function validateReceipt(response, expected) {
  let body;
  try {
    body = response.body ? JSON.parse(response.body) : {};
  } catch {
    throw new Error("invalid_gateway_receipt_json");
  }
  if (response.statusCode === 409 || body.conflict === true) {
    return { conflict: true, remoteRevision: body.remoteRevision ?? null };
  }
  if (![200, 201, 202, 208].includes(response.statusCode)) throw new Error(`gateway_http_${response.statusCode}`);
  if (body.accepted !== true || !body.receiptId) throw new Error("invalid_gateway_receipt");
  if (body.idempotencyKey !== expected.idempotencyKey) throw new Error("gateway_idempotency_mismatch");
  if (body.eventId && body.eventId !== expected.eventId) throw new Error("gateway_event_mismatch");
  return {
    accepted: true,
    duplicate: body.duplicate === true || response.statusCode === 208,
    receiptId: String(body.receiptId),
    idempotencyKey: body.idempotencyKey,
    eventId: body.eventId ?? expected.eventId,
    remoteRevision: body.remoteRevision ?? null,
    receivedAt: body.receivedAt ?? null
  };
}

function certificateSummary(cert) {
  const certificate = new crypto.X509Certificate(cert);
  const validFrom = new Date(certificate.validFrom);
  const validTo = new Date(certificate.validTo);
  return {
    fingerprint256: certificate.fingerprint256,
    subject: certificate.subject,
    issuer: certificate.issuer,
    validFrom: validFrom.toISOString(),
    validTo: validTo.toISOString()
  };
}

function normalizePin(value) {
  if (!value) return null;
  const normalized = String(value).replace(/^sha256\//i, "").replace(/:/g, "").toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalized)) throw new Error("invalid_tak_gateway_server_pin");
  return normalized;
}

function clampTimeout(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(1_000, Math.min(60_000, parsed)) : 10_000;
}

function safeError(error) {
  return String(error?.message ?? "tak_gateway_failed").slice(0, 160);
}

function safeTarget(endpoint) {
  try {
    const url = new URL(endpoint);
    return `${url.hostname}:${url.port || 443}`;
  } catch {
    return "INVALID_ENDPOINT";
  }
}
