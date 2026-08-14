import assert from "node:assert/strict";
import test from "node:test";
import {
  compassHeadingFromDeviceOrientation,
  formatHeading,
  headingCardinal,
  normalizeHeading,
  shortestHeadingDelta
} from "../public/command/compass-math.js";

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
    north: "MAGNETICO"
  });
  assert.deepEqual(compassHeadingFromDeviceOrientation({ alpha: 10, absolute: false }), {
    heading: 350,
    accuracy: null,
    source: "deviceorientation",
    north: "PENDIENTE"
  });
  assert.equal(compassHeadingFromDeviceOrientation({}).heading, null);
});
