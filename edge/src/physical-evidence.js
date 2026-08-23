const MAX_EVIDENCE_AGE_MS = 15 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 60 * 1000;

export function validatePhysicalEvidence(checkId, source, evidence, note, now = Date.now()) {
  if (source !== "PHYSICAL" && source !== "EXTERNAL") return failure("real_evidence_required");
  if (String(note ?? "").trim().length < 6) return failure("evidence_note_required");
  if (!evidence || typeof evidence !== "object") return failure("structured_evidence_required");

  const capturedAt = Date.parse(evidence.capturedAt);
  if (!Number.isFinite(capturedAt) || capturedAt > now + MAX_FUTURE_SKEW_MS || now - capturedAt > MAX_EVIDENCE_AGE_MS) {
    return failure("fresh_evidence_required");
  }
  if (evidence.secureContext !== true) return failure("secure_context_required");

  if (["gps-physical", "tablet-gps", "phone-gps"].includes(checkId)) {
    const accuracy = Number(evidence.accuracy);
    if (evidence.gpsMode !== "GPS_REAL" || !Number.isFinite(accuracy) || accuracy <= 0 || accuracy > 200) {
      return failure("real_gps_evidence_required");
    }
  }
  if (["compass-physical", "tablet-compass"].includes(checkId)) {
    if (evidence.compassMode !== "SENSOR_REAL" || !Number.isFinite(Number(evidence.heading))) {
      return failure("real_compass_evidence_required");
    }
  }
  if (["tablet-layout", "phone-layout"].includes(checkId)) {
    const expected = checkId.startsWith("tablet") ? "TABLET" : "PHONE";
    if (evidence.deviceClass !== expected || !evidence.viewport || !evidence.orientation) return failure("device_layout_evidence_required");
  }
  if (["tablet-rotation", "phone-rotation"].includes(checkId)) {
    const observed = String(evidence.observedOrientations ?? "");
    if (!observed.includes("portrait") || !observed.includes("landscape")) return failure("rotation_evidence_required");
  }
  if (checkId === "android-suspend-resume") {
    if (evidence.suspendObserved !== true || evidence.resumeObserved !== true || evidence.durableStateRestored !== true) {
      return failure("lifecycle_evidence_required");
    }
  }
  if (checkId === "audio-bidirectional") {
    if (evidence.audioMode !== "REAL" || evidence.bidirectional !== true || Number(evidence.peerCount) < 2) {
      return failure("bidirectional_audio_evidence_required");
    }
  }
  if (checkId === "multi-device-lan") {
    if (Number(evidence.deviceCount) < 2 || evidence.localCoreReachable !== true) return failure("multi_device_evidence_required");
  }
  if (checkId === "network-cut") {
    if (evidence.wanOfflineObserved !== true || evidence.localCoreReachable !== true) return failure("network_cut_evidence_required");
  }
  if (checkId === "offline-operations" && Number(evidence.queuedOperations) < 1) return failure("offline_queue_evidence_required");
  if (checkId === "network-recovery" && (evidence.recovered !== true || Number(evidence.duplicates) !== 0 || Number(evidence.lost) !== 0)) {
    return failure("network_recovery_evidence_required");
  }
  if (["authorized-central", "tak-receipt"].includes(checkId)) {
    if (source !== "EXTERNAL" || !evidence.receiptId || !evidence.idempotencyKey || evidence.centralMode !== "CENTRAL_READY") {
      return failure("authorized_tak_receipt_required");
    }
  }
  return { ok: true };
}

export function sanitizePhysicalEvidence(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const redacted = { ...value };
  delete redacted.latitude;
  delete redacted.longitude;
  delete redacted.coords;
  return Object.fromEntries(Object.entries(redacted).slice(0, 40).map(([key, item]) => [clean(key, 60), sanitizeValue(item)]));
}

function sanitizeValue(value) {
  if (typeof value === "boolean" || typeof value === "number") return value;
  return clean(Array.isArray(value) ? value.join(",") : value, 400);
}

function failure(error) {
  return { ok: false, error };
}

function clean(value, limit) {
  return String(value ?? "").trim().slice(0, limit);
}
