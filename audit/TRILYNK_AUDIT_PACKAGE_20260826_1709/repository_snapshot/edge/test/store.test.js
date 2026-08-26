import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createOutboxEntry, createStoredEvent } from "../src/domain.js";
import { JsonlStore } from "../src/store.js";

const sampleCot = '<event version="2.0" uid="trilynk-marker-store" type="a-u-G" time="2026-08-11T12:00:00Z" start="2026-08-11T12:00:00Z" stale="2026-08-11T13:00:00Z"><point lat="<REDACTED_COORDINATE>" lon="<REDACTED_COORDINATE>"/></event>';

test("store persists event index and outbox entry", async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-store-"));
  t.after(async () => fs.rm(dataDir, { recursive: true, force: true }));
  const store = new JsonlStore(dataDir);
  await store.init();

  const event = createStoredEvent({ payload: sampleCot });
  const outbox = createOutboxEntry(event);
  const result = await store.appendEvent(event, outbox);

  assert.equal(result.stored, true);
  assert.equal((await store.listEvents()).length, 1);
  assert.equal((await store.listOutbox()).length, 1);
  assert.equal((await store.hasEvent(event.hash)), true);
});
