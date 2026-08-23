import crypto from "node:crypto";

export const PTT_FLOOR_STATE = Object.freeze({
  IDLE: "IDLE",
  REQUESTING_FLOOR: "REQUESTING_FLOOR",
  GRANTED: "GRANTED",
  RELEASING: "RELEASING",
  FAILED: "FAILED"
});

export const PTT_FLOOR_CONTRACT_VERSION = "ptt-floor-v1";

export class PttFloorManager {
  constructor({ clock = () => Date.now(), leaseMs = 15_000, maxLeaseMs = 30_000, maxHoldMs = 120_000, cooldownMs = 750 } = {}) {
    this.clock = clock;
    this.leaseMs = leaseMs;
    this.maxLeaseMs = maxLeaseMs;
    this.maxHoldMs = maxHoldMs;
    this.cooldownMs = cooldownMs;
    this.active = null;
    this.lastTransition = null;
    this.expiredTransition = null;
    this.lastRelease = null;
  }

  status() {
    this.expireIfNeeded();
    return this.publicState();
  }

  acquire({ operatorId, transportType, idempotencyKey, requestedLeaseMs } = {}) {
    this.expireIfNeeded();
    const operator = normalizeIdentifier(operatorId, "invalid_operator_id");
    const transport = String(transportType ?? "").toUpperCase();
    const stableKey = normalizeKey(idempotencyKey);
    if (transport === "LORA") return failure("media_not_allowed_over_lora", this.publicState());
    if (!['HALOW_IP', 'BACKHAUL'].includes(transport)) return failure("ptt_requires_ip_transport", this.publicState());
    if (this.active?.idempotencyKey === stableKey && this.active.operatorId === operator) {
      return { ok: true, duplicate: true, lease: this.privateLease(), floor: this.publicState() };
    }
    if (this.active) {
      return { ok: false, error: "ptt_floor_busy", floor: this.publicState() };
    }

    const now = this.clock();
    if (this.lastRelease?.operatorId === operator && now - this.lastRelease.atMs < this.cooldownMs) {
      return failure("ptt_floor_cooldown", this.publicState());
    }
    const durationMs = clampLease(requestedLeaseMs, this.leaseMs, this.maxLeaseMs);
    this.active = {
      leaseId: `ptt-${crypto.randomUUID()}`,
      leaseToken: crypto.randomBytes(24).toString("base64url"),
      operatorId: operator,
      transportType: transport,
      idempotencyKey: stableKey,
      state: PTT_FLOOR_STATE.GRANTED,
      acquiredAt: new Date(now).toISOString(),
      heartbeatAt: new Date(now).toISOString(),
      expiresAtMs: now + durationMs,
      absoluteExpiresAtMs: now + this.maxHoldMs,
      leaseMs: durationMs
    };
    this.lastTransition = transition("IDLE", PTT_FLOOR_STATE.GRANTED, now, "floor_acquired");
    return { ok: true, duplicate: false, lease: this.privateLease(), floor: this.publicState() };
  }

  heartbeat({ operatorId, leaseId, leaseToken } = {}) {
    this.expireIfNeeded();
    const authorization = this.authorize({ operatorId, leaseId, leaseToken });
    if (!authorization.ok) return { ...authorization, floor: this.publicState() };
    const now = this.clock();
    this.active.heartbeatAt = new Date(now).toISOString();
    this.active.expiresAtMs = Math.min(now + this.active.leaseMs, this.active.absoluteExpiresAtMs);
    return { ok: true, floor: this.publicState(), lease: this.privateLease() };
  }

  release({ operatorId, leaseId, leaseToken, reason = "operator_release" } = {}) {
    this.expireIfNeeded();
    const authorization = this.authorize({ operatorId, leaseId, leaseToken });
    if (!authorization.ok) return { ...authorization, floor: this.publicState() };
    const now = this.clock();
    const released = this.publicState();
    this.lastRelease = { operatorId: this.active.operatorId, leaseId: this.active.leaseId, atMs: now };
    this.active = null;
    this.lastTransition = transition(PTT_FLOOR_STATE.GRANTED, "IDLE", now, String(reason).slice(0, 80));
    return { ok: true, released, floor: this.publicState() };
  }

  consumeExpiredTransition() {
    const transitionValue = this.expiredTransition;
    this.expiredTransition = null;
    return transitionValue;
  }

  authorize({ operatorId, leaseId, leaseToken }) {
    if (!this.active) return { ok: false, error: "ptt_floor_not_held" };
    const operator = normalizeIdentifier(operatorId, "invalid_operator_id");
    if (operator !== this.active.operatorId) return { ok: false, error: "ptt_floor_owner_mismatch" };
    if (leaseId !== this.active.leaseId || !safeEqual(leaseToken, this.active.leaseToken)) {
      return { ok: false, error: "ptt_floor_lease_invalid" };
    }
    return { ok: true };
  }

  expireIfNeeded() {
    if (!this.active || this.clock() < this.active.expiresAtMs) return;
    const expired = this.publicState({ skipExpiry: true });
    const now = this.clock();
    this.lastRelease = { operatorId: this.active.operatorId, leaseId: this.active.leaseId, atMs: now };
    this.active = null;
    this.lastTransition = transition(PTT_FLOOR_STATE.GRANTED, "IDLE", now, "lease_expired");
    this.expiredTransition = { ...this.lastTransition, leaseId: expired.leaseId, operatorId: expired.operatorId };
  }

  privateLease() {
    return this.active ? { ...this.publicState({ skipExpiry: true }), leaseToken: this.active.leaseToken } : null;
  }

  publicState({ skipExpiry = false } = {}) {
    if (!skipExpiry) this.expireIfNeeded();
    if (!this.active) {
      return {
        contractVersion: PTT_FLOOR_CONTRACT_VERSION,
        state: PTT_FLOOR_STATE.IDLE,
        mediaPlane: "SIGNALING_ONLY",
        audioE2eValidated: false,
        loraAllowed: false,
        lastTransition: this.lastTransition
      };
    }
    return {
      contractVersion: PTT_FLOOR_CONTRACT_VERSION,
      state: this.active.state,
      leaseId: this.active.leaseId,
      operatorId: this.active.operatorId,
      transportType: this.active.transportType,
      acquiredAt: this.active.acquiredAt,
      heartbeatAt: this.active.heartbeatAt,
      expiresAt: new Date(this.active.expiresAtMs).toISOString(),
      absoluteExpiresAt: new Date(this.active.absoluteExpiresAtMs).toISOString(),
      remainingMs: Math.max(0, this.active.expiresAtMs - this.clock()),
      mediaPlane: "SIGNALING_ONLY",
      audioE2eValidated: false,
      loraAllowed: false,
      lastTransition: this.lastTransition
    };
  }
}

function failure(error, floor) {
  return { ok: false, error, floor };
}

function normalizeIdentifier(value, error) {
  const normalized = String(value ?? "").trim();
  if (!/^[a-zA-Z0-9._:@-]{1,96}$/.test(normalized)) throw new Error(error);
  return normalized;
}

function normalizeKey(value) {
  const normalized = String(value ?? "").trim();
  if (!/^[a-zA-Z0-9._:@-]{8,96}$/.test(normalized)) throw new Error("invalid_idempotency_key");
  return normalized;
}

function clampLease(value, fallback, maximum) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(maximum, Math.max(5_000, Math.round(numeric)));
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left ?? ""));
  const b = Buffer.from(String(right ?? ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function transition(from, to, atMs, reason) {
  return { from, to, at: new Date(atMs).toISOString(), reason };
}
