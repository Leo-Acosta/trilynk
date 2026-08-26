export const LORA_MAX_PAYLOAD_BYTES = 180;

export const LORA_MESSAGE_KIND = Object.freeze({
  SOS: "SOS",
  POSITION: "POSITION",
  ALERT: "ALERT",
  ACK: "ACK",
  TELEMETRY: "TELEMETRY"
});

export function encodeLoraMessage(message) {
  const normalized = normalizeLoraMessage(message);
  const payload = JSON.stringify(normalized);
  const bytes = Buffer.byteLength(payload, "utf8");
  if (bytes > LORA_MAX_PAYLOAD_BYTES) {
    throw new Error(`LoRa payload exceeds ${LORA_MAX_PAYLOAD_BYTES} bytes`);
  }
  return payload;
}

export function decodeLoraMessage(payload) {
  if (Buffer.byteLength(payload, "utf8") > LORA_MAX_PAYLOAD_BYTES) {
    throw new Error(`LoRa payload exceeds ${LORA_MAX_PAYLOAD_BYTES} bytes`);
  }
  const parsed = JSON.parse(payload);
  return normalizeLoraMessage(parsed);
}

export function canSendOverLora(envelope) {
  if (!envelope || typeof envelope !== "object") return false;
  if (["P3_AUDIO", "P4_VIDEO", "P5_CONTROL"].includes(envelope.priority)) return false;
  if (["audio/", "video/", "image/"].some((prefix) => envelope.contentType?.startsWith(prefix))) return false;
  if (envelope.contentType === "application/octet-stream") return false;
  if (Buffer.byteLength(envelope.payload ?? "", "utf8") > LORA_MAX_PAYLOAD_BYTES) return false;
  return ["P0_EMERGENCY", "P1_POSITION"].includes(envelope.priority);
}

function normalizeLoraMessage(message) {
  if (!Object.values(LORA_MESSAGE_KIND).includes(message.kind)) {
    throw new Error("unsupported LoRa message kind");
  }
  const normalized = {
    v: 1,
    kind: message.kind,
    id: requireShortString(message.id, "id", 48),
    ts: requireShortString(message.ts, "ts", 32)
  };
  if (message.kind === LORA_MESSAGE_KIND.ACK) {
    normalized.ref = requireShortString(message.ref, "ref", 48);
    return normalized;
  }
  if (typeof message.lat !== "number" || typeof message.lon !== "number") {
    throw new Error("lat and lon are required");
  }
  normalized.lat = roundLatitude(message.lat);
  normalized.lon = roundLongitude(message.lon);
  if (message.text) normalized.text = requireShortString(message.text, "text", 48);
  return normalized;
}

function requireShortString(value, field, maxLength) {
  if (typeof value !== "string" || value.length === 0 || value.length > maxLength) {
    throw new Error(`${field} must be 1-${maxLength} chars`);
  }
  return value;
}

function roundLatitude(value) {
  if (value < -90 || value > 90) {
    throw new Error("latitude out of range");
  }
  return Math.round(value * 100000) / 100000;
}

function roundLongitude(value) {
  if (value < -180 || value > 180) {
    throw new Error("longitude out of range");
  }
  return Math.round(value * 100000) / 100000;
}
