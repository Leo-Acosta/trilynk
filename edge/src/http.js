import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createDeliveryReceipt, createOutboxEntry, createStoredEvent } from "./domain.js";
import { canSendOverLora, decodeLoraMessage, encodeLoraMessage } from "./lora-codec.js";
import { activateSession, createMediaSession, defaultVideoSources, endSession, VIDEO_TRANSPORT_POLICY } from "./media-policy.js";
import { InMemoryMediaSessionStore } from "./media-store.js";
import { AirSimulator } from "./air-simulator.js";
import { tryServeStatic } from "./static-files.js";
import { InMemoryMessagingStore } from "./messaging-store.js";
import { InMemoryMissionStore } from "./mission-store.js";
import { MissionConfigStore } from "./mission-config-store.js";
import { MissionPlanStore, planToCot } from "./mission-plan-store.js";
import { createOperationExport, verifyOperationExport } from "./operation-export.js";
import { listModules } from "./module-registry.js";
import { normalizeLocationRecord, summarizeLocationStatus } from "./location-domain.js";
import { listOfflineMapMetadata, writeOfflineMapPreparation } from "./offline-map-planner.js";
import { SecurityAuditLog } from "./security-audit.js";
import { LocalFirewall, securityHeaders } from "./security-firewall.js";
import { expiredSessionCookie, LocalAuthService, permissionsFor, sessionCookie } from "./auth.js";
import { SecurityControlState } from "./security-control.js";
import { OfflineSyncService } from "./offline-sync.js";
import { FieldValidationStore } from "./field-validation-store.js";
import {
  ReleaseReadinessStore,
  createRecoverySnapshot,
  evaluateReleaseReadiness,
  verifyRecoverySnapshot
} from "./release-readiness.js";
import { DeploymentDrillStore } from "./deployment-drill-store.js";
import { activateMapPackage, readMapSelection, rollbackMapPackage, validateServerMapCatalog, verifyMapPackage } from "./map-catalog-store.js";
import { communicationsDecisionKey, evaluateCommunicationsArchitecture } from "./communications-domain.js";
import {
  createMessageIdempotencyKey,
  createMessageOutboxEnvelope,
  messageOutboxId,
  planMessageDelivery
} from "./messaging-domain.js";
import { SecureAttachmentStore } from "./attachment-store.js";
import { createAttachmentOutboxEnvelope, planAttachmentDelivery } from "./attachment-domain.js";
import { OperationalEntityStore } from "./operational-entity-store.js";
import { ENTITY_CONTRACT_VERSION, ENTITY_STATES, ENTITY_TYPES, planEntitiesFromMissionPlan } from "./operational-entity-domain.js";
import { PttFloorManager } from "./ptt-floor.js";
import { AudioCallManager } from "./audio-call-manager.js";
import { LocalObservability } from "./observability.js";
import { privacyStatus } from "./privacy.js";
import { evaluateContinuumReadiness } from "./continuum-readiness.js";
import { DeviceRegistry } from "./device-registry.js";

const EDGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EDGE_NODE_MODULES = path.join(EDGE_ROOT, "node_modules");
const ATTACHMENT_CHUNK_BODY_BYTES = 300 * 1024;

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
  pttFloorManager = new PttFloorManager(),
  audioCallManager = new AudioCallManager(),
  airSimulator = new AirSimulator(),
  chatStore = new InMemoryMessagingStore(),
  attachmentStore = new SecureAttachmentStore({ rootDir: path.join(process.cwd(), "data", "operations", "attachments") }),
  operationalEntityStore = new OperationalEntityStore(),
  deviceRegistry = new DeviceRegistry(),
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
  operationExportRetention = DEFAULT_OPERATION_EXPORT_RETENTION,
  mapsDir = `${process.cwd()}/data/maps`,
  syncService = null,
  syncTransport = null,
  fieldValidationStore = new FieldValidationStore(),
  releaseReadinessStore = new ReleaseReadinessStore(),
  recoveryDir = `${process.cwd()}/data/recovery`,
  releaseSignatureConfigured = false,
  deploymentDrillStore = new DeploymentDrillStore(),
  backhaulConfigured = false,
  observability = new LocalObservability()
}) {
  const offlineSync = syncService ?? new OfflineSyncService({ store, transport: syncTransport });
  const communicationsRuntime = { latest: null, lastAuditKey: null };
  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const observation = observability.begin(req, url.pathname);
    res.setHeader("x-request-id", observation.requestId);
    res.once("finish", () => observation.complete(res.statusCode));
    try {
      await route({
        req,
        res,
        store,
        nodeId,
        maxBodyBytes,
        mediaStore,
        pttFloorManager,
        audioCallManager,
        airSimulator,
        chatStore,
        attachmentStore,
        operationalEntityStore,
        deviceRegistry,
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
        operationExportRetention,
        mapsDir,
        offlineSync,
        fieldValidationStore,
        releaseReadinessStore,
        recoveryDir,
        releaseSignatureConfigured,
        deploymentDrillStore,
        backhaulConfigured,
        communicationsRuntime,
        observability
      });
    } catch (error) {
      securityAudit.record({
        event: "internal_error",
        requestId: observation.requestId,
        errorName: error?.name ?? "Error"
      });
      if (!res.headersSent) sendJson(res, 500, { error: "internal_error", requestId: observation.requestId });
      else res.destroy();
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
  pttFloorManager,
  audioCallManager,
  airSimulator,
  chatStore,
  attachmentStore,
  operationalEntityStore,
  deviceRegistry,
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
  operationExportRetention,
  mapsDir,
  offlineSync,
  fieldValidationStore,
  releaseReadinessStore,
  recoveryDir,
  releaseSignatureConfigured,
  deploymentDrillStore,
  backhaulConfigured,
  communicationsRuntime,
  observability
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

  if (req.method === "GET" && publicDir && url.pathname.startsWith("/maps/assets/")) {
    const assetPath = decodeURIComponent(url.pathname.slice("/maps/assets/".length));
    if (await tryServeStatic({
      reqPath: `/command/${assetPath}`,
      rootDir: `${publicDir}/maps/assets`,
      res,
      extraHeaders: securityHeaders()
    })) {
      return;
    }
  }

  if (req.method === "GET" && url.pathname.startsWith("/vendor/")) {
    const served = await serveVendorAsset({ reqPath: url.pathname, res });
    if (served) return;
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
      privacy: privacyStatus({ authService }),
      operators: authService.hasPermission(auth.session, "operators:admin") ? authService.listOperators() : [],
      recentAudit: securityAudit.list().slice(0, 20)
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/security/observability") {
    const permission = requirePermission(authService, auth.session, "security:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, {
      privacy: privacyStatus({ authService }),
      observability: observability.snapshot(),
      audit: {
        integrity: securityAudit.verifyChain(),
        summary: securityAudit.summary()
      }
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/system/health") {
    const permission = requirePermission(authService, auth.session, "security:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const events = await store.listEvents();
    const outbox = await store.listOutbox();
    const exports = await listOperationExports(operationExportDir, retentionPolicy);
    const payload = buildSystemHealth({
      nodeId,
      auth,
      events,
      outbox,
      chat: chatStore.list({}),
      missionRecords: missionStore.list({}),
      media: mediaStore.list(),
      air: airSimulator.snapshot(),
      missionConfig: missionConfigStore.get(),
      missionPlan: missionPlanStore.get(),
      securityAudit,
      firewall,
      securityControl,
      exports,
      retentionPolicy,
      sync: await offlineSync.status()
    });
    sendJson(res, 200, payload);
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/release/status") {
    const permission = requirePermission(authService, auth.session, "security:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const channel = normalizeReleaseChannel(url.searchParams.get("channel"));
    if (!channel) return sendJson(res, 422, { error: "invalid_release_channel" });
    const facts = await collectReleaseFacts({
      mapsDir,
      publicDir,
      securityAudit,
      offlineSync,
      operationExportDir,
      retentionPolicy,
      fieldValidationStore,
      releaseSignatureConfigured
    });
    const report = evaluateReleaseReadiness({ channel, facts });
    const custody = releaseReadinessStore.get();
    const selectedPreflight = custody.latest?.channel === channel ? custody.latest : null;
    sendJson(res, 200, {
      report,
      custody,
      selectedPreflight,
      selectedPreflightValidity: selectedPreflight
        ? releaseReadinessStore.validatePreflight(selectedPreflight, { channel, currentReport: report })
        : { ok: false, error: "release_preflight_required" }
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/continuum/readiness") {
    const permission = requirePermission(authService, auth.session, "security:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const report = evaluateContinuumReadiness({
      fieldValidation: fieldValidationStore.get(),
      deploymentDrill: deploymentDrillStore.get()
    });
    sendJson(res, 200, { report });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/release/preflight") {
    const permission = requirePermission(authService, auth.session, "report:export");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
    const channel = normalizeReleaseChannel(body.channel);
    if (!channel) return sendJson(res, 422, { error: "invalid_release_channel" });
    const facts = await collectReleaseFacts({ mapsDir, publicDir, securityAudit, offlineSync, operationExportDir, retentionPolicy, fieldValidationStore, releaseSignatureConfigured });
    const report = await releaseReadinessStore.recordPreflight(evaluateReleaseReadiness({ channel, facts }), auth.session.username);
    const audit = securityAudit.record({ event: "release_preflight_completed", actor: auth.session.username, channel, status: report.status, blockers: report.blockers.map((entry) => entry.id) });
    sendJson(res, 200, { ok: true, report, auditSeal: audit.hash });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/release/candidates") {
    const permission = requirePermission(authService, auth.session, "operators:admin");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
    const channel = normalizeReleaseChannel(body.channel);
    if (!channel) return sendJson(res, 422, { ok: false, error: "invalid_release_channel" });
    const previous = releaseReadinessStore.findPreflight(body.preflightId);
    if (!previous) return sendJson(res, 422, { ok: false, error: "release_preflight_required" });
    const facts = await collectReleaseFacts({ mapsDir, publicDir, securityAudit, offlineSync, operationExportDir, retentionPolicy, fieldValidationStore, releaseSignatureConfigured });
    const currentReport = evaluateReleaseReadiness({ channel, facts });
    const result = await releaseReadinessStore.createCandidate(previous, auth.session.username, { channel, currentReport });
    const audit = securityAudit.record({
      event: result.ok ? (result.reused ? "release_candidate_reused" : "release_candidate_created") : "release_candidate_blocked",
      actor: auth.session.username,
      channel,
      reason: result.error,
      preflightId: previous.id,
      evidenceSha256: currentReport.evidenceSha256,
      revalidated: true
    });
    sendJson(res, result.ok ? 201 : 422, { ...result, auditSeal: audit.hash });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/recovery/snapshots") {
    const permission = requirePermission(authService, auth.session, "report:export");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const result = await createRecoverySnapshot({
      directory: recoveryDir,
      actor: auth.session.username,
      payload: {
        missionConfig: missionConfigStore.get(),
        missionPlan: missionPlanStore.get(),
        chat: chatStore.list({}),
        missionRecords: missionStore.list({}),
        media: mediaStore.list(),
        air: airSimulator.snapshot(),
        events: await store.listEvents(),
        outbox: await store.listOutbox(),
        fieldValidation: fieldValidationStore.get(),
        release: releaseReadinessStore.get()
      }
    });
    const audit = securityAudit.record({ event: "recovery_snapshot_created", actor: auth.session.username, packageName: result.manifest.packageName, sha256: result.manifest.sha256 });
    sendJson(res, 201, { ok: true, manifest: result.manifest, auditSeal: audit.hash });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/recovery/snapshots/verify") {
    const permission = requirePermission(authService, auth.session, "report:export");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
    const result = await verifyRecoverySnapshot({ directory: recoveryDir, packageName: body.packageName });
    const audit = securityAudit.record({ event: "recovery_snapshot_verified", actor: auth.session.username, packageName: body.packageName, ok: result.ok, reason: result.error });
    sendJson(res, result.ok ? 200 : 422, { ...result, auditSeal: audit.hash });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/field-validation") {
    const permission = requirePermission(authService, auth.session, "security:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, { campaign: fieldValidationStore.get() });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/deployment-drill") {
    const permission = requirePermission(authService, auth.session, "security:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, { drill: deploymentDrillStore.get(), sync: await offlineSync.status() });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/deployment-drill/start") {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
    const drill = await deploymentDrillStore.start({ actor: auth.session.username, label: body.label });
    securityAudit.record({ event: "deployment_drill_started", actor: auth.session.username, drillId: drill.id, label: drill.label });
    sendJson(res, 201, { ok: true, drill });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/deployment-drill/automatic") {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    if (deploymentDrillStore.get().status === "NOT_STARTED") await deploymentDrillStore.start({ actor: auth.session.username, label: "ensayo-local" });
    const maps = await buildMapsStatus(mapsDir);
    const sync = await offlineSync.status();
    const audit = securityAudit.verifyChain();
    const counts = sync.summary?.counts ?? {};
    const problems = (counts.CONFLICT ?? 0) + (counts.FAILED ?? 0) + (counts.BLOCKED ?? 0);
    const baseline = { map: maps.activeMap?.name ?? "none", mapReady: maps.offlineReady, auditOk: audit.ok, outboxTotal: sync.summary?.total ?? 0, outboxProblems: problems, centralMode: sync.mode };
    await deploymentDrillStore.record("core-baseline", { status: maps.offlineReady && audit.ok && problems === 0 ? "PASS" : "FAIL", source: "AUTOMATED", note: "Baseline local ejecutada", evidence: baseline }, auth.session.username);
    const drill = deploymentDrillStore.get();
    if (drill.steps.find((entry) => entry.id === "network-cut")?.status === "PASS" && drill.steps.find((entry) => entry.id === "offline-operations")?.status === "PASS") {
      await deploymentDrillStore.record("queue-recovery", { status: problems === 0 ? "PASS" : "FAIL", source: "AUTOMATED", note: "Cola comparada tras restaurar conectividad", evidence: { before: drill.baseline?.outboxTotal ?? 0, after: sync.summary?.total ?? 0, problems, mode: sync.mode } }, auth.session.username);
    }
    const receiptEntry = (await store.listOutbox()).find((entry) => entry.status === "DELIVERED" && entry.receipt?.receiptId);
    if (sync.mode === "CENTRAL_READY" && receiptEntry) {
      await deploymentDrillStore.record("tak-receipt", { status: "PASS", source: "EXTERNAL", note: "Recibo autenticado obtenido del central autorizado", evidence: { receiptId: receiptEntry.receipt.receiptId, idempotencyKey: receiptEntry.id, centralMode: sync.mode, capturedAt: new Date().toISOString(), secureContext: true } }, auth.session.username);
    }
    const after = deploymentDrillStore.get();
    const prerequisites = after.steps.filter((entry) => !["final-integrity"].includes(entry.id)).every((entry) => entry.status === "PASS");
    if (prerequisites) await deploymentDrillStore.record("final-integrity", { status: audit.ok && problems === 0 ? "PASS" : "FAIL", source: "AUTOMATED", note: "Integridad final y cola verificadas", evidence: { auditOk: audit.ok, auditEntries: audit.entries ?? 0, outboxProblems: problems } }, auth.session.username);
    const result = deploymentDrillStore.get();
    securityAudit.record({ event: "deployment_drill_automatic_completed", actor: auth.session.username, drillId: result.id, summary: result.summary });
    sendJson(res, 200, { ok: true, drill: result, sync });
    return;
  }

  const drillStepMatch = url.pathname.match(/^\/v1\/deployment-drill\/steps\/([^/]+)$/);
  if (req.method === "PATCH" && drillStepMatch) {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
    const result = await deploymentDrillStore.record(decodeURIComponent(drillStepMatch[1]), body, auth.session.username);
    securityAudit.record({ event: result.ok ? "deployment_drill_step_recorded" : "deployment_drill_step_rejected", actor: auth.session.username, stepId: drillStepMatch[1], status: body.status, reason: result.error });
    sendJson(res, result.ok ? 200 : 422, result);
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/deployment-drill/complete") {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const result = await deploymentDrillStore.complete(auth.session.username);
    securityAudit.record({ event: result.ok ? "deployment_drill_completed" : "deployment_drill_completion_rejected", actor: auth.session.username, reason: result.error, summary: result.summary });
    sendJson(res, result.ok ? 200 : 422, result);
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/field-validation/start") {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
    const campaign = await fieldValidationStore.start({ actor: auth.session.username, deviceLabel: body.deviceLabel });
    securityAudit.record({ event: "field_validation_started", actor: auth.session.username, campaignId: campaign.id });
    sendJson(res, 201, { ok: true, campaign });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/field-validation/automatic") {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    if (fieldValidationStore.get().status === "NOT_STARTED") {
      await fieldValidationStore.start({ actor: auth.session.username, deviceLabel: "consola-local" });
    }
    const maps = await buildMapsStatus(mapsDir);
    const sync = await offlineSync.status();
    const automaticChecks = [
      ["local-api", "PASS", "API local operativa", { nodeId, externalConnections: false }],
      ["offline-map", maps.offlineReady ? "PASS" : "FAIL", maps.offlineReady ? "PMTiles local disponible" : "Mapa offline no disponible", { map: maps.activeMap?.name ?? "none", renderer: maps.renderer }],
      ["audit-chain", securityAudit.verifyChain().ok ? "PASS" : "FAIL", "Verificacion de cadena hash ejecutada", securityAudit.verifyChain()],
      ["outbox-readable", sync.summary ? "PASS" : "FAIL", "Cola durable consultada", sync.summary ?? {}]
    ];
    for (const [id, status, note, evidence] of automaticChecks) {
      await fieldValidationStore.recordCheck(id, { status, note, evidence, source: "AUTOMATED" }, auth.session.username);
    }
    const campaign = fieldValidationStore.get();
    securityAudit.record({ event: "field_validation_automatic_completed", actor: auth.session.username, campaignId: campaign.id, summary: campaign.summary });
    sendJson(res, 200, { ok: true, campaign });
    return;
  }

  const fieldCheckMatch = url.pathname.match(/^\/v1\/field-validation\/checks\/([^/]+)$/);
  if (req.method === "PATCH" && fieldCheckMatch) {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
    const result = await fieldValidationStore.recordCheck(decodeURIComponent(fieldCheckMatch[1]), body, auth.session.username);
    securityAudit.record({ event: result.ok ? "field_validation_check_recorded" : "field_validation_check_rejected", actor: auth.session.username, checkId: fieldCheckMatch[1], status: body.status, reason: result.error });
    sendJson(res, result.ok ? 200 : 422, result);
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/field-validation/complete") {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const result = await fieldValidationStore.complete(auth.session.username);
    securityAudit.record({ event: result.ok ? "field_validation_completed" : "field_validation_completion_rejected", actor: auth.session.username, reason: result.error, summary: result.summary ?? result.campaign?.summary });
    sendJson(res, result.ok ? 200 : 422, result);
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/security/audit") {
    const permission = requirePermission(authService, auth.session, "audit:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const limit = Number.parseInt(url.searchParams.get("limit") ?? "120", 10);
    const event = url.searchParams.get("event") || undefined;
    const severity = url.searchParams.get("severity") || undefined;
    sendJson(res, 200, {
      generatedAt: new Date().toISOString(),
      integrity: securityAudit.verifyChain(),
      summary: securityAudit.summary(),
      filters: { event: event ?? "ALL", severity: severity ?? "ALL", limit },
      entries: securityAudit.query({ event, severity, limit })
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/security/audit/export") {
    const permission = requirePermission(authService, auth.session, "audit:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const payload = {
      product: "TRILYNK Security Audit Export",
      generatedAt: new Date().toISOString(),
      generatedBy: auth.session.username,
      integrity: securityAudit.verifyChain(),
      summary: securityAudit.summary(),
      entries: securityAudit.query({ limit: 500 })
    };
    await sendJsonDownload(res, payload, `trilynk-audit-${Date.now()}.json`);
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/modules/status") {
    const permission = requirePermission(authService, auth.session, "security:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, listModules());
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/maps/status") {
    const permission = requirePermission(authService, auth.session, "mission:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, await buildMapsStatus(mapsDir));
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/maps/diagnostics") {
    const permission = requirePermission(authService, auth.session, "operators:admin");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, await buildMapsDiagnostics(mapsDir));
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/maps/activate") {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    if (securityControl.status().missionMode === "LOCKED_DOWN") {
      return sendJson(res, 423, { error: "mission_locked_down" });
    }
    try {
      const request = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
      const result = await activateMapPackage({ mapsDir, packageId: request.packageId });
      const audit = securityAudit.record({
        event: "offline_map_package_activated",
        actor: auth.session.username,
        packageId: result.entry.id,
        file: result.entry.file,
        sha256: result.selection.sha256
      });
      sendJson(res, 200, { ok: true, package: result.entry, selectedAt: result.selection.selectedAt, auditHash: audit.hash });
    } catch (error) {
      securityAudit.record({ event: "offline_map_package_rejected", actor: auth.session.username, packageId: null, reason: error.message });
      sendJson(res, 422, { ok: false, error: error.message });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/maps/verify") {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    try {
      const request = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
      const result = await verifyMapPackage({ mapsDir, packageId: request.packageId });
      const audit = securityAudit.record({ event: "offline_map_package_verified", actor: auth.session.username, packageId: result.entry.id, sha256: result.sha256 });
      sendJson(res, 200, { ...result, auditHash: audit.hash });
    } catch (error) {
      securityAudit.record({ event: "offline_map_verification_failed", actor: auth.session.username, reason: error.message });
      sendJson(res, 422, { ok: false, error: error.message });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/maps/rollback") {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    try {
      const result = await rollbackMapPackage({ mapsDir });
      const audit = securityAudit.record({ event: "offline_map_package_rollback", actor: auth.session.username, packageId: result.entry.id, sha256: result.selection.sha256 });
      sendJson(res, 200, { ok: true, package: result.entry, auditHash: audit.hash });
    } catch (error) {
      securityAudit.record({ event: "offline_map_rollback_failed", actor: auth.session.username, reason: error.message });
      sendJson(res, 422, { ok: false, error: error.message });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/maps/prepare") {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    if (securityControl.status().missionMode === "LOCKED_DOWN") {
      return sendJson(res, 423, { error: "mission_locked_down" });
    }
    try {
      const request = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
      const result = await writeOfflineMapPreparation({ mapsDir, request });
      const audit = securityAudit.record({
        event: "offline_map_zone_prepared",
        actor: auth.session.username,
        map: result.plan.fileName,
        riskLevel: result.plan.estimated.riskLevel,
        areaKm2: result.plan.estimated.areaKm2,
        pmtilesExists: result.files.pmtilesExists
      });
      sendJson(res, 202, { ...result, auditHash: audit.hash });
    } catch (error) {
      const audit = securityAudit.record({
        event: "offline_map_prepare_rejected",
        actor: auth.session.username,
        reason: error.message
      });
      sendJson(res, 422, { ok: false, error: error.message, auditHash: audit.hash });
    }
    return;
  }

  if (req.method === "GET" && url.pathname.match(/^\/v1\/maps\/files\/[^/]+$/)) {
    const permission = requirePermission(authService, auth.session, "mission:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const fileName = decodeURIComponent(url.pathname.split("/").pop());
    const resolved = resolveMapFile({ mapsDir, fileName, allowedExtensions: [".pmtiles"] });
    if (!resolved.ok) {
      sendJson(res, resolved.statusCode, { error: resolved.error });
      return;
    }
    await sendMapFile({ req, res, filePath: resolved.filePath, fileName: resolved.fileName });
    return;
  }

  if (req.method === "GET" && url.pathname.match(/^\/v1\/maps\/operational-geojson\/[^/]+$/)) {
    const permission = requirePermission(authService, auth.session, "mission:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const fileName = decodeURIComponent(url.pathname.split("/").pop());
    const resolved = resolveMapFile({ mapsDir, fileName, allowedExtensions: [".geojson", ".json"] });
    if (!resolved.ok) {
      sendJson(res, resolved.statusCode, { error: resolved.error });
      return;
    }
    const body = await fs.readFile(resolved.filePath, "utf8");
    res.writeHead(200, {
      "content-type": "application/geo+json; charset=utf-8",
      "cache-control": "no-store",
      ...securityHeaders()
    });
    res.end(body);
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/location/status") {
    const permission = requirePermission(authService, auth.session, "mission:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, {
      generatedAt: new Date().toISOString(),
      ...summarizeLocationStatus(missionStore.list({ type: "GPS" }))
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/pnt/status") {
    const permission = requirePermission(authService, auth.session, "mission:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, {
      policyVersion: "pnt-confidence-v1",
      observedAt: new Date().toISOString(),
      timeSource: "edge-local-clock",
      validationState: "REAL_UNVERIFIED",
      monotonicUptimeMs: Math.round(process.uptime() * 1_000)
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
      missionConfig: missionConfigStore.get(),
      missionPlan: missionPlanStore.get(),
      chat: chatStore.list({}),
      mission: missionStore.list({}),
      operationalEntities: operationalEntityStore.snapshot({ missionId: missionConfigStore.get().identity?.code }).entities,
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
      operationalEntities: operationalEntityStore.snapshot({ missionId: missionConfigStore.get().identity?.code }).entities,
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
    sendJson(res, 200, { outbox: (await store.listOutbox()).map(publicOutboxEntry) });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/sync/status") {
    const permission = requirePermission(authService, auth.session, "security:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, {
      ...(await offlineSync.status()),
      entries: (await store.listOutbox()).slice(-100).reverse().map(publicOutboxEntry)
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/sync/run") {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const result = await offlineSync.run({ actor: auth.session.username });
    securityAudit.record({
      event: result.ok ? "offline_sync_completed" : "offline_sync_unavailable",
      actor: auth.session.username,
      processed: result.processed ?? 0,
      reason: result.error,
      delivered: result.results?.filter((item) => item.entry?.status === "DELIVERED").length ?? 0,
      conflicts: result.results?.filter((item) => item.entry?.status === "CONFLICT").length ?? 0
    });
    sendJson(res, result.ok ? 200 : 503, publicSyncRun(result));
    return;
  }

  const retryMatch = url.pathname.match(/^\/v1\/sync\/outbox\/([^/]+)\/retry$/);
  if (req.method === "POST" && retryMatch) {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const result = await offlineSync.retry(decodeURIComponent(retryMatch[1]), { actor: auth.session.username });
    securityAudit.record({ event: "offline_sync_retry_requested", actor: auth.session.username, outboxId: retryMatch[1], ok: result.ok });
    sendJson(res, result.ok ? 200 : 404, result);
    return;
  }

  const conflictMatch = url.pathname.match(/^\/v1\/sync\/conflicts\/([^/]+)\/resolve$/);
  if (req.method === "POST" && conflictMatch) {
    const permission = requirePermission(authService, auth.session, "mission:configure");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = JSON.parse(await readBody(req, maxBodyBytes));
    const result = await offlineSync.resolveConflict(decodeURIComponent(conflictMatch[1]), body.strategy, { actor: auth.session.username });
    securityAudit.record({ event: "offline_sync_conflict_resolved", actor: auth.session.username, outboxId: conflictMatch[1], strategy: body.strategy, ok: result.ok });
    sendJson(res, result.ok ? 200 : 422, result);
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/transport/status") {
    sendJson(res, 200, {
      transportId: "edge-http-local",
      type: "HALOW_IP_SIMULATED",
      status: "SIMULADO",
      operationalState: "SIMULADO",
      capabilityAvailable: true,
      configured: false,
      detected: false,
      connected: false,
      evidence: "LOCAL_FIXTURE",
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

  if (req.method === "GET" && url.pathname === "/v1/devices") {
    const permission = requirePermission(authService, auth.session, "mission:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, deviceRegistry.snapshot());
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/communications/status") {
    const permission = requirePermission(authService, auth.session, "mission:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const assessment = evaluateCommunicationsArchitecture({
      ...currentCommunicationsInputs({ backhaulConfigured }),
      pnt: communicationsRuntime.latest?.pnt
    });
    communicationsRuntime.latest = assessment;
    sendJson(res, 200, assessment);
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/communications/evaluate") {
    const permission = requirePermission(authService, auth.session, "mission:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
    const assessment = evaluateCommunicationsArchitecture({
      ...currentCommunicationsInputs({ backhaulConfigured }),
      pnt: body.pnt
    });
    const auditKey = communicationsDecisionKey(assessment);
    if (auditKey !== communicationsRuntime.lastAuditKey) {
      communicationsRuntime.lastAuditKey = auditKey;
      securityAudit.record({
        event: "communications_route_transition",
        actor: auth.session.username,
        policyVersion: assessment.policyVersion,
        status: assessment.status,
        pntStatus: assessment.pnt.status,
        routeSummary: Object.fromEntries(Object.entries(assessment.routes).map(([payload, decision]) => [
          payload,
          `${decision.status}:${decision.primary ?? "NONE"}`
        ]))
      });
    }
    communicationsRuntime.latest = assessment;
    sendJson(res, 200, assessment);
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/lora/status") {
    sendJson(res, 200, {
      transportId: "lora-simulated",
      type: "LORA_SIMULATED",
      status: "SIMULADO",
      operationalState: "SIMULADO",
      capabilityAvailable: true,
      configured: false,
      detected: false,
      connected: false,
      evidence: "LOCAL_FIXTURE",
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
    const sources = defaultVideoSources();
    sendJson(res, 200, {
      pttAudio: "SIGNALING_ONLY",
      voiceNotes: "LOCAL_CAPTURE_SECURE_ATTACHMENT",
      voiceNoteMaxDurationMs: 60_000,
      pttFloor: pttFloorManager.status(),
      bidirectionalAudio: "WEBRTC_AVAILABLE_NOT_CONNECTED",
      audioEncryption: "DTLS_SRTP_BROWSER_MANAGED",
      audioSignaling: "AUTHENTICATED_LOCAL_POLLING",
      videoCall: "SIGNALING_ONLY",
      droneVideo: "NOT_IMPLEMENTED",
      allowedTransports: VIDEO_TRANSPORT_POLICY.allowedMediaTransports,
      disallowedTransports: VIDEO_TRANSPORT_POLICY.disallowedMediaTransports,
      mediaPlaneActive: VIDEO_TRANSPORT_POLICY.mediaPlaneActive,
      videoTransportPolicy: VIDEO_TRANSPORT_POLICY,
      sourceContractVersion: "video-source-v1",
      sources,
      operationalSource: sources.find((source) => source.state === "REAL" && source.mapEligible) ?? null,
      recordingState: "OFF",
      encryptionState: "NOT_APPLICABLE_WITHOUT_REAL_SOURCE"
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/ptt/status") {
    const permission = requirePermission(authService, auth.session, "media:signal");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const floor = pttFloorManager.status();
    recordPttExpiry(pttFloorManager, securityAudit);
    sendJson(res, 200, { ok: true, floor });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/ptt/floor/acquire") {
    const permission = requirePermission(authService, auth.session, "media:signal");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    if (securityControl.status().missionMode === "LOCKED_DOWN") return sendJson(res, 423, { error: "mission_locked_down" });
    try {
      const request = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
      const actor = auth.session?.username ?? request.operatorId ?? "operator-1";
      const result = pttFloorManager.acquire({ ...request, operatorId: actor });
      recordPttExpiry(pttFloorManager, securityAudit);
      securityAudit.record({
        event: result.ok ? (result.duplicate ? "ptt_floor_acquire_replayed" : "ptt_floor_acquired") : "ptt_floor_acquire_rejected",
        actor,
        leaseId: result.lease?.leaseId ?? result.floor?.leaseId ?? null,
        transport: request.transportType ?? null,
        reason: result.error ?? null,
        mediaPlane: "SIGNALING_ONLY",
        audioE2eValidated: false
      });
      sendJson(res, result.ok ? (result.duplicate ? 200 : 201) : result.error === "ptt_floor_busy" ? 409 : 422, result);
    } catch (error) {
      sendJson(res, 422, { ok: false, error: error.message });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/ptt/floor/heartbeat") {
    const permission = requirePermission(authService, auth.session, "media:signal");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    try {
      const request = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
      const actor = auth.session?.username ?? request.operatorId ?? "operator-1";
      const result = pttFloorManager.heartbeat({ ...request, operatorId: actor });
      recordPttExpiry(pttFloorManager, securityAudit);
      if (!result.ok) securityAudit.record({ event: "ptt_floor_heartbeat_rejected", actor, leaseId: request.leaseId ?? null, reason: result.error });
      sendJson(res, result.ok ? 200 : 409, result);
    } catch (error) {
      sendJson(res, 422, { ok: false, error: error.message });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/ptt/floor/release") {
    const permission = requirePermission(authService, auth.session, "media:signal");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    try {
      const request = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
      const actor = auth.session?.username ?? request.operatorId ?? "operator-1";
      const result = pttFloorManager.release({ ...request, operatorId: actor });
      recordPttExpiry(pttFloorManager, securityAudit);
      securityAudit.record({
        event: result.ok ? "ptt_floor_released" : "ptt_floor_release_rejected",
        actor,
        leaseId: request.leaseId ?? null,
        reason: result.ok ? request.reason ?? "operator_release" : result.error,
        mediaPlane: "SIGNALING_ONLY"
      });
      sendJson(res, result.ok ? 200 : 409, result);
    } catch (error) {
      sendJson(res, 422, { ok: false, error: error.message });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/media/health-check") {
    const permission = requirePermission(authService, auth.session, "media:signal");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const sources = defaultVideoSources();
    const entry = securityAudit.record({
      event: "video_link_rechecked",
      actor: auth.session?.username ?? "local",
      sourceState: sources[0]?.state ?? "OFFLINE",
      operationalSource: false,
      mediaPlaneActive: false,
      loraMediaAllowed: false
    });
    sendJson(res, 200, {
      ok: true,
      sourceContractVersion: "video-source-v1",
      sources,
      operationalSource: null,
      auditHash: entry.hash
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/audio/calls") {
    const permission = requirePermission(authService, auth.session, "media:signal");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    sendJson(res, 200, { ok: true, calls: audioCallManager.list(auth.session.username) });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/audio/calls") {
    const permission = requirePermission(authService, auth.session, "media:signal");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    if (securityControl.status().missionMode === "LOCKED_DOWN") return sendJson(res, 423, { error: "mission_locked_down" });
    try {
      const request = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
      if (authRequired && !authService.listOperators().some((operator) => operator.username === request.targetId)) {
        return sendJson(res, 422, { ok: false, error: "target_operator_not_found" });
      }
      const result = audioCallManager.create({ ...request, callerId: auth.session.username });
      securityAudit.record({
        event: result.ok ? "audio_call_requested" : "audio_call_rejected",
        actor: auth.session.username,
        callId: result.call?.id ?? null,
        targetId: request.targetId ?? null,
        transport: request.transportType ?? null,
        reason: result.error ?? null
      });
      sendJson(res, result.ok ? (result.duplicate ? 200 : 201) : 422, result);
    } catch (error) {
      sendJson(res, 422, { ok: false, error: error.message });
    }
    return;
  }

  const audioSignalsMatch = url.pathname.match(/^\/v1\/audio\/calls\/([^/]+)\/signals$/);
  if (req.method === "GET" && audioSignalsMatch) {
    const permission = requirePermission(authService, auth.session, "media:signal");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const signals = audioCallManager.signals(audioSignalsMatch[1], auth.session.username, url.searchParams.get("after"));
    if (!signals) return sendJson(res, 404, { error: "call_not_found" });
    sendJson(res, 200, { ok: true, signals });
    return;
  }

  if (req.method === "POST" && audioSignalsMatch) {
    const permission = requirePermission(authService, auth.session, "media:signal");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    try {
      const request = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
      const result = audioCallManager.signal(audioSignalsMatch[1], auth.session.username, request);
      securityAudit.record({
        event: result.ok ? "audio_call_signal_recorded" : "audio_call_signal_rejected",
        actor: auth.session.username,
        callId: audioSignalsMatch[1],
        signalType: request.type ?? null,
        reason: result.error ?? null
      });
      sendJson(res, result.ok ? 202 : result.error === "call_not_found" ? 404 : 409, result);
    } catch (error) {
      sendJson(res, 422, { ok: false, error: error.message });
    }
    return;
  }

  const audioStateMatch = url.pathname.match(/^\/v1\/audio\/calls\/([^/]+)\/state$/);
  if (req.method === "POST" && audioStateMatch) {
    const permission = requirePermission(authService, auth.session, "media:signal");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    try {
      const request = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
      const previous = audioCallManager.get(audioStateMatch[1], auth.session.username);
      const result = audioCallManager.updateState(audioStateMatch[1], auth.session.username, request);
      securityAudit.record({
        event: result.ok ? (previous?.state === result.call?.state ? "audio_call_metrics_updated" : "audio_call_state_changed") : "audio_call_state_rejected",
        actor: auth.session.username,
        callId: audioStateMatch[1],
        from: previous?.state ?? null,
        to: result.call?.state ?? request.state ?? null,
        encrypted: result.call?.encryption?.validated ?? false,
        reason: result.error ?? request.reason ?? null
      });
      sendJson(res, result.ok ? 200 : result.error === "call_not_found" ? 404 : 409, result);
    } catch (error) {
      sendJson(res, 422, { ok: false, error: error.message });
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/chat/conversations") {
    const member = authRequired ? auth.session?.username : url.searchParams.get("member");
    const conversations = typeof chatStore.listConversations === "function"
      ? chatStore.listConversations({ member })
      : [{ id: "mission", type: "ROOM", label: "Mision general", members: [], status: "ACTIVE", messageCount: chatStore.list({}).length }];
    sendJson(res, 200, { conversations });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/chat/conversations") {
    const permission = requirePermission(authService, auth.session, "chat:send");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    if (securityControl.status().missionMode === "LOCKED_DOWN") return sendJson(res, 423, { error: "mission_locked_down" });
    if (typeof chatStore.createConversation !== "function") return sendJson(res, 501, { error: "conversation_store_not_available" });
    try {
      const request = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
      const actor = auth.session?.username ?? request.createdBy ?? "operator-1";
      const members = Array.isArray(request.members) ? request.members : [];
      const type = String(request.type ?? "ROOM").toUpperCase();
      if ((type !== "ROOM" || members.length > 0) && !members.includes(actor)) members.push(actor);
      const conversation = chatStore.createConversation({ ...request, type, members, createdBy: actor });
      securityAudit.record({ event: "chat_conversation_created", actor, conversationId: conversation.id, conversationType: conversation.type, memberCount: conversation.members.length });
      sendJson(res, 201, { ok: true, conversation });
    } catch (error) {
      sendJson(res, 422, { ok: false, error: error.message });
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/chat/attachments") {
    const permission = requirePermission(authService, auth.session, "chat:send");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const actor = auth.session?.username ?? "local-test";
    const requestedConversation = url.searchParams.get("conversationId");
    const attachments = (await attachmentStore.list({ conversationId: requestedConversation }))
      .filter((attachment) => canAccessConversation(chatStore, attachment.conversationId, actor));
    sendJson(res, 200, { attachments });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/chat/attachments") {
    const permission = requirePermission(authService, auth.session, "chat:send");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    if (securityControl.status().missionMode === "LOCKED_DOWN") return sendJson(res, 423, { error: "mission_locked_down" });
    try {
      const request = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
      const actor = auth.session?.username ?? request.sender ?? "operator-1";
      const conversationId = request.conversationId ?? "mission";
      if (!canAccessConversation(chatStore, conversationId, actor)) return sendJson(res, 403, { error: "conversation_membership_required" });
      const communications = communicationsRuntime.latest ?? evaluateCommunicationsArchitecture(currentCommunicationsInputs({ backhaulConfigured }));
      const route = planAttachmentDelivery({ communications, requestedTransport: request.requestedTransport });
      if (!route.ok) return sendJson(res, 409, route);
      const result = await attachmentStore.create({ ...request, conversationId, sender: actor, delivery: route.delivery });
      securityAudit.record({
        event: result.duplicate ? "attachment_upload_resume_requested" : "attachment_upload_initialized",
        actor,
        attachmentId: result.attachment.id,
        conversationId,
        mimeType: result.attachment.mimeType,
        sizeBytes: result.attachment.sizeBytes,
        route: route.delivery.primary,
        routeStatus: route.delivery.routeStatus
      });
      sendJson(res, result.duplicate ? 200 : 201, { ok: true, duplicate: result.duplicate, attachment: result.attachment });
    } catch (error) {
      sendJson(res, 422, { ok: false, error: error.message });
    }
    return;
  }

  const attachmentChunkMatch = url.pathname.match(/^\/v1\/chat\/attachments\/([^/]+)\/chunks\/(\d+)$/);
  if (req.method === "POST" && attachmentChunkMatch) {
    const permission = requirePermission(authService, auth.session, "chat:send");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    try {
      const attachment = await attachmentStore.get(decodeURIComponent(attachmentChunkMatch[1]));
      const actor = auth.session?.username ?? "local-test";
      if (!attachment) return sendJson(res, 404, { error: "attachment_not_found" });
      if (!canAccessConversation(chatStore, attachment.conversationId, actor)) return sendJson(res, 403, { error: "conversation_membership_required" });
      const request = JSON.parse(await readBody(req, ATTACHMENT_CHUNK_BODY_BYTES) || "{}");
      const result = await attachmentStore.writeChunk(attachment.id, attachmentChunkMatch[2], request);
      sendJson(res, result.duplicate ? 200 : 202, { ok: true, ...result });
    } catch (error) {
      sendJson(res, 422, { ok: false, error: error.message });
    }
    return;
  }

  const attachmentCompleteMatch = url.pathname.match(/^\/v1\/chat\/attachments\/([^/]+)\/complete$/);
  if (req.method === "POST" && attachmentCompleteMatch) {
    const permission = requirePermission(authService, auth.session, "chat:send");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    try {
      const id = decodeURIComponent(attachmentCompleteMatch[1]);
      const pending = await attachmentStore.get(id);
      const actor = auth.session?.username ?? "local-test";
      if (!pending) return sendJson(res, 404, { error: "attachment_not_found" });
      if (!canAccessConversation(chatStore, pending.conversationId, actor)) return sendJson(res, 403, { error: "conversation_membership_required" });
      const completed = await attachmentStore.complete(id);
      let attachment = completed.attachment;
      let message = attachment.messageId ? chatStore.list({ conversationId: attachment.conversationId }).find((item) => item.id === attachment.messageId) : null;
      if (!message) {
        const messageResult = chatStore.addWithResult({
          sender: actor,
          conversationId: attachment.conversationId,
          text: attachment.caption || attachmentMessageText(attachment),
          kind: attachment.messageKind ?? "FILE",
          priority: ["VOICE_NOTE", "VIDEO_MESSAGE"].includes(attachment.messageKind) ? "P2_OPERATIONAL" : "P3_FILE",
          transport: attachment.delivery?.primary,
          idempotencyKey: `file-message-${attachment.id}`,
          delivery: attachment.delivery,
          attachment: attachmentReference(attachment)
        });
        message = messageResult.message;
        attachment = await attachmentStore.linkMessage(attachment.id, message.id);
        const envelope = createAttachmentOutboxEnvelope(attachment);
        await store.appendEvent(envelope.event, envelope.outboxEntry);
      }
      securityAudit.record({
        event: completed.duplicate ? "attachment_completion_replayed" : "attachment_verified_and_queued",
        actor,
        attachmentId: attachment.id,
        conversationId: attachment.conversationId,
        sizeBytes: attachment.sizeBytes,
        sha256: attachment.sha256,
        outboxState: "PENDING_FILE"
      });
      sendJson(res, completed.duplicate ? 200 : 202, { ok: true, duplicate: completed.duplicate, attachment, message });
    } catch (error) {
      securityAudit.record({ event: "attachment_verification_failed", actor: auth.session?.username ?? "local-test", reason: error.message });
      sendJson(res, 422, { ok: false, error: error.message });
    }
    return;
  }

  const attachmentCancelMatch = url.pathname.match(/^\/v1\/chat\/attachments\/([^/]+)\/cancel$/);
  if (req.method === "POST" && attachmentCancelMatch) {
    const permission = requirePermission(authService, auth.session, "chat:send");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    try {
      const id = decodeURIComponent(attachmentCancelMatch[1]);
      const attachment = await attachmentStore.get(id);
      const actor = auth.session?.username ?? "local-test";
      if (!attachment) return sendJson(res, 404, { error: "attachment_not_found" });
      if (!canAccessConversation(chatStore, attachment.conversationId, actor)) return sendJson(res, 403, { error: "conversation_membership_required" });
      const result = await attachmentStore.cancel(id);
      securityAudit.record({ event: "attachment_upload_cancelled", actor, attachmentId: id, conversationId: attachment.conversationId });
      sendJson(res, 200, { ok: true, ...result });
    } catch (error) {
      sendJson(res, 422, { ok: false, error: error.message });
    }
    return;
  }

  const attachmentContentMatch = url.pathname.match(/^\/v1\/chat\/attachments\/([^/]+)\/content$/);
  if (req.method === "GET" && attachmentContentMatch) {
    const permission = requirePermission(authService, auth.session, "chat:send");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    try {
      const attachment = await attachmentStore.get(decodeURIComponent(attachmentContentMatch[1]));
      const actor = auth.session?.username ?? "local-test";
      if (!attachment || attachment.status !== "COMPLETE") return sendJson(res, 404, { error: "attachment_not_available" });
      if (!canAccessConversation(chatStore, attachment.conversationId, actor)) return sendJson(res, 403, { error: "conversation_membership_required" });
      securityAudit.record({ event: "attachment_download_requested", actor, attachmentId: attachment.id, conversationId: attachment.conversationId });
      await sendFile(res, attachmentStore.contentFile(attachment.id), {
        contentType: attachment.mimeType,
        disposition: `${/^(audio|video)\//.test(String(attachment.mimeType)) ? "inline" : "attachment"}; filename="${attachment.fileName.replace(/["\\]/g, "_")}"`
      });
    } catch (error) {
      sendJson(res, 422, { ok: false, error: error.message });
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/chat/messages") {
    sendJson(res, 200, {
      messages: chatStore.list({
        channel: url.searchParams.get("channel"),
        conversationId: url.searchParams.get("conversationId"),
        kind: url.searchParams.get("kind"),
        member: authRequired ? auth.session?.username : null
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
    let result;
    try {
      if (["AUDIO_SIGNAL", "VOICE_NOTE", "VIDEO_SIGNAL", "VIDEO_MESSAGE"].includes(messageRequest.kind) && messageRequest.transport === "LORA") {
        throw new Error("audio and video cannot use lora");
      }
      const communications = communicationsRuntime.latest ?? evaluateCommunicationsArchitecture(currentCommunicationsInputs({ backhaulConfigured }));
      const deliveryPlan = planMessageDelivery({
        text: messageRequest.text,
        kind: messageRequest.kind,
        communications,
        allowBriefFallback: messageRequest.allowBriefFallback === true
      });
      if (!deliveryPlan.ok) return sendJson(res, 409, { accepted: false, ...deliveryPlan });
      const actor = authRequired ? auth.session.username : messageRequest.sender;
      const idempotencyKey = createMessageIdempotencyKey({
        actor,
        conversationId: messageRequest.conversationId ?? messageRequest.channel,
        clientNonce: req.headers["x-idempotency-key"] ?? messageRequest.idempotencyKey
      });
      deliveryPlan.delivery.outboxId = messageOutboxId(idempotencyKey);
      if (typeof chatStore.addWithResult === "function") {
        result = chatStore.addWithResult({ ...messageRequest, sender: actor, idempotencyKey, delivery: deliveryPlan.delivery });
      } else {
        const legacy = chatStore.add({ ...messageRequest, sender: actor });
        result = {
          message: {
            ...legacy,
            idempotencyKey,
            conversationId: legacy.channel ?? "mission",
            delivery: deliveryPlan.delivery,
            receipts: []
          },
          duplicate: false
        };
      }
      if (!result.duplicate) {
        const envelope = createMessageOutboxEnvelope(result.message);
        await store.appendEvent(envelope.event, envelope.outboxEntry);
      }
      securityAudit.record({
        event: result.duplicate ? "chat_message_duplicate_suppressed" : "chat_message_queued",
        actor: actor ?? "anonymous-local",
        conversationId: result.message.conversationId ?? result.message.channel,
        messageId: result.message.id,
        route: result.message.delivery?.primary,
        routeStatus: result.message.delivery?.routeStatus,
        degraded: result.message.delivery?.degraded === true
      });
    } catch (error) {
      sendJson(res, 422, { accepted: false, error: error.message });
      return;
    }
    sendJson(res, result.duplicate ? 200 : 202, { accepted: true, duplicate: result.duplicate, message: result.message });
    return;
  }

  const receiptMatch = url.pathname.match(/^\/v1\/chat\/messages\/([^/]+)\/receipts$/);
  if (req.method === "POST" && receiptMatch) {
    const permission = requirePermission(authService, auth.session, "chat:send");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    if (typeof chatStore.addReceipt !== "function") return sendJson(res, 501, { error: "receipt_store_not_available" });
    try {
      const request = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
      const actor = auth.session?.username ?? request.actor ?? "operator-1";
      const result = chatStore.addReceipt(decodeURIComponent(receiptMatch[1]), { actor, state: request.state });
      securityAudit.record({ event: result.duplicate ? "chat_receipt_duplicate_suppressed" : "chat_receipt_recorded", actor, messageId: receiptMatch[1], receiptState: result.receipt.state });
      sendJson(res, result.duplicate ? 200 : 201, { ok: true, ...result });
    } catch (error) {
      sendJson(res, 422, { ok: false, error: error.message });
    }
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

  if (req.method === "GET" && url.pathname === "/v1/mission/entities") {
    const permission = requirePermission(authService, auth.session, "mission:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const missionId = String(url.searchParams.get("missionId") ?? missionConfigStore.get().identity?.code ?? "TRILYNK").slice(0, 80);
    const types = String(url.searchParams.get("types") ?? "").split(",").map((value) => value.trim().toUpperCase()).filter((value) => ENTITY_TYPES.includes(value));
    const snapshot = operationalEntityStore.snapshot({ missionId, types });
    for (const transition of snapshot.transitions) {
      securityAudit.record({
        event: "operational_entity_state_changed",
        actor: "system:entity-clock",
        ...transition
      });
    }
    const planEntities = url.searchParams.get("includePlan") === "true"
      ? planEntitiesFromMissionPlan(missionPlanStore.get(), missionId)
      : [];
    sendJson(res, 200, {
      contractVersion: ENTITY_CONTRACT_VERSION,
      generatedAt: new Date().toISOString(),
      missionId,
      thresholds: { liveMs: 30_000, staleMs: 120_000 },
      states: ENTITY_STATES,
      layers: ENTITY_TYPES,
      entities: [...snapshot.entities, ...planEntities]
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/mission/entities") {
    const permission = requirePermission(authService, auth.session, "mission:write");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    try {
      const request = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
      const missionId = String(request.missionId ?? missionConfigStore.get().identity?.code ?? "TRILYNK").slice(0, 80);
      if (securityControl.status().missionMode === "LOCKED_DOWN" && !(request.type === "OPERATOR" && request.source === "GPS")) {
        return sendJson(res, 423, { ok: false, error: "mission_locked_down" });
      }
      if (String(request.source).toUpperCase() === "COT" && !(
        backhaulConfigured &&
        ["supervisor", "admin"].includes(auth.session.role) &&
        request.evidence?.gatewayVerified === true &&
        request.evidence?.cotUid &&
        request.evidence?.certificateFingerprint
      )) {
        return sendJson(res, 409, { ok: false, error: "verified_cot_gateway_required" });
      }
      const result = operationalEntityStore.upsert(request, {
        actor: auth.session.username,
        missionId
      });
      for (const event of result.events) {
        securityAudit.record({
          event: event.event,
          actor: auth.session.username,
          entityId: result.entity.id,
          missionId,
          entityType: result.entity.type,
          source: result.entity.source,
          from: event.from,
          to: event.to
        });
      }
      if (result.duplicate) {
        securityAudit.record({ event: "operational_entity_duplicate_suppressed", actor: auth.session.username, entityId: result.entity.id, missionId });
      }
      sendJson(res, result.duplicate ? 200 : result.entity.revision === 1 ? 201 : 202, result);
    } catch (error) {
      securityAudit.record({ event: "operational_entity_rejected", actor: auth.session.username, reason: error.message });
      sendJson(res, 422, { ok: false, error: error.message });
    }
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
      revision: result.plan.revision,
      waypoints: result.plan.waypoints.length,
      coverageZones: result.plan.coverageZones.length,
      distanceKm: result.plan.metrics.distanceKm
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
      revision: result.plan.revision,
      checks: result.validation.checks,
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
      revision: updated.plan.revision,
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

  if (req.method === "POST" && url.pathname === "/v1/location/records") {
    const permission = requirePermission(authService, auth.session, "mission:write");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    if (securityControl.status().missionMode === "LOCKED_DOWN") {
      return sendJson(res, 423, { error: "mission_locked_down", allowedRecordType: "GPS" });
    }
    try {
      const request = normalizeLocationRecord(JSON.parse(await readBody(req, maxBodyBytes) || "{}"));
      const record = missionStore.add(request);
      const missionId = String(missionConfigStore.get().identity?.code ?? "TRILYNK").slice(0, 80);
      const entityResult = record.source === "browser-gps" ? operationalEntityStore.upsert({
        id: `operator:${auth.session.username}`,
        name: auth.session.username,
        type: "OPERATOR",
        source: "GPS",
        missionId,
        lat: record.lat,
        lon: record.lon,
        accuracy: request.accuracy,
        observedAt: request.timestamp,
        confirmedAt: record.createdAt,
        confidence: { score: request.accuracy != null && request.accuracy <= 20 ? 90 : request.accuracy <= 100 ? 65 : 35, label: request.accuracy <= 20 ? "ALTA" : request.accuracy <= 100 ? "MEDIA" : "BAJA", pntStatus: "REAL_UNVERIFIED" },
        transport: "LOCAL",
        observationId: `browser-gps:${auth.session.username}:${request.timestamp}`,
        evidence: { deviceId: `browser:${auth.session.username}`, permission: request.evidence?.permission ?? "GRANTED" }
      }, { actor: auth.session.username, missionId }) : null;
      const audit = securityAudit.record({
        event: record.source === "browser-gps" ? "gps_real_recorded" : "gps_demo_recorded",
        actor: auth.session.username,
        lat: record.lat,
        lon: record.lon,
        source: record.source,
        accuracy: request.accuracy
      });
      for (const event of entityResult?.events ?? []) {
        securityAudit.record({ event: event.event, actor: auth.session.username, entityId: entityResult.entity.id, missionId, entityType: "OPERATOR", source: "GPS", from: event.from, to: event.to });
      }
      sendJson(res, 202, { ok: true, record, entity: entityResult?.entity ?? null, auditHash: audit.hash });
    } catch (error) {
      securityAudit.record({
        event: "gps_record_rejected",
        actor: auth.session.username,
        reason: error.message
      });
      sendJson(res, 422, { ok: false, error: error.message });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/location/audit") {
    const permission = requirePermission(authService, auth.session, "mission:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
    const entry = securityAudit.record({
      event: body.event ?? "gps_event",
      actor: auth.session.username,
      source: body.source,
      permission: body.permission,
      reason: body.reason,
      mode: body.mode,
      observedAt: body.observedAt,
      ageMs: body.ageMs != null && Number.isFinite(Number(body.ageMs)) ? Number(body.ageMs) : null,
      lat: body.lat != null && Number.isFinite(Number(body.lat)) ? Number(body.lat) : null,
      lon: body.lon != null && Number.isFinite(Number(body.lon)) ? Number(body.lon) : null,
      accuracy: body.accuracy != null && Number.isFinite(Number(body.accuracy)) ? Number(body.accuracy) : null,
      quality: String(body.quality ?? "").slice(0, 40),
      confidence: String(body.confidence ?? "").slice(0, 40),
      coverage: String(body.coverage ?? "").slice(0, 80),
      previousMode: String(body.previousMode ?? "").slice(0, 40),
      distanceKm: body.distanceKm != null && Number.isFinite(Number(body.distanceKm)) ? Number(body.distanceKm) : null
    });
    sendJson(res, 202, { ok: true, auditHash: entry.hash });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/compass/audit") {
    const permission = requirePermission(authService, auth.session, "security:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
    const entry = securityAudit.record({
      event: String(body.event ?? "compass_event").slice(0, 100),
      actor: auth.session.username,
      mode: String(body.mode ?? "").slice(0, 40),
      status: String(body.status ?? "").slice(0, 60),
      heading: body.heading != null && Number.isFinite(Number(body.heading)) ? Number(body.heading) : null,
      accuracy: body.accuracy != null && Number.isFinite(Number(body.accuracy)) ? Number(body.accuracy) : null,
      quality: String(body.quality ?? "").slice(0, 40),
      confidence: String(body.confidence ?? "").slice(0, 40),
      source: String(body.source ?? "").slice(0, 80),
      north: String(body.north ?? "").slice(0, 30),
      screenAngle: body.screenAngle != null && Number.isFinite(Number(body.screenAngle)) ? Number(body.screenAngle) : null,
      observedAt: body.observedAt ? String(body.observedAt).slice(0, 40) : null
    });
    sendJson(res, 202, { ok: true, auditHash: entry.hash });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/pnt/audit") {
    const permission = requirePermission(authService, auth.session, "mission:view");
    if (!permission.ok) return sendJson(res, permission.statusCode, permission);
    const body = JSON.parse(await readBody(req, maxBodyBytes) || "{}");
    const reasons = Array.isArray(body.reasons)
      ? body.reasons.slice(0, 8).map((reason) => String(reason).slice(0, 100))
      : [];
    const entry = securityAudit.record({
      event: "pnt_confidence_transition",
      actor: auth.session.username,
      policyVersion: String(body.policyVersion ?? "").slice(0, 40),
      status: String(body.status ?? "unavailable").slice(0, 30),
      score: finiteNumberOrNull(body.score),
      confidence: String(body.confidence ?? "NINGUNA").slice(0, 20),
      validationState: String(body.validationState ?? "REAL_UNVERIFIED").slice(0, 30),
      assessedAt: body.assessedAt ? String(body.assessedAt).slice(0, 40) : null,
      positionSource: String(body.positionSource ?? "none").slice(0, 80),
      navigationSource: String(body.navigationSource ?? "none").slice(0, 80),
      timeSource: String(body.timeSource ?? "none").slice(0, 80),
      positionAgeMs: finiteNumberOrNull(body.positionAgeMs),
      navigationAgeMs: finiteNumberOrNull(body.navigationAgeMs),
      timeAgeMs: finiteNumberOrNull(body.timeAgeMs),
      horizontalUncertaintyMeters: finiteNumberOrNull(body.horizontalUncertaintyMeters),
      headingUncertaintyDegrees: finiteNumberOrNull(body.headingUncertaintyDegrees),
      timeUncertaintyMs: finiteNumberOrNull(body.timeUncertaintyMs),
      reasons
    });
    sendJson(res, 202, { ok: true, auditHash: entry.hash });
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
    securityAudit.record({
      event: "air_command_evaluated",
      actor: auth.session?.username ?? command.operatorId ?? "local",
      commandType: command.type,
      source: "SIMULATION",
      accepted: result.accepted,
      reason: result.auditEntry?.reason ?? null,
      realHardwareConnected: false
    });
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
    securityAudit.record({
      event: "media_session_requested",
      actor: auth.session?.username ?? request.operatorId ?? "local",
      sessionId: session.id,
      kind: session.kind,
      transport: session.transportType,
      status: session.status,
      mediaPlane: session.mediaPlane,
      rejectReason: session.rejectReason ?? null
    });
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
    securityAudit.record({ event: "media_session_activated", actor: auth.session?.username ?? "local", sessionId, kind: updated.kind, mediaPlane: updated.mediaPlane });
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
    securityAudit.record({ event: "media_session_ended", actor: auth.session?.username ?? "local", sessionId, kind: updated.kind, mediaPlane: updated.mediaPlane });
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

function currentCommunicationsInputs({ backhaulConfigured }) {
  return {
    ipStatus: {
      transportId: "edge-http-local",
      status: "AVAILABLE"
    },
    loraStatus: {
      transportId: "lora-simulated",
      status: "AVAILABLE",
      maxPayloadBytes: 180
    },
    mediaStatus: {
      mediaPlaneActive: VIDEO_TRANSPORT_POLICY.mediaPlaneActive
    },
    backhaulConfigured
  };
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
  if (["POST", "PATCH", "DELETE"].includes(req.method) && !authService.verifyCsrf(req, auth.session)) {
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

async function buildMapsStatus(mapsDir) {
  const resolved = path.resolve(mapsDir);
  const supportedExtensions = new Set([".pmtiles", ".mbtiles", ".geojson", ".json"]);
  let entries = [];
  let manifest = null;
  let catalog = null;
  let catalogStatus = "NO_CATALOG";
  let manifestStatus = "NO_MANIFEST";
  let preparedMaps = [];
  try {
    entries = await fs.readdir(resolved, { withFileTypes: true });
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return {
      generatedAt: new Date().toISOString(),
      mode: "MAPA_DEMO",
      renderer: "DEMO_FALLBACK_NO_MAPLIBRE",
      offlineReady: false,
      mapsDir: resolved,
      activeMap: null,
      files: [],
      preparedMaps: [],
      manifestStatus: "DIRECTORY_MISSING",
      warnings: ["MAPA OFFLINE NO CARGADO", "CREE edge/data/maps Y AGREGUE .pmtiles O .mbtiles"]
    };
  }
  try {
    manifest = JSON.parse(await fs.readFile(path.join(resolved, "maps-manifest.json"), "utf8"));
    manifestStatus = "LOADED";
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  try {
    catalog = JSON.parse(await fs.readFile(path.join(resolved, "catalog.json"), "utf8"));
    catalogStatus = validateServerMapCatalog(catalog) ? "VALID" : "INVALID";
  } catch (error) {
    if (error.code !== "ENOENT") catalogStatus = `INVALID:${error.message}`;
  }
  preparedMaps = [
    ...(manifest?.preparedMaps ?? []),
    ...(await listOfflineMapMetadata(resolved)).filter((metadata) => {
      return !(manifest?.preparedMaps ?? []).some((entry) => entry.slug === metadata.slug);
    })
  ];
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const extension = path.extname(entry.name).toLowerCase();
    if (!supportedExtensions.has(extension)) continue;
    if ((extension === ".json" || extension === ".geojson") && !entry.name.endsWith(".operational.geojson")) continue;
    const stat = await fs.stat(path.join(resolved, entry.name));
    files.push({
      name: entry.name,
      type: extension === ".geojson" || extension === ".json" ? "GEOJSON" : extension.slice(1).toUpperCase(),
      sizeBytes: stat.size,
      modifiedAt: stat.mtime.toISOString(),
      url: extension === ".pmtiles"
        ? `/v1/maps/files/${encodeURIComponent(entry.name)}`
        : extension === ".geojson" || extension === ".json"
          ? `/v1/maps/operational-geojson/${encodeURIComponent(entry.name)}`
          : null,
      renderSupported: extension === ".pmtiles",
      metadataSupported: extension === ".pmtiles"
    });
  }
  const operationalGeoJson = manifest?.operationalGeoJson
    ? files.find((file) => file.name === manifest.operationalGeoJson) ?? null
    : files.find((file) => file.type === "GEOJSON") ?? null;
  const tileFiles = files.filter((file) => file.type === "PMTILES" || file.type === "MBTILES");
  const selection = catalogStatus === "VALID" ? await readMapSelection(resolved, catalog) : { activeId: null, source: "none" };
  const selectedCatalogEntry = catalog?.packages?.find((entry) => entry.id === selection.activeId && entry.status === "verified") ?? null;
  const selectedFileName = selectedCatalogEntry?.file ?? manifest?.activeMap ?? null;
  const activeMap = selectedFileName
    ? tileFiles.find((file) => file.name === selectedFileName) ?? null
    : tileFiles[0] ?? null;
  const activePreparedMap = activeMap
    ? preparedMaps.find((entry) => entry.fileName === activeMap.name) ?? null
    : preparedMaps[0] ?? null;
  const warnings = buildMapWarnings({ activeMap, preparedMaps, manifest });
  return {
    generatedAt: new Date().toISOString(),
    mode: activeMap ? "OFFLINE_OPERATIONAL" : "NO_MAP",
    renderer: activeMap ? "MAPLIBRE_PMTILES_READY" : "NO_MAP_FALLBACK",
    engines: {
      mapLibre: "6.3.0",
      pmtiles: "4.5.0",
      mbtiles: "DETECTED_ONLY_SQLITE_NOT_ENABLED"
    },
    offlineReady: Boolean(activeMap),
    mapsDir: resolved,
    activeMap,
    operationalGeoJson,
    files,
    preparedMaps,
    activePreparedMap,
    manifestStatus,
    catalogStatus,
    catalog: catalogStatus === "VALID" ? catalog : null,
    selectedMapId: selectedCatalogEntry?.id ?? null,
    selectionStatus: selection.source,
    manifest: manifest ? {
      name: manifest.name ?? null,
      activeMap: manifest.activeMap ?? null,
      projection: manifest.projection ?? "WGS84",
      notes: manifest.notes ?? null,
      preparedMaps: manifest.preparedMaps ?? []
    } : null,
    warnings
  };
}

async function buildMapsDiagnostics(mapsDir) {
  const status = await buildMapsStatus(mapsDir);
  const activeMap = status.activeMap;
  const clientAssets = {
    mapLibreModule: await fileExists(path.join(EDGE_NODE_MODULES, "maplibre-gl/dist/maplibre-gl.mjs")),
    mapLibreWorker: await fileExists(path.join(EDGE_NODE_MODULES, "maplibre-gl/dist/maplibre-gl-worker.mjs")),
    mapLibreCss: await fileExists(path.join(EDGE_NODE_MODULES, "maplibre-gl/dist/maplibre-gl.css")),
    pmtilesRuntime: await fileExists(path.join(EDGE_NODE_MODULES, "pmtiles/dist/pmtiles.js"))
  };
  let archive = null;
  if (activeMap?.type === "PMTILES") {
    const filePath = path.join(path.resolve(mapsDir), activeMap.name);
    const handle = await fs.open(filePath, "r");
    try {
      const header = Buffer.alloc(8);
      const { bytesRead } = await handle.read(header, 0, header.length, 0);
      const signature = bytesRead >= 7 ? header.subarray(0, 7).toString("ascii") : "";
      const version = bytesRead >= 8 ? header[7] : null;
      const sha256 = await sha256File(filePath);
      const catalogEntry = status.catalog?.packages?.find((entry) => entry.file === activeMap.name) ?? null;
      archive = {
        name: activeMap.name,
        sizeBytes: activeMap.sizeBytes,
        signature,
        version,
        headerValid: signature === "PMTiles" && version === 3,
        manifestMatch: status.manifest?.activeMap === activeMap.name,
        rangeEndpoint: activeMap.url,
        rangeSupported: true,
        sha256,
        catalogHashMatch: Boolean(catalogEntry?.sha256 && catalogEntry.sha256.toLowerCase() === sha256.toLowerCase()),
        catalogSizeMatch: Boolean(catalogEntry?.sizeBytes === activeMap.sizeBytes)
      };
    } finally {
      await handle.close();
    }
  }
  const assetsReady = Object.values(clientAssets).every(Boolean);
  return {
    generatedAt: new Date().toISOString(),
    access: "ADMIN_ONLY",
    mode: status.mode,
    serverReady: Boolean(status.offlineReady && archive?.headerValid && assetsReady),
    manifestStatus: status.manifestStatus,
    archive,
    clientAssets,
    expectedClient: {
      renderer: "MAPLIBRE",
      source: "PMTILES",
      webglRequired: true,
      secureContextForGps: true
    },
    warnings: [
      ...status.warnings,
      ...(!archive?.headerValid && activeMap ? ["CABECERA PMTILES INVALIDA"] : []),
      ...(!assetsReady ? ["RECURSOS LOCALES MAPLIBRE/PMTILES INCOMPLETOS"] : [])
    ]
  };
}

async function sha256File(filePath) {
  return createHash("sha256").update(await fs.readFile(filePath)).digest("hex");
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function buildMapWarnings({ activeMap, preparedMaps, manifest }) {
  if (activeMap) {
    return activeMap.type === "PMTILES"
      ? ["PMTILES LISTO PARA MAPLIBRE"]
      : ["MBTILES DETECTADO: SERVIDOR SQLITE PENDIENTE"];
  }
  const warnings = ["MAPA OFFLINE NO CARGADO", "GPS OPERATIVO SOBRE MAPA DEMO"];
  if (manifest?.operationalGeoJson) {
    warnings.push("CAPA GEOJSON OPERATIVA LOCAL ACTIVA");
  }
  if (preparedMaps.length > 0) {
    warnings.push("ZONA OFFLINE PREPARADA: FALTA ARCHIVO PMTILES");
  }
  if (manifest?.activeMap) {
    warnings.push(`MANIFEST APUNTA A ${manifest.activeMap} PERO NO EXISTE`);
  }
  return warnings;
}

async function serveVendorAsset({ reqPath, res }) {
  const vendorFiles = new Map([
    ["/vendor/maplibre/maplibre-gl.mjs", path.join(EDGE_NODE_MODULES, "maplibre-gl/dist/maplibre-gl.mjs")],
    ["/vendor/maplibre/maplibre-gl-shared.mjs", path.join(EDGE_NODE_MODULES, "maplibre-gl/dist/maplibre-gl-shared.mjs")],
    ["/vendor/maplibre/maplibre-gl-worker.mjs", path.join(EDGE_NODE_MODULES, "maplibre-gl/dist/maplibre-gl-worker.mjs")],
    ["/vendor/maplibre/maplibre-gl.css", path.join(EDGE_NODE_MODULES, "maplibre-gl/dist/maplibre-gl.css")],
    ["/vendor/pmtiles/pmtiles.js", path.join(EDGE_NODE_MODULES, "pmtiles/dist/pmtiles.js")]
  ]);
  const filePath = vendorFiles.get(reqPath);
  if (!filePath) return false;
  try {
    const content = await fs.readFile(filePath);
    const ext = path.extname(filePath);
    res.writeHead(200, {
      "content-type": ext === ".css" ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8",
      "cache-control": "no-store",
      ...securityHeaders()
    });
    res.end(content);
    return true;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return false;
  }
}

function resolveMapFile({ mapsDir, fileName, allowedExtensions }) {
  if (!/^[A-Za-z0-9._ -]+$/.test(fileName)) {
    return { ok: false, statusCode: 400, error: "invalid_map_file_name" };
  }
  const extension = path.extname(fileName).toLowerCase();
  if (!allowedExtensions.includes(extension)) {
    return { ok: false, statusCode: 415, error: "unsupported_map_file_type" };
  }
  const allowedRoot = path.resolve(mapsDir);
  const filePath = path.resolve(allowedRoot, fileName);
  if (!filePath.startsWith(`${allowedRoot}${path.sep}`)) {
    return { ok: false, statusCode: 403, error: "map_path_not_allowed" };
  }
  return { ok: true, filePath, fileName };
}

async function sendMapFile({ req, res, filePath, fileName }) {
  const stat = await fs.stat(filePath);
  const total = stat.size;
  const range = req.headers.range;
  const headers = {
    "accept-ranges": "bytes",
    "content-type": fileName.endsWith(".pmtiles") ? "application/octet-stream" : "application/octet-stream",
    "cache-control": "no-store",
    ...securityHeaders()
  };
  if (!range) {
    res.writeHead(200, { ...headers, "content-length": total });
    res.end(await fs.readFile(filePath));
    return;
  }
  const match = /^bytes=(\d+)-(\d*)$/.exec(range);
  if (!match) {
    res.writeHead(416, { ...headers, "content-range": `bytes */${total}` });
    res.end();
    return;
  }
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
    res.writeHead(416, { ...headers, "content-range": `bytes */${total}` });
    res.end();
    return;
  }
  const handle = await fs.open(filePath, "r");
  try {
    const length = end - start + 1;
    const buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, start);
    res.writeHead(206, {
      ...headers,
      "content-length": length,
      "content-range": `bytes ${start}-${end}/${total}`
    });
    res.end(buffer);
  } finally {
    await handle.close();
  }
}

async function sendJsonDownload(res, body, fileName) {
  res.writeHead(200, {
    "content-type": "application/json; charset=utf-8",
    "content-disposition": `attachment; filename="${fileName}"`,
    "cache-control": "no-store",
    ...securityHeaders()
  });
  res.end(`${JSON.stringify(body, null, 2)}\n`);
}

function publicOutboxEntry(entry) {
  const { payload, ...safe } = entry;
  return {
    ...safe,
    payloadStored: typeof payload === "string" && payload.length > 0,
    payloadBytes: typeof payload === "string" ? Buffer.byteLength(payload, "utf8") : 0
  };
}

function publicSyncRun(result) {
  return {
    ...result,
    results: result.results?.map((item) => ({
      ...item,
      entry: item.entry ? publicOutboxEntry(item.entry) : undefined
    }))
  };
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

function buildSystemHealth({
  nodeId,
  auth,
  events,
  outbox,
  chat,
  missionRecords,
  media,
  air,
  missionConfig,
  missionPlan,
  securityAudit,
  firewall,
  securityControl,
  exports,
  retentionPolicy,
  sync
}) {
  const auditIntegrity = securityAudit.verifyChain();
  const auditSummary = securityAudit.summary();
  const firewallStatus = firewall.status();
  const controlStatus = securityControl.status();
  const retention = summarizeOperationRetention(exports, retentionPolicy);
  const syncProblems = (sync.summary?.counts?.CONFLICT ?? 0) + (sync.summary?.counts?.FAILED ?? 0);
  const syncHealthy = syncProblems === 0 && (!sync.centralConfigured || sync.centralReady);
  const storage = {
    ok: true,
    status: "OK",
    counts: {
      events: events.length,
      outbox: outbox.length,
      chat: chat.length,
      missionRecords: missionRecords.length,
      media: media.length,
      airAudit: air.audit?.length ?? 0,
      exports: exports.length
    }
  };
  const checks = [
    check("API local", true, "Endpoint de salud respondio dentro del proceso local"),
    check("Almacenamiento", storage.ok, `${storage.counts.events} CoT / ${storage.counts.chat} mensajes / ${storage.counts.exports} exportaciones`),
    check("Auditoria hash chain", auditIntegrity.ok, `${auditIntegrity.entries ?? 0} entradas / ${String(auditIntegrity.lastHash ?? "--").slice(0, 12)}`),
    check("Firewall local", firewallStatus.mode === "LOCAL_ONLY", firewallStatus.mode ?? "--"),
    check("Sesion", Boolean(auth.session?.username), auth.session ? `${auth.session.username} / ${auth.session.role}` : "Sin sesion"),
    check("Mision", controlStatus.missionMode !== "LOCKED_DOWN", `${missionConfig.status ?? "DRAFT"} / plan ${missionPlan.status ?? "DRAFT"}`),
    check("Custodia export", retention.pendingVerification === 0, `${retention.pendingVerification} paquetes pendientes de verificacion`),
    check("Cola offline", syncHealthy, `${sync.summary?.due ?? 0} listos / ${syncProblems} conflictos o fallos / ${sync.mode}`)
  ];
  const alerts = [];
  if (!auditIntegrity.ok) {
    alerts.push({ severity: "CRITICAL", message: "Cadena de auditoria con integridad fallida" });
  }
  if (auditSummary.critical > 0) {
    alerts.push({ severity: "CRITICAL", message: `${auditSummary.critical} eventos criticos en auditoria` });
  }
  if (retention.pendingVerification > 0) {
    alerts.push({ severity: "WARNING", message: `${retention.pendingVerification} paquetes exportados requieren verificacion` });
  }
  if (controlStatus.missionMode === "LOCKED_DOWN") {
    alerts.push({ severity: "WARNING", message: "Mision en cierre operativo: solo acciones criticas permitidas" });
  }
  if (syncProblems > 0) {
    alerts.push({ severity: "WARNING", message: `${syncProblems} elementos requieren reconciliacion de sincronizacion` });
  }
  if (sync.centralConfigured && !sync.centralReady) {
    alerts.push({ severity: "WARNING", message: "Gateway TAK configurado pero no listo; la cola permanece local" });
  }
  if (alerts.length === 0) {
    alerts.push({ severity: "INFO", message: "Sin alertas operativas activas" });
  }
  const failed = checks.filter((entry) => entry.status === "FAIL").length;
  const warned = checks.filter((entry) => entry.status === "WARN").length;
  const score = Math.max(0, Math.round(((checks.length - failed - warned * 0.5) / checks.length) * 100));
  return {
    generatedAt: new Date().toISOString(),
    nodeId,
    api: {
      status: "OK",
      process: "TRILYNK Core local edge",
      externalConnections: false
    },
    storage,
    audit: {
      integrity: auditIntegrity,
      summary: auditSummary
    },
    exports: {
      total: exports.length,
      latest: exports[0] ?? null,
      retention
    },
    session: {
      active: Boolean(auth.session?.username),
      username: auth.session?.username ?? null,
      role: auth.session?.role ?? null,
      expiresAt: auth.session?.expiresAt ?? null,
      csrf: Boolean(auth.session?.csrfToken),
      permissions: auth.session?.permissions?.length ?? 0
    },
    firewall: firewallStatus,
    securityControl: controlStatus,
    sync,
    readiness: {
      status: failed > 0 ? "LOCKED" : warned > 0 || auditSummary.critical > 0 ? "DEGRADED" : "READY",
      score,
      checks,
      alerts
    }
  };
}

function check(name, ok, detail) {
  return {
    name,
    status: ok ? "OK" : name === "Custodia export" || name === "Mision" ? "WARN" : "FAIL",
    detail
  };
}

async function collectReleaseFacts({
  mapsDir,
  publicDir,
  securityAudit,
  offlineSync,
  operationExportDir,
  retentionPolicy,
  fieldValidationStore,
  releaseSignatureConfigured
}) {
  const [maps, sync, exports, buildIdentity] = await Promise.all([
    buildMapsStatus(mapsDir),
    offlineSync.status(),
    listOperationExports(operationExportDir, retentionPolicy),
    readReleaseBuildIdentity(publicDir)
  ]);
  const audit = securityAudit.verifyChain();
  const syncCounts = sync.summary?.counts ?? {};
  const syncProblems = (syncCounts.CONFLICT ?? 0) + (syncCounts.FAILED ?? 0) + (syncCounts.BLOCKED ?? 0);
  const verifiedExport = exports.find((entry) => entry.custody?.verified === true) ?? null;
  const field = fieldValidationStore.get();
  return {
    buildIdentity: Boolean(buildIdentity.build),
    buildIdentityDetail: buildIdentity.build ? `${buildIdentity.build} / ${buildIdentity.releasedAt ?? "sin fecha"}` : "Build sin identidad verificable",
    localApi: true,
    localApiDetail: "Core local y almacenamiento respondieron",
    offlineMap: maps.offlineReady === true,
    offlineMapDetail: maps.offlineReady ? `${maps.activeMap?.name ?? "PMTiles"} disponible` : "No hay PMTiles operativo",
    auditChain: audit.ok === true,
    auditDetail: `${audit.entries ?? 0} entradas / sello ${String(audit.lastHash ?? "--").slice(0, 12)}`,
    outboxReadable: Boolean(sync.summary) && syncProblems === 0,
    outboxDetail: `${sync.summary?.total ?? 0} entradas / ${syncProblems} conflictos, fallos o bloqueos`,
    verifiedExport: Boolean(verifiedExport),
    exportDetail: verifiedExport ? `${verifiedExport.packageName} verificado` : "No existe paquete operativo con custodia verificada",
    fieldValidation: field.status === "COMPLETED" && field.summary?.ready === true,
    fieldDetail: `${field.summary?.pass ?? 0}/${field.summary?.total ?? 10} controles / ${field.status}`,
    centralLink: sync.centralConfigured === true && sync.centralReady === true,
    centralDetail: sync.centralConfigured ? `${sync.mode} / ${sync.transport?.target ?? "central configurado"}` : "Central TAK no configurado",
    releaseSignature: releaseSignatureConfigured === true,
    signatureDetail: releaseSignatureConfigured ? "Material de firma externo configurado" : "Firma de produccion no configurada",
    releaseContext: {
      build: buildIdentity.build ?? null,
      map: maps.activeMap?.name ?? null,
      verifiedExport: verifiedExport?.packageName ?? null,
      fieldCampaign: field.id ?? null,
      fieldStatus: field.status ?? null,
      centralMode: sync.mode ?? null,
      releaseSignature: releaseSignatureConfigured === true
    }
  };
}

async function readReleaseBuildIdentity(publicDir) {
  const commandRoot = publicDir ? path.join(publicDir, "command") : path.join(EDGE_ROOT, "public", "command");
  try {
    const value = JSON.parse(await fs.readFile(path.join(commandRoot, "build.json"), "utf8"));
    return {
      build: String(value.build ?? "").trim().slice(0, 120) || null,
      releasedAt: String(value.releasedAt ?? "").trim().slice(0, 80) || null
    };
  } catch {
    return { build: null, releasedAt: null };
  }
}

function normalizeReleaseChannel(value) {
  const channel = String(value ?? "development").toLowerCase();
  return ["development", "pilot", "production"].includes(channel) ? channel : null;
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

function canAccessConversation(chatStore, conversationId, actor) {
  if (typeof chatStore.getConversation !== "function") return conversationId === "mission";
  const conversation = chatStore.getConversation(conversationId);
  if (!conversation) return false;
  return conversation.members.length === 0 || conversation.members.includes(actor);
}

function attachmentReference(attachment) {
  return {
    id: attachment.id,
    fileName: attachment.fileName,
    mimeType: attachment.mimeType,
    sizeBytes: attachment.sizeBytes,
    sha256: attachment.sha256,
    status: attachment.status,
    messageKind: attachment.messageKind ?? "FILE",
    durationMs: attachment.durationMs ?? null,
    downloadUrl: `/v1/chat/attachments/${encodeURIComponent(attachment.id)}/content`
  };
}

function attachmentMessageText(attachment) {
  if (attachment.messageKind === "VOICE_NOTE") return `Nota de voz: ${attachment.fileName}`;
  if (attachment.messageKind === "VIDEO_MESSAGE") return `Mensaje de video: ${attachment.fileName}`;
  return `Archivo: ${attachment.fileName}`;
}

function recordPttExpiry(pttFloorManager, securityAudit) {
  const expired = pttFloorManager.consumeExpiredTransition();
  if (!expired) return;
  securityAudit.record({
    event: "ptt_floor_lease_expired",
    actor: expired.operatorId ?? "unknown",
    leaseId: expired.leaseId ?? null,
    reason: expired.reason,
    mediaPlane: "SIGNALING_ONLY"
  });
}

function finiteNumberOrNull(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
