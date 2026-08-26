import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { PersistentChatStore } from "../src/chat-store.js";
import { createApp } from "../src/http.js";
import { PersistentMediaSessionStore } from "../src/media-store.js";
import { PersistentMissionStore } from "../src/mission-store.js";
import { JsonlStore } from "../src/store.js";

test("chat and mission records survive store restart", async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-ops-persist-"));
  t.after(async () => fs.rm(dataDir, { recursive: true, force: true }));
  const chatPath = path.join(dataDir, "operations", "chat.jsonl");
  const recordsPath = path.join(dataDir, "operations", "mission-records.jsonl");
  const chat = new PersistentChatStore({ filePath: chatPath });
  const mission = new PersistentMissionStore({ filePath: recordsPath });
  await chat.init();
  await mission.init();

  chat.add({ sender: "operator", text: "Persistir mensaje", channel: "mission" });
  mission.add({ label: "Registro persistente", lat: <REDACTED_COORDINATE>, lon: <REDACTED_COORDINATE>, type: "GPS" });

  const restoredChat = new PersistentChatStore({ filePath: chatPath });
  const restoredMission = new PersistentMissionStore({ filePath: recordsPath });
  await restoredChat.init();
  await restoredMission.init();

  assert.equal(restoredChat.list({}).length, 1);
  assert.equal(restoredChat.list({})[0].text, "Persistir mensaje");
  assert.equal(restoredMission.list({}).length, 1);
  assert.equal(restoredMission.list({})[0].label, "Registro persistente");
});

test("media sessions survive activation and restart", async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-media-persist-"));
  t.after(async () => fs.rm(dataDir, { recursive: true, force: true }));
  const mediaPath = path.join(dataDir, "operations", "media-sessions.json");
  const media = new PersistentMediaSessionStore({ filePath: mediaPath });
  await media.init();

  media.save({
    id: "media-test",
    kind: "PTT_AUDIO",
    operatorId: "operator",
    transportType: "HALOW_IP",
    status: "ACTIVE",
    createdAt: "2026-08-12T12:00:00.000Z",
    updatedAt: "2026-08-12T12:01:00.000Z"
  });

  const restored = new PersistentMediaSessionStore({ filePath: mediaPath });
  await restored.init();

  assert.equal(restored.get("media-test").status, "ACTIVE");
  assert.equal(restored.list().length, 1);
});

test("http operations persist across server restart", async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-http-ops-persist-"));
  t.after(async () => fs.rm(dataDir, { recursive: true, force: true }));
  const first = await startPersistentOpsServer(dataDir);
  const chatResponse = await fetch(`${first.baseUrl}/v1/chat/messages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sender: "operator", text: "Mensaje tras reinicio", channel: "mission" })
  });
  const recordResponse = await fetch(`${first.baseUrl}/v1/mission/records`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ label: "Punto tras reinicio", lat: -34.6, lon: -58.3, type: "MARKER" })
  });
  const mediaResponse = await fetch(`${first.baseUrl}/v1/media/sessions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind: "PTT_AUDIO", operatorId: "operator", transportType: "HALOW_IP" })
  });
  await first.close();

  const second = await startPersistentOpsServer(dataDir);
  const chat = await (await fetch(`${second.baseUrl}/v1/chat/messages`)).json();
  const records = await (await fetch(`${second.baseUrl}/v1/mission/records`)).json();
  const media = await (await fetch(`${second.baseUrl}/v1/media/sessions`)).json();
  await second.close();

  assert.equal(chatResponse.status, 202);
  assert.equal(recordResponse.status, 202);
  assert.equal(mediaResponse.status, 202);
  assert.equal(chat.messages[0].text, "Mensaje tras reinicio");
  assert.equal(records.records[0].label, "Punto tras reinicio");
  assert.equal(media.sessions.length, 1);
});

async function startPersistentOpsServer(dataDir) {
  const store = new JsonlStore(dataDir);
  await store.init();
  const chatStore = new PersistentChatStore({ filePath: path.join(dataDir, "operations", "chat.jsonl") });
  const missionStore = new PersistentMissionStore({ filePath: path.join(dataDir, "operations", "mission-records.jsonl") });
  const mediaStore = new PersistentMediaSessionStore({ filePath: path.join(dataDir, "operations", "media-sessions.json") });
  await chatStore.init();
  await missionStore.init();
  await mediaStore.init();
  const server = createApp({
    store,
    maxBodyBytes: 32 * 1024,
    chatStore,
    missionStore,
    mediaStore
  });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  return {
    baseUrl: `http://<REDACTED_PRIVATE_IP>.1:${server.address().port}`,
    close: () => new Promise((resolve) => {
      server.closeAllConnections?.();
      server.close(resolve);
    })
  };
}
