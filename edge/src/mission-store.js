import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";

export class InMemoryMissionStore {
  constructor() {
    this.records = [];
  }

  add({ label, lat, lon, source = "manual", note = "", type = "MARKER", priority = "NORMAL" }) {
    if (typeof label !== "string" || label.trim().length === 0 || label.length > 80) {
      throw new Error("record label must be 1-80 chars");
    }
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      throw new Error("invalid latitude");
    }
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      throw new Error("invalid longitude");
    }
    if (!["MARKER", "GPS", "OBSERVATION", "HAZARD", "AIR"].includes(type)) {
      throw new Error("unsupported mission record type");
    }
    const record = {
      id: `mission-${crypto.randomUUID()}`,
      label: label.trim(),
      type,
      priority,
      lat: round(lat),
      lon: round(lon),
      source,
      note: String(note).slice(0, 180),
      createdAt: new Date().toISOString()
    };
    this.records.push(record);
    return record;
  }

  list({ type = null } = {}) {
    return [...this.records]
      .filter((record) => type == null || record.type === type)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
}

export class PersistentMissionStore extends InMemoryMissionStore {
  constructor({ filePath }) {
    super();
    this.filePath = filePath;
  }

  async init() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await touch(this.filePath);
    this.records = await readJsonl(this.filePath);
  }

  add(request) {
    const record = super.add(request);
    fsSync.appendFileSync(this.filePath, `${JSON.stringify(record)}\n`, "utf8");
    return record;
  }
}

function round(value) {
  return Math.round(value * 100000) / 100000;
}

async function touch(filePath) {
  const handle = await fs.open(filePath, "a");
  await handle.close();
}

async function readJsonl(filePath) {
  const content = await fs.readFile(filePath, "utf8");
  return content
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}
