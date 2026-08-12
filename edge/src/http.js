import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { createDeliveryReceipt, createOutboxEntry, createStoredEvent } from "./domain.js";
import { canSendOverLora, decodeLoraMessage, encodeLoraMessage } from "./lora-codec.js";
import { activateSession, createMediaSession, endSession, VIDEO_TRANSPORT_POLICY } from "./media-policy.js";
import { InMemoryMediaSessionStore } from "./media-store.js";
import { AirSimulator } from "./air-simulator.js";
import { tryServeStatic } from "./static-files.js";
import { InMemoryChatStore } from "./chat-store.js";
import { InMemoryMissionStore } from "./mission-store.js";
import { MissionConfigStore } from "./mission-config-store.js";
import { MissionPlanStore, planToCot } from "./mission-plan-store.js";
import { createOperationExport, verifyOperationExport } from "./operation-export.js";
import { listModules } from "./module-registry.js";
import { SecurityAuditLog } from "./security-audit.js";
import { LocalFirewall, securityHeaders } from "./security-firewall.js";
import { expiredSessionCookie, LocalAuthService, permissionsFor, sessionCookie } from "./auth.js";
import { SecurityControlState } from "./security-control.js";

const DEFAULT_OPERATION_EXPORT_RETENTION = {
  maxPackages: 12,
  maxAgeDays: 30,
  requireVerifiedBeforeDelete: true
};

export function createApp({
  store,
  nodeId = "trilynk-core-local",
  maxBodyBytes = 32 * 1024,
  mediaStore = new InMemoryMediaSessionStore(),
  airSimulator = new AirSimulator(),
  chatStore = new InMemoryChatStore(),
  missionStore = new InMemoryMissionStore(),
  missionConfigStore = new MissionConfigStore(),
  missionPlanStore = new MissionPlanStore(),
  securityAudit = new SecurityAuditLog(),
  firewall = new LocalFirewall({ auditLog: securityAudit }),
  securityControl = new SecurityControlState(),
  publicDir = null,
  authService = new LocalAuthService(),
  authRequired = false,
  operationExportDir = `${process.cwd()}/data/exports`,
  operationExportRetention = DEFAULT_OPERATION_EXPORT_RETENTION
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
        missionConfigStore,
        missionPlanStore,
        securityAudit,
        firewall,
        securityControl,
        publicDir,
        authService,
        authRequired,
        operationExportDir,
        operationExportRetention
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
  missionConfigStore,
  missionPlanStore,
  securityAudit,
  firewall,
  securityControl,
  publicDir,
  authService,
  authRequired,
  operationExportDir,
  operationExportRetention
}) {
  const retentionPolicy = normalizeRetentionPolicy(operationExportRetention);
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

  if (req.method === "GET" && url.pathname === "/v1/modules/status") {
    const permission = requirePermission(authService, auth.session, "security:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, listModules());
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
      missionConfig: missionConfigStore.get(),
      missionPlan: missionPlanStore.get(),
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

  if (req.method === "POST" && url.pathname === "/v1/reports/operation-export") {
    const permission = requirePermission(authService, auth.session, "report:export");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const result = await createOperationExport({
      exportDir: operationExportDir,
      generatedBy: auth.session.username,
      missionConfig: missionConfigStore.get(),
      missionPlan: missionPlanStore.get(),
      chat: chatStore.list({}),
      missionRecords: missionStore.list({}),
      media: mediaStore.list(),
      air: airSimulator.snapshot(),
      events: await store.listEvents(),
      outbox: await store.listOutbox(),
      security: {
        firewall: firewall.status(),
        control: securityControl.status(),
        auditIntegrity: securityAudit.verifyChain()
      }
    });
    securityAudit.record({
      event: "operation_export_created",
      actor: auth.session.username,
      packageName: result.manifest.packageName,
      sha256: result.manifest.sha256
    });
    sendJson(res, 201, {
      ok: true,
      packagePath: result.packagePath,
      manifestPath: result.manifestPath,
      manifest: result.manifest,
      packageUrl: `/v1/reports/operation-export/files/${encodeURIComponent(result.manifest.packageName)}`,
      manifestUrl: `/v1/reports/operation-export/files/${encodeURIComponent(result.manifest.packageName)}/manifest`
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/reports/operation-export/history") {
    const permission = requirePermission(authService, auth.session, "report:export");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const exports = await listOperationExports(operationExportDir, retentionPolicy);
    sendJson(res, 200, {
      exports,
      retention: summarizeOperationRetention(exports, retentionPolicy)
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/reports/operation-export/retention/apply") {
    const permission = requirePermission(authService, auth.session, "report:export");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
    const exports = await listOperationExports(operationExportDir, retentionPolicy);
    const candidates = exports.filter((entry) => entry.retention.expired || entry.retention.overLimit);
    const results = [];
    for (const entry of candidates) {
      const deleted = await deleteOperationExport({
        operationExportDir,
        packageName: entry.packageName,
        retentionPolicy,
        reason: body.reason ?? "retention_policy",
        actor: auth.session.username,
        securityAudit
      });
      results.push(deleted);
    }
    const audit = securityAudit.record({
      event: "operation_export_retention_applied",
      actor: auth.session.username,
      candidates: candidates.length,
      deleted: results.filter((entry) => entry.ok).length,
      blocked: results.filter((entry) => !entry.ok).length,
      policy: retentionPolicy
    });
    sendJson(res, 200, {
      ok: true,
      policy: retentionPolicy,
      results,
      auditSeal: audit.hash
    });
    return;
  }

  if (req.method === "GET" && url.pathname.match(/^\/v1\/reports\/operation-export\/files\/[^/]+(?:\/manifest)?$/)) {
    const permission = requirePermission(authService, auth.session, "report:export");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const parts = url.pathname.split("/");
    const packageName = decodeURIComponent(parts[5] ?? "");
    const wantsManifest = parts[6] === "manifest";
    const fileResult = resolveOperationExportFile({
      operationExportDir,
      packageName,
      wantsManifest
    });
    if (!fileResult.ok) return sendJson(res, fileResult.statusCode, { error: fileResult.error });
    await sendFile(res, fileResult.filePath, {
      contentType: "application/json; charset=utf-8",
      disposition: wantsManifest ? "inline" : `attachment; filename="${fileResult.fileName}"`
    });
    return;
  }

  if (req.method === "DELETE" && url.pathname.match(/^\/v1\/reports\/operation-export\/files\/[^/]+$/)) {
    const permission = requirePermission(authService, auth.session, "report:export");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const packageName = decodeURIComponent(url.pathname.split("/")[5] ?? "");
    const body = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
    const deleted = await deleteOperationExport({
      operationExportDir,
      packageName,
      retentionPolicy,
      reason: body.reason ?? "manual_cleanup",
      actor: auth.session.username,
      securityAudit
    });
    if (!deleted.ok) return sendJson(res, deleted.statusCode, { ok: false, error: deleted.error });
    sendJson(res, 200, deleted);
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/reports/operation-export/verify") {
    const permission = requirePermission(authService, auth.session, "report:export");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
    const resolved = resolveOperationExportVerification({
      operationExportDir,
      packagePath: body.packagePath,
      packageName: body.packageName
    });
    if (!resolved.ok) return sendJson(res, resolved.statusCode, { ok: false, error: resolved.error });
    const manifest = body.manifest ?? await readOperationManifest({
      operationExportDir,
      packageName: resolved.packageName
    });
    const result = await verifyOperationExport({
      packagePath: resolved.packagePath,
      manifest
    });
    const audit = securityAudit.record({
      event: "operation_export_verified",
      actor: auth.session.username,
      packageName: manifest.packageName,
      ok: result.ok,
      sha256: manifest.sha256
    });
    if (result.ok) {
      await writeOperationCustody({
        operationExportDir,
        packageName: manifest.packageName,
        custody: {
          packageName: manifest.packageName,
          verified: true,
          verifiedAt: audit.at,
          verifiedBy: auth.session.username,
          sha256: manifest.sha256,
          auditId: audit.id,
          auditSeal: audit.hash
        }
      });
    }
    sendJson(res, result.ok ? 200 : 422, {
      ...result,
      packageName: manifest.packageName,
      verifiedAt: audit.at,
      custodySeal: result.ok ? audit.hash : null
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
      allowedTransports: VIDEO_TRANSPORT_POLICY.allowedMediaTransports,
      disallowedTransports: VIDEO_TRANSPORT_POLICY.disallowedMediaTransports,
      mediaPlaneActive: VIDEO_TRANSPORT_POLICY.mediaPlaneActive,
      videoTransportPolicy: VIDEO_TRANSPORT_POLICY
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

  if (req.method === "GET" && url.pathname === "/v1/mission/config") {
    const permission = requirePermission(authService, auth.session, "mission:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, { config: missionConfigStore.get() });
    return;
  }

  if (req.method === "PATCH" && url.pathname === "/v1/mission/config") {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    if (securityControl.status().missionMode === "LOCKED_DOWN") {
      return sendJson(res, 423, { error: "mission_locked_down" });
    }
    const patch = JSON.parse(await readBody(req, maxBodyBytes));
    const result = await missionConfigStore.update(patch, { updatedBy: auth.session.username });
    securityAudit.record({
      event: result.ok ? "mission_config_updated" : "mission_config_update_rejected",
      actor: auth.session.username,
      status: result.config?.status,
      error: result.error
    });
    sendJson(res, result.ok ? 200 : 409, result);
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/mission/config/validate") {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const result = await missionConfigStore.validate({ updatedBy: auth.session.username });
    securityAudit.record({
      event: result.ok ? "mission_config_validated" : "mission_config_validation_failed",
      actor: auth.session.username,
      errors: result.validation.errors
    });
    sendJson(res, result.ok ? 200 : 422, result);
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/mission/config/activate") {
    const permission = requirePermission(authService, auth.session, "mission:activate");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const result = await missionConfigStore.activate({ updatedBy: auth.session.username });
    securityAudit.record({
      event: result.ok ? "mission_activated" : "mission_activation_rejected",
      actor: auth.session.username,
      error: result.error
    });
    sendJson(res, result.ok ? 200 : 409, result);
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/mission/config/close") {
    const permission = requirePermission(authService, auth.session, "mission:activate");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = JSON.parse(await readBody(req, maxBodyBytes));
    const result = await missionConfigStore.close({
      updatedBy: auth.session.username,
      reason: body.reason
    });
    securityAudit.record({
      event: result.ok ? "mission_closed" : "mission_close_rejected",
      actor: auth.session.username,
      reason: body.reason,
      error: result.error
    });
    sendJson(res, result.ok ? 200 : 409, result);
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/mission/plan") {
    const permission = requirePermission(authService, auth.session, "mission:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, { plan: missionPlanStore.get() });
    return;
  }

  if (req.method === "PATCH" && url.pathname === "/v1/mission/plan") {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    if (securityControl.status().missionMode === "LOCKED_DOWN") {
      return sendJson(res, 423, { error: "mission_locked_down" });
    }
    const patch = JSON.parse(await readBody(req, maxBodyBytes));
    const result = await missionPlanStore.update(patch, { updatedBy: auth.session.username });
    securityAudit.record({
      event: "mission_plan_updated",
      actor: auth.session.username,
      status: result.plan.status,
      waypoints: result.plan.waypoints.length
    });
    sendJson(res, 200, result);
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/mission/plan/validate") {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const result = await missionPlanStore.validate({ updatedBy: auth.session.username });
    securityAudit.record({
      event: result.ok ? "mission_plan_validated" : "mission_plan_validation_failed",
      actor: auth.session.username,
      errors: result.validation.errors
    });
    sendJson(res, result.ok ? 200 : 422, result);
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/mission/plan/publish-cot") {
    const permission = requirePermission(authService, auth.session, "plan:publish");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    if (securityControl.status().missionMode === "LOCKED_DOWN") {
      return sendJson(res, 423, { error: "mission_locked_down" });
    }
    const plan = missionPlanStore.get();
    const missionConfig = missionConfigStore.get();
    if (plan.status !== "VALIDATED" && plan.status !== "PUBLISHED") {
      return sendJson(res, 409, { ok: false, error: "plan_must_be_validated", plan });
    }
    const cot = planToCot(plan, {
      missionCode: missionConfig.identity?.code,
      actor: auth.session.username
    });
    if (!cot.ok) {
      return sendJson(res, 422, cot);
    }
    const event = createStoredEvent({ payload: cot.cot, source: "mission-plan" });
    const outboxEntry = createOutboxEntry(event);
    const stored = await store.appendEvent(event, outboxEntry);
    const updated = await missionPlanStore.markPublished({ uid: cot.uid, updatedBy: auth.session.username });
    securityAudit.record({
      event: "mission_plan_cot_published",
      actor: auth.session.username,
      uid: cot.uid,
      duplicate: stored.duplicate
    });
    sendJson(res, stored.duplicate ? 200 : 202, {
      ok: true,
      uid: cot.uid,
      duplicate: stored.duplicate,
      receipt: createDeliveryReceipt({ event, outboxEntry, duplicate: stored.duplicate }),
      plan: updated.plan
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

function resolveOperationExportFile({ operationExportDir, packageName, wantsManifest }) {
  if (!/^trilynk-operation-\d+\.json$/.test(packageName)) {
    return { ok: false, statusCode: 400, error: "invalid_export_package_name" };
  }
  const allowedRoot = path.resolve(operationExportDir);
  const fileName = wantsManifest ? `${packageName}.manifest.json` : packageName;
  const filePath = path.resolve(allowedRoot, fileName);
  if (!filePath.startsWith(`${allowedRoot}${path.sep}`)) {
    return { ok: false, statusCode: 403, error: "export_path_not_allowed" };
  }
  return { ok: true, filePath, fileName };
}

function resolveOperationExportVerification({ operationExportDir, packagePath, packageName }) {
  if (packageName) {
    const fileResult = resolveOperationExportFile({
      operationExportDir,
      packageName,
      wantsManifest: false
    });
    return fileResult.ok
      ? { ok: true, packagePath: fileResult.filePath, packageName }
      : fileResult;
  }
  const resolvedPackage = path.resolve(String(packagePath ?? ""));
  const allowedRoot = path.resolve(operationExportDir);
  if (!packagePath || !resolvedPackage.startsWith(`${allowedRoot}${path.sep}`)) {
    return { ok: false, statusCode: 403, error: "export_path_not_allowed" };
  }
  return { ok: true, packagePath: resolvedPackage, packageName: path.basename(resolvedPackage) };
}

async function listOperationExports(operationExportDir, retentionPolicy = DEFAULT_OPERATION_EXPORT_RETENTION) {
  try {
    const entries = await fs.readdir(operationExportDir, { withFileTypes: true });
    const packageNames = entries
      .filter((entry) => entry.isFile() && /^trilynk-operation-\d+\.json$/.test(entry.name))
      .map((entry) => entry.name);
    const rows = await Promise.all(packageNames.map(async (packageName) => {
      const manifest = await readOperationManifest({ operationExportDir, packageName }).catch(() => null);
      const packagePath = path.resolve(operationExportDir, packageName);
      const stats = await fs.stat(packagePath);
      const custody = await readOperationCustody({ operationExportDir, packageName }).catch(() => null);
      return {
        packageName,
        generatedAt: manifest?.generatedAt ?? stats.mtime.toISOString(),
        generatedBy: manifest?.generatedBy ?? "--",
        sha256: manifest?.sha256 ?? "--",
        signatureScope: manifest?.signature?.scope ?? "--",
        sizeBytes: stats.size,
        packageUrl: `/v1/reports/operation-export/files/${encodeURIComponent(packageName)}`,
        manifestUrl: `/v1/reports/operation-export/files/${encodeURIComponent(packageName)}/manifest`,
        hasManifest: Boolean(manifest),
        custody: custody ?? { verified: false },
        retention: {}
      };
    }));
    const sorted = rows.sort((a, b) => String(b.generatedAt).localeCompare(String(a.generatedAt)));
    return sorted.map((entry, index) => ({
      ...entry,
      retention: operationRetentionState(entry, index, retentionPolicy)
    }));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function readOperationManifest({ operationExportDir, packageName }) {
  const fileResult = resolveOperationExportFile({
    operationExportDir,
    packageName,
    wantsManifest: true
  });
  if (!fileResult.ok) throw new Error(fileResult.error);
  return JSON.parse(await fs.readFile(fileResult.filePath, "utf8"));
}

async function readOperationCustody({ operationExportDir, packageName }) {
  const fileResult = resolveOperationExportFile({
    operationExportDir,
    packageName,
    wantsManifest: false
  });
  if (!fileResult.ok) throw new Error(fileResult.error);
  return JSON.parse(await fs.readFile(`${fileResult.filePath}.custody.json`, "utf8"));
}

async function writeOperationCustody({ operationExportDir, packageName, custody }) {
  const fileResult = resolveOperationExportFile({
    operationExportDir,
    packageName,
    wantsManifest: false
  });
  if (!fileResult.ok) throw new Error(fileResult.error);
  await fs.writeFile(`${fileResult.filePath}.custody.json`, JSON.stringify(custody, null, 2), "utf8");
}

async function deleteOperationExport({ operationExportDir, packageName, retentionPolicy, reason, actor, securityAudit }) {
  const packageResult = resolveOperationExportFile({
    operationExportDir,
    packageName,
    wantsManifest: false
  });
  const manifestResult = resolveOperationExportFile({
    operationExportDir,
    packageName,
    wantsManifest: true
  });
  if (!packageResult.ok) return packageResult;
  const custody = await readOperationCustody({ operationExportDir, packageName }).catch(() => null);
  if (retentionPolicy.requireVerifiedBeforeDelete && !custody?.verified) {
    return {
      ok: false,
      statusCode: 409,
      error: "export_must_be_verified_before_delete",
      packageName
    };
  }
  const audit = securityAudit.record({
    event: "operation_export_deleted",
    actor,
    packageName,
    reason,
    custodySeal: custody?.auditSeal ?? null,
    sha256: custody?.sha256 ?? null
  });
  await fs.rm(packageResult.filePath, { force: true });
  await fs.rm(manifestResult.filePath, { force: true });
  await fs.rm(`${packageResult.filePath}.custody.json`, { force: true });
  return {
    ok: true,
    packageName,
    deleted: [
      path.basename(packageResult.filePath),
      path.basename(manifestResult.filePath),
      `${path.basename(packageResult.filePath)}.custody.json`
    ],
    auditSeal: audit.hash
  };
}

function normalizeRetentionPolicy(policy = {}) {
  return {
    ...DEFAULT_OPERATION_EXPORT_RETENTION,
    ...policy
  };
}

function operationRetentionState(entry, index, policy) {
  const ageMs = Date.now() - new Date(entry.generatedAt).getTime();
  const ageDays = Number.isFinite(ageMs) ? Math.max(0, ageMs / 86_400_000) : 0;
  const expired = ageDays > policy.maxAgeDays;
  const overLimit = index >= policy.maxPackages;
  const deleteBlocked = policy.requireVerifiedBeforeDelete && !entry.custody?.verified;
  return {
    ageDays: Number(ageDays.toFixed(2)),
    expired,
    overLimit,
    deleteEligible: (expired || overLimit) && !deleteBlocked,
    deleteBlocked,
    reason: deleteBlocked ? "REQUIERE_VERIFICACION" : expired ? "VENCIDO" : overLimit ? "EXCEDE_MAXIMO" : "RETENER"
  };
}

function summarizeOperationRetention(exports, policy) {
  return {
    policy,
    total: exports.length,
    verified: exports.filter((entry) => entry.custody?.verified).length,
    pendingVerification: exports.filter((entry) => !entry.custody?.verified).length,
    expired: exports.filter((entry) => entry.retention.expired).length,
    overLimit: exports.filter((entry) => entry.retention.overLimit).length,
    deleteEligible: exports.filter((entry) => entry.retention.deleteEligible).length
  };
}

async function sendFile(res, filePath, { contentType, disposition }) {
  try {
    const content = await fs.readFile(filePath);
    res.writeHead(200, {
      "content-type": contentType,
      "content-disposition": disposition,
      "cache-control": "no-store",
      ...securityHeaders()
    });
    res.end(content);
  } catch (error) {
    if (error.code === "ENOENT") {
      sendJson(res, 404, { error: "export_file_not_found" });
      return;
    }
    throw error;
  }
}
