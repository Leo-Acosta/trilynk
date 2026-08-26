import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "../src/http.js";
import { LocalFirewall } from "../src/security-firewall.js";
import { JsonlStore } from "../src/store.js";

test("adds security headers to json responses", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/health`);

  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.match(response.headers.get("content-security-policy"), /default-src 'self'/);
  assert.match(response.headers.get("content-security-policy"), /media-src 'self' blob:/);
  assert.match(response.headers.get("permissions-policy"), /geolocation=\(self\)/);
  assert.match(response.headers.get("permissions-policy"), /microphone=\(self\)/);
  await close();
});

test("exposes local firewall status", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/v1/security/status`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.firewall.mode, "LOCAL_ONLY");
  assert.ok(body.firewall.allowedHosts.includes("<REDACTED_PRIVATE_IP>.1"));
  await close();
});

test("blocks disallowed host header", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await rawHttpGet(new URL(`${baseUrl}/health`), {
    Host: "evil.example"
  });

  assert.equal(response.statusCode, 403);
  assert.equal(JSON.parse(response.body).error, "host_not_allowed");
  await close();
});

test("blocks unsupported methods", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/health`, { method: "PUT" });

  assert.equal(response.status, 405);
  assert.equal((await response.json()).error, "method_not_allowed");
  await close();
});

test("allows only whitelisted mutation paths", async (t) => {
  const { baseUrl, close } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/health`, { method: "PATCH" });

  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, "mutation_path_not_allowed");
  await close();
});

test("rate limits noisy local clients", async (t) => {
  const { baseUrl, close } = await startTestServer(t, {
    firewall: new LocalFirewall({ maxReadRequestsPerMinute: 2 })
  });

  await fetch(`${baseUrl}/health`);
  await fetch(`${baseUrl}/health`);
  const limited = await fetch(`${baseUrl}/health`);

  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).error, "rate_limited");
  await close();
});

test("does not rate limit command shell like API calls", async (t) => {
  const firewall = new LocalFirewall({ maxReadRequestsPerMinute: 2, maxAssetRequestsPerMinute: 6 });
  const apiUrl = new URL("http://<REDACTED_PRIVATE_IP>.1/health");
  const commandUrl = new URL("http://<REDACTED_PRIVATE_IP>.1/command");
  const req = fakeLocalRequest();

  assert.equal(firewall.inspect(req, apiUrl).ok, true);
  assert.equal(firewall.inspect(req, apiUrl).ok, true);
  assert.equal(firewall.inspect(req, apiUrl).reason, "rate_limited");

  assert.equal(firewall.inspect(req, commandUrl).ok, true);
});

test("isolates asset traffic from API read limits", () => {
  const firewall = new LocalFirewall({ maxReadRequestsPerMinute: 2, maxAssetRequestsPerMinute: 3 });
  const apiUrl = new URL("http://<REDACTED_PRIVATE_IP>.1/health");
  const assetUrl = new URL("http://<REDACTED_PRIVATE_IP>.1/vendor/maplibre/maplibre-gl.mjs");
  const req = fakeLocalRequest();

  assert.equal(firewall.inspect(req, assetUrl).ok, true);
  assert.equal(firewall.inspect(req, assetUrl).ok, true);
  assert.equal(firewall.inspect(req, assetUrl).ok, true);
  assert.equal(firewall.inspect(req, assetUrl).reason, "rate_limited");
  assert.equal(firewall.inspect(req, apiUrl).ok, true);
  assert.equal(firewall.inspect(req, apiUrl).ok, true);
  assert.equal(firewall.inspect(req, apiUrl).reason, "rate_limited");
});

test("isolates authenticated attachment chunks from the general mutation quota", () => {
  const firewall = new LocalFirewall({ maxRequestsPerMinute: 1, maxAttachmentChunksPerMinute: 2 });
  const chunkUrl = new URL("http://<REDACTED_PRIVATE_IP>.1/v1/chat/attachments/att-0123456789abcdef01234567/chunks/0");
  const messageUrl = new URL("http://<REDACTED_PRIVATE_IP>.1/v1/chat/messages");
  const req = fakeLocalRequest("POST");

  assert.equal(firewall.inspect(req, chunkUrl).ok, true);
  assert.equal(firewall.inspect(req, chunkUrl).ok, true);
  assert.equal(firewall.inspect(req, chunkUrl).reason, "rate_limited");
  assert.equal(firewall.inspect(req, messageUrl).ok, true);
  assert.equal(firewall.inspect(req, messageUrl).reason, "rate_limited");
});

async function startTestServer(t, overrides = {}) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-security-"));
  const store = new JsonlStore(dataDir);
  await store.init();
  const server = createApp({
    store,
    maxBodyBytes: 32 * 1024,
    ...overrides
  });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  const address = server.address();
  const baseUrl = `http://<REDACTED_PRIVATE_IP>.1:${address.port}`;
  t.after(async () => {
    await fs.rm(dataDir, { recursive: true, force: true });
  });
  return {
    baseUrl,
    close: () => new Promise((resolve) => {
      server.closeAllConnections?.();
      server.close(resolve);
    })
  };
}

function rawHttpGet(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: url.pathname,
      method: "GET",
      headers
    }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("end", () => {
        resolve({ statusCode: res.statusCode, body });
      });
    });
    req.on("error", reject);
    req.end();
  });
}

function fakeLocalRequest(method = "GET") {
  return {
    method,
    headers: { host: "<REDACTED_PRIVATE_IP>.1" },
    socket: { remoteAddress: "<REDACTED_PRIVATE_IP>.1" }
  };
}
