import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";

export class InMemoryMediaSessionStore {
  constructor() {
    this.sessions = new Map();
  }

  save(session) {
    this.sessions.set(session.id, session);
    return session;
  }

  get(sessionId) {
    return this.sessions.get(sessionId) ?? null;
  }

  list() {
    return [...this.sessions.values()];
  }
}

export class PersistentMediaSessionStore extends InMemoryMediaSessionStore {
  constructor({ filePath }) {
    super();
    this.filePath = filePath;
  }

  async init() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      const content = JSON.parse(await fs.readFile(this.filePath, "utf8"));
      this.sessions = new Map((content.sessions ?? []).map((session) => [session.id, session]));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await this.saveToDisk();
    }
  }

  save(session) {
    const saved = super.save(session);
    this.saveToDisk();
    return saved;
  }

  async saveToDisk() {
    fsSync.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fsSync.writeFileSync(this.filePath, JSON.stringify({
      version: 1,
      sessions: this.list()
    }, null, 2));
  }
}
