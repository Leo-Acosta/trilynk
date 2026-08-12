import crypto from "node:crypto";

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
    if (!["TEXT", "AUDIO_SIGNAL", "VIDEO_SIGNAL", "SYSTEM"].includes(kind)) {
      throw new Error("unsupported message kind");
    }
    if (["AUDIO_SIGNAL", "VIDEO_SIGNAL"].includes(kind) && transport === "LORA") {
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
