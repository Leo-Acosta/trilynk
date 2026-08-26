import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const config = {
  host: process.env.TRILYNK_CORE_HOST ?? "<REDACTED_PRIVATE_IP>.1",
  port: Number.parseInt(process.env.TRILYNK_CORE_PORT ?? "8787", 10),
  dataDir: process.env.TRILYNK_CORE_DATA_DIR ?? path.join(root, "data"),
  publicDir: process.env.TRILYNK_CORE_PUBLIC_DIR ?? path.join(root, "public"),
  mapsDir: process.env.TRILYNK_MAPS_DIR ?? path.join(root, "data", "maps"),
  operationExportDir: process.env.TRILYNK_EXPORT_DIR ?? path.join(root, "data", "exports"),
  attachmentsDir: process.env.TRILYNK_ATTACHMENTS_DIR ?? path.join(root, "data", "operations", "attachments"),
  operationalEntitiesFile: process.env.TRILYNK_ENTITIES_FILE ?? path.join(root, "data", "operations", "operational-entities.json"),
  maxBodyBytes: 32 * 1024,
  releaseSignatureConfigured: process.env.TRILYNK_RELEASE_SIGNATURE_CONFIGURED === "true",
  takGateway: {
    endpoint: process.env.TRILYNK_TAK_GATEWAY_URL ?? null,
    clientCertPath: process.env.TRILYNK_TAK_CLIENT_CERT ?? null,
    clientKeyPath: process.env.TRILYNK_TAK_CLIENT_KEY ?? null,
    caCertPath: process.env.TRILYNK_TAK_CA_CERT ?? null,
    serverPinSha256: process.env.TRILYNK_TAK_SERVER_PIN_SHA256 ?? null,
    timeoutMs: Number.parseInt(process.env.TRILYNK_TAK_TIMEOUT_MS ?? "10000", 10),
    syncIntervalMs: Number.parseInt(process.env.TRILYNK_TAK_SYNC_INTERVAL_MS ?? "15000", 10)
  }
};
