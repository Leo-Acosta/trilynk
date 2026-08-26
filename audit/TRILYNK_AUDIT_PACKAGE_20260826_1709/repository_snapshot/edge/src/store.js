import fs from "node:fs/promises";
import path from "node:path";

export class JsonlStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.eventsFile = path.join(dataDir, "events.jsonl");
    this.outboxFile = path.join(dataDir, "outbox.jsonl");
    this.outboxWrite = Promise.resolve();
  }

  async init() {
    await fs.mkdir(this.dataDir, { recursive: true });
    await touch(this.eventsFile);
    await touch(this.outboxFile);
    await this.migrateOutbox();
    await this.recoverEventsFromOutbox();
  }

  async listEvents() {
    return readJsonl(this.eventsFile);
  }

  async listOutbox() {
    return (await readJsonl(this.outboxFile)).map(normalizeOutboxEntry);
  }

  async migrateOutbox() {
    const stored = await readJsonl(this.outboxFile);
    const normalized = stored.map(normalizeOutboxEntry);
    if (JSON.stringify(stored) !== JSON.stringify(normalized)) {
      await writeJsonlAtomic(this.outboxFile, normalized);
    }
  }

  async recoverEventsFromOutbox() {
    await this.withOutboxLock(async () => {
      const events = await this.listEvents();
      const knownHashes = new Set(events.map((event) => event.hash));
      const recoverable = (await this.listOutbox()).filter((entry) => entry.payload && !knownHashes.has(entry.eventHash));
      if (recoverable.length === 0) return;
      for (const entry of recoverable) {
        events.push(redactPayloadForIndex({
          id: entry.eventId,
          uid: null,
          hash: entry.eventHash,
          contentType: entry.contentType,
          source: "outbox_recovery",
          receivedAt: entry.createdAt,
          payload: entry.payload
        }));
      }
      await writeJsonlAtomic(this.eventsFile, events);
    });
  }

  async updateOutboxEntry(id, update) {
    return this.withOutboxLock(async () => {
      const entries = await this.listOutbox();
      const index = entries.findIndex((entry) => entry.id === id);
      if (index < 0) return { ok: false, error: "outbox_entry_not_found" };
      const next = typeof update === "function" ? update({ ...entries[index] }) : { ...entries[index], ...update };
      entries[index] = next;
      await writeJsonlAtomic(this.outboxFile, entries);
      return { ok: true, entry: { ...next } };
    });
  }

  async outboxSummary(now = new Date()) {
    const entries = await this.listOutbox();
    const counts = { PENDING: 0, RETRY: 0, DELIVERED: 0, CONFLICT: 0, FAILED: 0, BLOCKED: 0 };
    for (const entry of entries) counts[entry.status] = (counts[entry.status] ?? 0) + 1;
    const due = entries.filter((entry) => ["PENDING", "RETRY"].includes(entry.status) && Date.parse(entry.nextAttemptAt ?? entry.createdAt) <= now.getTime()).length;
    return { total: entries.length, counts, due, oldestPendingAt: entries.find((entry) => ["PENDING", "RETRY"].includes(entry.status))?.createdAt ?? null };
  }

  async hasEvent(hash) {
    const events = await this.listEvents();
    return events.some((event) => event.hash === hash);
  }

  async appendEvent(event, outboxEntry) {
    return this.withOutboxLock(async () => {
      const events = await this.listEvents();
      if (events.some((stored) => stored.hash === event.hash)) {
        return { stored: false, duplicate: true };
      }

      const outbox = await this.listOutbox();
      const queued = outbox.some((entry) => entry.eventHash === event.hash || entry.id === outboxEntry.id);
      if (!queued) {
        outbox.push(outboxEntry);
        await writeJsonlAtomic(this.outboxFile, outbox);
      }

      events.push(redactPayloadForIndex(event));
      await writeJsonlAtomic(this.eventsFile, events);
      return { stored: true, duplicate: queued };
    });
  }


  async withOutboxLock(action) {
    const run = this.outboxWrite.then(action, action);
    this.outboxWrite = run.catch(() => {});
    return run;
  }
}

async function touch(file) {
  const handle = await fs.open(file, "a");
  await handle.close();
}

async function readJsonl(file) {
  const content = await fs.readFile(file, "utf8");
  return content
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

async function writeJsonlAtomic(file, entries) {
  const temporary = `${file}.tmp`;
  const body = entries.length ? `${entries.map((entry) => JSON.stringify(entry)).join("\n")}\n` : "";
  await fs.writeFile(temporary, body, "utf8");
  await fs.rename(temporary, file);
}

function redactPayloadForIndex(event) {
  return {
    ...event,
    payloadPreview: event.payload.slice(0, 160),
    payload: undefined
  };
}

function normalizeOutboxEntry(entry) {
  const payloadStored = typeof entry.payload === "string" && entry.payload.length > 0;
  const status = !payloadStored && ["PENDING", "RETRY"].includes(entry.status)
    ? "BLOCKED"
    : entry.status ?? "PENDING";
  return {
    ...entry,
    status,
    attemptCount: Number.isInteger(entry.attemptCount) ? entry.attemptCount : 0,
    nextAttemptAt: entry.nextAttemptAt ?? entry.createdAt ?? new Date(0).toISOString(),
    lastAttemptAt: entry.lastAttemptAt ?? null,
    lastError: status === "BLOCKED" ? entry.lastError ?? "legacy_payload_unavailable" : entry.lastError ?? null,
    updatedAt: entry.updatedAt ?? entry.createdAt ?? new Date(0).toISOString()
  };
}
