import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";

export const CONVERSATION_TYPES = Object.freeze(["DIRECT", "GROUP", "ROOM"]);
export const RECEIPT_STATES = Object.freeze(["RECEIVED", "READ"]);

export class InMemoryMessagingStore {
  constructor() {
    this.messages = [];
    this.conversations = [missionRoom()];
  }

  createConversation({ id, type = "ROOM", label, members = [], createdBy = "system" } = {}) {
    const normalizedType = String(type).toUpperCase();
    if (!CONVERSATION_TYPES.includes(normalizedType)) throw new Error("unsupported conversation type");
    const normalizedMembers = uniqueIdentifiers(members, 24);
    if (normalizedType === "DIRECT" && normalizedMembers.length !== 2) throw new Error("direct conversation requires exactly 2 members");
    if (normalizedType === "GROUP" && normalizedMembers.length < 2) throw new Error("group conversation requires at least 2 members");
    const conversationId = identifier(id) ?? `conv-${crypto.randomUUID()}`;
    if (this.conversations.some((conversation) => conversation.id === conversationId)) throw new Error("conversation already exists");
    const now = new Date().toISOString();
    const conversation = {
      id: conversationId,
      type: normalizedType,
      label: requiredText(label, 80, "conversation label"),
      members: normalizedMembers,
      createdBy: identifier(createdBy) ?? "system",
      status: "ACTIVE",
      createdAt: now,
      updatedAt: now
    };
    this.conversations.push(conversation);
    return cloneConversation(conversation);
  }

  listConversations({ member = null } = {}) {
    return this.conversations
      .filter((conversation) => !member || conversation.members.length === 0 || conversation.members.includes(member))
      .map((conversation) => {
        const messages = this.messages.filter((message) => message.conversationId === conversation.id);
        return { ...cloneConversation(conversation), messageCount: messages.length, lastMessageAt: messages.at(-1)?.createdAt ?? null };
      })
      .sort((a, b) => String(b.lastMessageAt ?? b.updatedAt).localeCompare(String(a.lastMessageAt ?? a.updatedAt)));
  }

  getConversation(id) {
    return this.conversations.find((conversation) => conversation.id === id) ?? null;
  }

  add(request) {
    return this.addWithResult(request).message;
  }

  addWithResult({
    sender = "operator-1",
    text,
    channel = "mission",
    conversationId = null,
    priority = "P2_OPERATIONAL",
    kind = "TEXT",
    transport = "HALOW_IP",
    attachment = null,
    idempotencyKey = null,
    delivery = null
  }) {
    const normalizedText = requiredText(text, 500, "message text");
    if (!["TEXT", "AUDIO_SIGNAL", "VOICE_NOTE", "VIDEO_SIGNAL", "VIDEO_MESSAGE", "FILE", "SYSTEM"].includes(kind)) throw new Error("unsupported message kind");
    if (["AUDIO_SIGNAL", "VOICE_NOTE", "VIDEO_SIGNAL", "VIDEO_MESSAGE", "FILE"].includes(kind) && transport === "LORA") throw new Error("media and files cannot use lora");
    const targetId = identifier(conversationId ?? channel) ?? "mission";
    const conversation = this.getConversation(targetId);
    if (!conversation) throw new Error("conversation not found");
    const normalizedSender = identifier(sender) ?? "operator-1";
    if (conversation.members.length > 0 && !conversation.members.includes(normalizedSender)) throw new Error("sender is not a conversation member");
    const stableKey = identifier(idempotencyKey) ?? `msg-${crypto.randomUUID()}`;
    const existing = this.messages.find((message) => message.idempotencyKey === stableKey);
    if (existing) return { message: cloneMessage(existing), duplicate: true };

    const createdAt = new Date().toISOString();
    const message = {
      id: `chat-${sha256(stableKey).slice(0, 20)}`,
      idempotencyKey: stableKey,
      conversationId: conversation.id,
      channel: conversation.id,
      sender: normalizedSender,
      kind,
      text: normalizedText,
      priority,
      transport: delivery?.primary ?? transport,
      status: "SENT_LOCAL",
      delivery: normalizeDelivery(delivery, transport),
      receipts: [],
      attachment,
      createdAt
    };
    this.messages.push(message);
    conversation.updatedAt = createdAt;
    return { message: cloneMessage(message), duplicate: false };
  }

  addReceipt(messageId, { actor, state }) {
    const message = this.messages.find((candidate) => candidate.id === messageId);
    if (!message) throw new Error("message not found");
    const normalizedState = String(state).toUpperCase();
    if (!RECEIPT_STATES.includes(normalizedState)) throw new Error("unsupported receipt state");
    const normalizedActor = identifier(actor) ?? "operator-1";
    const conversation = this.getConversation(message.conversationId);
    if (conversation?.members.length > 0 && !conversation.members.includes(normalizedActor)) throw new Error("actor is not a conversation member");
    const existing = message.receipts.find((receipt) => receipt.actor === normalizedActor && receipt.state === normalizedState);
    if (existing) return { receipt: { ...existing }, duplicate: true, message: cloneMessage(message) };
    const receipt = { actor: normalizedActor, state: normalizedState, createdAt: new Date().toISOString() };
    message.receipts.push(receipt);
    return { receipt: { ...receipt }, duplicate: false, message: cloneMessage(message) };
  }

  list({ channel = null, conversationId = null, kind = null, member = null } = {}) {
    const targetId = conversationId ?? channel;
    const visible = member ? new Set(this.listConversations({ member }).map((conversation) => conversation.id)) : null;
    return this.messages
      .filter((message) => targetId == null || message.conversationId === targetId)
      .filter((message) => kind == null || message.kind === kind)
      .filter((message) => !visible || visible.has(message.conversationId))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(cloneMessage);
  }
}

export class PersistentMessagingStore extends InMemoryMessagingStore {
  constructor({ filePath, conversationsFilePath = null }) {
    super();
    this.filePath = filePath;
    this.conversationsFilePath = conversationsFilePath ?? path.join(path.dirname(filePath), "conversations.json");
  }

  async init() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await touch(this.filePath);
    this.messages = (await readJsonl(this.filePath)).map(normalizeStoredMessage);
    try {
      const stored = JSON.parse(await fs.readFile(this.conversationsFilePath, "utf8"));
      this.conversations = Array.isArray(stored) && stored.length ? stored : [missionRoom()];
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      this.conversations = [missionRoom()];
    }
    for (const message of this.messages) {
      if (!this.getConversation(message.conversationId)) this.conversations.push(legacyRoom(message.conversationId));
    }
    this.persistConversations();
  }

  createConversation(request) {
    const conversation = super.createConversation(request);
    this.persistConversations();
    return conversation;
  }

  addWithResult(request) {
    const result = super.addWithResult(request);
    if (!result.duplicate) {
      fsSync.appendFileSync(this.filePath, `${JSON.stringify(result.message)}\n`, "utf8");
      this.persistConversations();
    }
    return result;
  }

  addReceipt(messageId, request) {
    const result = super.addReceipt(messageId, request);
    if (!result.duplicate) writeJsonlSync(this.filePath, this.messages);
    return result;
  }

  persistConversations() {
    fsSync.writeFileSync(this.conversationsFilePath, `${JSON.stringify(this.conversations, null, 2)}\n`, "utf8");
  }
}

function missionRoom() {
  const now = new Date().toISOString();
  return { id: "mission", type: "ROOM", label: "Mision general", members: [], createdBy: "system", status: "ACTIVE", createdAt: now, updatedAt: now };
}

function legacyRoom(id) {
  const now = new Date().toISOString();
  return { id, type: "ROOM", label: id, members: [], createdBy: "migration", status: "ACTIVE", createdAt: now, updatedAt: now };
}

function normalizeStoredMessage(message) {
  const conversationId = identifier(message.conversationId ?? message.channel) ?? "mission";
  return {
    ...message,
    conversationId,
    channel: conversationId,
    idempotencyKey: identifier(message.idempotencyKey) ?? message.id,
    delivery: normalizeDelivery(message.delivery, message.transport),
    receipts: Array.isArray(message.receipts) ? message.receipts : []
  };
}

function normalizeDelivery(delivery, transport) {
  return {
    state: delivery?.state ?? "LOCAL_QUEUED",
    routeStatus: delivery?.routeStatus ?? "UNVERIFIED",
    primary: delivery?.primary ?? transport ?? null,
    fallback: Array.isArray(delivery?.fallback) ? delivery.fallback : [],
    semanticMode: delivery?.semanticMode ?? "FULL",
    degraded: delivery?.degraded === true,
    transmittedText: delivery?.transmittedText ?? null,
    originalTextSha256: delivery?.originalTextSha256 ?? null,
    limitations: Array.isArray(delivery?.limitations) ? delivery.limitations : [],
    outboxId: delivery?.outboxId ?? null
  };
}

function cloneConversation(conversation) {
  return { ...conversation, members: [...conversation.members] };
}

function cloneMessage(message) {
  return { ...message, delivery: { ...message.delivery, fallback: [...message.delivery.fallback], limitations: [...message.delivery.limitations] }, receipts: [...message.receipts] };
}

function requiredText(value, max, label) {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > max) throw new Error(`${label} must be 1-${max} chars`);
  return value.trim();
}

function identifier(value) {
  const normalized = String(value ?? "").trim();
  return /^[a-zA-Z0-9._:@-]{1,96}$/.test(normalized) ? normalized : null;
}

function uniqueIdentifiers(values, max) {
  if (!Array.isArray(values)) throw new Error("members must be an array");
  const result = [...new Set(values.map(identifier).filter(Boolean))];
  if (result.length > max) throw new Error(`members exceed ${max}`);
  return result;
}

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

async function touch(filePath) {
  const handle = await fs.open(filePath, "a");
  await handle.close();
}

async function readJsonl(filePath) {
  const content = await fs.readFile(filePath, "utf8");
  return content.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
}

function writeJsonlSync(filePath, entries) {
  const temporary = `${filePath}.tmp`;
  const body = entries.length ? `${entries.map((entry) => JSON.stringify(entry)).join("\n")}\n` : "";
  fsSync.writeFileSync(temporary, body, "utf8");
  fsSync.renameSync(temporary, filePath);
}
