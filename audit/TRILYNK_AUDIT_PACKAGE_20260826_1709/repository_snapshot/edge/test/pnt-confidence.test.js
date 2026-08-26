import assert from "node:assert/strict";
import test from "node:test";
import {
  angularDifference,
  estimateClockObservation,
  evaluatePntConfidence,
  PNT_STATUS
} from "../public/command/pnt-domain.js";

const NOW = Date.parse("2026-08-20T18:00:00.000Z");

function realGps(overrides = {}) {
  return {
    status: "TRACKING",
    source: "browser-gps",
    sample: {
      lat: <REDACTED_COORDINATE>,
      lon: <REDACTED_COORDINATE>,
      accuracy: 8,
      speed: 2,
      heading: 20,
      moved: true,
      timestamp: new Date(NOW - 500).toISOString(),
      source: "browser-gps",
      ...overrides
    }
  };
}

function realCompass(overrides = {}) {
  return {
    mode: "SENSOR_REAL",
    status: "ORIENTACION ACTIVA",
    heading: 22,
    accuracy: 7,
    source: "deviceorientationabsolute",
    north: "MAGNETICO",
    absolute: true,
    timestamp: NOW - 250,
    ...overrides
  };
}

function realTime(overrides = {}) {
  return {
    source: "edge-local-clock",
    observedAt: new Date(NOW - 100).toISOString(),
    receivedAt: new Date(NOW - 80).toISOString(),
    roundTripMs: 40,
    offsetMs: 10,
    uncertaintyMs: 20,
    ...overrides
  };
}

test("estimates local Edge clock offset and uncertainty from request midpoint", () => {
  const sample = estimateClockObservation({
    serverObservedAt: "2026-08-20T18:00:00.120Z",
    clientRequestedAt: "2026-08-20T18:00:00.000Z",
    clientReceivedAt: "2026-08-20T18:00:00.200Z"
  });
  assert.equal(sample.roundTripMs, 200);
  assert.equal(sample.offsetMs, 20);
  assert.equal(sample.uncertaintyMs, 100);
  assert.equal(estimateClockObservation({ serverObservedAt: "bad" }), null);
});

test("produces high operational confidence but never claims physical validation", () => {
  const result = evaluatePntConfidence({ gps: realGps(), compass: realCompass(), time: realTime(), now: NOW });
  assert.equal(result.status, PNT_STATUS.TRUSTED);
  assert.equal(result.score, 85);
  assert.equal(result.validationState, "REAL_UNVERIFIED");
  assert.equal(result.position.source, "browser-gps");
  assert.equal(result.navigation.course, 20);
  assert.ok(result.limitations.includes("physical_validation_pending_gate_15"));
});

test("does not hide missing position behind compass or time scores", () => {
  const result = evaluatePntConfidence({ gps: null, compass: realCompass(), time: realTime(), now: NOW });
  assert.equal(result.status, PNT_STATUS.UNAVAILABLE);
  assert.ok(result.score <= 20);
  assert.ok(result.reasons.includes("position_unavailable"));
});

test("degrades poor GPS accuracy and exposes horizontal uncertainty", () => {
  const result = evaluatePntConfidence({ gps: realGps({ accuracy: 140 }), compass: realCompass(), time: realTime(), now: NOW });
  assert.equal(result.status, PNT_STATUS.DEGRADED);
  assert.ok(result.score <= 65);
  assert.equal(result.uncertainty.horizontalMeters, 140);
  assert.ok(result.reasons.includes("position_accuracy_140m"));
});

test("marks stale PNT and grows uncertainty instead of freezing last fix", () => {
  const timestamp = new Date(NOW - 30_000).toISOString();
  const result = evaluatePntConfidence({ gps: realGps({ timestamp, accuracy: 10 }), compass: realCompass(), time: realTime(), now: NOW });
  assert.equal(result.status, PNT_STATUS.STALE);
  assert.ok(result.uncertainty.horizontalMeters > 10);
  assert.ok(result.reasons.includes("position_stale"));
});

test("reports course and compass conflict only with sufficient movement", () => {
  const conflict = evaluatePntConfidence({ gps: realGps({ heading: 10 }), compass: realCompass({ heading: 130 }), time: realTime(), now: NOW });
  assert.equal(conflict.status, PNT_STATUS.CONFLICTING);
  assert.ok(conflict.reasons.some((reason) => reason.startsWith("course_heading_conflict_")));

  const stationary = evaluatePntConfidence({ gps: realGps({ heading: 10, moved: false, speed: 0 }), compass: realCompass({ heading: 130 }), time: realTime(), now: NOW });
  assert.notEqual(stationary.status, PNT_STATUS.CONFLICTING);
  assert.equal(stationary.navigation.course, null);
});

test("keeps demo sources explicitly simulated", () => {
  const result = evaluatePntConfidence({
    gps: realGps(),
    compass: realCompass({ mode: "DEMO_MANUAL", status: "DEMO MANUAL", source: "slider manual", absolute: false }),
    time: realTime(),
    now: NOW
  });
  assert.equal(result.status, PNT_STATUS.SIMULATED);
  assert.ok(result.score <= 35);
});

test("detects divergent clock and keeps circular angle comparisons stable", () => {
  const result = evaluatePntConfidence({ gps: realGps(), compass: realCompass(), time: realTime({ offsetMs: 8_000 }), now: NOW });
  assert.equal(result.status, PNT_STATUS.CONFLICTING);
  assert.equal(angularDifference(359, 1), 2);
  assert.equal(angularDifference(10, 350), 20);
});
