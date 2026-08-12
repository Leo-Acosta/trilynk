import fs from "node:fs/promises";
import path from "node:path";

export class JsonlStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.eventsFile = path.join(dataDir, "events.jsonl");
    this.outboxFile = path.join(dataDir, "outbox.jsonl");
  }

  async init() {
    await fs.mkdir(this.dataDir, { recursive: true });
    await touch(this.eventsFile);
    await touch(this.outboxFile);
  }

  async listEvents() {
    return readJsonl(this.eventsFile);
  }

  async listOutbox() {
    return readJsonl(this.outboxFile);
  }

  async hasEvent(hash) {
    const events = await this.listEvents();
    return events.some((event) => event.hash === hash);
  }

  async appendEvent(event, outboxEntry) {
    if (await this.hasEvent(event.hash)) {
      return { stored: false, duplicate: true };
    }
    await fs.appendFile(this.eventsFile, `${JSON.stringify(redactPayloadForIndex(event))}\n`, "utf8");
    await fs.appendFile(this.outboxFile, `${JSON.stringify(outboxEntry)}\n`, "utf8");
    return { stored: true, duplicate: false };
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

function redactPayloadForIndex(event) {
  return {
    ...event,
    payloadPreview: event.payload.slice(0, 160),
    payload: undefined
  };
}
