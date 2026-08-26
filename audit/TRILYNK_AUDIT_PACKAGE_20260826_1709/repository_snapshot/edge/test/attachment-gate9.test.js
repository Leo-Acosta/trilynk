import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "../src/http.js";
import { planAttachmentDelivery, sha256 } from "../src/attachment-domain.js";
import { SecureAttachmentStore } from "../src/attachment-store.js";
import { InMemoryMessagingStore } from "../src/messaging-store.js";
import { JsonlStore } from "../src/store.js";

test("GATE 9 blocks files over LoRa and keeps IP files in a durable local queue", () => {
  const communications = { routes: { FILE: {
    payload: "FILE",
    status: "DEGRADED",
    primary: "HALOW_IP",
    fallback: ["BACKHAUL_IP"],
    semanticMode: "FULL",
    limitations: []
  } } };
  const allowed = planAttachmentDelivery({ communications });
  const blocked = planAttachmentDelivery({ communications, requestedTransport: "LORA" });

  assert.equal(allowed.ok, true);
  assert.equal(allowed.delivery.state, "LOCAL_FILE_QUEUED");
  assert.equal(allowed.delivery.fallback.includes("LORA"), false);
  assert.equal(allowed.delivery.limitations.includes("no_lora"), true);
  assert.equal(blocked.error, "files_forbidden_over_lora");
});

test("fragmented store verifies every chunk, resumes idempotently and validates final SHA-256", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-gate9-store-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const store = new SecureAttachmentStore({ rootDir: root });
  const bytes = Buffer.alloc(10_000, 0x5a);
  const created = await store.create({
    idempotencyKey: "file-test-resume-0001",
    conversationId: "mission",
    sender: "operator-1",
    fileName: "evidencia.txt",
    mimeType: "text/plain",
    sizeBytes: bytes.length,
    sha256: sha256(bytes),
    chunkSize: 4096,
    delivery: { state: "LOCAL_FILE_QUEUED", primary: "HALOW_IP", fallback: [], limitations: ["no_lora"] }
  });
  for (let index = 0; index < created.attachment.chunkCount; index += 1) {
    const chunk = bytes.subarray(index * created.attachment.chunkSize, Math.min((index + 1) * created.attachment.chunkSize, bytes.length));
    const result = await store.writeChunk(created.attachment.id, index, { dataBase64: chunk.toString("base64"), sha256: sha256(chunk) });
    assert.equal(result.duplicate, false);
    if (index === 0) {
      const replay = await store.writeChunk(created.attachment.id, index, { dataBase64: chunk.toString("base64"), sha256: sha256(chunk) });
      assert.equal(replay.duplicate, true);
    }
  }
  const completed = await store.complete(created.attachment.id);
  const resumed = await store.create({
    idempotencyKey: "file-test-resume-0001",
    conversationId: "mission",
    sender: "operator-1",
    fileName: "evidencia.txt",
    mimeType: "text/plain",
    sizeBytes: bytes.length,
    sha256: sha256(bytes),
    chunkSize: 4096,
    delivery: { state: "LOCAL_FILE_QUEUED" }
  });

  assert.equal(completed.attachment.status, "COMPLETE");
  assert.equal(resumed.duplicate, true);
  assert.deepEqual(await fs.readFile(store.contentFile(created.attachment.id)), bytes);
});

test("HTTP attachment flow persists verified content, emits FILE message and PENDING_FILE outbox", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-gate9-http-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const queue = new JsonlStore(path.join(root, "queue"));
  await queue.init();
  const attachmentStore = new SecureAttachmentStore({ rootDir: path.join(root, "attachments") });
  const chatStore = new InMemoryMessagingStore();
  const server = createApp({ store: queue, chatStore, attachmentStore, maxBodyBytes: 32 * 1024 });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://<REDACTED_PRIVATE_IP>.1:${server.address().port}`;
  const bytes = Buffer.from("TRILYNK GATE 9 INTEGRITY");
  const metadata = {
    idempotencyKey: "file-http-integrity-0001",
    conversationId: "mission",
    fileName: "registro.txt",
    mimeType: "text/plain",
    sizeBytes: bytes.length,
    sha256: sha256(bytes),
    chunkSize: 4096
  };

  const blocked = await fetch(`${base}/v1/chat/attachments`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...metadata, idempotencyKey: "file-http-lora-0001", requestedTransport: "LORA" })
  });
  assert.equal(blocked.status, 409);
  assert.equal((await blocked.json()).error, "files_forbidden_over_lora");

  const initializedResponse = await fetch(`${base}/v1/chat/attachments`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(metadata)
  });
  const initialized = await initializedResponse.json();
  assert.equal(initializedResponse.status, 201);
  const chunkResponse = await fetch(`${base}/v1/chat/attachments/${initialized.attachment.id}/chunks/0`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dataBase64: bytes.toString("base64"), sha256: sha256(bytes) })
  });
  assert.equal(chunkResponse.status, 202);
  const completeResponse = await fetch(`${base}/v1/chat/attachments/${initialized.attachment.id}/complete`, {
    method: "POST", headers: { "content-type": "application/json" }, body: "{}"
  });
  const completed = await completeResponse.json();
  assert.equal(completeResponse.status, 202, JSON.stringify(completed));
  assert.equal(completed.attachment.status, "COMPLETE");
  assert.equal(completed.message.kind, "FILE");
  assert.equal(completed.message.delivery.state, "LOCAL_FILE_QUEUED");

  const content = await fetch(`${base}/v1/chat/attachments/${initialized.attachment.id}/content`);
  assert.equal(content.status, 200);
  assert.deepEqual(Buffer.from(await content.arrayBuffer()), bytes);
  const outbox = await queue.listOutbox();
  assert.equal(outbox.length, 1);
  assert.equal(outbox[0].status, "PENDING_FILE");
  assert.equal(outbox[0].contentType, "application/vnd.trilynk.attachment-manifest+json;version=1");
});

test("video messages are verified, persisted as VIDEO_MESSAGE and never routed over LoRa", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-video-message-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const queue = new JsonlStore(path.join(root, "queue"));
  await queue.init();
  const attachmentStore = new SecureAttachmentStore({ rootDir: path.join(root, "attachments") });
  const chatStore = new InMemoryMessagingStore();
  const server = createApp({ store: queue, chatStore, attachmentStore, maxBodyBytes: 32 * 1024 });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://<REDACTED_PRIVATE_IP>.1:${server.address().port}`;
  const bytes = Buffer.from("TRILYNK VERIFIED VIDEO MESSAGE");
  const metadata = {
    idempotencyKey: "video-message-integrity-0001",
    conversationId: "mission",
    fileName: "mensaje-operativo.webm",
    mimeType: "video/webm",
    sizeBytes: bytes.length,
    sha256: sha256(bytes),
    chunkSize: 4096,
    messageKind: "VIDEO_MESSAGE",
    durationMs: 3_200
  };

  const blocked = await fetch(`${base}/v1/chat/attachments`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...metadata, idempotencyKey: "video-message-lora-0001", requestedTransport: "LORA" })
  });
  assert.equal(blocked.status, 409);
  assert.equal((await blocked.json()).error, "files_forbidden_over_lora");

  const initializedResponse = await fetch(`${base}/v1/chat/attachments`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(metadata)
  });
  const initialized = await initializedResponse.json();
  assert.equal(initializedResponse.status, 201);
  assert.equal(initialized.attachment.messageKind, "VIDEO_MESSAGE");
  assert.equal(initialized.attachment.mimeType, "video/webm");

  const chunkResponse = await fetch(`${base}/v1/chat/attachments/${initialized.attachment.id}/chunks/0`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dataBase64: bytes.toString("base64"), sha256: sha256(bytes) })
  });
  assert.equal(chunkResponse.status, 202);

  const completeResponse = await fetch(`${base}/v1/chat/attachments/${initialized.attachment.id}/complete`, {
    method: "POST", headers: { "content-type": "application/json" }, body: "{}"
  });
  const completed = await completeResponse.json();
  assert.equal(completeResponse.status, 202, JSON.stringify(completed));
  assert.equal(completed.message.kind, "VIDEO_MESSAGE");
  assert.equal(completed.message.priority, "P2_OPERATIONAL");
  assert.equal(completed.message.delivery.state, "LOCAL_FILE_QUEUED");

  const content = await fetch(`${base}/v1/chat/attachments/${initialized.attachment.id}/content`);
  assert.equal(content.status, 200);
  assert.match(content.headers.get("content-type"), /^video\/webm/);
  assert.match(content.headers.get("content-disposition"), /^inline/);
  assert.deepEqual(Buffer.from(await content.arrayBuffer()), bytes);
});
