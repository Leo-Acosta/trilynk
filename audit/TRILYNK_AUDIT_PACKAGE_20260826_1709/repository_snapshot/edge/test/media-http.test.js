import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "../src/http.js";
import { InMemoryMediaSessionStore } from "../src/media-store.js";
import { JsonlStore } from "../src/store.js";

test("reports media signaling status", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/v1/media/status`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.pttAudio, "SIGNALING_ONLY");
  assert.equal(body.mediaPlaneActive, false);
  assert.deepEqual(body.disallowedTransports, ["LORA"]);
  assert.equal(body.videoTransportPolicy.primaryTransport, "HALOW_IP");
  assert.equal(body.videoTransportPolicy.backupTransport, "LORA_CONTROL_ONLY");
  assert.equal(body.videoTransportPolicy.mediaPlaneActive, false);
  assert.equal(body.sourceContractVersion, "video-source-v1");
  assert.equal(body.sources[0].state, "DEMO");
  assert.equal(body.sources[0].mapEligible, false);
  assert.equal(body.operationalSource, null);
  assert.equal(body.recordingState, "OFF");
  assert.ok(body.videoTransportPolicy.loraFallback.includes("POSITION"));
  assert.ok(body.videoTransportPolicy.safeDegradation.includes("FREEZE_LAST_FRAME"));
  await close();
});

test("creates activates and ends ptt session", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const createdResponse = await fetch(`${baseUrl}/v1/media/sessions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      kind: "PTT_AUDIO",
      operatorId: "operator-1",
      transportType: "HALOW_IP"
    })
  });
  const created = await createdResponse.json();
  const sessionId = created.session.id;

  const activated = await fetch(`${baseUrl}/v1/media/sessions/${sessionId}/activate`, { method: "POST" });
  const ended = await fetch(`${baseUrl}/v1/media/sessions/${sessionId}/end`, { method: "POST" });
  const listed = await fetch(`${baseUrl}/v1/media/sessions`);
  const listedBody = await listed.json();

  assert.equal(createdResponse.status, 202);
  assert.equal((await activated.json()).session.status, "ACTIVE");
  assert.equal((await ended.json()).session.status, "ENDED");
  assert.equal(listedBody.sessions.length, 1);
  await close();
});

test("rejects ptt session over lora", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/v1/media/sessions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      kind: "PTT_AUDIO",
      operatorId: "operator-1",
      transportType: "LORA"
    })
  });
  const body = await response.json();

  assert.equal(response.status, 422);
  assert.equal(body.session.status, "REJECTED");
  assert.equal(body.session.rejectReason, "media_not_allowed_over_lora");
  await close();
});

async function startTestServer(t) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-media-"));
  const store = new JsonlStore(dataDir);
  await store.init();
  const server = createApp({
    store,
    maxBodyBytes: 32 * 1024,
    mediaStore: new InMemoryMediaSessionStore()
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
