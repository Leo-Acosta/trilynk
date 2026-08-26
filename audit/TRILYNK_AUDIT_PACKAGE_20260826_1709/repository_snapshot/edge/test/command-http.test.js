import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createApp } from "../src/http.js";
import { JsonlStore } from "../src/store.js";

const edgeRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("serves TRILYNK Command shell", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/command`);
  const body = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/html/);
  assert.match(body, /TRILYNK Command/);
  assert.match(body, /data-view="operations"/);
  assert.match(body, /sos-form/);
  assert.match(body, /air-move-form/);
  await close();
});

test("serves command assets with no-store cache policy", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/command/app.js`);
  const body = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/javascript/);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(body, /sendSos/);
  assert.match(body, /createPttSession/);
  assert.match(body, /testForbiddenAirCommand/);
  await close();
});

test("serves encoded offline cartography glyph paths from the local project", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(
    `${baseUrl}/maps/assets/fonts/Noto%20Sans%20Medium/0-255.pbf`
  );
  const glyphs = await response.arrayBuffer();

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /application\/x-protobuf/);
  assert.ok(glyphs.byteLength > 1_000);
  await close();
});

test("does not serve path traversal outside command root", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/command/../package.json`);

  assert.equal(response.status, 404);
  await close();
});

async function startTestServer(t) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-command-"));
  const store = new JsonlStore(dataDir);
  await store.init();
  const server = createApp({
    store,
    publicDir: path.join(edgeRoot, "public"),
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
