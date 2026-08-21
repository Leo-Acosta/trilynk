import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { sha256 } from "./domain.js";

export async function createOperationExport({
  exportDir,
  generatedBy,
  missionConfig,
  missionPlan,
  chat,
  missionRecords,
  operationalEntities = [],
  media,
  air,
  events,
  outbox,
  security,
  signingKey = process.env.TRILYNK_EXPORT_SIGNING_KEY ?? "trilynk-local-dev-signing-key",
  createdAt = new Date().toISOString()
}) {
  await fs.mkdir(exportDir, { recursive: true });
  const packageData = {
    schemaVersion: 1,
    product: "TRILYNK Operation Package",
    generatedAt: createdAt,
    generatedBy,
    missionConfig,
    missionPlan,
    chat,
    missionRecords,
    operationalEntities,
    media,
    air,
    events,
    outbox,
    security
  };
  const payload = stableStringify(packageData);
  const packagePath = path.join(exportDir, `trilynk-operation-${Date.parse(createdAt)}.json`);
  await fs.writeFile(packagePath, payload, "utf8");
  const payloadSha256 = sha256(payload);
  const signature = signPayload(payloadSha256, signingKey);
  const manifest = {
    schemaVersion: 1,
    product: "TRILYNK Operation Export",
    packageName: path.basename(packagePath),
    generatedAt: createdAt,
    generatedBy,
    sha256: payloadSha256,
    signature: {
      algorithm: "HMAC-SHA256",
      scope: "LOCAL_DEVELOPMENT",
      value: signature
    }
  };
  const manifestPath = `${packagePath}.manifest.json`;
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
  return { packagePath, manifestPath, manifest };
}

export async function verifyOperationExport({ packagePath, manifest, signingKey = process.env.TRILYNK_EXPORT_SIGNING_KEY ?? "trilynk-local-dev-signing-key" }) {
  validateOperationManifest(manifest);
  const payload = await fs.readFile(packagePath, "utf8");
  const actualSha256 = sha256(payload);
  const expectedSignature = signPayload(actualSha256, signingKey);
  return {
    ok: actualSha256 === manifest.sha256 && expectedSignature === manifest.signature.value,
    actualSha256,
    expectedSha256: manifest.sha256,
    signatureOk: expectedSignature === manifest.signature.value
  };
}

export function validateOperationManifest(manifest) {
  if (manifest.schemaVersion !== 1) throw new Error("unsupported operation export schema");
  if (manifest.product !== "TRILYNK Operation Export") throw new Error("unexpected operation export product");
  if (!/^[a-f0-9]{64}$/i.test(manifest.sha256 ?? "")) throw new Error("invalid operation export sha256");
  if (manifest.signature?.algorithm !== "HMAC-SHA256") throw new Error("unsupported operation export signature");
}

function signPayload(value, signingKey) {
  return crypto.createHmac("sha256", signingKey).update(value, "utf8").digest("hex");
}

function stableStringify(value) {
  return JSON.stringify(sortKeys(value), null, 2);
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])]));
}
