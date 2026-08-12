import http from "node:http";
import { createDeliveryReceipt, createOutboxEntry, createStoredEvent } from "./domain.js";
import { canSendOverLora, decodeLoraMessage, encodeLoraMessage } from "./lora-codec.js";
import { activateSession, createMediaSession, endSession } from "./media-policy.js";
import { InMemoryMediaSessionStore } from "./media-store.js";
import { AirSimulator } from "./air-simulator.js";
import { tryServeStatic } from "./static-files.js";
import { InMemoryChatStore } from "./chat-store.js";
import { InMemoryMissionStore } from "./mission-store.js";
import { SecurityAuditLog } from "./security-audit.js";
import { LocalFirewall, securityHeaders } from "./security-firewall.js";
import { expiredSessionCookie, LocalAuthService, permissionsFor, sessionCookie } from "./auth.js";
import { SecurityControlState } from "./security-control.js";

export function createApp({
  store,
  nodeId = "trilynk-core-local",
  maxBodyBytes = 32 * 1024,
  mediaStore = new InMemoryMediaSessionStore(),
  airSimulator = new AirSimulator(),
  chatStore = new InMemoryChatStore(),
  missionStore = new InMemoryMissionStore(),
  securityAudit = new SecurityAuditLog(),
  firewall = new LocalFirewall({ auditLog: securityAudit }),
  securityControl = new SecurityControlState(),
  publicDir = null,
  authService = new LocalAuthService(),
  authRequired = false
}) {
  return http.createServer(async (req, res) => {
    try {
      await route({
        req,
        res,
        store,
        nodeId,
        maxBodyBytes,
        mediaStore,
        airSimulator,
        chatStore,
        missionStore,
        securityAudit,
        firewall,
        securityControl,
        publicDir,
        authService,
        authRequired
      });
    } catch (error) {
      sendJson(res, 500, { error: "internal_error", detail: error.message });
    }
  });
}

async function route({
  req,
  res,
  store,
  nodeId,
  maxBodyBytes,
  mediaStore,
  airSimulator,
  chatStore,
  missionStore,
  securityAudit,
  firewall,
  securityControl,
  publicDir,
  authService,
  authRequired
}) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const firewallDecision = firewall.inspect(req, url);
  if (!firewallDecision.ok) {
    sendJson(res, firewallDecision.statusCode, {
      error: firewallDecision.reason
    });
    return;
  }

  if (req.method === "GET" && publicDir && (url.pathname === "/command" || url.pathname.startsWith("/command/"))) {
    if (await tryServeStatic({
      reqPath: url.pathname,
      rootDir: `${publicDir}/command`,
      res,
      extraHeaders: securityHeaders()
    })) {
      return;
    }
  }

  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, {
      status: "ok",
      nodeId,
      role: "TRILYNK Core local edge",
      externalConnections: false
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/auth/login") {
    const body = await readBody(req, maxBodyBytes);
    const result = authService.login(JSON.parse(body));
    if (!result.ok) {
      securityAudit.record({ event: "auth_failed", path: url.pathname });
      sendJson(res, 401, { error: result.error });
      return;
    }
    securityAudit.record({
      event: "auth_login",
      username: result.session.username,
      role: result.session.role
    });
    sendJson(res, 200, {
      session: authService.publicSession(result.session)
    }, {
      "set-cookie": sessionCookie(result.session, Math.floor(authService.sessionTtlMs / 1000))
    });
    return;
  }

  const auth = authenticateRequest({
    req,
    url,
    authRequired,
    authService,
    securityAudit
  });
  if (!auth.ok) {
    sendJson(res, auth.statusCode, { error: auth.error });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/auth/session") {
    sendJson(res, 200, { session: authService.publicSession(auth.session) });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/auth/logout") {
    authService.logout(auth.sessionId);
    securityAudit.record({
      event: "auth_logout",
      username: auth.session.username,
      role: auth.session.role
    });
    sendJson(res, 200, { ok: true }, { "set-cookie": expiredSessionCookie() });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/security/status") {
    const permission = requirePermission(authService, auth.session, "security:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, {
      firewall: firewall.status(),
      control: securityControl.status(),
      auditIntegrity: securityAudit.verifyChain(),
      operators: authService.hasPermission(auth.session, "operators:admin") ? authService.listOperators() : [],
      recentAudit: securityAudit.list().slice(0, 20)
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/security/operators") {
    const permission = requirePermission(authService, auth.session, "operators:admin");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, { operators: authService.listOperators() });
    return;
  }

  if (req.method === "POST" && url.pathname.match(/^\/v1\/security\/operators\/[^/]+\/passphrase$/)) {
    const permission = requirePermission(authService, auth.session, "operators:admin");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const username = decodeURIComponent(url.pathname.split("/")[4]);
    const body = JSON.parse(await readBody(req, maxBodyBytes));
    const result = await authService.changePassphrase({ username, passphrase: body.passphrase });
    securityAudit.record({
      event: result.ok ? "operator_passphrase_changed" : "operator_passphrase_change_rejected",
      username,
      actor: auth.session.username
    });
    sendJson(res, result.ok ? 200 : 404, result);
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/security/mission-mode") {
    const permission = requirePermission(authService, auth.session, "security:mode");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = JSON.parse(await readBody(req, maxBodyBytes));
    const result = await securityControl.setMissionMode({
      mode: body.mode,
      updatedBy: auth.session.username,
      reason: body.reason
    });
    securityAudit.record({
      event: result.ok ? "mission_mode_changed" : "mission_mode_rejected",
      mode: body.mode,
      actor: auth.session.username,
      reason: body.reason
    });
    sendJson(res, result.ok ? 200 : 422, result);
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/reports/mission") {
    const permission = requirePermission(authService, auth.session, "report:export");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, {
      generatedAt: new Date().toISOString(),
      generatedBy: auth.session.username,
      security: {
        firewall: firewall.status(),
        control: securityControl.status(),
        auditIntegrity: securityAudit.verifyChain()
      },
      chat: chatStore.list({}),
      mission: missionStore.list({}),
      media: mediaStore.list(),
      air: {
        status: airSimulator.status(),
        telemetry: airSimulator.currentTelemetry(),
        audit: airSimulator.auditLog()
      },
      events: await store.listEvents(),
      outbox: await store.listOutbox(),
      securityAudit: securityAudit.list()
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/events") {
    sendJson(res, 200, { events: await store.listEvents() });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/outbox") {
    sendJson(res, 200, { outbox: await store.listOutbox() });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/transport/status") {
    sendJson(res, 200, {
      transportId: "edge-http-local",
      type: "HALOW_IP_SIMULATED",
      status: "AVAILABLE",
      capabilities: {
        messages: true,
        files: false,
        audio: false,
        video: false,
        sensitiveCommands: false
      }
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/lora/status") {
    sendJson(res, 200, {
      transportId: "lora-simulated",
      type: "LORA_SIMULATED",
      status: "AVAILABLE",
      maxPayloadBytes: 180,
      capabilities: {
        sos: true,
        position: true,
        alert: true,
        ack: true,
        telemetry: true,
        files: false,
        audio: false,
        video: false,
        maps: false,
        sensitiveCommands: false
      }
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/media/status") {
    sendJson(res, 200, {
      pttAudio: "SIGNALING_ONLY",
      videoCall: "SIGNALING_ONLY",
      droneVideo: "NOT_IMPLEMENTED",
      allowedTransports: ["HALOW_IP", "BACKHAUL"],
      disallowedTransports: ["LORA"],
      mediaPlaneActive: false
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/chat/messages") {
    sendJson(res, 200, {
      messages: chatStore.list({
        channel: url.searchParams.get("channel"),
        kind: url.searchParams.get("kind")
      })
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/chat/messages") {
    const permission = requirePermission(authService, auth.session, "chat:send");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    if (securityControl.status().missionMode === "LOCKED_DOWN") {
      return sendJson(res, 423, { error: "mission_locked_down" });
    }
    const body = await readBody(req, maxBodyBytes);
    const messageRequest = JSON.parse(body);
    let message;
    try {
      message = chatStore.add(messageRequest);
    } catch (error) {
      sendJson(res, 422, { accepted: false, error: error.message });
      return;
    }
    sendJson(res, 202, { message });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/mission/records") {
    sendJson(res, 200, {
      records: missionStore.list({
        type: url.searchParams.get("type")
      })
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/mission/records") {
    const permission = requirePermission(authService, auth.session, "mission:write");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = await readBody(req, maxBodyBytes);
    let record;
    try {
      const request = JSON.parse(body);
      if (securityControl.status().missionMode === "LOCKED_DOWN" && request.type !== "GPS") {
        return sendJson(res, 423, { error: "mission_locked_down", allowedRecordType: "GPS" });
      }
      record = missionStore.add(request);
    } catch (error) {
      sendJson(res, 422, { accepted: false, error: error.message });
      return;
    }
    sendJson(res, 202, { record });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/air/status") {
    sendJson(res, 200, airSimulator.status());
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/air/telemetry") {
    sendJson(res, 200, { telemetry: airSimulator.currentTelemetry() });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/air/audit") {
    sendJson(res, 200, { audit: airSimulator.auditLog() });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/air/commands") {
    const permission = requirePermission(authService, auth.session, "air:command");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    if (securityControl.status().missionMode === "LOCKED_DOWN") {
      return sendJson(res, 423, { error: "mission_locked_down" });
    }
    const body = await readBody(req, maxBodyBytes);
    const command = JSON.parse(body);
    if (authRequired && (!command.confirmation || String(command.reason ?? "").trim().length < 4)) {
      return sendJson(res, 409, { error: "confirmation_required", requiredFields: ["confirmation", "reason"] });
    }
    const result = airSimulator.handleCommand(command);
    sendJson(res, result.accepted ? 202 : 422, result);
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/media/sessions") {
    sendJson(res, 200, { sessions: mediaStore.list() });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/media/sessions") {
    const permission = requirePermission(authService, auth.session, "media:signal");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    if (securityControl.status().missionMode === "LOCKED_DOWN") {
      return sendJson(res, 423, { error: "mission_locked_down" });
    }
    const body = await readBody(req, maxBodyBytes);
    const request = JSON.parse(body);
    const session = mediaStore.save(createMediaSession(request));
    sendJson(res, session.status === "REJECTED" ? 422 : 202, { session });
    return;
  }

  if (req.method === "POST" && url.pathname.match(/^\/v1\/media\/sessions\/[^/]+\/activate$/)) {
    const permission = requirePermission(authService, auth.session, "media:signal");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const sessionId = url.pathname.split("/")[4];
    const session = mediaStore.get(sessionId);
    if (!session) {
      sendJson(res, 404, { error: "session_not_found" });
      return;
    }
    const updated = mediaStore.save(activateSession(session));
    sendJson(res, 200, { session: updated });
    return;
  }

  if (req.method === "POST" && url.pathname.match(/^\/v1\/media\/sessions\/[^/]+\/end$/)) {
    const permission = requirePermission(authService, auth.session, "media:signal");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const sessionId = url.pathname.split("/")[4];
    const session = mediaStore.get(sessionId);
    if (!session) {
      sendJson(res, 404, { error: "session_not_found" });
      return;
    }
    const updated = mediaStore.save(endSession(session));
    sendJson(res, 200, { session: updated });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/lora/send") {
    const permission = requirePermission(authService, auth.session, "lora:sos");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = await readBody(req, maxBodyBytes);
    const request = JSON.parse(body);
    if (securityControl.status().missionMode === "LOCKED_DOWN" && request.envelope?.priority !== "P0_EMERGENCY") {
      return sendJson(res, 423, { error: "mission_locked_down", allowedPriority: "P0_EMERGENCY" });
    }
    if (!canSendOverLora(request.envelope)) {
      sendJson(res, 422, {
        accepted: false,
        transportId: "lora-simulated",
        error: "payload_not_allowed_for_lora"
      });
      return;
    }
    const encoded = encodeLoraMessage(request.message);
    const decoded = decodeLoraMessage(encoded);
    sendJson(res, 202, {
      accepted: true,
      transportId: "lora-simulated",
      encodedBytes: Buffer.byteLength(encoded, "utf8"),
      message: decoded
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/events") {
    if (securityControl.status().missionMode === "LOCKED_DOWN") {
      return sendJson(res, 423, { error: "mission_locked_down" });
    }
    const body = await readBody(req, maxBodyBytes);
    const contentType = req.headers["content-type"] ?? "";
    const payload = contentType.includes("application/json") ? JSON.parse(body).payload : body;
    const event = createStoredEvent({ payload, source: "http-local" });
    const outboxEntry = createOutboxEntry(event);
    const result = await store.appendEvent(event, outboxEntry);
    const receipt = createDeliveryReceipt({
      event,
      outboxEntry,
      duplicate: result.duplicate
    });
    sendJson(res, result.duplicate ? 200 : 202, {
      ...receipt
    });
    return;
  }

  sendJson(res, 404, { error: "not_found" });
}

function authenticateRequest({ req, url, authRequired, authService, securityAudit }) {
  if (!authRequired || !url.pathname.startsWith("/v1/")) {
    return {
      ok: true,
      session: { username: "local-test", role: "admin", permissions: permissionsFor("admin") },
      sessionId: "local-test"
    };
  }
  if (url.pathname === "/v1/auth/login") {
    return { ok: true };
  }
  const auth = authService.authenticate(req);
  if (!auth.ok) {
    securityAudit.record({ event: "auth_blocked", reason: auth.error, path: url.pathname });
    return auth;
  }
  if (req.method === "POST" && !authService.verifyCsrf(req, auth.session)) {
    securityAudit.record({
      event: "csrf_blocked",
      username: auth.session.username,
      path: url.pathname
    });
    return { ok: false, statusCode: 403, error: "csrf_required" };
  }
  return auth;
}

function requirePermission(authService, session, permission) {
  const result = authService.requirePermission(session, permission);
  if (!result.ok) {
    return result;
  }
  return { ok: true };
}

function readBody(req, maxBodyBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      size += Buffer.byteLength(chunk, "utf8");
      if (size > maxBodyBytes) {
        reject(new Error("request body too large"));
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function sendJson(res, statusCode, body, extraHeaders = {}) {
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...securityHeaders(),
    ...extraHeaders
  });
  res.end(`${JSON.stringify(body)}\n`);
}
