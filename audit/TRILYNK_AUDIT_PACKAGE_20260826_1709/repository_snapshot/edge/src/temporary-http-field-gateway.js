import http from "node:http";
import { createFieldAccessPolicy, isPrivateIpv4 } from "./field-access-policy.js";

const host = required("TRILYNK_FIELD_HOST");
const port = integer(process.env.TRILYNK_FIELD_PORT ?? "8787", "TRILYNK_FIELD_PORT");
const policy = createFieldAccessPolicy({ allowedIps: required("TRILYNK_FIELD_ALLOWED_IPS") });
const coreHost = "<REDACTED_PRIVATE_IP>.1";
const corePort = integer(process.env.TRILYNK_CORE_PORT ?? "8787", "TRILYNK_CORE_PORT");

if (process.env.TRILYNK_ALLOW_INSECURE_FIELD_HTTP !== "I_UNDERSTAND_HTTP_IS_UNENCRYPTED") {
  throw new Error("explicit_insecure_http_acknowledgement_required");
}
if (!isPrivateIpv4(host)) throw new Error("field_host_must_be_private_ipv4");

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url ?? "/", `http://${host}:${port}`).pathname;
  const decision = policy.inspect({ remoteAddress: req.socket.remoteAddress, method: req.method, pathname });
  if (!decision.ok) return sendError(res, decision.statusCode, decision.error);

  const headers = {
    ...req.headers,
    host: `${coreHost}:${corePort}`,
    "x-trilynk-field-client": decision.remote,
    "x-forwarded-proto": "http"
  };
  delete headers.connection;

  const upstream = http.request({ host: coreHost, port: corePort, method: req.method, path: req.url, headers }, (upstreamResponse) => {
    const responseHeaders = {
      ...upstreamResponse.headers,
      "cache-control": upstreamResponse.headers["cache-control"] ?? "no-store",
      "x-trilynk-insecure-field-test": "true"
    };
    delete responseHeaders.connection;
    delete responseHeaders["strict-transport-security"];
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
  console.warn(`TEMPORARY INSECURE HTTP field access: http://${host}:${port}/command`);
  console.warn(`Allowed clients: ${policy.allowedIps.join(", ")}`);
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
