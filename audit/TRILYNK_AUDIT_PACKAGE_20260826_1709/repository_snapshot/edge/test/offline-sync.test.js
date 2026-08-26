import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { LocalAuthService } from "../src/auth.js";
import { createOutboxEntry, createStoredEvent } from "../src/domain.js";
import { createApp } from "../src/http.js";
import { OfflineSyncService } from "../src/offline-sync.js";
import { JsonlStore } from "../src/store.js";

const sampleCot = '<event version="2.0" uid="sync-test" type="a-u-G"><point lat="<REDACTED_COORDINATE>" lon="<REDACTED_COORDINATE>"/></event>';

test("offline queue persists payload and reports local-only readiness", async (t) => {
  const { store, dataDir } = await createStore(t);
  const event = createStoredEvent({ payload: sampleCot });
  await store.appendEvent(event, createOutboxEntry(event, { baseRevision: 4 }));

  const service = new OfflineSyncService({ store });
  const status = await service.status();
  const restored = new JsonlStore(dataDir);
  await restored.init();

  assert.equal(status.mode, "LOCAL_ONLY");
  assert.equal(status.summary.counts.PENDING, 1);
  assert.equal((await restored.listOutbox())[0].payload, sampleCot);
  assert.equal((await service.run()).error, "central_not_configured");
  assert.equal(service.startScheduler(), false);
});

test("automatic sync scheduler starts only once for a ready central", async (t) => {
  const { store } = await createStore(t);
  const service = new OfflineSyncService({
    store,
    transport: { isReady: () => true, send: async () => ({ accepted: true }) }
  });
  t.after(() => service.stopScheduler());

  assert.equal(service.startScheduler({ intervalMs: 1_000 }), true);
  assert.equal(service.startScheduler({ intervalMs: 1_000 }), false);
  assert.equal((await service.status()).schedulerActive, true);
  assert.equal(service.stopScheduler(), true);
  assert.equal((await service.status()).schedulerActive, false);
});

test("concurrent duplicate events produce one durable queue entry", async (t) => {
  const { store } = await createStore(t);
  const event = createStoredEvent({ payload: sampleCot });
  const outbox = createOutboxEntry(event);

  const results = await Promise.all(Array.from({ length: 8 }, () => store.appendEvent(event, outbox)));

  assert.equal(results.filter((result) => result.stored).length, 1);
  assert.equal((await store.listEvents()).length, 1);
  assert.equal((await store.listOutbox()).length, 1);
});

test("startup recovers the local event index from a durable outbox", async (t) => {
  const { store, dataDir } = await createStore(t);
  const event = createStoredEvent({ payload: sampleCot });
  const outbox = createOutboxEntry(event);
  await fs.writeFile(store.outboxFile, `${JSON.stringify(outbox)}\n`, "utf8");

  const restored = new JsonlStore(dataDir);
  await restored.init();
  const events = await restored.listEvents();

  assert.equal(events.length, 1);
  assert.equal(events[0].hash, event.hash);
  assert.equal(events[0].source, "outbox_recovery");
});

test("sync retries with backoff then delivers idempotently", async (t) => {
  const { store } = await createStore(t);
  const event = createStoredEvent({ payload: sampleCot });
  await store.appendEvent(event, createOutboxEntry(event));
  let now = new Date("2099-08-14T20:00:00.000Z");
  let calls = 0;
  const transport = {
    async send(request) {
      calls += 1;
      assert.equal(request.idempotencyKey, createOutboxEntry(event).id);
      if (calls === 1) throw new Error("central temporarily offline");
      return { accepted: true, duplicate: false, receiptId: "remote-1" };
    }
  };
  const service = new OfflineSyncService({ store, transport, now: () => now });

  await service.run({ actor: "supervisor" });
  let entry = (await store.listOutbox())[0];
  assert.equal(entry.status, "RETRY");
  assert.equal(entry.attemptCount, 1);
  assert.equal(entry.lastError, "central temporarily offline");

  now = new Date("2099-08-14T20:00:06.000Z");
  await service.run({ actor: "supervisor" });
  entry = (await store.listOutbox())[0];
  assert.equal(entry.status, "DELIVERED");
  assert.equal(entry.attemptCount, 2);
  assert.equal(entry.receipt.receiptId, "remote-1");
});

test("sync detects and resolves remote revision conflict", async (t) => {
  const { store } = await createStore(t);
  const event = createStoredEvent({ payload: sampleCot });
  await store.appendEvent(event, createOutboxEntry(event, { baseRevision: 2 }));
  const service = new OfflineSyncService({
    store,
    transport: { send: async () => ({ conflict: true, remoteRevision: 5 }) }
  });

  await service.run({ actor: "supervisor" });
  let entry = (await store.listOutbox())[0];
  assert.equal(entry.status, "CONFLICT");
  assert.equal(entry.remoteRevision, 5);

  await service.resolveConflict(entry.id, "KEEP_LOCAL", { actor: "supervisor" });
  entry = (await store.listOutbox())[0];
  assert.equal(entry.status, "PENDING");
  assert.equal(entry.baseRevision, 5);
  assert.equal(entry.resolution, "KEEP_LOCAL");
});

test("sync HTTP API is role protected and never exposes queued payload", async (t) => {
  const { store } = await createStore(t);
  const event = createStoredEvent({ payload: sampleCot });
  await store.appendEvent(event, createOutboxEntry(event));
  const server = createApp({
    store,
    authRequired: true,
    authService: new LocalAuthService({
      users: [
        { username: "operator", passphrase: "<REDACTED_SECRET>", role: "operator" },
        { username: "supervisor", passphrase: "<REDACTED_SECRET>", role: "supervisor" }
      ]
    }),
    syncTransport: { send: async () => ({ accepted: true, receiptId: "central-1" }) }
  });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://<REDACTED_PRIVATE_IP>.1:${server.address().port}`;
  const operator = await login(baseUrl, "operator", "operator-pass");
  const supervisor = await login(baseUrl, "supervisor", "supervisor-pass");

  const forbidden = await fetch(`${baseUrl}/v1/sync/run`, { method: "POST", headers: authHeaders(operator), body: "{}" });
  const run = await fetch(`${baseUrl}/v1/sync/run`, { method: "POST", headers: authHeaders(supervisor), body: "{}" });
  const runBody = await run.json();
  const status = await fetch(`${baseUrl}/v1/sync/status`, { headers: { cookie: supervisor.cookie } });
  const body = await status.json();

  assert.equal(forbidden.status, 403);
  assert.equal(run.status, 200);
  assert.equal(runBody.results[0].entry.payload, undefined);
  assert.equal(runBody.results[0].entry.payloadStored, true);
  assert.equal(body.summary.counts.DELIVERED, 1);
  assert.equal(body.entries[0].payload, undefined);
  assert.equal(body.entries[0].payloadStored, true);
});

async function createStore(t) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-offline-sync-"));
  t.after(async () => fs.rm(dataDir, { recursive: true, force: true }));
  const store = new JsonlStore(dataDir);
  await store.init();
  return { store, dataDir };
}

async function login(baseUrl, username, passphrase) {
  const response = await fetch(`${baseUrl}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, passphrase })
  });
  const body = await response.json();
  return { cookie: response.headers.get("set-cookie").split(";")[0], csrfToken: body.session.csrfToken };
}

function authHeaders(session) {
  return { "content-type": "application/json", "x-csrf-token": session.csrfToken, cookie: session.cookie };
}
