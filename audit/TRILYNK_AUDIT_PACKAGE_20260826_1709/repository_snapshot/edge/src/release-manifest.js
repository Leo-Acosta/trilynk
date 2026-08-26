import crypto from "node:crypto";
import fs from "node:fs/promises";

export const RELEASE_CHANNELS = Object.freeze(["dev", "pilot", "release"]);

export async function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  const handle = await fs.open(filePath, "r");
  try {
    for await (const chunk of handle.readableWebStream()) {
      hash.update(Buffer.from(chunk));
    }
  } finally {
    await handle.close();
  }
  return hash.digest("hex");
}

export async function createArtifactManifest({
  artifactPath,
  channel,
  version,
  buildNumber,
  createdAt = new Date().toISOString()
}) {
  validateChannel(channel);
  if (!version || !buildNumber) {
    throw new Error("version and buildNumber are required");
  }
  return {
    schemaVersion: 1,
    product: "TRILYNK Mobile",
    channel,
    version,
    buildNumber,
    artifactName: artifactPath.split(/[\\/]/).at(-1),
    sha256: await sha256File(artifactPath),
    createdAt,
    signature: null,
    signatureRequiredForProduction: channel === "release"
  };
}

export async function verifyArtifact({ artifactPath, manifest }) {
  validateManifest(manifest);
  const actual = await sha256File(artifactPath);
  return {
    ok: actual === manifest.sha256,
    expectedSha256: manifest.sha256,
    actualSha256: actual
  };
}

export function validateManifest(manifest) {
  if (manifest.schemaVersion !== 1) throw new Error("unsupported manifest schema");
  if (manifest.product !== "TRILYNK Mobile") throw new Error("unexpected product");
  validateChannel(manifest.channel);
  if (!/^[a-f0-9]{64}$/i.test(manifest.sha256 ?? "")) throw new Error("invalid sha256");
  if (manifest.channel === "release" && !manifest.signature) {
    throw new Error("release channel requires detached signature");
  }
}

export function validateChannel(channel) {
  if (!RELEASE_CHANNELS.includes(channel)) {
    throw new Error(`invalid release channel: ${channel}`);
  }
}
