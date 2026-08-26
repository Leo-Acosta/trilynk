import net from "node:net";

const MUTATIONS = [
  /^\/v1\/auth\/(?:login|logout)$/,
  /^\/v1\/deployment-drill\/(?:start|automatic|complete)$/,
  /^\/v1\/deployment-drill\/steps\/[^/]+$/,
  /^\/v1\/location\/(?:records|audit)$/,
  /^\/v1\/compass\/audit$/,
  /^\/v1\/pnt\/audit$/,
  /^\/v1\/communications\/evaluate$/,
  /^\/v1\/chat\/messages$/,
  /^\/v1\/chat\/conversations$/,
  /^\/v1\/chat\/messages\/[^/]+\/receipts$/,
  /^\/v1\/chat\/attachments$/,
  /^\/v1\/chat\/attachments\/[^/]+\/chunks\/\d+$/,
  /^\/v1\/chat\/attachments\/[^/]+\/(?:complete|cancel)$/,
  /^\/v1\/mission\/records$/,
  /^\/v1\/mission\/entities$/,
  /^\/v1\/mission\/plan(?:\/(?:validate|publish-cot))?$/,
  /^\/v1\/sync\/(?:run|outbox\/[^/]+\/retry|conflicts\/[^/]+\/resolve)$/
];

export function createFieldAccessPolicy({ allowedIps }) {
  const clients = new Set(parseAllowedIps(allowedIps));
  if (clients.size === 0) throw new Error("field_allowed_ips_required");

  return {
    allowedIps: [...clients],
    inspect({ remoteAddress, method, pathname }) {
      const remote = normalizeIp(remoteAddress);
      const verb = String(method ?? "").toUpperCase();
      if (!clients.has(remote)) return reject("field_client_not_allowed", 403);
      if (verb === "GET" && isReadable(pathname)) return { ok: true, remote };
      if (["POST", "PATCH"].includes(verb) && MUTATIONS.some((pattern) => pattern.test(pathname))) {
        return { ok: true, remote };
      }
      return reject("field_route_not_allowed", 404);
    }
  };
}

export function parseAllowedIps(value) {
  const entries = Array.isArray(value) ? value : String(value ?? "").split(",");
  const normalized = entries.map(normalizeIp).filter(Boolean);
  for (const ip of normalized) {
    if (net.isIP(ip) !== 4 || !isPrivateIpv4(ip)) throw new Error("invalid_private_field_ip");
  }
  return [...new Set(normalized)];
}

export function isPrivateIpv4(value) {
  const [a, b] = String(value).split(".").map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function isReadable(pathname) {
  return pathname === "/health" ||
    pathname === "/command" ||
    pathname.startsWith("/command/") ||
    pathname.startsWith("/vendor/") ||
    pathname.startsWith("/v1/");
}

function normalizeIp(value) {
  return String(value ?? "").trim().replace(/^::ffff:/, "");
}

function reject(error, statusCode) {
  return { ok: false, error, statusCode };
}
