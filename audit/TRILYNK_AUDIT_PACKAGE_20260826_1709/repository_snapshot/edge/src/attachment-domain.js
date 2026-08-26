import crypto from "node:crypto";

export const ATTACHMENT_CONTRACT_VERSION = "secure-attachment-v1";
export const ATTACHMENT_MAX_BYTES = 50 * 1024 * 1024;
export const ATTACHMENT_DEFAULT_CHUNK_BYTES = 128 * 1024;
export const ATTACHMENT_MAX_CHUNK_BYTES = 192 * 1024;

export function planAttachmentDelivery({ communications, requestedTransport = null } = {}) {
  if (String(requestedTransport ?? "").toUpperCase() === "LORA") {
    return { ok: false, error: "files_forbidden_over_lora", route: communications?.routes?.FILE ?? null };
  }
  const route = communications?.routes?.FILE ?? {
    payload: "FILE",
    status: "OUTBOX",
    primary: null,
    fallback: ["HALOW_IP", "BACKHAUL_IP"],
    semanticMode: "DURABLE_OUTBOX",
    reasons: ["communications_not_assessed"],
    limitations: ["no_lora"]
  };
  if (route.primary === "LORA") return { ok: false, error: "files_forbidden_over_lora", route };
  return {
    ok: true,
    delivery: {
      state: "LOCAL_FILE_QUEUED",
      routeStatus: route.status,
      primary: route.primary,
      fallback: (route.fallback ?? []).filter((transport) => transport !== "LORA"),
      semanticMode: route.semanticMode ?? "DURABLE_OUTBOX",
      degraded: false,
      limitations: [...new Set([...(route.limitations ?? []), "no_lora", "file_receipt_pending"])]
    }
  };
}

export function createAttachmentOutboxEnvelope(attachment) {
  const payload = JSON.stringify({
    contractVersion: ATTACHMENT_CONTRACT_VERSION,
    attachmentId: attachment.id,
    messageId: attachment.messageId,
    conversationId: attachment.conversationId,
    sender: attachment.sender,
    fileName: attachment.fileName,
    mimeType: attachment.mimeType,
    sizeBytes: attachment.sizeBytes,
    sha256: attachment.sha256,
    chunkSize: attachment.chunkSize,
    chunkCount: attachment.chunkCount,
    messageKind: attachment.messageKind ?? "FILE",
    durationMs: attachment.durationMs ?? null,
    createdAt: attachment.createdAt,
    completedAt: attachment.completedAt
  });
  const hash = sha256(payload);
  const now = attachment.completedAt ?? attachment.createdAt;
  return {
    event: {
      id: `attachment-event-${attachment.id}`,
      uid: attachment.id,
      hash,
      contentType: "application/vnd.trilynk.attachment-manifest+json;version=1",
      source: "secure-attachment-local",
      receivedAt: now,
      payload
    },
    outboxEntry: {
      id: `attachment-outbox-${attachment.id}`,
      eventId: `attachment-event-${attachment.id}`,
      eventHash: hash,
      contentType: "application/vnd.trilynk.attachment-manifest+json;version=1",
      payload,
      priority: ["VOICE_NOTE", "VIDEO_MESSAGE"].includes(attachment.messageKind) ? "P2_OPERATIONAL" : "P3_FILE",
      status: "PENDING_FILE",
      attemptCount: 0,
      nextAttemptAt: now,
      lastAttemptAt: null,
      lastError: "file_transport_receipt_pending",
      receipt: null,
      createdAt: now,
      updatedAt: now
    }
  };
}

export function normalizeSha256(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalized)) throw new Error("invalid_sha256");
  return normalized;
}

export function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}
