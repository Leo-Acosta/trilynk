import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  ATTACHMENT_DEFAULT_CHUNK_BYTES,
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_CHUNK_BYTES,
  normalizeSha256,
  sha256
} from "./attachment-domain.js";

const ALLOWED_TYPES = new Map([
  ["image/jpeg", [".jpg", ".jpeg"]],
  ["image/png", [".png"]],
  ["image/webp", [".webp"]],
  ["application/pdf", [".pdf"]],
  ["text/plain", [".txt", ".log", ".csv"]],
  ["application/geo+json", [".geojson", ".json"]],
  ["application/gpx+xml", [".gpx"]],
  ["application/zip", [".zip"]],
  ["audio/webm", [".webm"]],
  ["audio/ogg", [".ogg"]],
  ["audio/mp4", [".m4a", ".mp4"]],
  ["video/webm", [".webm"]],
  ["video/mp4", [".mp4"]]
]);

export class SecureAttachmentStore {
  constructor({ rootDir }) {
    this.rootDir = path.resolve(rootDir);
  }

  async init() {
    await fs.mkdir(this.rootDir, { recursive: true });
  }

  async create(request) {
    await this.init();
    const metadata = normalizeRequest(request);
    await this.ensureCapacity(metadata.sizeBytes);
    const id = `att-${sha256(metadata.idempotencyKey).slice(0, 24)}`;
    const existing = await this.get(id);
    if (existing) {
      if (stableMetadata(existing) !== stableMetadata({ ...metadata, id })) throw new Error("attachment_idempotency_conflict");
      return { attachment: existing, duplicate: true };
    }
    const now = new Date().toISOString();
    const attachment = {
      id,
      ...metadata,
      status: "UPLOADING",
      receivedChunks: [],
      receivedBytes: 0,
      messageId: null,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      quarantineReason: null
    };
    await fs.mkdir(this.chunkDir(id), { recursive: true });
    await this.writeManifest(attachment);
    return { attachment: publicAttachment(attachment), duplicate: false };
  }

  async list({ conversationId = null } = {}) {
    await this.init();
    const entries = await fs.readdir(this.rootDir, { withFileTypes: true });
    const attachments = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !/^att-[a-f0-9]{24}$/.test(entry.name)) continue;
      const attachment = await this.get(entry.name);
      if (attachment && (!conversationId || attachment.conversationId === conversationId)) attachments.push(attachment);
    }
    return attachments.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  async get(id) {
    await this.init();
    const safeId = attachmentId(id);
    try {
      return publicAttachment(JSON.parse(await fs.readFile(this.manifestPath(safeId), "utf8")));
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
    }
  }

  async writeChunk(id, indexValue, { dataBase64, sha256: expectedHash }) {
    const safeId = attachmentId(id);
    const attachment = await this.requireMutable(safeId);
    const index = Number(indexValue);
    if (!Number.isInteger(index) || index < 0 || index >= attachment.chunkCount) throw new Error("invalid_chunk_index");
    const bytes = decodeBase64(dataBase64);
    const expectedBytes = index === attachment.chunkCount - 1
      ? attachment.sizeBytes - (attachment.chunkSize * index)
      : attachment.chunkSize;
    if (bytes.length !== expectedBytes || bytes.length > ATTACHMENT_MAX_CHUNK_BYTES) throw new Error("invalid_chunk_size");
    const actualHash = sha256(bytes);
    if (actualHash !== normalizeSha256(expectedHash)) throw new Error("chunk_sha256_mismatch");
    const chunkPath = this.chunkPath(safeId, index);
    try {
      const current = await fs.readFile(chunkPath);
      if (sha256(current) !== actualHash) throw new Error("chunk_replay_conflict");
      return { attachment, chunk: { index, sha256: actualHash, sizeBytes: bytes.length }, duplicate: true };
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    await atomicWrite(chunkPath, bytes);
    const manifest = await this.readManifest(safeId);
    if (!manifest.receivedChunks.includes(index)) manifest.receivedChunks.push(index);
    manifest.receivedChunks.sort((a, b) => a - b);
    manifest.receivedBytes = Math.min(manifest.sizeBytes, manifest.receivedChunks.reduce((total, chunkIndex) => total + (chunkIndex === manifest.chunkCount - 1 ? manifest.sizeBytes - manifest.chunkSize * chunkIndex : manifest.chunkSize), 0));
    manifest.updatedAt = new Date().toISOString();
    await this.writeManifest(manifest);
    return { attachment: publicAttachment(manifest), chunk: { index, sha256: actualHash, sizeBytes: bytes.length }, duplicate: false };
  }

  async complete(id) {
    const safeId = attachmentId(id);
    const attachment = await this.readManifest(safeId);
    if (attachment.status === "COMPLETE") return { attachment: publicAttachment(attachment), duplicate: true };
    if (attachment.status !== "UPLOADING") throw new Error("attachment_not_completable");
    if (attachment.receivedChunks.length !== attachment.chunkCount) throw new Error("attachment_chunks_missing");
    const temporary = `${this.contentPath(safeId)}.tmp`;
    const digest = crypto.createHash("sha256");
    await fs.writeFile(temporary, Buffer.alloc(0));
    let assembledBytes = 0;
    for (let index = 0; index < attachment.chunkCount; index += 1) {
      const chunk = await fs.readFile(this.chunkPath(safeId, index));
      digest.update(chunk);
      assembledBytes += chunk.length;
      await fs.appendFile(temporary, chunk);
    }
    const actualHash = digest.digest("hex");
    if (assembledBytes !== attachment.sizeBytes || actualHash !== attachment.sha256) {
      await fs.rm(temporary, { force: true });
      attachment.status = "QUARANTINED";
      attachment.quarantineReason = assembledBytes !== attachment.sizeBytes ? "assembled_size_mismatch" : "assembled_sha256_mismatch";
      attachment.updatedAt = new Date().toISOString();
      await this.writeManifest(attachment);
      throw new Error(attachment.quarantineReason);
    }
    await fs.rename(temporary, this.contentPath(safeId));
    attachment.status = "COMPLETE";
    attachment.completedAt = new Date().toISOString();
    attachment.updatedAt = attachment.completedAt;
    await this.writeManifest(attachment);
    return { attachment: publicAttachment(attachment), duplicate: false };
  }

  async linkMessage(id, messageId) {
    const manifest = await this.readManifest(attachmentId(id));
    manifest.messageId = String(messageId);
    manifest.updatedAt = new Date().toISOString();
    await this.writeManifest(manifest);
    return publicAttachment(manifest);
  }

  async cancel(id) {
    const attachment = await this.readManifest(attachmentId(id));
    if (attachment.status === "COMPLETE") throw new Error("completed_attachment_cannot_be_cancelled");
    await fs.rm(this.attachmentDir(attachment.id), { recursive: true, force: true });
    return { id: attachment.id, cancelled: true };
  }

  contentFile(id) {
    return this.contentPath(attachmentId(id));
  }

  async ensureCapacity(sizeBytes) {
    if (typeof fs.statfs !== "function") return;
    const stats = await fs.statfs(this.rootDir);
    const available = Number(stats.bavail) * Number(stats.bsize);
    if (Number.isFinite(available) && available < sizeBytes * 2 + 64 * 1024 * 1024) throw new Error("insufficient_attachment_storage");
  }

  async requireMutable(id) {
    const attachment = await this.readManifest(id);
    if (attachment.status !== "UPLOADING") throw new Error("attachment_not_uploading");
    return publicAttachment(attachment);
  }

  async readManifest(id) {
    return JSON.parse(await fs.readFile(this.manifestPath(id), "utf8"));
  }

  async writeManifest(attachment) {
    await atomicWrite(this.manifestPath(attachment.id), Buffer.from(`${JSON.stringify(attachment, null, 2)}\n`));
  }

  attachmentDir(id) { return path.join(this.rootDir, id); }
  chunkDir(id) { return path.join(this.attachmentDir(id), "chunks"); }
  chunkPath(id, index) { return path.join(this.chunkDir(id), `${String(index).padStart(5, "0")}.chunk`); }
  manifestPath(id) { return path.join(this.attachmentDir(id), "manifest.json"); }
  contentPath(id) { return path.join(this.attachmentDir(id), "payload.bin"); }
}

function normalizeRequest(request) {
  const fileName = safeFileName(request.fileName);
  const mimeType = String(request.mimeType ?? "").toLowerCase();
  const allowedExtensions = ALLOWED_TYPES.get(mimeType);
  if (!allowedExtensions) throw new Error("attachment_type_not_allowed");
  if (!allowedExtensions.includes(path.extname(fileName).toLowerCase())) throw new Error("attachment_extension_mismatch");
  const sizeBytes = Number(request.sizeBytes);
  if (!Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > ATTACHMENT_MAX_BYTES) throw new Error("attachment_size_out_of_range");
  const chunkSize = Math.min(ATTACHMENT_MAX_CHUNK_BYTES, Math.max(4096, Number(request.chunkSize) || ATTACHMENT_DEFAULT_CHUNK_BYTES));
  const chunkCount = Math.ceil(sizeBytes / chunkSize);
  if (chunkCount > 4096) throw new Error("attachment_chunk_count_exceeded");
  return {
    idempotencyKey: stableKey(request.idempotencyKey),
    conversationId: identifier(request.conversationId ?? "mission"),
    sender: identifier(request.sender ?? "operator-1"),
    caption: optionalText(request.caption, 160),
    messageKind: normalizeMessageKind(request.messageKind),
    durationMs: normalizeDuration(request.durationMs),
    fileName,
    mimeType,
    sizeBytes,
    sha256: normalizeSha256(request.sha256),
    chunkSize,
    chunkCount,
    requestedTransport: String(request.requestedTransport ?? "AUTO").toUpperCase(),
    delivery: request.delivery ?? null
  };
}

function publicAttachment(value) {
  return JSON.parse(JSON.stringify(value));
}

function stableMetadata(value) {
  return JSON.stringify([value.id, value.conversationId, value.sender, value.fileName, value.mimeType, value.sizeBytes, value.sha256, value.chunkSize, value.chunkCount, value.messageKind ?? "FILE", value.durationMs ?? null]);
}

function normalizeMessageKind(value) {
  const normalized = String(value ?? "FILE").toUpperCase();
  if (!["FILE", "VOICE_NOTE", "VIDEO_MESSAGE"].includes(normalized)) throw new Error("invalid_attachment_message_kind");
  return normalized;
}

function normalizeDuration(value) {
  if (value == null || value === "") return null;
  const duration = Number(value);
  if (!Number.isInteger(duration) || duration < 100 || duration > 60_000) throw new Error("invalid_media_duration");
  return duration;
}

function safeFileName(value) {
  const name = String(value ?? "").trim();
  if (!name || name.length > 120 || name !== path.basename(name) || /[\\/\0-\x1f]/.test(name) || name.startsWith(".")) throw new Error("unsafe_attachment_name");
  return name;
}

function identifier(value) {
  const normalized = String(value ?? "").trim();
  if (!/^[a-zA-Z0-9._:@-]{1,96}$/.test(normalized)) throw new Error("invalid_identifier");
  return normalized;
}

function stableKey(value) {
  const normalized = String(value ?? "").trim();
  if (!/^[a-zA-Z0-9._:@-]{8,96}$/.test(normalized)) throw new Error("invalid_idempotency_key");
  return normalized;
}

function optionalText(value, max) {
  const normalized = String(value ?? "").trim();
  if (normalized.length > max) throw new Error("attachment_caption_too_long");
  return normalized;
}

function attachmentId(value) {
  const id = String(value ?? "");
  if (!/^att-[a-f0-9]{24}$/.test(id)) throw new Error("invalid_attachment_id");
  return id;
}

function decodeBase64(value) {
  const encoded = String(value ?? "");
  if (!encoded || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error("invalid_chunk_base64");
  return Buffer.from(encoded, "base64");
}

async function atomicWrite(filePath, bytes) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(temporary, bytes, { flag: "wx" });
  await fs.rename(temporary, filePath);
}
