import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import {
  evaluateOperationalEntityState,
  normalizeOperationalEntity
} from "./operational-entity-domain.js";

export class OperationalEntityStore {
  constructor({ filePath = null, historyLimit = 120, retentionDays = 7 } = {}) {
    this.filePath = filePath;
    this.historyLimit = historyLimit;
    this.retentionDays = retentionDays;
    this.entities = new Map();
    this.idempotency = new Map();
  }

  async init() {
    if (!this.filePath) return;
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      const stored = JSON.parse(await fs.readFile(this.filePath, "utf8"));
      for (const entity of stored.entities ?? []) this.entities.set(entityKey(entity), entity);
      for (const [key, value] of stored.idempotency ?? []) this.idempotency.set(key, value);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      this.persist();
    }
  }

  upsert(input, options = {}) {
    const now = options.now ?? Date.now();
    const normalized = normalizeOperationalEntity(input, { ...options, now });
    const key = entityKey(normalized);
    const idempotencyKey = normalized.observationId ? `${key}:${normalized.observationId}` : null;
    if (idempotencyKey && this.idempotency.has(idempotencyKey)) {
      return { ok: true, duplicate: true, entity: clone(this.entities.get(key)), events: [] };
    }

    const previous = this.entities.get(key) ?? null;
    if (previous && previous.type !== normalized.type) throw new Error("entity_type_immutable");
    const observation = historyObservation(normalized, now);
    const history = pruneHistory([...(previous?.history ?? []), observation], {
      limit: this.historyLimit,
      retentionDays: this.retentionDays,
      now
    });
    const entity = {
      ...previous,
      ...normalized,
      createdAt: previous?.createdAt ?? new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
      revision: (previous?.revision ?? 0) + 1,
      history
    };
    const events = [];
    if (!previous) events.push({ event: "operational_entity_created", from: null, to: entity.status });
    if (previous && previous.name !== entity.name) events.push({ event: "operational_entity_identity_changed", from: previous.name, to: entity.name });
    if (previous && previous.status !== entity.status) events.push({ event: "operational_entity_state_changed", from: previous.status, to: entity.status });
    this.entities.set(key, entity);
    if (idempotencyKey) this.idempotency.set(idempotencyKey, { key, at: entity.updatedAt });
    this.pruneIdempotency();
    this.persist();
    return { ok: true, duplicate: false, entity: clone(entity), events };
  }

  snapshot({ missionId = null, types = [], now = Date.now() } = {}) {
    const transitions = [];
    let changed = false;
    for (const [key, entity] of this.entities) {
      const status = evaluateOperationalEntityState(entity, { now });
      if (status !== entity.status) {
        transitions.push({ entityId: entity.id, missionId: entity.missionId, from: entity.status, to: status });
        this.entities.set(key, { ...entity, status, updatedAt: new Date(now).toISOString() });
        changed = true;
      }
    }
    if (changed) this.persist();
    const typeSet = new Set(types);
    const entities = [...this.entities.values()]
      .filter((entity) => !missionId || entity.missionId === missionId)
      .filter((entity) => typeSet.size === 0 || typeSet.has(entity.type))
      .sort((left, right) => right.observedAt.localeCompare(left.observedAt))
      .map((entity) => ({
        ...clone(entity),
        ageMs: Math.max(0, now - Date.parse(entity.observedAt))
      }));
    return { entities, transitions };
  }

  persist() {
    if (!this.filePath) return;
    fsSync.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.tmp`;
    fsSync.writeFileSync(temporary, JSON.stringify({
      schemaVersion: 1,
      historyLimit: this.historyLimit,
      retentionDays: this.retentionDays,
      entities: [...this.entities.values()],
      idempotency: [...this.idempotency.entries()]
    }, null, 2));
    fsSync.renameSync(temporary, this.filePath);
  }

  pruneIdempotency() {
    const entries = [...this.idempotency.entries()].slice(-512);
    this.idempotency = new Map(entries);
  }
}

function historyObservation(entity, now) {
  return {
    observationId: entity.observationId || `${entity.source}:${entity.observedAt}`,
    lat: entity.lat,
    lon: entity.lon,
    accuracy: entity.accuracy,
    observedAt: entity.observedAt,
    receivedAt: new Date(now).toISOString(),
    status: entity.status,
    source: entity.source,
    transport: entity.transport,
    heading: entity.heading,
    speed: entity.speed,
    confidence: entity.confidence
  };
}

function pruneHistory(history, { limit, retentionDays, now }) {
  const cutoff = now - retentionDays * 24 * 60 * 60 * 1000;
  return history.filter((entry) => Date.parse(entry.observedAt) >= cutoff).slice(-limit);
}

function entityKey(entity) {
  return `${entity.missionId}:${entity.id}`;
}

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}
