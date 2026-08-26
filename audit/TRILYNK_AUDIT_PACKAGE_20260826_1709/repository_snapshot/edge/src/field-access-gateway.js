import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import { createFieldAccessPolicy, isPrivateIpv4 } from "./field-access-policy.js";

const host = required("TRILYNK_FIELD_HOST");
const port = integer(process.env.TRILYNK_FIELD_PORT ?? "9443", "TRILYNK_FIELD_PORT");
const pfxPath = required("TRILYNK_FIELD_TLS_PFX");
const passphrase = required("TRILYNK_FIELD_TLS_PASSPHRASE");
const policy = createFieldAccessPolicy({ allowedIps: required("TRILYNK_FIELD_ALLOWED_IPS") });
const coreHost = "<REDACTED_PRIVATE_IP>.1";
const corePort = integer(process.env.TRILYNK_CORE_PORT ?? "8787", "TRILYNK_CORE_PORT");

if (!isPrivateIpv4(host)) throw new Error("field_host_must_be_private_ipv4");

const tls = { pfx: fs.readFileSync(pfxPath), passphrase, minVersion: "TLSv1.3" };
const clientCaPath = process.env.TRILYNK_FIELD_CLIENT_CA?.trim();
if (clientCaPath) {
  tls.ca = fs.readFileSync(clientCaPath);
  tls.requestCert = true;
  tls.rejectUnauthorized = true;
}

const server = https.createServer(tls, (req, res) => {
  const pathname = new URL(req.url ?? "/", `https://${host}:${port}`).pathname;
  const decision = policy.inspect({ remoteAddress: req.socket.remoteAddress, method: req.method, pathname });
  if (!decision.ok) return sendError(res, decision.statusCode, decision.error);

  const headers = { ...req.headers, host: `${coreHost}:${corePort}`, "x-trilynk-field-client": decision.remote };
  delete headers.connection;
  const upstream = http.request({ host: coreHost, port: corePort, method: req.method, path: req.url, headers }, (upstreamResponse) => {
    const responseHeaders = { ...upstreamResponse.headers, "strict-transport-security": "max-age=86400" };
    delete responseHeaders.connection;
    res.writeHead(upstreamResponse.statusCode ?? 502, responseHeaders);
    upstreamResponse.pipe(res);
  });
  upstream.setTimeout(15_000, () => upstream.destroy(new Error("field_core_timeout")));
  upstream.on("error", () => sendError(res, 502, "field_core_unavailable"));
  req.pipe(upstream);
});

server.requestTimeout = 20_000;
server.headersTimeout = 10_000;
server.listen(port, host, () => {
  console.log(`TRILYNK field access ready at https://${host}:${port}/command`);
  console.log(`Allowed clients: ${policy.allowedIps.join(", ")}; mTLS: ${clientCaPath ? "required" : "off"}`);
});

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name.toLowerCase()}_required`);
  return value;
}

function integer(value, name) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) throw new Error(`${name.toLowerCase()}_invalid`);
  return parsed;
}

function sendError(res, statusCode, error) {
  if (res.headersSent) return res.destroy();
  res.writeHead(statusCode, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify({ error }));
}
