import crypto from "node:crypto";

export const AUDIO_CALL_CONTRACT_VERSION = "audio-call-v1";
export const AUDIO_CALL_STATES = Object.freeze({
  RINGING: "RINGING",
  CONNECTING: "CONNECTING",
  ACTIVE: "ACTIVE",
  RECONNECTING: "RECONNECTING",
  ENDED: "ENDED",
  FAILED: "FAILED"
});

const SIGNAL_TYPES = new Set(["OFFER", "ANSWER", "ICE", "RENEGOTIATE", "HANGUP"]);
const MUTABLE_STATES = new Set(["CONNECTING", "ACTIVE", "RECONNECTING", "ENDED", "FAILED"]);

export class AudioCallManager {
  constructor({ clock = () => Date.now(), ringTtlMs = 45_000, sessionTtlMs = 15 * 60_000, maxSignals = 256 } = {}) {
    this.clock = clock;
    this.ringTtlMs = ringTtlMs;
    this.sessionTtlMs = sessionTtlMs;
    this.maxSignals = maxSignals;
    this.calls = new Map();
    this.idempotency = new Map();
  }

  create({ callerId, targetId, transportType, idempotencyKey } = {}) {
    this.expire();
    const caller = identifier(callerId, "invalid_caller_id");
    const target = identifier(targetId, "invalid_target_id");
    if (caller === target) return failure("caller_and_target_must_differ");
    const transport = String(transportType ?? "").toUpperCase();
    if (transport === "LORA") return failure("media_not_allowed_over_lora");
    if (!["HALOW_IP", "BACKHAUL"].includes(transport)) return failure("audio_call_requires_ip_transport");
    const stableKey = key(idempotencyKey);
    const existingId = this.idempotency.get(`${caller}:${stableKey}`);
    if (existingId && this.calls.has(existingId)) return { ok: true, duplicate: true, call: this.view(this.calls.get(existingId), caller) };
    const now = this.clock();
    const call = {
      id: `call-${crypto.randomUUID()}`,
      callerId: caller,
      targetId: target,
      transportType: transport,
      state: AUDIO_CALL_STATES.RINGING,
      createdAt: iso(now),
      updatedAt: iso(now),
      expiresAtMs: now + this.ringTtlMs,
      signals: [],
      nextSequence: 1,
      metrics: null,
      encryption: { protocol: "DTLS-SRTP", browserManaged: true, validated: false },
      mediaPlane: "WEBRTC_PENDING"
    };
    this.calls.set(call.id, call);
    this.idempotency.set(`${caller}:${stableKey}`, call.id);
    return { ok: true, duplicate: false, call: this.view(call, caller) };
  }

  list(actorId) {
    this.expire();
    const actor = identifier(actorId, "invalid_actor_id");
    return [...this.calls.values()].filter((call) => participant(call, actor)).map((call) => this.view(call, actor));
  }

  get(callId, actorId) {
    this.expire();
    const actor = identifier(actorId, "invalid_actor_id");
    const call = this.calls.get(String(callId));
    if (!call || !participant(call, actor)) return null;
    return this.view(call, actor);
  }

  signal(callId, actorId, input = {}) {
    this.expire();
    const actor = identifier(actorId, "invalid_actor_id");
    const call = this.calls.get(String(callId));
    if (!call) return failure("call_not_found");
    if (!participant(call, actor)) return failure("call_participant_required");
    if ([AUDIO_CALL_STATES.ENDED, AUDIO_CALL_STATES.FAILED].includes(call.state)) return failure("call_is_terminal");
    const type = String(input.type ?? "").toUpperCase();
    if (!SIGNAL_TYPES.has(type)) return failure("invalid_signal_type");
    if (type === "OFFER" && actor !== call.callerId) return failure("offer_requires_caller");
    if (type === "ANSWER" && actor !== call.targetId) return failure("answer_requires_target");
    const payload = sanitizeSignalPayload(type, input.payload);
    const duplicate = call.signals.find((entry) => entry.clientSignalId === input.clientSignalId && entry.from === actor);
    if (duplicate) return { ok: true, duplicate: true, signal: { ...duplicate } };
    const now = this.clock();
    const signal = {
      sequence: call.nextSequence++,
      clientSignalId: key(input.clientSignalId),
      type,
      from: actor,
      to: actor === call.callerId ? call.targetId : call.callerId,
      payload,
      createdAt: iso(now)
    };
    call.signals.push(signal);
    if (call.signals.length > this.maxSignals) call.signals.splice(0, call.signals.length - this.maxSignals);
    call.updatedAt = iso(now);
    call.expiresAtMs = now + this.sessionTtlMs;
    if (type === "ANSWER") call.state = AUDIO_CALL_STATES.CONNECTING;
    if (type === "HANGUP") {
      call.state = AUDIO_CALL_STATES.ENDED;
      call.endedReason = "participant_hangup";
    }
    return { ok: true, duplicate: false, signal: { ...signal }, call: this.view(call, actor) };
  }

  signals(callId, actorId, after = 0) {
    const call = this.calls.get(String(callId));
    const actor = identifier(actorId, "invalid_actor_id");
    if (!call || !participant(call, actor)) return null;
    const cursor = Math.max(0, Number(after) || 0);
    return call.signals.filter((entry) => entry.to === actor && entry.sequence > cursor).map((entry) => ({ ...entry }));
  }

  updateState(callId, actorId, input = {}) {
    this.expire();
    const actor = identifier(actorId, "invalid_actor_id");
    const call = this.calls.get(String(callId));
    if (!call) return failure("call_not_found");
    if (!participant(call, actor)) return failure("call_participant_required");
    const state = String(input.state ?? "").toUpperCase();
    if (!MUTABLE_STATES.has(state)) return failure("invalid_call_state");
    const negotiated = call.signals.some((signal) => signal.type === "OFFER") && call.signals.some((signal) => signal.type === "ANSWER");
    if ([AUDIO_CALL_STATES.CONNECTING, AUDIO_CALL_STATES.ACTIVE].includes(state) && !negotiated) return failure("call_negotiation_incomplete");
    if (state === AUDIO_CALL_STATES.RECONNECTING && ![AUDIO_CALL_STATES.CONNECTING, AUDIO_CALL_STATES.ACTIVE, AUDIO_CALL_STATES.RECONNECTING].includes(call.state)) {
      return failure("call_not_connected");
    }
    const now = this.clock();
    call.state = state;
    call.updatedAt = iso(now);
    call.expiresAtMs = now + this.sessionTtlMs;
    call.metrics = sanitizeMetrics(input.metrics);
    call.encryption.validated = negotiated && state === AUDIO_CALL_STATES.ACTIVE && input.encryptionValidated === true;
    call.mediaPlane = call.encryption.validated ? "WEBRTC_ACTIVE" : state === AUDIO_CALL_STATES.ACTIVE ? "WEBRTC_UNVERIFIED" : `WEBRTC_${state}`;
    if ([AUDIO_CALL_STATES.ENDED, AUDIO_CALL_STATES.FAILED].includes(state)) call.endedReason = String(input.reason ?? state.toLowerCase()).slice(0, 80);
    return { ok: true, call: this.view(call, actor) };
  }

  expire() {
    const now = this.clock();
    for (const call of this.calls.values()) {
      if (![AUDIO_CALL_STATES.ENDED, AUDIO_CALL_STATES.FAILED].includes(call.state) && now >= call.expiresAtMs) {
        const previousState = call.state;
        call.state = AUDIO_CALL_STATES.FAILED;
        call.updatedAt = iso(now);
        call.endedReason = previousState === AUDIO_CALL_STATES.RINGING ? "ring_timeout" : "signaling_timeout";
        call.mediaPlane = "WEBRTC_FAILED";
      }
    }
  }

  view(call, actor) {
    return {
      contractVersion: AUDIO_CALL_CONTRACT_VERSION,
      id: call.id,
      callerId: call.callerId,
      targetId: call.targetId,
      peerId: actor === call.callerId ? call.targetId : call.callerId,
      direction: actor === call.callerId ? "OUTGOING" : "INCOMING",
      transportType: call.transportType,
      state: call.state,
      createdAt: call.createdAt,
      updatedAt: call.updatedAt,
      mediaPlane: call.mediaPlane,
      encryption: { ...call.encryption },
      metrics: call.metrics ? { ...call.metrics } : null,
      endedReason: call.endedReason ?? null
    };
  }
}

function participant(call, actor) { return call.callerId === actor || call.targetId === actor; }
function failure(error) { return { ok: false, error }; }
function iso(value) { return new Date(value).toISOString(); }
function identifier(value, error) {
  const normalized = String(value ?? "").trim();
  if (!/^[a-zA-Z0-9._:@-]{1,96}$/.test(normalized)) throw new Error(error);
  return normalized;
}
function key(value) {
  const normalized = String(value ?? "").trim();
  if (!/^[a-zA-Z0-9._:@-]{8,128}$/.test(normalized)) throw new Error("invalid_idempotency_key");
  return normalized;
}
function sanitizeSignalPayload(type, payload) {
  if (type === "HANGUP") return null;
  const text = JSON.stringify(payload ?? null);
  if (Buffer.byteLength(text, "utf8") > 64 * 1024) throw new Error("signal_payload_too_large");
  const parsed = JSON.parse(text);
  if (["OFFER", "ANSWER"].includes(type) && !["offer", "answer"].includes(parsed?.type)) throw new Error("invalid_sdp_payload");
  if (type === "ICE" && typeof parsed?.candidate !== "string") throw new Error("invalid_ice_payload");
  return parsed;
}
function sanitizeMetrics(input) {
  if (!input || typeof input !== "object") return null;
  const result = {};
  for (const field of ["rttMs", "jitterMs", "packetLossPercent", "bitrateKbps", "audioLevel"]) {
    const value = Number(input[field]);
    result[field] = Number.isFinite(value) && value >= 0 ? Math.min(value, 1_000_000) : null;
  }
  return result;
}
