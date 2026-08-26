import assert from "node:assert/strict";
import test from "node:test";
import { createStoredEvent, extractCotUid, validateCotXml } from "../src/domain.js";

const sampleCot = '<event version="2.0" uid="trilynk-marker-test" type="a-u-G" time="2026-08-11T12:00:00Z" start="2026-08-11T12:00:00Z" stale="2026-08-11T13:00:00Z"><point lat="<REDACTED_COORDINATE>" lon="<REDACTED_COORDINATE>"/></event>';

test("extracts CoT uid", () => {
  assert.equal(extractCotUid(sampleCot), "trilynk-marker-test");
});

test("rejects doctype payloads", () => {
  const result = validateCotXml(`<!DOCTYPE event><event uid="x"><point lat="0" lon="0"/></event>`);
  assert.equal(result.ok, false);
});

test("creates deterministic event identity from CoT", () => {
  const event = createStoredEvent({ payload: sampleCot, receivedAt: "2026-08-11T12:00:00.000Z" });
  assert.equal(event.id, "trilynk-marker-test");
  assert.equal(event.contentType, "application/cot+xml");
  assert.equal(event.hash.length, 64);
});
