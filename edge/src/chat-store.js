import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";

export class InMemoryChatStore {
  constructor() {
    this.messages = [];
  }

  add({
    sender = "operator-1",
    text,
    channel = "mission",
    priority = "P2_OPERATIONAL",
    kind = "TEXT",
    transport = "HALOW_IP",
    attachment = null
  }) {
    if (typeof text !== "string" || text.trim().length === 0 || text.length > 500) {
      throw new Error("message text must be 1-500 chars");
    }
    if (!["TEXT", "AUDIO_SIGNAL", "VOICE_NOTE", "VIDEO_SIGNAL", "VIDEO_MESSAGE", "FILE", "SYSTEM"].includes(kind)) {
      throw new Error("unsupported message kind");
    }
    if (["AUDIO_SIGNAL", "VOICE_NOTE", "VIDEO_SIGNAL", "VIDEO_MESSAGE", "FILE"].includes(kind) && transport === "LORA") {
      throw new Error("audio and video cannot use lora");
    }
    const message = {
      id: `chat-${crypto.randomUUID()}`,
      channel,
      sender,
      kind,
      text: text.trim(),
      priority,
      transport,
      status: "SENT_LOCAL",
      attachment,
      createdAt: new Date().toISOString()
    };
    this.messages.push(message);
    return message;
  }

  list({ channel = null, kind = null } = {}) {
    return [...this.messages]
      .filter((message) => channel == null || message.channel === channel)
      .filter((message) => kind == null || message.kind === kind)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
}

export class PersistentChatStore extends InMemoryChatStore {
  constructor({ filePath }) {
    super();
    this.filePath = filePath;
  }

  async init() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await touch(this.filePath);
    this.messages = await readJsonl(this.filePath);
  }

  add(request) {
    const message = super.add(request);
    fsSync.appendFileSync(this.filePath, `${JSON.stringify(message)}\n`, "utf8");
    return message;
  }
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
