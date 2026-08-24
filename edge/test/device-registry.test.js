import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { ADAPTER_CONTRACTS, DeviceRegistry, DEVICE_STATES } from "../src/device-registry.js";

test("device registry exposes explicit operational states and adapter contracts", async () => {
  const registry = new DeviceRegistry();
  const snapshot = await registry.init();
  assert.ok(snapshot.devices.length >= 7);
  assert.ok(snapshot.devices.every((device) => DEVICE_STATES.includes(device.state)));
  assert.ok(snapshot.devices.every((device) => device.state !== "AVAILABLE"));
  assert.deepEqual(snapshot.adapters, [...ADAPTER_CONTRACTS]);
});

test("device registry rejects ambiguous states", async () => {
  const registry = new DeviceRegistry();
  await registry.init();
  await assert.rejects(() => registry.upsert({
    id: "halow-gateway",
    state: "AVAILABLE"
  }), /invalid_device_state/);
});

test("device registry persists transitions without losing identity", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-devices-"));
  const filePath = path.join(root, "registry.json");
  const registry = new DeviceRegistry({ filePath });
  await registry.init();
  const updated = await registry.upsert({
    id: "browser-location",
    state: "DETECTADO",
    configured: true,
    detected: true,
    evidence: "BROWSER_GEOLOCATION"
  });
  assert.equal(updated.state, "DETECTADO");
  const restored = new DeviceRegistry({ filePath });
  await restored.init();
  assert.equal(restored.list().find((device) => device.id === "browser-location").state, "DETECTADO");
});
