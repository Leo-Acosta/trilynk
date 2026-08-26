import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "../src/http.js";
import { JsonlStore } from "../src/store.js";

const sampleCot = '<event version="2.0" uid="trilynk-marker-http" type="a-u-G" time="2026-08-11T12:00:00Z" start="2026-08-11T12:00:00Z" stale="2026-08-11T13:00:00Z"><point lat="<REDACTED_COORDINATE>" lon="<REDACTED_COORDINATE>"/></event>';

test("health endpoint reports local edge status", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/health`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.status, "ok");
  assert.equal(body.externalConnections, false);
  await close();
});

test("ingests event and deduplicates repeated CoT", async (t) => {
  const { baseUrl, store, close } = await startTestServer(t);

  const first = await fetch(`${baseUrl}/v1/events`, {
    method: "POST",
    headers: { "content-type": "application/cot+xml" },
    body: sampleCot
  });
  const second = await fetch(`${baseUrl}/v1/events`, {
    method: "POST",
    headers: { "content-type": "application/cot+xml" },
    body: sampleCot
  });

  assert.equal(first.status, 202);
  assert.equal(second.status, 200);
  assert.equal((await second.json()).duplicate, true);
  assert.equal((await store.listEvents()).length, 1);
  assert.equal((await store.listOutbox()).length, 1);
  await close();
});

async function startTestServer(t) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-core-"));
  const store = new JsonlStore(dataDir);
  await store.init();
  const server = createApp({ store, maxBodyBytes: 32 * 1024 });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  const address = server.address();
  const baseUrl = `http://<REDACTED_PRIVATE_IP>.1:${address.port}`;
  t.after(async () => {
    await fs.rm(dataDir, { recursive: true, force: true });
  });
  return {
    baseUrl,
    store,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}
