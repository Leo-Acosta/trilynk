import assert from "node:assert/strict";
import test from "node:test";
import { sanitizePhysicalEvidence, validatePhysicalEvidence } from "../src/physical-evidence.js";

const base = () => ({ capturedAt: new Date().toISOString(), secureContext: true });

test("physical evidence rejects stale, demo and incomplete sensor claims", () => {
  assert.equal(validatePhysicalEvidence("tablet-gps", "PHYSICAL", { ...base(), gpsMode: "DEMO", accuracy: 5 }, "Lectura observada").error, "real_gps_evidence_required");
  assert.equal(validatePhysicalEvidence("tablet-compass", "PHYSICAL", { ...base(), compassMode: "DEMO_MANUAL", heading: 10 }, "Giro observado").error, "real_compass_evidence_required");
  assert.equal(validatePhysicalEvidence("tablet-layout", "PHYSICAL", { ...base(), deviceClass: "PHONE", viewport: "390x844", orientation: "portrait-primary" }, "Pantalla revisada").error, "device_layout_evidence_required");
  assert.equal(validatePhysicalEvidence("phone-rotation", "PHYSICAL", { ...base(), observedOrientations: "portrait-primary" }, "Rotacion revisada").error, "rotation_evidence_required");
});

test("physical evidence accepts complete lifecycle, audio and resilience observations", () => {
  assert.equal(validatePhysicalEvidence("android-suspend-resume", "PHYSICAL", { ...base(), suspendObserved: true, resumeObserved: true, durableStateRestored: true }, "Estado restaurado").ok, true);
  assert.equal(validatePhysicalEvidence("audio-bidirectional", "PHYSICAL", { ...base(), audioMode: "REAL", bidirectional: true, peerCount: 2 }, "Audio en ambos sentidos").ok, true);
  assert.equal(validatePhysicalEvidence("network-recovery", "PHYSICAL", { ...base(), recovered: true, duplicates: 0, lost: 0 }, "Cola recuperada sin perdida").ok, true);
});

test("stored physical evidence redacts precise coordinates", () => {
  const evidence = sanitizePhysicalEvidence({ ...base(), latitude: -34.6, longitude: -58.4, accuracy: 7, gpsMode: "GPS_REAL" });
  assert.equal("latitude" in evidence, false);
  assert.equal("longitude" in evidence, false);
  assert.equal(evidence.accuracy, 7);
});
