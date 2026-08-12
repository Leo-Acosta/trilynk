import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const config = {
  host: process.env.TRILYNK_CORE_HOST ?? "127.0.0.1",
  port: Number.parseInt(process.env.TRILYNK_CORE_PORT ?? "8787", 10),
  dataDir: process.env.TRILYNK_CORE_DATA_DIR ?? path.join(root, "data"),
  publicDir: process.env.TRILYNK_CORE_PUBLIC_DIR ?? path.join(root, "public"),
  maxBodyBytes: 32 * 1024
};
