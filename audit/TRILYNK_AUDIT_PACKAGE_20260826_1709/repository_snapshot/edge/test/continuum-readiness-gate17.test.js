import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { evaluateContinuumReadiness } from "../src/continuum-readiness.js";
import { FieldValidationStore } from "../src/field-validation-store.js";
import { DeploymentDrillStore } from "../src/deployment-drill-store.js";
import { createApp } from "../src/http.js";
import { JsonlStore } from "../src/store.js";

const NOW = new Date().toISOString();

test("GATE 17.0 remains blocked when physical evidence is pending", () => {
  const report = evaluateContinuumReadiness({
    fieldValidation: new FieldValidationStore().get(),
    deploymentDrill: new DeploymentDrillStore().get(),
    assessedAt: NOW
  });

  assert.equal(report.gate, "17.0");
  assert.equal(report.decision, "BLOCKED");
  assert.equal(report.score, 0);
  assert.deepEqual(report.nextAuthorizedSubgates, []);
  assert.ok(report.blockingConditions.some((entry) => entry.id === "gps-physical"));
});

test("GATE 17.0 is deterministic and authorizes only 17.1 and 17.2 after complete evidence", async () => {
  const field = await completeFieldValidation();
  const drill = await completeDeploymentDrill();
  const first = evaluateContinuumReadiness({ fieldValidation: field, deploymentDrill: drill, assessedAt: NOW });
  const second = evaluateContinuumReadiness({ fieldValidation: field, deploymentDrill: drill, assessedAt: NOW });

  assert.equal(first.decision, "GO", JSON.stringify(first.dimensions));
  assert.equal(first.score, 100);
  assert.equal(first.confidence, 1);
  assert.deepEqual(first.nextAuthorizedSubgates, ["17.1", "17.2"]);
  assert.equal(first.evidenceSha256, second.evidenceSha256);
});

test("GATE 17.0 blocks contradictory and stale evidence", async () => {
  const field = await completeFieldValidation();
  const drill = await completeDeploymentDrill();
  field.checks.find((entry) => entry.id === "gps-physical").status = "FAIL";
  const contradicted = evaluateContinuumReadiness({ fieldValidation: field, deploymentDrill: drill, assessedAt: NOW });
  assert.equal(contradicted.dimensions.find((entry) => entry.id === "gps-physical").status, "CONTRADICTED");

  field.checks.find((entry) => entry.id === "gps-physical").status = "PASS";
  for (const check of field.checks) if (check.evidence) check.evidence.capturedAt = "2026-01-01T00:00:00.000Z";
  for (const step of drill.steps) if (step.evidence) step.evidence.capturedAt = "2026-01-01T00:00:00.000Z";
  const stale = evaluateContinuumReadiness({ fieldValidation: field, deploymentDrill: drill, assessedAt: NOW });
  assert.equal(stale.decision, "BLOCKED");
  assert.ok(stale.dimensions.some((entry) => entry.status === "STALE"));
});

test("continuum readiness endpoint exposes an honest blocked report", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-continuum-"));
  t.after(async () => fs.rm(root, { recursive: true, force: true }));
  const queue = new JsonlStore(path.join(root, "queue"));
  await queue.init();
  const server = createApp({ store: queue });
  await new Promise((resolve) => server.listen(0, "<REDACTED_PRIVATE_IP>.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await fetch(`http://<REDACTED_PRIVATE_IP>.1:${server.address().port}/v1/continuum/readiness`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.report.gate, "17.0");
  assert.equal(body.report.decision, "BLOCKED");
  assert.ok(body.report.blockingConditions.length > 0);
});

async function completeFieldValidation() {
  const store = new FieldValidationStore();
  await store.start({ actor: "supervisor", deviceLabel: "campo-17" });
  for (const check of store.get().checks) {
    const result = await store.recordCheck(check.id, {
      status: "PASS",
      source: check.kind === "AUTOMATED" ? "AUTOMATED" : check.kind === "EXTERNAL" ? "EXTERNAL" : "PHYSICAL",
      note: "Evidencia fisica verificada para prueba",
      evidence: check.kind === "AUTOMATED" ? { reference: check.id } : evidence(check.id)
    }, "supervisor");
    assert.equal(result.ok, true, `${check.id}:${result.error ?? "unknown"}`);
  }
  await store.complete("supervisor");
  return store.get();
}

async function completeDeploymentDrill() {
  const store = new DeploymentDrillStore();
  await store.start({ actor: "supervisor", label: "gate-17" });
  for (const step of store.get().steps) {
    const result = await store.record(step.id, {
      status: "PASS",
      source: step.kind === "AUTOMATED" ? "AUTOMATED" : step.kind === "EXTERNAL" ? "EXTERNAL" : "PHYSICAL",
      note: "Evidencia fisica verificada para prueba",
      evidence: step.kind === "AUTOMATED" ? { reference: step.id } : evidence(step.id)
    }, "supervisor");
    assert.equal(result.ok, true, `${step.id}:${result.error ?? "unknown"}`);
  }
  await store.complete("supervisor");
  return store.get();
}

function evidence(id) {
  return {
    capturedAt: NOW,
    secureContext: true,
    deviceClass: id.startsWith("phone") ? "PHONE" : "TABLET",
    viewport: "1280x800",
    orientation: "landscape-primary",
    observedOrientations: "portrait-primary,landscape-primary",
    gpsMode: "GPS_REAL",
    accuracy: 6,
    compassMode: "SENSOR_REAL",
    heading: 90,
    suspendObserved: true,
    resumeObserved: true,
    durableStateRestored: true,
    audioMode: "REAL",
    bidirectional: true,
    peerCount: 2,
    deviceCount: 3,
    localCoreReachable: true,
    wanOfflineObserved: true,
    queuedOperations: 2,
    recovered: true,
    duplicates: 0,
    lost: 0,
    receiptId: "receipt-gate17",
    idempotencyKey: "event-gate17",
    centralMode: "CENTRAL_READY"
  };
}
