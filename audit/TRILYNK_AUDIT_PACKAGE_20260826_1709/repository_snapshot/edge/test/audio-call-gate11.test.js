import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { AudioCallManager } from "../src/audio-call-manager.js";
import { LocalAuthService } from "../src/auth.js";
import { createApp } from "../src/http.js";
import { SecurityAuditLog } from "../src/security-audit.js";
import { JsonlStore } from "../src/store.js";

test("GATE 11 creates idempotent IP-only calls and rejects LoRa or self-calls", () => {
  const calls = new AudioCallManager();
  const request = {
    callerId: "admin",
    targetId: "operator",
    transportType: "HALOW_IP",
    idempotencyKey: "call-admin-operator-0001"
  };
  const created = calls.create(request);
  const replay = calls.create(request);

  assert.equal(created.ok, true);
  assert.equal(created.call.state, "RINGING");
  assert.equal(created.call.mediaPlane, "WEBRTC_PENDING");
  assert.equal(created.call.encryption.protocol, "DTLS-SRTP");
  assert.equal(created.call.encryption.validated, false);
  assert.equal(replay.duplicate, true);
  assert.equal(replay.call.id, created.call.id);
  assert.equal(calls.create({ ...request, transportType: "LORA", idempotencyKey: "call-over-lora-0001" }).error, "media_not_allowed_over_lora");
  assert.equal(calls.create({ ...request, targetId: "admin", idempotencyKey: "call-self-admin-0001" }).error, "caller_and_target_must_differ");
});

test("GATE 11 scopes signaling to participants, deduplicates it and validates media separately", () => {
  const calls = new AudioCallManager();
  const created = calls.create({
    callerId: "admin",
    targetId: "operator",
    transportType: "BACKHAUL",
    idempotencyKey: "call-signal-scope-0001"
  });
  const callId = created.call.id;
  const offer = calls.signal(callId, "admin", {
    type: "OFFER",
    clientSignalId: "signal-offer-admin-0001",
    payload: { type: "offer", sdp: "v=0\r\n" }
  });
  const duplicate = calls.signal(callId, "admin", {
    type: "OFFER",
    clientSignalId: "signal-offer-admin-0001",
    payload: { type: "offer", sdp: "v=0\r\n" }
  });

  assert.equal(offer.ok, true);
  assert.equal(duplicate.duplicate, true);
  assert.equal(calls.signals(callId, "operator", 0).length, 1);
  assert.equal(calls.signals(callId, "intruder", 0), null);
  assert.equal(calls.signal(callId, "intruder", {
    type: "ICE",
    clientSignalId: "signal-ice-intruder-0001",
    payload: { candidate: "candidate:1" }
  }).error, "call_participant_required");

  const premature = calls.updateState(callId, "admin", { state: "ACTIVE", encryptionValidated: true });
  assert.equal(premature.error, "call_negotiation_incomplete");
  const answer = calls.signal(callId, "operator", {
    type: "ANSWER",
    clientSignalId: "signal-answer-operator-0001",
    payload: { type: "answer", sdp: "v=0\r\n" }
  });
  assert.equal(answer.ok, true);

  const active = calls.updateState(callId, "operator", {
    state: "ACTIVE",
    encryptionValidated: true,
    metrics: { rttMs: 42, jitterMs: 8, packetLossPercent: 0.4, bitrateKbps: 31, audioLevel: 0.25 }
  });
  assert.equal(active.call.mediaPlane, "WEBRTC_ACTIVE");
  assert.equal(active.call.encryption.validated, true);
  assert.equal(active.call.metrics.rttMs, 42);
});

test("GATE 11 expires unanswered calls with an explicit ring timeout", () => {
  let now = 1_000;
  const calls = new AudioCallManager({ clock: () => now, ringTtlMs: 2_000 });
  const created = calls.create({
    callerId: "admin",
    targetId: "operator",
    transportType: "HALOW_IP",
    idempotencyKey: "call-ring-timeout-0001"
  });

  now += 2_001;
  const expired = calls.get(created.call.id, "admin");
  assert.equal(expired.state, "FAILED");
  assert.equal(expired.endedReason, "ring_timeout");
});

test("GATE 11 authenticates the full offer-answer exchange and audits encryption evidence", async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-audio-call-"));
  const store = new JsonlStore(dataDir);
  await store.init();
  const securityAudit = new SecurityAuditLog();
  const authService = new LocalAuthService({
    users: [
      { username: "admin", passphrase: "<REDACTED_SECRET>", role: "admin" },
      { username: "operator", passphrase: "<REDACTED_SECRET>", role: "operator" },
      { username: "observer", passphrase: "<REDACTED_SECRET>", role: "operator" }
    ]
  });
  const server = createApp({ store, authRequired: true, authService, securityAudit });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  const baseUrl = `http://<REDACTED_PRIVATE_IP>.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(dataDir, { recursive: true, force: true });
  });

  const admin = await login(baseUrl, "admin", "admin-pass");
  const operator = await login(baseUrl, "operator", "operator-pass");
  const observer = await login(baseUrl, "observer", "observer-pass");
  const withoutCsrf = await fetch(`${baseUrl}/v1/audio/calls`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: admin.cookie },
    body: JSON.stringify({ targetId: "operator", transportType: "HALOW_IP", idempotencyKey: "http-call-no-csrf-0001" })
  });
  assert.equal(withoutCsrf.status, 403);

  const createdResponse = await fetch(`${baseUrl}/v1/audio/calls`, {
    method: "POST",
    headers: jsonHeaders(admin),
    body: JSON.stringify({ targetId: "operator", transportType: "HALOW_IP", idempotencyKey: "http-call-admin-operator-0001" })
  });
  const created = await createdResponse.json();
  assert.equal(createdResponse.status, 201);
  assert.equal(created.call.state, "RINGING");
  const callId = created.call.id;

  const offerResponse = await fetch(`${baseUrl}/v1/audio/calls/${callId}/signals`, {
    method: "POST",
    headers: jsonHeaders(admin),
    body: JSON.stringify({ type: "OFFER", clientSignalId: "http-offer-admin-0001", payload: { type: "offer", sdp: "v=0\r\n" } })
  });
  assert.equal(offerResponse.status, 202);

  const operatorSignals = await fetch(`${baseUrl}/v1/audio/calls/${callId}/signals`, {
    headers: { cookie: operator.cookie }
  });
  assert.equal(operatorSignals.status, 200);
  assert.equal((await operatorSignals.json()).signals.length, 1);
  const observerSignals = await fetch(`${baseUrl}/v1/audio/calls/${callId}/signals`, {
    headers: { cookie: observer.cookie }
  });
  assert.equal(observerSignals.status, 404);

  const answerResponse = await fetch(`${baseUrl}/v1/audio/calls/${callId}/signals`, {
    method: "POST",
    headers: jsonHeaders(operator),
    body: JSON.stringify({ type: "ANSWER", clientSignalId: "http-answer-operator-0001", payload: { type: "answer", sdp: "v=0\r\n" } })
  });
  assert.equal(answerResponse.status, 202);

  const activeResponse = await fetch(`${baseUrl}/v1/audio/calls/${callId}/state`, {
    method: "POST",
    headers: jsonHeaders(operator),
    body: JSON.stringify({
      state: "ACTIVE",
      encryptionValidated: true,
      metrics: { rttMs: 38, jitterMs: 6, packetLossPercent: 0.2, bitrateKbps: 34, audioLevel: 0.18 }
    })
  });
  const active = await activeResponse.json();
  assert.equal(activeResponse.status, 200);
  assert.equal(active.call.mediaPlane, "WEBRTC_ACTIVE");
  assert.equal(active.call.encryption.validated, true);
  assert.equal(active.call.metrics.rttMs, 38);
  assert.ok(securityAudit.list().some((entry) => entry.event === "audio_call_requested" && entry.callId === callId));
  assert.ok(securityAudit.list().some((entry) => entry.event === "audio_call_signal_recorded" && entry.callId === callId));
  assert.ok(securityAudit.list().some((entry) => entry.event === "audio_call_state_changed" && entry.callId === callId && entry.encrypted === true));
});

async function login(baseUrl, username, passphrase) {
  const response = await fetch(`${baseUrl}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, passphrase })
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  return {
    cookie: response.headers.get("set-cookie").split(";")[0],
    csrfToken: body.session.csrfToken
  };
}

function jsonHeaders(session) {
  return {
    "content-type": "application/json",
    "x-csrf-token": session.csrfToken,
    cookie: session.cookie
  };
}
