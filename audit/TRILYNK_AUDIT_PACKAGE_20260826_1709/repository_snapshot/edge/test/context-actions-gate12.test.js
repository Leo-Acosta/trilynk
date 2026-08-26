import assert from "node:assert/strict";
import fs from "node:fs/promises";
import test from "node:test";
import { CONTEXT_ACTION_IDS, deriveContextCapabilities } from "../public/command/context-actions.js";

const operatorSession = {
  username: "admin",
  role: "admin",
  permissions: ["chat:send", "media:signal", "lora:sos"]
};

const peer = {
  id: "operator:operator",
  name: "operator",
  type: "OPERATOR",
  source: "GPS",
  status: "LIVE",
  lat: <REDACTED_COORDINATE>,
  lon: <REDACTED_COORDINATE>,
  accuracy: 8,
  confidence: { label: "ALTA", score: 91 }
};

function action(model, id) {
  return model.actions.find((candidate) => candidate.id === id);
}

test("GATE 12 enables verified IP actions without executing them", () => {
  const model = deriveContextCapabilities({
    entity: peer,
    session: operatorSession,
    links: { ip: "AVAILABLE", lora: "AVAILABLE" }
  });
  assert.equal(model.context.transportMode, "IP_AVAILABLE");
  assert.equal(action(model, CONTEXT_ACTION_IDS.LOCATION).enabled, true);
  assert.equal(action(model, CONTEXT_ACTION_IDS.MESSAGE).enabled, true);
  assert.equal(action(model, CONTEXT_ACTION_IDS.CALL).enabled, true);
  assert.equal(action(model, CONTEXT_ACTION_IDS.FILE).enabled, true);
  assert.equal(action(model, CONTEXT_ACTION_IDS.TASK).enabled, false);
  assert.match(action(model, CONTEXT_ACTION_IDS.TASK).detail, /no implementado/i);
});

test("GATE 12 blocks audio and files on LoRa-only while preserving brief text and protected SOS", () => {
  const model = deriveContextCapabilities({
    entity: peer,
    session: operatorSession,
    links: { ip: "OFFLINE", lora: "AVAILABLE" }
  });
  assert.equal(model.context.transportMode, "LORA_ONLY");
  assert.equal(action(model, CONTEXT_ACTION_IDS.MESSAGE).enabled, true);
  assert.equal(action(model, CONTEXT_ACTION_IDS.MESSAGE).label, "Mensaje breve LoRa");
  assert.equal(action(model, CONTEXT_ACTION_IDS.CALL).enabled, false);
  assert.match(action(model, CONTEXT_ACTION_IDS.CALL).detail, /LoRa no transporta audio/i);
  assert.equal(action(model, CONTEXT_ACTION_IDS.FILE).enabled, false);
  assert.match(action(model, CONTEXT_ACTION_IDS.FILE).detail, /LoRa no admite/i);
  assert.equal(action(model, CONTEXT_ACTION_IDS.SOS).enabled, true);
  assert.match(action(model, CONTEXT_ACTION_IDS.SOS).detail, /no transmite/i);
});

test("GATE 12 refuses ambiguous planned entities as live communication peers", () => {
  const planned = { ...peer, id: "wp-1", name: "Checkpoint 1", type: "WAYPOINT", source: "PLAN", status: "PLAN" };
  const model = deriveContextCapabilities({ entity: planned, session: operatorSession, links: { ip: "AVAILABLE", lora: "AVAILABLE" } });
  assert.equal(action(model, CONTEXT_ACTION_IDS.LOCATION).enabled, true);
  assert.equal(action(model, CONTEXT_ACTION_IDS.MESSAGE).enabled, false);
  assert.equal(action(model, CONTEXT_ACTION_IDS.CALL).enabled, false);
  assert.equal(action(model, CONTEXT_ACTION_IDS.FILE).enabled, false);
});

test("GATE 12 enforces role and identity boundaries", () => {
  const restricted = deriveContextCapabilities({
    entity: peer,
    session: { username: "operator", role: "operator", permissions: ["chat:send"] },
    links: { ip: "AVAILABLE", lora: "OFFLINE" },
    taskModuleAvailable: true
  });
  assert.equal(action(restricted, CONTEXT_ACTION_IDS.CALL).enabled, false);
  assert.equal(action(restricted, CONTEXT_ACTION_IDS.TASK).enabled, false);
  assert.equal(action(restricted, CONTEXT_ACTION_IDS.SOS).enabled, false);

  const self = deriveContextCapabilities({ entity: { ...peer, name: "admin" }, session: operatorSession, links: { ip: "AVAILABLE" } });
  assert.equal(action(self, CONTEXT_ACTION_IDS.CALL).enabled, false);
  assert.match(action(self, CONTEXT_ACTION_IDS.CALL).detail, /esta sesion/i);
});

test("GATE 12 shell is accessible and never binds a one-touch SOS transmission", async () => {
  const html = await fs.readFile(new URL("../public/command/index.html", import.meta.url), "utf8");
  const app = await fs.readFile(new URL("../public/command/app.js", import.meta.url), "utf8");
  const worker = await fs.readFile(new URL("../public/command/service-worker.js", import.meta.url), "utf8");
  assert.match(html, /id="context-action-panel" role="dialog"/);
  assert.match(html, /aria-controls="context-action-panel"/);
  assert.match(html, /Ninguna llamada, transferencia, tarea o alerta se ejecuta/);
  assert.match(app, /Gestion SOS abierta; ninguna alerta fue transmitida/);
  assert.doesNotMatch(app, /CONTEXT_ACTION_IDS\.SOS[\s\S]{0,120}sendSos\(/);
  assert.match(worker, /context-actions\.js/);
});
