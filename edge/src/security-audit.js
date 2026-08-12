import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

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
      ...entry,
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
    return [...this.entries].reverse();
  }

  verifyChain() {
    let previousHash = "GENESIS";
    for (const entry of this.entries) {
      if (entry.previousHash !== previousHash) {
        return { ok: false, entryId: entry.id, reason: "previous_hash_mismatch" };
      }
      if (hashEntry({ ...entry, hash: undefined }) !== entry.hash) {
        return { ok: false, entryId: entry.id, reason: "entry_hash_mismatch" };
      }
      previousHash = entry.hash;
    }
    return { ok: true, entries: this.entries.length, lastHash: previousHash };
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

function hashEntry(entry) {
  const clean = { ...entry };
  delete clean.hash;
  return crypto.createHash("sha256").update(JSON.stringify(clean)).digest("hex");
}
