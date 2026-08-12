import crypto from "node:crypto";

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

function round(value) {
  return Math.round(value * 100000) / 100000;
}
