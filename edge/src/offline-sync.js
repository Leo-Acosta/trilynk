const RETRY_DELAYS_MS = [5_000, 30_000, 120_000, 600_000, 1_800_000, 3_600_000];

export class OfflineSyncService {
  constructor({ store, transport = null, now = () => new Date(), maxAttempts = 8 } = {}) {
    if (!store) throw new Error("store is required");
    this.store = store;
    this.transport = transport;
    this.now = now;
    this.maxAttempts = maxAttempts;
    this.inFlight = null;
    this.scheduler = null;
  }

  async status() {
    const transport = this.transport?.status ? await this.transport.status() : null;
    const centralReady = Boolean(this.transport) && (this.transport.isReady?.() ?? true);
    return {
      mode: !this.transport ? "LOCAL_ONLY" : centralReady ? "CENTRAL_READY" : "CENTRAL_NOT_READY",
      centralConfigured: Boolean(this.transport),
      centralReady,
      schedulerActive: Boolean(this.scheduler),
      transport,
      inFlight: Boolean(this.inFlight),
      summary: await this.store.outboxSummary(this.now()),
      generatedAt: this.now().toISOString()
    };
  }

  startScheduler({ intervalMs = 15_000, actor = "system:auto-sync", onRun = null } = {}) {
    if (this.scheduler || !this.transport || !(this.transport.isReady?.() ?? true)) return false;
    const delay = Math.max(1_000, Math.min(300_000, Number(intervalMs) || 15_000));
    this.scheduler = setInterval(() => {
      this.run({ actor }).then((result) => onRun?.(result)).catch(() => {});
    }, delay);
    this.scheduler.unref?.();
    return true;
  }

  stopScheduler() {
    if (!this.scheduler) return false;
    clearInterval(this.scheduler);
    this.scheduler = null;
    return true;
  }

  async run({ actor = "system", limit = 20 } = {}) {
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.performRun({ actor, limit });
    try {
      return await this.inFlight;
    } finally {
      this.inFlight = null;
    }
  }

  async performRun({ actor, limit }) {
    if (!this.transport) return { ok: false, error: "central_not_configured", ...(await this.status()) };
    if (!(this.transport.isReady?.() ?? true)) return { ok: false, error: "central_not_ready", ...(await this.status()) };
    const now = this.now();
    const candidates = (await this.store.listOutbox())
      .filter((entry) => ["PENDING", "RETRY"].includes(entry.status))
      .filter((entry) => Date.parse(entry.nextAttemptAt ?? entry.createdAt) <= now.getTime())
      .slice(0, Math.max(1, Math.min(100, Number(limit) || 20)));
    const results = [];
    for (const entry of candidates) results.push(await this.deliver(entry, actor));
    return { ok: true, processed: results.length, results, ...(await this.status()) };
  }

  async deliver(entry, actor) {
    const attemptedAt = this.now().toISOString();
    if (!entry.payload) {
      return this.store.updateOutboxEntry(entry.id, (current) => ({
        ...current,
        status: "BLOCKED",
        lastError: "legacy_payload_unavailable",
        lastAttemptAt: attemptedAt,
        updatedAt: attemptedAt,
        updatedBy: actor
      }));
    }
    try {
      const receipt = await this.transport.send({
        idempotencyKey: entry.id,
        eventId: entry.eventId,
        payload: entry.payload,
        contentType: entry.contentType,
        baseRevision: entry.baseRevision
      });
      if (receipt?.conflict) {
        return this.store.updateOutboxEntry(entry.id, (current) => ({
          ...current,
          status: "CONFLICT",
          attemptCount: (current.attemptCount ?? 0) + 1,
          lastAttemptAt: attemptedAt,
          lastError: "remote_revision_conflict",
          remoteRevision: receipt.remoteRevision ?? null,
          updatedAt: attemptedAt,
          updatedBy: actor
        }));
      }
      return this.store.updateOutboxEntry(entry.id, (current) => ({
        ...current,
        status: "DELIVERED",
        attemptCount: (current.attemptCount ?? 0) + 1,
        lastAttemptAt: attemptedAt,
        lastError: null,
        receipt: receipt ?? { accepted: true },
        deliveredAt: attemptedAt,
        updatedAt: attemptedAt,
        updatedBy: actor
      }));
    } catch (error) {
      return this.store.updateOutboxEntry(entry.id, (current) => {
        const attemptCount = (current.attemptCount ?? 0) + 1;
        const failed = attemptCount >= this.maxAttempts;
        return {
          ...current,
          status: failed ? "FAILED" : "RETRY",
          attemptCount,
          lastAttemptAt: attemptedAt,
          nextAttemptAt: new Date(this.now().getTime() + retryDelay(attemptCount)).toISOString(),
          lastError: safeError(error),
          updatedAt: attemptedAt,
          updatedBy: actor
        };
      });
    }
  }

  async retry(id, { actor = "system" } = {}) {
    const entries = await this.store.listOutbox();
    const current = entries.find((entry) => entry.id === id);
    if (!current) return { ok: false, error: "outbox_entry_not_found" };
    if (!current.payload) return { ok: false, error: "payload_unavailable" };
    if (!["FAILED", "RETRY"].includes(current.status)) return { ok: false, error: "entry_not_retryable" };
    return this.store.updateOutboxEntry(id, (entry) => {
      const now = this.now().toISOString();
      return { ...entry, status: "PENDING", nextAttemptAt: now, lastError: null, updatedAt: now, updatedBy: actor };
    });
  }

  async resolveConflict(id, strategy, { actor = "system" } = {}) {
    if (!['KEEP_LOCAL', 'ACCEPT_REMOTE'].includes(strategy)) return { ok: false, error: "invalid_conflict_strategy" };
    const entries = await this.store.listOutbox();
    const current = entries.find((entry) => entry.id === id);
    if (!current) return { ok: false, error: "outbox_entry_not_found" };
    if (current.status !== "CONFLICT") return { ok: false, error: "entry_not_in_conflict" };
    return this.store.updateOutboxEntry(id, (entry) => {
      const now = this.now().toISOString();
      return strategy === "KEEP_LOCAL"
        ? { ...entry, status: "PENDING", baseRevision: entry.remoteRevision, nextAttemptAt: now, resolution: strategy, updatedAt: now, updatedBy: actor }
        : { ...entry, status: "DELIVERED", resolution: strategy, supersededAt: now, updatedAt: now, updatedBy: actor };
    });
  }
}

function retryDelay(attemptCount) {
  return RETRY_DELAYS_MS[Math.min(Math.max(0, attemptCount - 1), RETRY_DELAYS_MS.length - 1)];
}

function safeError(error) {
  return String(error?.message ?? "sync_failed").slice(0, 160);
}
