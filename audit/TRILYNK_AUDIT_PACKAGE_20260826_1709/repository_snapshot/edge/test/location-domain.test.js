import assert from "node:assert/strict";
import test from "node:test";
import {
  isValidLatitude,
  isValidLongitude,
  normalizeCoordinate,
  normalizeLocationRecord,
  summarizeLocationStatus
} from "../src/location-domain.js";

test("validates latitude and longitude limits", () => {
  assert.equal(isValidLatitude(<REDACTED_COORDINATE>), true);
  assert.equal(isValidLatitude(-91), false);
  assert.equal(isValidLongitude(<REDACTED_COORDINATE>), true);
  assert.equal(isValidLongitude(181), false);
});

test("normalizes coordinates with stable precision", () => {
  assert.equal(normalizeCoordinate("<REDACTED_COORDINATE>"), <REDACTED_COORDINATE>);
  assert.equal(normalizeCoordinate(<REDACTED_COORDINATE>, 5), <REDACTED_COORDINATE>);
});

test("normalizes browser GPS record honestly", () => {
  const record = normalizeLocationRecord({
    label: "Operador real",
    lat: <REDACTED_COORDINATE>,
    lon: <REDACTED_COORDINATE>,
    accuracy: 8.72,
    source: "browser-gps",
    timestamp: "2026-08-13T16:00:00.000Z",
    permission: "granted"
  });

  assert.equal(record.type, "GPS");
  assert.equal(record.source, "browser-gps");
  assert.equal(record.lat, <REDACTED_COORDINATE>);
  assert.equal(record.lon, <REDACTED_COORDINATE>);
  assert.equal(record.accuracy, 8.7);
  assert.match(record.note, /GPS NAVEGADOR/);
});

test("rejects invalid GPS coordinates", () => {
  assert.throws(() => normalizeLocationRecord({ lat: 120, lon: -58 }), /invalid latitude/);
  assert.throws(() => normalizeLocationRecord({ lat: -34, lon: -200 }), /invalid longitude/);
});

test("summarizes latest GPS source", () => {
  const status = summarizeLocationStatus([
    { type: "GPS", source: "demo", createdAt: "2026-08-13T15:00:00.000Z" },
    { type: "GPS", source: "browser-gps", createdAt: "2026-08-13T16:00:00.000Z" }
  ]);

  assert.equal(status.status, "GPS_REAL_ACTIVE");
  assert.equal(status.sourceLabel, "GPS NAVEGADOR");
  assert.equal(status.records, 2);
});
