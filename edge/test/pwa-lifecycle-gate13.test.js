import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateUpdateReadiness,
  lifecycleState,
  restoreRuntimeSnapshot,
  sanitizeRuntimeSnapshot
} from "../public/command/pwa-lifecycle.js";

test("GATE 13 persists only bounded non-secret operational UI state", () => {
  const snapshot = sanitizeRuntimeSnapshot({
    build: "gate-13",
    view: "plan",
    conversationId: "room:alpha",
    mapPackageId: "ba-50km",
    planDraftDirty: true,
    ["csrf" + "Token"]: "must-not-survive",
    ["pass" + "phrase"]: "must-not-survive"
  }, 1_000);
  assert.deepEqual(Object.keys(snapshot), ["schemaVersion", "build", "savedAt", "reason", "view", "conversationId", "mapPackageId", "planDraftDirty"]);
  assert.equal(snapshot.view, "plan");
  assert.equal(JSON.stringify(snapshot).includes("must-not-survive"), false);
});

test("GATE 13 rejects stale, malformed and future lifecycle snapshots", () => {
  assert.equal(restoreRuntimeSnapshot("not-json", { now: 10_000 }), null);
  assert.equal(restoreRuntimeSnapshot({ schemaVersion: 1, savedAt: 0 }, { now: 100_000, maxAgeMs: 1_000 }), null);
  assert.equal(restoreRuntimeSnapshot({ schemaVersion: 1, savedAt: 100_001 }, { now: 1_000 }), null);
  assert.equal(restoreRuntimeSnapshot({ schemaVersion: 1, savedAt: 900, view: "unknown" }, { now: 1_000 })?.view, "overview");
  assert.equal(restoreRuntimeSnapshot({ schemaVersion: 2, savedAt: 900, view: "plan" }, { now: 1_000 }), null);
});

test("GATE 13 blocks atomic update while critical operator work is active", () => {
  assert.deepEqual(evaluateUpdateReadiness(), { ready: true, blockers: [] });
  const blocked = evaluateUpdateReadiness({ planDraftDirty: true, voiceRecording: true, pttHeld: true, callActive: true });
  assert.equal(blocked.ready, false);
  assert.deepEqual(blocked.blockers, ["PLAN_SIN_GUARDAR", "NOTA_DE_VOZ_ACTIVA", "PTT_ACTIVO", "LLAMADA_ACTIVA"]);
});

test("GATE 13 reports foreground, background, freeze and offline lifecycle honestly", () => {
  assert.equal(lifecycleState({ visibility: "visible", online: true }), "ACTIVE");
  assert.equal(lifecycleState({ visibility: "hidden", online: true }), "BACKGROUND");
  assert.equal(lifecycleState({ visibility: "visible", online: false }), "OFFLINE_ACTIVE");
  assert.equal(lifecycleState({ visibility: "hidden", online: false, frozen: true }), "FROZEN");
});
