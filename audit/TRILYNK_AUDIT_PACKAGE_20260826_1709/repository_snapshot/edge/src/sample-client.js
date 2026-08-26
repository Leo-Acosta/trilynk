import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EdgeTransportClient } from "./transport-client.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const samplePath = path.join(root, "protocol", "cot-marker-sample.xml");
const payload = await fs.readFile(samplePath, "utf8");
const baseUrl = process.env.TRILYNK_CORE_URL ?? "http://<REDACTED_PRIVATE_IP>.1:8787";

const client = new EdgeTransportClient({ baseUrl });
console.log(await client.status());
console.log(await client.sendCot(payload));
