import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createAttachmentOutboxEnvelope } from "../src/attachment-domain.js";
import { createApp } from "../src/http.js";
import { InMemoryMessagingStore } from "../src/messaging-store.js";
import { PttFloorManager } from "../src/ptt-floor.js";
import { SecurityAuditLog } from "../src/security-audit.js";
import { JsonlStore } from "../src/store.js";

test("GATE 10 grants one authenticated PTT floor and releases it safely", () => {
  let now = 1_000_000;
  const floor = new PttFloorManager({ clock: () => now, leaseMs: 10_000 });
  const granted = floor.acquire({
    operatorId: "operator-1",
    transportType: "HALOW_IP",
    idempotencyKey: "ptt-acquire-operator-1",
    requestedLeaseMs: 10_000
  });

  assert.equal(granted.ok, true);
  assert.equal(granted.floor.state, "GRANTED");
  assert.equal(granted.floor.mediaPlane, "SIGNALING_ONLY");
  assert.equal(granted.floor.audioE2eValidated, false);
  assert.equal(granted.floor.loraAllowed, false);

  now += 2_000;
  const heartbeat = floor.heartbeat({
    operatorId: "operator-1",
    leaseId: granted.lease.leaseId,
    leaseToken: granted.lease.leaseToken
  });
  assert.equal(heartbeat.ok, true);
  assert.equal(heartbeat.floor.remainingMs, 10_000);

  const released = floor.release({
    operatorId: "operator-1",
    leaseId: granted.lease.leaseId,
    leaseToken: granted.lease.leaseToken
  });
  assert.equal(released.ok, true);
  assert.equal(released.floor.state, "IDLE");
});

test("GATE 10 rejects LoRa, concurrent operators and forged leases", () => {
  const floor = new PttFloorManager();
  const lora = floor.acquire({
    operatorId: "operator-1",
    transportType: "LORA",
    idempotencyKey: "ptt-lora-operator-1"
  });
  assert.equal(lora.error, "media_not_allowed_over_lora");

  const owner = floor.acquire({
    operatorId: "operator-1",
    transportType: "BACKHAUL",
    idempotencyKey: "ptt-owner-operator-1"
  });
  const busy = floor.acquire({
    operatorId: "operator-2",
    transportType: "HALOW_IP",
    idempotencyKey: "ptt-busy-operator-2"
  });
  assert.equal(busy.error, "ptt_floor_busy");

  const forged = floor.release({
    operatorId: "operator-2",
    leaseId: owner.lease.leaseId,
    leaseToken: owner.lease.leaseToken
  });
  assert.equal(forged.error, "ptt_floor_owner_mismatch");
  assert.equal(floor.status().operatorId, "operator-1");
});

test("GATE 10 acquisition is idempotent and abandoned leases expire", () => {
  let now = 50_000;
  const floor = new PttFloorManager({ clock: () => now, leaseMs: 5_000 });
  const request = {
    operatorId: "operator-1",
    transportType: "HALOW_IP",
    idempotencyKey: "ptt-idempotent-operator-1"
  };
  const first = floor.acquire(request);
  const replay = floor.acquire(request);
  assert.equal(replay.ok, true);
  assert.equal(replay.duplicate, true);
  assert.equal(replay.lease.leaseId, first.lease.leaseId);

  now += 5_001;
  assert.equal(floor.status().state, "IDLE");
  const expired = floor.consumeExpiredTransition();
  assert.equal(expired.reason, "lease_expired");
  assert.equal(expired.operatorId, "operator-1");
});

test("GATE 10 caps continuous PTT use and enforces a short reacquisition cooldown", () => {
  let now = 100_000;
  const floor = new PttFloorManager({ clock: () => now, leaseMs: 5_000, maxHoldMs: 12_000, cooldownMs: 750 });
  const granted = floor.acquire({
    operatorId: "operator-1",
    transportType: "HALOW_IP",
    idempotencyKey: "ptt-max-hold-operator-1"
  });

  now += 4_000;
  floor.heartbeat({
    operatorId: "operator-1",
    leaseId: granted.lease.leaseId,
    leaseToken: granted.lease.leaseToken
  });
  now += 4_000;
  const heartbeat = floor.heartbeat({
    operatorId: "operator-1",
    leaseId: granted.lease.leaseId,
    leaseToken: granted.lease.leaseToken
  });
  assert.equal(heartbeat.ok, true);
  assert.equal(heartbeat.floor.remainingMs, 4_000);

  now += 4_001;
  assert.equal(floor.status().state, "IDLE");
  const blocked = floor.acquire({
    operatorId: "operator-1",
    transportType: "HALOW_IP",
    idempotencyKey: "ptt-cooldown-operator-1"
  });
  assert.equal(blocked.error, "ptt_floor_cooldown");

  now += 751;
  const recovered = floor.acquire({
    operatorId: "operator-1",
    transportType: "HALOW_IP",
    idempotencyKey: "ptt-recovered-operator-1"
  });
  assert.equal(recovered.ok, true);
});

test("GATE 10 keeps voice notes on durable IP delivery and blocks LoRa", () => {
  const messages = new InMemoryMessagingStore();
  assert.throws(() => messages.add({
    sender: "operator-1",
    text: "Nota de voz",
    kind: "VOICE_NOTE",
    transport: "LORA"
  }), /cannot use lora/);

  const message = messages.add({
    sender: "operator-1",
    text: "Nota de voz verificada",
    kind: "VOICE_NOTE",
    transport: "HALOW_IP",
    attachment: { id: "voice-1", durationMs: 4_200 }
  });
  assert.equal(message.kind, "VOICE_NOTE");
  assert.equal(message.transport, "HALOW_IP");

  const envelope = createAttachmentOutboxEnvelope({
    id: "voice-1",
    messageId: message.id,
    conversationId: "mission",
    sender: "operator-1",
    fileName: "nota.webm",
    mimeType: "audio/webm",
    sizeBytes: 1000,
    sha256: "a".repeat(64),
    chunkSize: 4096,
    chunkCount: 1,
    messageKind: "VOICE_NOTE",
    durationMs: 4_200,
    createdAt: "2026-08-22T00:00:00.000Z",
    completedAt: "2026-08-22T00:00:01.000Z"
  });
  assert.equal(envelope.outboxEntry.priority, "P2_OPERATIONAL");
  assert.match(envelope.event.payload, /VOICE_NOTE/);
});

test("GATE 10 HTTP floor lifecycle is observable and audited", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-gate10-ptt-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const store = new JsonlStore(path.join(root, "queue"));
  await store.init();
  const securityAudit = new SecurityAuditLog();
  const server = createApp({ store, securityAudit, maxBodyBytes: 32 * 1024 });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://<REDACTED_PRIVATE_IP>.1:${server.address().port}`;

  const acquiredResponse = await fetch(`${base}/v1/ptt/floor/acquire`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      operatorId: "operator-1",
      transportType: "HALOW_IP",
      idempotencyKey: "ptt-http-operator-1"
    })
  });
  const acquired = await acquiredResponse.json();
  assert.equal(acquiredResponse.status, 201);
  assert.equal(acquired.floor.state, "GRANTED");

  const status = await (await fetch(`${base}/v1/ptt/status`)).json();
  assert.equal(status.floor.operatorId, "local-test");
  assert.equal(status.floor.audioE2eValidated, false);

  const releasedResponse = await fetch(`${base}/v1/ptt/floor/release`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      operatorId: "operator-1",
      leaseId: acquired.lease.leaseId,
      leaseToken: acquired.lease.leaseToken
    })
  });
  assert.equal(releasedResponse.status, 200);
  assert.equal((await releasedResponse.json()).floor.state, "IDLE");
  assert.equal(securityAudit.query({ event: "ptt_floor_acquired", limit: 10 }).length, 1);
  assert.equal(securityAudit.query({ event: "ptt_floor_released", limit: 10 }).length, 1);
});
