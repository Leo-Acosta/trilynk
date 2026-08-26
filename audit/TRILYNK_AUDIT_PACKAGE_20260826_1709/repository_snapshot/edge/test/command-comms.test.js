import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "../src/http.js";
import { JsonlStore } from "../src/store.js";

test("stores and lists chat messages", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const created = await fetch(`${baseUrl}/v1/chat/messages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      sender: "operator-1",
      text: "Mensaje de prueba",
      channel: "mission"
    })
  });
  const listed = await fetch(`${baseUrl}/v1/chat/messages`);
  const listedBody = await listed.json();

  assert.equal(created.status, 202);
  assert.equal(listedBody.messages.length, 1);
  assert.equal(listedBody.messages[0].text, "Mensaje de prueba");
  assert.equal(listedBody.messages[0].kind, "TEXT");
  assert.equal(listedBody.messages[0].status, "SENT_LOCAL");
  await close();
});

test("filters chat messages by kind and rejects media over lora", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  await fetch(`${baseUrl}/v1/chat/messages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      sender: "operator-1",
      text: "Audio solicitado",
      channel: "mission",
      kind: "AUDIO_SIGNAL",
      transport: "HALOW_IP"
    })
  });
  const rejected = await fetch(`${baseUrl}/v1/chat/messages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      sender: "operator-1",
      text: "Audio por LoRa",
      channel: "mission",
      kind: "AUDIO_SIGNAL",
      transport: "LORA"
    })
  });
  const filtered = await fetch(`${baseUrl}/v1/chat/messages?kind=AUDIO_SIGNAL`);
  const filteredBody = await filtered.json();

  assert.equal(rejected.status, 422);
  assert.equal(filteredBody.messages.length, 1);
  assert.equal(filteredBody.messages[0].kind, "AUDIO_SIGNAL");
  await close();
});

test("stores and lists mission map records", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const created = await fetch(`${baseUrl}/v1/mission/records`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      label: "Punto GPS",
      lat: <REDACTED_COORDINATE>,
      lon: <REDACTED_COORDINATE>,
      source: "manual"
      , type: "HAZARD"
    })
  });
  const listed = await fetch(`${baseUrl}/v1/mission/records`);
  const listedBody = await listed.json();

  assert.equal(created.status, 202);
  assert.equal(listedBody.records.length, 1);
  assert.equal(listedBody.records[0].label, "Punto GPS");
  assert.equal(listedBody.records[0].type, "HAZARD");
  await close();
});

test("serves command shell with communication controls", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/command`);
  const body = await response.text();

  assert.match(body, /open-chat/);
  assert.match(body, /quick-audio/);
  assert.match(body, /quick-video/);
  assert.match(body, /mission-map/);
  assert.match(body, /browser-gps/);
  assert.match(body, /chat-count/);
  assert.match(body, /data-chat-kind="AUDIO_SIGNAL"/);
  assert.match(body, /data-chat-kind="FILE"/);
  assert.match(body, /attachment-form/);
  assert.match(body, /map-legend/);
  await close();
});

async function startTestServer(t) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-command-comms-"));
  const store = new JsonlStore(dataDir);
  await store.init();
  const server = createApp({
    store,
    publicDir: path.resolve("public"),
    maxBodyBytes: 32 * 1024
  });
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
