import assert from "node:assert/strict";
import test from "node:test";
import {
  activateSession,
  createMediaSession,
  endSession,
  MEDIA_KIND,
  MEDIA_SESSION_STATUS,
  validateMediaRequest,
  VIDEO_TRANSPORT_POLICY
} from "../src/media-policy.js";

test("rejects media over LoRa", () => {
  const result = validateMediaRequest({
    kind: MEDIA_KIND.PTT_AUDIO,
    operatorId: "operator-1",
    transportType: "LORA"
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "media_not_allowed_over_lora");
});

test("accepts video signaling over ip", () => {
  const result = validateMediaRequest({
    kind: MEDIA_KIND.VIDEO_CALL,
    operatorId: "operator-1",
    transportType: "HALOW_IP"
  });

  assert.equal(result.ok, true);
});

test("defines hardened video transport policy", () => {
  assert.equal(VIDEO_TRANSPORT_POLICY.primaryTransport, "HALOW_IP");
  assert.equal(VIDEO_TRANSPORT_POLICY.backupTransport, "LORA_CONTROL_ONLY");
  assert.equal(VIDEO_TRANSPORT_POLICY.mediaPlaneActive, false);
  assert.ok(VIDEO_TRANSPORT_POLICY.allowedMediaTransports.includes("HALOW_IP"));
  assert.ok(VIDEO_TRANSPORT_POLICY.disallowedMediaTransports.includes("LORA"));
  assert.ok(VIDEO_TRANSPORT_POLICY.loraFallback.includes("POSITION"));
  assert.ok(VIDEO_TRANSPORT_POLICY.safeDegradation.includes("FREEZE_LAST_FRAME"));
});

test("creates ptt signaling session and advances lifecycle", () => {
  const session = createMediaSession({
    kind: MEDIA_KIND.PTT_AUDIO,
    operatorId: "operator-1",
    transportType: "HALOW_IP"
  }, "2026-08-12T00:00:00.000Z");

  const active = activateSession(session, "2026-08-12T00:00:01.000Z");
  const ended = endSession(active, "2026-08-12T00:00:02.000Z");

  assert.equal(session.status, MEDIA_SESSION_STATUS.REQUESTED);
  assert.equal(active.status, MEDIA_SESSION_STATUS.ACTIVE);
  assert.equal(ended.status, MEDIA_SESSION_STATUS.ENDED);
});
