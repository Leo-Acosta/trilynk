import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "../src/http.js";
import { planMessageDelivery } from "../src/messaging-domain.js";
import { InMemoryMessagingStore, PersistentMessagingStore } from "../src/messaging-store.js";
import { JsonlStore } from "../src/store.js";

test("direct, group and room conversations enforce membership contracts", () => {
  const store = new InMemoryMessagingStore();
  const direct = store.createConversation({ type: "DIRECT", label: "Alfa-Bravo", members: ["alfa", "bravo"], createdBy: "alfa" });
  const group = store.createConversation({ type: "GROUP", label: "Rescate", members: ["alfa", "bravo", "medic"], createdBy: "alfa" });
  const room = store.createConversation({ type: "ROOM", label: "Coordinacion", members: [], createdBy: "admin" });

  assert.equal(direct.type, "DIRECT");
  assert.equal(group.members.length, 3);
  assert.equal(room.type, "ROOM");
  assert.throws(() => store.add({ conversationId: direct.id, sender: "intruder", text: "no" }), /not a conversation member/);
  assert.equal(store.add({ conversationId: direct.id, sender: "alfa", text: "ok" }).conversationId, direct.id);
});

test("message idempotency suppresses duplicates and receipts are idempotent", () => {
  const store = new InMemoryMessagingStore();
  const first = store.addWithResult({ sender: "operator", text: "Estado confirmado", idempotencyKey: "msg-stable-0001" });
  const duplicate = store.addWithResult({ sender: "operator", text: "Estado confirmado", idempotencyKey: "msg-stable-0001" });
  const received = store.addReceipt(first.message.id, { actor: "admin", state: "RECEIVED" });
  const repeatedReceipt = store.addReceipt(first.message.id, { actor: "admin", state: "RECEIVED" });

  assert.equal(first.duplicate, false);
  assert.equal(duplicate.duplicate, true);
  assert.equal(store.list().length, 1);
  assert.equal(received.duplicate, false);
  assert.equal(repeatedReceipt.duplicate, true);
});

test("LoRa brief fallback requires explicit confirmation and never carries media", () => {
  const communications = { routes: {
    TEXT: { status: "DEGRADED", primary: "LORA", fallback: [], semanticMode: "TEXT_BRIEF", limitations: ["max_180_bytes"] },
    AUDIO_PTT: { status: "BLOCKED", primary: null, fallback: [], semanticMode: "IMPOSSIBLE", limitations: ["no_media"] }
  } };
  const longText = "A".repeat(160);
  const blocked = planMessageDelivery({ text: longText, communications });
  const confirmed = planMessageDelivery({ text: longText, communications, allowBriefFallback: true });
  const media = planMessageDelivery({ text: "PTT", kind: "AUDIO_SIGNAL", communications });

  assert.equal(blocked.error, "lora_brief_fallback_confirmation_required");
  assert.equal(confirmed.delivery.degraded, true);
  assert.ok(Buffer.byteLength(confirmed.delivery.transmittedText, "utf8") <= 120);
  assert.equal(media.error, "message_route_blocked");
});

test("HTTP persists a conversation, queues one outbox item and suppresses replay", async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-gate8-"));
  t.after(() => fs.rm(dataDir, { recursive: true, force: true }));
  const eventStore = new JsonlStore(dataDir);
  await eventStore.init();
  const chatStore = new PersistentMessagingStore({ filePath: path.join(dataDir, "operations", "chat.jsonl") });
  await chatStore.init();
  const server = createApp({ store: eventStore, chatStore, maxBodyBytes: 32 * 1024 });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://<REDACTED_PRIVATE_IP>.1:${server.address().port}`;

  const conversationResponse = await fetch(`${baseUrl}/v1/chat/conversations`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "GROUP", label: "Equipo Alfa", members: ["operator-1", "operator-2"], createdBy: "operator-1" })
  });
  const conversation = (await conversationResponse.json()).conversation;
  const request = {
    method: "POST",
    headers: { "content-type": "application/json", "x-idempotency-key": "msg-http-stable-0001" },
    body: JSON.stringify({ conversationId: conversation.id, sender: "operator-1", text: "Punto de reunion confirmado" })
  };
  const first = await fetch(`${baseUrl}/v1/chat/messages`, request);
  const duplicate = await fetch(`${baseUrl}/v1/chat/messages`, request);
  const messages = await (await fetch(`${baseUrl}/v1/chat/messages?conversationId=${conversation.id}`)).json();
  const outbox = await eventStore.listOutbox();

  assert.equal(conversationResponse.status, 201);
  assert.equal(first.status, 202);
  assert.equal(duplicate.status, 200);
  assert.equal((await duplicate.json()).duplicate, true);
  assert.equal(messages.messages.length, 1);
  assert.equal(outbox.length, 1);
  assert.equal(outbox[0].contentType, "application/vnd.trilynk.message+json;version=1");
});
