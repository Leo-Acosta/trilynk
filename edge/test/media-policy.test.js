import assert from "node:assert/strict";
import test from "node:test";
import {
  activateSession,
  createMediaSession,
  endSession,
  MEDIA_KIND,
  MEDIA_SESSION_STATUS,
  buildVideoSourceStatus,
  defaultVideoSources,
  validateMediaRequest,
  VIDEO_TRANSPORT_POLICY
} from "../src/media-policy.js";

test("keeps the injected demo source explicitly non operational", () => {
  const [source] = defaultVideoSources();
  assert.equal(source.state, "DEMO");
  assert.equal(source.origin, "TRILYNK_TEST_FIXTURE");
  assert.equal(source.mapEligible, false);
  assert.equal(source.bitrateKbps, null);
  assert.equal(source.latencyMs, null);
  assert.equal(source.localRecording, "OFF");
});

test("exposes metrics only for a current real verified camera", () => {
  const now = Date.parse("2026-08-21T12:00:10.000Z");
  const source = buildVideoSourceStatus({
    id: "camera-1",
    identity: "Camara autorizada 1",
    sourceType: "REAL",
    origin: "AUTHORIZED_ADAPTER",
    protocol: "WEBRTC",
    transport: "HALOW_IP",
    connected: true,
    observedAt: "2026-08-21T12:00:05.000Z",
    cameraEntityId: "entity-camera-1",
    encrypted: true,
    resolution: "1280x720",
    bitrateKbps: 1800,
    latencyMs: 55,
    packetLossPercent: 0.4
  }, { now });
  assert.equal(source.state, "REAL");
  assert.equal(source.mapEligible, true);
  assert.equal(source.encrypted, true);
  assert.equal(source.bitrateKbps, 1800);
});

test("degrades real video from stale to lost by evidence age", () => {
  const input = {
    id: "camera-1",
    sourceType: "REAL",
    connected: true,
    observedAt: "2026-08-21T12:00:00.000Z",
    bitrateKbps: 1800
  };
  const stale = buildVideoSourceStatus(input, { now: Date.parse("2026-08-21T12:00:20.000Z") });
  const lost = buildVideoSourceStatus(input, { now: Date.parse("2026-08-21T12:01:01.000Z") });
  assert.equal(stale.state, "STALE");
  assert.equal(lost.state, "LOST");
  assert.equal(stale.bitrateKbps, null);
  assert.equal(lost.mapEligible, false);
});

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
