import assert from "node:assert/strict";
import test from "node:test";
import {
  canSendOverLora,
  decodeLoraMessage,
  encodeLoraMessage,
  LORA_MAX_PAYLOAD_BYTES,
  LORA_MESSAGE_KIND
} from "../src/lora-codec.js";

test("encodes and decodes compact SOS", () => {
  const encoded = encodeLoraMessage({
    kind: LORA_MESSAGE_KIND.SOS,
    id: "sos-1",
    ts: "2026-08-11T12:00:00Z",
    lat: <REDACTED_COORDINATE>,
    lon: <REDACTED_COORDINATE>,
    text: "SOS"
  });

  assert.ok(Buffer.byteLength(encoded, "utf8") <= LORA_MAX_PAYLOAD_BYTES);
  assert.deepEqual(decodeLoraMessage(encoded), {
    v: 1,
    kind: "SOS",
    id: "sos-1",
    ts: "2026-08-11T12:00:00Z",
    lat: <REDACTED_COORDINATE>,
    lon: <REDACTED_COORDINATE>,
    text: "SOS"
  });
});

test("rejects oversized compact payload", () => {
  assert.throws(() => encodeLoraMessage({
    kind: LORA_MESSAGE_KIND.ALERT,
    id: "alert-1",
    ts: "2026-08-11T12:00:00Z",
    lat: <REDACTED_COORDINATE>,
    lon: <REDACTED_COORDINATE>,
    text: "x".repeat(200)
  }));
});

test("policy allows emergency and position only", () => {
  assert.equal(canSendOverLora(envelope("P0_EMERGENCY", "text/plain", "SOS")), true);
  assert.equal(canSendOverLora(envelope("P1_POSITION", "text/plain", "POS")), true);
  assert.equal(canSendOverLora(envelope("P2_OPERATIONAL", "application/cot+xml", "<event/>")), false);
});

test("policy rejects audio video images files and control", () => {
  assert.equal(canSendOverLora(envelope("P3_AUDIO", "audio/opus", "voice")), false);
  assert.equal(canSendOverLora(envelope("P4_VIDEO", "video/h264", "video")), false);
  assert.equal(canSendOverLora(envelope("P4_VIDEO", "image/jpeg", "photo")), false);
  assert.equal(canSendOverLora(envelope("P2_OPERATIONAL", "application/octet-stream", "file")), false);
  assert.equal(canSendOverLora(envelope("P5_CONTROL", "text/plain", "cmd")), false);
});

function envelope(priority, contentType, payload) {
  return { priority, contentType, payload };
}
