import crypto from "node:crypto";

export const EVENT_CONTENT_TYPE = "application/cot+xml";

export function nowIso() {
  return new Date().toISOString();
}

export function sha256(value) {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function extractCotUid(xml) {
  const match = xml.match(/<event\b[^>]*\buid\s*=\s*["']([^"']+)["']/i);
  return match?.[1] ?? null;
}

export function validateCotXml(xml) {
  if (typeof xml !== "string" || xml.trim().length === 0) {
    return { ok: false, error: "payload must be non-empty XML" };
  }
  if (xml.length > 32 * 1024) {
    return { ok: false, error: "payload exceeds 32 KiB" };
  }
  if (/<!DOCTYPE/i.test(xml)) {
    return { ok: false, error: "DOCTYPE is not allowed" };
  }
  if (!/<event\b/i.test(xml) || !/<point\b/i.test(xml)) {
    return { ok: false, error: "minimal CoT event and point elements are required" };
  }
  return { ok: true };
}

export function createStoredEvent({ payload, source = "local", receivedAt = nowIso() }) {
  const validation = validateCotXml(payload);
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  const uid = extractCotUid(payload);
  const hash = sha256(payload);
  return {
    id: uid ?? `cot-${hash.slice(0, 16)}`,
    uid,
    hash,
    contentType: EVENT_CONTENT_TYPE,
    source,
    receivedAt,
    payload
  };
}

export function createOutboxEntry(storedEvent, { baseRevision = null } = {}) {
  const createdAt = nowIso();
  return {
    id: `edge-outbox-${storedEvent.hash.slice(0, 16)}`,
    eventId: storedEvent.id,
    eventHash: storedEvent.hash,
    contentType: storedEvent.contentType,
    payload: storedEvent.payload,
    priority: "P2_OPERATIONAL",
    status: "PENDING",
    attemptCount: 0,
    nextAttemptAt: createdAt,
    lastAttemptAt: null,
    lastError: null,
    baseRevision,
    remoteRevision: null,
    receipt: null,
    createdAt,
    updatedAt: createdAt
  };
}

export function createDeliveryReceipt({ event, outboxEntry, duplicate = false, transportId = "edge-http-local" }) {
  return {
    receiptId: `receipt-${event.hash.slice(0, 16)}`,
    eventId: event.id,
    outboxId: outboxEntry.id,
    transportId,
    accepted: true,
    duplicate,
    receivedAt: event.receivedAt
  };
}
