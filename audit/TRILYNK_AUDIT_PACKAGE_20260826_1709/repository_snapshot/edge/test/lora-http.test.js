import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "../src/http.js";
import { JsonlStore } from "../src/store.js";

test("reports simulated LoRa status with restricted capabilities", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/v1/lora/status`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.transportId, "lora-simulated");
  assert.equal(body.capabilities.sos, true);
  assert.equal(body.capabilities.audio, false);
  assert.equal(body.capabilities.video, false);
  assert.equal(body.capabilities.files, false);
  await close();
});

test("accepts compact emergency message over simulated LoRa", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/v1/lora/send`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      envelope: {
        priority: "P0_EMERGENCY",
        contentType: "text/plain",
        payload: "SOS"
      },
      message: {
        kind: "SOS",
        id: "sos-http",
        ts: "2026-08-11T12:00:00Z",
        lat: <REDACTED_COORDINATE>,
        lon: <REDACTED_COORDINATE>,
        text: "SOS"
      }
    })
  });
  const body = await response.json();

  assert.equal(response.status, 202);
  assert.equal(body.accepted, true);
  assert.equal(body.transportId, "lora-simulated");
  await close();
});

test("rejects video envelope over simulated LoRa", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/v1/lora/send`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      envelope: {
        priority: "P4_VIDEO",
        contentType: "video/h264",
        payload: "video"
      },
      message: {
        kind: "ALERT",
        id: "bad-video",
        ts: "2026-08-11T12:00:00Z",
        lat: <REDACTED_COORDINATE>,
        lon: <REDACTED_COORDINATE>,
        text: "video"
      }
    })
  });
  const body = await response.json();

  assert.equal(response.status, 422);
  assert.equal(body.accepted, false);
  assert.equal(body.error, "payload_not_allowed_for_lora");
  await close();
});

async function startTestServer(t) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-lora-"));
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
