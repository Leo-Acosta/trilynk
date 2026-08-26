import crypto from "node:crypto";

export const MESSAGING_CONTRACT_VERSION = "messaging-local-first-v1";
export const LORA_BRIEF_TEXT_BYTES = 120;

export function planMessageDelivery({ text, kind = "TEXT", communications, allowBriefFallback = false } = {}) {
  const payloadKind = ["AUDIO_SIGNAL", "VOICE_NOTE"].includes(kind)
    ? "AUDIO_PTT"
    : ["VIDEO_SIGNAL", "VIDEO_MESSAGE"].includes(kind)
      ? "VIDEO"
      : kind === "FILE"
        ? "FILE"
        : "TEXT";
  const route = communications?.routes?.[payloadKind] ?? unavailableRoute(payloadKind);
  if (route.status === "BLOCKED") return { ok: false, error: "message_route_blocked", route };
  if (route.primary === "LORA" && payloadKind !== "TEXT") return { ok: false, error: payloadKind === "FILE" ? "files_forbidden_over_lora" : "media_forbidden_over_lora", route };

  const originalText = String(text ?? "").trim();
  const originalBytes = Buffer.byteLength(originalText, "utf8");
  let transmittedText = originalText;
  let degraded = false;
  if (route.primary === "LORA" && originalBytes > LORA_BRIEF_TEXT_BYTES) {
    if (!allowBriefFallback) {
      return { ok: false, error: "lora_brief_fallback_confirmation_required", maxBytes: LORA_BRIEF_TEXT_BYTES, originalBytes, route };
    }
    transmittedText = truncateUtf8(originalText, LORA_BRIEF_TEXT_BYTES);
    degraded = true;
  }

  return {
    ok: true,
    delivery: {
      state: "LOCAL_QUEUED",
      routeStatus: route.status,
      primary: route.primary,
      fallback: route.fallback ?? [],
      semanticMode: degraded ? "TEXT_BRIEF_CONFIRMED" : route.semanticMode,
      degraded,
      transmittedText: degraded ? transmittedText : null,
      originalTextSha256: degraded ? sha256(originalText) : null,
      limitations: route.limitations ?? []
    }
  };
}

export function createMessageOutboxEnvelope(message) {
  const payload = JSON.stringify({
    contractVersion: MESSAGING_CONTRACT_VERSION,
    messageId: message.id,
    idempotencyKey: message.idempotencyKey,
    conversationId: message.conversationId,
    sender: message.sender,
    kind: message.kind,
    priority: message.priority,
    text: message.delivery?.transmittedText ?? message.text,
    originalTextSha256: message.delivery?.originalTextSha256 ?? null,
    createdAt: message.createdAt
  });
  const hash = sha256(payload);
  const outboxId = messageOutboxId(message.idempotencyKey);
  const createdAt = message.createdAt;
  return {
    event: {
      id: message.id,
      uid: message.id,
      hash,
      contentType: "application/vnd.trilynk.message+json;version=1",
      source: "messaging-local",
      receivedAt: createdAt,
      payload
    },
    outboxEntry: {
      id: outboxId,
      eventId: message.id,
      eventHash: hash,
      contentType: "application/vnd.trilynk.message+json;version=1",
      payload,
      priority: message.priority,
      status: "PENDING",
      attemptCount: 0,
      nextAttemptAt: createdAt,
      lastAttemptAt: null,
      lastError: null,
      baseRevision: null,
      remoteRevision: null,
      receipt: null,
      createdAt,
      updatedAt: createdAt
    }
  };
}

export function messageOutboxId(idempotencyKey) {
  return `message-outbox-${sha256(idempotencyKey).slice(0, 20)}`;
}

export function createMessageIdempotencyKey({ actor, conversationId, clientNonce } = {}) {
  if (validKey(clientNonce)) return clientNonce;
  return `msg-${sha256(`${actor ?? "operator"}|${conversationId ?? "mission"}|${crypto.randomUUID()}`).slice(0, 32)}`;
}

function unavailableRoute(payload) {
  return { payload, status: "OUTBOX", primary: null, fallback: [], semanticMode: "DURABLE_OUTBOX", reasons: ["communications_not_assessed"], limitations: [] };
}

function truncateUtf8(value, maxBytes) {
  let result = "";
  for (const symbol of value) {
    if (Buffer.byteLength(result + symbol, "utf8") > maxBytes - 3) break;
    result += symbol;
  }
  return `${result.trimEnd()}...`;
}

function validKey(value) {
  return /^[a-zA-Z0-9._:@-]{8,96}$/.test(String(value ?? ""));
}

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}
