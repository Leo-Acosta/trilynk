import fs from "node:fs/promises";
import path from "node:path";

export class SecurityControlState {
  constructor({ filePath = null } = {}) {
    this.filePath = filePath;
    this.state = {
      missionMode: "NORMAL",
      updatedAt: new Date().toISOString(),
      updatedBy: "system",
      reason: "initial"
    };
  }

  async init() {
    if (!this.filePath) return;
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      this.state = JSON.parse(await fs.readFile(this.filePath, "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await this.save();
    }
  }

  status() {
    return { ...this.state };
  }

  async setMissionMode({ mode, updatedBy, reason }) {
    if (!["NORMAL", "LOCKED_DOWN"].includes(mode)) {
      return { ok: false, error: "invalid_mission_mode" };
    }
    this.state = {
      missionMode: mode,
      updatedAt: new Date().toISOString(),
      updatedBy,
      reason: String(reason ?? "").slice(0, 240)
    };
    await this.save();
    return { ok: true, state: this.status() };
  }

  async save() {
    if (!this.filePath) return;
    await fs.writeFile(this.filePath, JSON.stringify(this.state, null, 2));
  }
}
