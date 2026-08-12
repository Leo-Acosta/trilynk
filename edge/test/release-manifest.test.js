import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  createArtifactManifest,
  validateManifest,
  verifyArtifact
} from "../src/release-manifest.js";

test("creates and verifies dev artifact manifest", async (t) => {
  const artifact = await writeTempArtifact(t, "apk-bytes-v1");

  const manifest = await createArtifactManifest({
    artifactPath: artifact,
    channel: "dev",
    version: "0.1.0",
    buildNumber: "1",
    createdAt: "2026-08-12T00:00:00.000Z"
  });
  const verification = await verifyArtifact({ artifactPath: artifact, manifest });

  assert.equal(manifest.channel, "dev");
  assert.equal(manifest.signatureRequiredForProduction, false);
  assert.equal(verification.ok, true);
});

test("detects tampered artifact", async (t) => {
  const artifact = await writeTempArtifact(t, "apk-bytes-v1");
  const manifest = await createArtifactManifest({
    artifactPath: artifact,
    channel: "pilot",
    version: "0.1.0",
    buildNumber: "1"
  });
  await fs.writeFile(artifact, "tampered", "utf8");

  const verification = await verifyArtifact({ artifactPath: artifact, manifest });

  assert.equal(verification.ok, false);
});

test("release manifest requires detached signature", async (t) => {
  const artifact = await writeTempArtifact(t, "apk-bytes-v1");
  const manifest = await createArtifactManifest({
    artifactPath: artifact,
    channel: "release",
    version: "0.1.0",
    buildNumber: "1"
  });

  assert.throws(() => validateManifest(manifest), /requires detached signature/);
});

async function writeTempArtifact(t, content) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "trilynk-release-"));
  t.after(async () => fs.rm(dir, { recursive: true, force: true }));
  const artifact = path.join(dir, "trilynk-mobile.apk");
  await fs.writeFile(artifact, content, "utf8");
  return artifact;
}
