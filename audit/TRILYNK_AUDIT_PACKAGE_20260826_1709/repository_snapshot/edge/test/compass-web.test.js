import assert from "node:assert/strict";
import test from "node:test";
import {
  compassHeadingFromDeviceOrientation,
  correctHeadingForScreen,
  formatHeading,
  headingCardinal,
  normalizeHeading,
  normalizeScreenOrientation,
  shortestHeadingDelta
} from "../public/command/compass-math.js";
import {
  appendCompassSample,
  COMPASS_STATUS,
  circularHeadingSpread,
  evaluateCompassHealth
} from "../public/command/compass-domain.js";

test("normalizes compass heading into 0-360 range", () => {
  assert.equal(normalizeHeading(0), 0);
  assert.equal(normalizeHeading(360), 0);
  assert.equal(normalizeHeading(721), 1);
  assert.equal(normalizeHeading(-1), 359);
  assert.equal(normalizeHeading("bad"), null);
});

test("keeps crossing between 359 and 0 stable", () => {
  assert.equal(shortestHeadingDelta(359, 1), 2);
  assert.equal(shortestHeadingDelta(1, 359), -2);
  assert.equal(shortestHeadingDelta(350, 10), 20);
  assert.equal(shortestHeadingDelta(10, 350), -20);
});

test("formats heading and cardinal labels for operator display", () => {
  assert.equal(formatHeading(7), "007 deg");
  assert.equal(formatHeading(359.5), "000 deg");
  assert.equal(headingCardinal(0), "N");
  assert.equal(headingCardinal(90), "E");
  assert.equal(headingCardinal(225), "SW");
});

test("maps browser orientation readings without pretending physical validation", () => {
  assert.deepEqual(compassHeadingFromDeviceOrientation({ webkitCompassHeading: 42, webkitCompassAccuracy: 8 }), {
    heading: 42,
    accuracy: 8,
    source: "webkitCompassHeading",
    north: "MAGNETICO",
    absolute: true,
    screenAngle: 0
  });
  assert.deepEqual(compassHeadingFromDeviceOrientation({ alpha: 10, absolute: false }), {
    heading: 350,
    accuracy: null,
    source: "deviceorientation",
    north: "RELATIVO",
    absolute: false,
    screenAngle: 0
  });
  assert.equal(compassHeadingFromDeviceOrientation({}).heading, null);
});

test("corrects physical heading for portrait and landscape screen rotation", () => {
  assert.equal(normalizeScreenOrientation(89), 90);
  assert.equal(normalizeScreenOrientation(-90), 270);
  assert.equal(correctHeadingForScreen(90, 90), 0);
  assert.equal(correctHeadingForScreen(0, 270), 90);
  assert.equal(compassHeadingFromDeviceOrientation({ alpha: 270, absolute: true }, 90).heading, 0);
});

test("evaluates compass calibration interference freshness and recovery honestly", () => {
  const timestamp = 10_000;
  const absoluteSample = { heading: 359, timestamp, accuracy: 8, absolute: true, north: "MAGNETICO" };
  let samples = [];
  for (const heading of [358, 359, 0, 1, 2, 1]) {
    samples = appendCompassSample(samples, { ...absoluteSample, heading });
  }
  assert.ok(circularHeadingSpread(samples) < 3);
  assert.equal(evaluateCompassHealth({ sample: absoluteSample, samples, now: timestamp + 100 }).status, COMPASS_STATUS.TRACKING);
  assert.equal(evaluateCompassHealth({ sample: { ...absoluteSample, absolute: false, north: "RELATIVO" }, samples, now: timestamp + 100 }).status, COMPASS_STATUS.CALIBRATION_REQUIRED);
  assert.equal(evaluateCompassHealth({ sample: { ...absoluteSample, accuracy: 80 }, samples, now: timestamp + 100 }).status, COMPASS_STATUS.INTERFERENCE);
  assert.equal(evaluateCompassHealth({ sample: absoluteSample, samples, now: timestamp + 4_000 }).status, COMPASS_STATUS.STALE);
  assert.equal(evaluateCompassHealth({ sample: absoluteSample, samples, now: timestamp + 11_000 }).status, COMPASS_STATUS.LOST);
  assert.equal(evaluateCompassHealth({ acquisitionStartedAt: timestamp, now: timestamp + 9_000 }).status, COMPASS_STATUS.ACQUIRING);
  assert.equal(evaluateCompassHealth({ acquisitionStartedAt: timestamp, now: timestamp + 11_000 }).status, COMPASS_STATUS.LOST);
});
