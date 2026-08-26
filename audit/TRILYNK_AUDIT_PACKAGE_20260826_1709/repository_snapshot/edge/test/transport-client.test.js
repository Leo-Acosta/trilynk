import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "../src/http.js";
import { JsonlStore } from "../src/store.js";
import { EdgeTransportClient } from "../src/transport-client.js";

const sampleCot = '<event version="2.0" uid="trilynk-marker-transport" type="a-u-G" time="2026-08-11T12:00:00Z" start="2026-08-11T12:00:00Z" stale="2026-08-11T13:00:00Z"><point lat="<REDACTED_COORDINATE>" lon="<REDACTED_COORDINATE>"/></event>';

test("client reads transport status", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const client = new EdgeTransportClient({ baseUrl });

  const status = await client.status();

  assert.equal(status.transportId, "edge-http-local");
  assert.equal(status.status, "SIMULADO");
  assert.equal(status.capabilityAvailable, true);
  assert.equal(status.connected, false);
  await close();
});

test("client sends CoT and receives delivery receipt", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const client = new EdgeTransportClient({ baseUrl });

  const receipt = await client.sendCot(sampleCot);

  assert.equal(receipt.accepted, true);
  assert.equal(receipt.duplicate, false);
  assert.equal(receipt.eventId, "trilynk-marker-transport");
  assert.equal(receipt.attempts, 1);
  await close();
});

test("client treats repeated payload as duplicate receipt", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const client = new EdgeTransportClient({ baseUrl });

  await client.sendCot(sampleCot);
  const second = await client.sendCot(sampleCot);

  assert.equal(second.accepted, true);
  assert.equal(second.duplicate, true);
  await close();
});

test("client retries after transient fetch failure", async () => {
  let attempts = 0;
  const fetchImpl = async () => {
    attempts += 1;
    if (attempts === 1) {
      throw new Error("temporary network error");
    }
    return Response.json({
      receiptId: "receipt-test",
      eventId: "event-test",
      outboxId: "outbox-test",
      transportId: "edge-http-local",
      accepted: true,
      duplicate: false,
      receivedAt: "2026-08-11T12:00:00.000Z"
    }, { status: 202 });
  };
  const client = new EdgeTransportClient({
    baseUrl: "http://<REDACTED_PRIVATE_IP>.1:8787",
    maxAttempts: 2,
    fetchImpl
  });

  const receipt = await client.sendCot(sampleCot);

  assert.equal(receipt.accepted, true);
  assert.equal(receipt.attempts, 2);
});

async function startTestServer(t) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-transport-"));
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
    close: () => new Promise((resolve) => server.close(resolve))
  };
}
