import assert from "node:assert/strict";
import test from "node:test";
import { listModules, MODULE_TRUST_POLICY, verifyModule } from "../src/module-registry.js";

test("reports module trust policy with dynamic code disabled", () => {
  assert.equal(MODULE_TRUST_POLICY.dynamicCodeExecution, false);
  assert.equal(MODULE_TRUST_POLICY.unsignedPackagesAllowed, false);
  assert.ok(MODULE_TRUST_POLICY.requiredProtections.includes("SIGNED_MANIFEST"));
});

test("lists verified and blocked modules", () => {
  const result = listModules();

  assert.equal(result.summary.total, 6);
  assert.equal(result.summary.installed, 3);
  assert.equal(result.summary.locked, 1);
  assert.ok(result.modules.find((module) => module.id === "external-plugin-loader").verified.reason === "unsigned_or_missing_hash");
});

test("rejects dynamic permissions even when a module claims a signature", () => {
  const result = verifyModule({
    status: "INSTALLED",
    signed: true,
    sha256: "hash",
    permissions: ["dynamic:execute"]
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "dynamic_code_not_allowed");
});
