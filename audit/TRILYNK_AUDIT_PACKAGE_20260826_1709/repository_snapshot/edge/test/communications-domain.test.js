import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { LocalAuthService } from "../src/auth.js";
import { evaluateCommunicationsArchitecture } from "../src/communications-domain.js";
import { createApp } from "../src/http.js";
import { SecurityAuditLog } from "../src/security-audit.js";
import { JsonlStore } from "../src/store.js";

const healthyPnt = {
  status: "trusted",
  score: 85,
  confidence: "ALTA",
  validationState: "REAL_UNVERIFIED",
  assessedAt: "2026-08-20T20:00:00.000Z",
  position: { available: true, stale: false },
  uncertainty: { horizontalMeters: 12 }
};

test("routes SOS to reduced LoRa when field IP is unavailable", () => {
  const assessment = evaluateCommunicationsArchitecture({
    ipStatus: { status: "UNAVAILABLE" },
    loraStatus: { status: "AVAILABLE", maxPayloadBytes: 180 },
    pnt: healthyPnt,
    now: Date.parse("2026-08-20T20:00:01.000Z")
  });

  assert.equal(assessment.routes.SOS.primary, "LORA");
  assert.equal(assessment.routes.SOS.semanticMode, "SOS_MINIMAL");
  assert.ok(assessment.routes.SOS.limitations.includes("no_media"));
});

test("never routes files, audio, video or drone control over LoRa", () => {
  const assessment = evaluateCommunicationsArchitecture({
    ipStatus: { status: "UNAVAILABLE" },
    loraStatus: { status: "AVAILABLE", maxPayloadBytes: 180 },
    pnt: healthyPnt
  });

  assert.notEqual(assessment.routes.FILE.primary, "LORA");
  assert.notEqual(assessment.routes.AUDIO_PTT.primary, "LORA");
  assert.equal(assessment.routes.VIDEO.status, "BLOCKED");
  assert.equal(assessment.routes.DRONE_CONTROL.status, "BLOCKED");
});

test("stale PNT degrades position semantics without blocking independent text", () => {
  const assessment = evaluateCommunicationsArchitecture({
    ipStatus: { status: "AVAILABLE" },
    loraStatus: { status: "AVAILABLE", maxPayloadBytes: 180 },
    pnt: {
      ...healthyPnt,
      status: "stale",
      score: 42,
      position: { available: true, stale: true },
      uncertainty: { horizontalMeters: 140 }
    }
  });

  assert.equal(assessment.routes.POSITION.status, "DEGRADED");
  assert.equal(assessment.routes.POSITION.semanticMode, "POSITION_WITH_PNT_WARNING");
  assert.equal(assessment.routes.TEXT.primary, "HALOW_IP");
  assert.ok(!assessment.routes.TEXT.reasons.includes("pnt_stale"));
});

test("does not invent link measurements or availability from configuration", () => {
  const assessment = evaluateCommunicationsArchitecture({
    ipStatus: { status: "AVAILABLE" },
    loraStatus: { status: "AVAILABLE", maxPayloadBytes: 180 },
    backhaulConfigured: true,
    pnt: healthyPnt
  });
  const halow = assessment.transports.find((transport) => transport.id === "HALOW_IP");
  const backhaul = assessment.transports.find((transport) => transport.id === "BACKHAUL_IP");

  assert.equal(halow.metrics.latencyMs, null);
  assert.equal(halow.metrics.capacityMbps, null);
  assert.equal(backhaul.state, "CONFIGURED_UNOBSERVED");
  assert.equal(backhaul.available, false);
});

test("communications evaluation requires session and CSRF and records transitions", async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-communications-"));
  const store = new JsonlStore(dataDir);
  await store.init();
  const securityAudit = new SecurityAuditLog();
  const authService = new LocalAuthService({
    users: [{ username: "operator", passphrase: "<REDACTED_SECRET>", role: "operator" }]
  });
  const server = createApp({ store, authRequired: true, authService, securityAudit });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  const address = server.address();
  const baseUrl = `http://<REDACTED_PRIVATE_IP>.1:${address.port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(dataDir, { recursive: true, force: true });
  });

  const anonymous = await fetch(`${baseUrl}/v1/communications/status`);
  const loginResponse = await fetch(`${baseUrl}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "operator", passphrase: "<REDACTED_SECRET>" })
  });
  const login = await loginResponse.json();
  const cookie = loginResponse.headers.get("set-cookie").split(";")[0];
  const withoutCsrf = await fetch(`${baseUrl}/v1/communications/evaluate`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ pnt: healthyPnt })
  });
  const accepted = await fetch(`${baseUrl}/v1/communications/evaluate`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": login.session.csrfToken,
      cookie
    },
    body: JSON.stringify({ pnt: healthyPnt })
  });
  const body = await accepted.json();

  assert.equal(anonymous.status, 401);
  assert.equal(withoutCsrf.status, 403);
  assert.equal(accepted.status, 200);
  assert.equal(body.policyVersion, "communications-capability-router-v1");
  assert.ok(securityAudit.list().some((entry) => entry.event === "communications_route_transition"));
});
