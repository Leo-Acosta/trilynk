import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { sanitizeAuditEntry } from "./privacy.js";

export const CRITICAL_AUDIT_EVENTS = new Set([
  "auth_failed",
  "auth_blocked",
  "csrf_blocked",
  "request_blocked",
  "mission_mode_changed",
  "mission_mode_rejected",
  "mission_activation_rejected",
  "mission_config_validation_failed",
  "mission_plan_validation_failed",
  "operation_export_deleted",
  "operation_export_retention_applied",
  "operator_passphrase_changed",
  "operator_passphrase_change_rejected"
]);

export class SecurityAuditLog {
  constructor({ limit = 250, filePath = null } = {}) {
    this.limit = limit;
    this.filePath = filePath;
    this.entries = [];
    this.lastHash = "GENESIS";
    this.load();
  }

  record(entry) {
    const stored = {
      id: `sec-${Date.now()}-${this.entries.length + 1}`,
      at: new Date().toISOString(),
      ...sanitizeAuditEntry(entry),
      previousHash: this.lastHash
    };
    stored.hash = hashEntry(stored);
    this.lastHash = stored.hash;
    this.entries.push(stored);
    if (this.entries.length > this.limit) {
      this.entries.shift();
    }
    this.persist(stored);
    return stored;
  }

  list() {
    return [...this.entries].reverse().map((entry) => sanitizeAuditEntry(entry));
  }

  query({ event, severity, limit = 100 } = {}) {
    return this.list()
      .map(classifyAuditEntry)
      .filter((entry) => !event || entry.event === event)
      .filter((entry) => !severity || entry.severity === severity)
      .slice(0, limit);
  }

  summary() {
    const entries = this.list().map(classifyAuditEntry);
    const critical = entries.filter((entry) => entry.severity === "CRITICAL");
    const warning = entries.filter((entry) => entry.severity === "WARNING");
    const events = [...new Set(entries.map((entry) => entry.event))].sort();
    return {
      total: entries.length,
      critical: critical.length,
      warning: warning.length,
      events,
      latestCritical: critical[0] ?? null
    };
  }

  verifyChain() {
    const anchorHash = this.entries[0]?.previousHash ?? "GENESIS";
    let previousHash = anchorHash;
    for (const entry of this.entries) {
      if (entry.previousHash !== previousHash) {
        return { ok: false, entryId: entry.id, reason: "previous_hash_mismatch" };
      }
      if (hashEntry({ ...entry, hash: undefined }) !== entry.hash) {
        return { ok: false, entryId: entry.id, reason: "entry_hash_mismatch" };
      }
      previousHash = entry.hash;
    }
    return { ok: true, entries: this.entries.length, anchorHash, lastHash: previousHash };
  }

  load() {
    if (!this.filePath || !fs.existsSync(this.filePath)) return;
    const lines = fs.readFileSync(this.filePath, "utf8").split(/\r?\n/).filter(Boolean);
    this.entries = lines.slice(-this.limit).map((line) => JSON.parse(line));
    this.lastHash = this.entries.at(-1)?.hash ?? "GENESIS";
  }

  persist(entry) {
    if (!this.filePath) return;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.appendFileSync(this.filePath, `${JSON.stringify(entry)}\n`);
  }
}

export function classifyAuditEntry(entry) {
  const critical = CRITICAL_AUDIT_EVENTS.has(entry.event) ||
    entry.reason === "rate_limited" ||
    entry.reason === "host_not_allowed" ||
    entry.reason === "remote_not_loopback" ||
    entry.reason === "csrf_required" ||
    entry.ok === false;
  const warning = !critical && (
    entry.event?.includes("rejected") ||
    entry.event?.includes("blocked") ||
    entry.duplicate === true
  );
  return {
    ...entry,
    severity: critical ? "CRITICAL" : warning ? "WARNING" : "INFO"
  };
}

function hashEntry(entry) {
  const clean = { ...entry };
  delete clean.hash;
  return crypto.createHash("sha256").update(JSON.stringify(clean)).digest("hex");
}
