import { config } from "./config.js";
import { AirSimulator } from "./air-simulator.js";
import { LocalAuthService } from "./auth.js";
import { PersistentMessagingStore } from "./messaging-store.js";
import { createApp } from "./http.js";
import { PersistentMediaSessionStore } from "./media-store.js";
import { SecurityAuditLog } from "./security-audit.js";
import { SecurityControlState } from "./security-control.js";
import { MissionConfigStore } from "./mission-config-store.js";
import { MissionPlanStore } from "./mission-plan-store.js";
import { PersistentMissionStore } from "./mission-store.js";
import { JsonlStore } from "./store.js";
import { createTakGatewayTransport } from "./tak-gateway-transport.js";
import { OfflineSyncService } from "./offline-sync.js";
import { FieldValidationStore } from "./field-validation-store.js";
import { ReleaseReadinessStore } from "./release-readiness.js";
import { DeploymentDrillStore } from "./deployment-drill-store.js";
import { SecureAttachmentStore } from "./attachment-store.js";
import { OperationalEntityStore } from "./operational-entity-store.js";
import { DeviceRegistry } from "./device-registry.js";

const store = new JsonlStore(config.dataDir);
await store.init();
const authService = new LocalAuthService({
  usersFile: `${config.dataDir}/security/operators.json`
});
await authService.init();
const securityControl = new SecurityControlState({
  filePath: `${config.dataDir}/security/control.json`
});
await securityControl.init();
const securityAudit = new SecurityAuditLog({
  filePath: `${config.dataDir}/security/audit.jsonl`
});
const missionConfigStore = new MissionConfigStore({
  filePath: `${config.dataDir}/mission/config.json`
});
await missionConfigStore.init();
const missionPlanStore = new MissionPlanStore({
  filePath: `${config.dataDir}/mission/plan.json`
});
await missionPlanStore.init();
const chatStore = new PersistentMessagingStore({
  filePath: `${config.dataDir}/operations/chat.jsonl`
});
await chatStore.init();
const attachmentStore = new SecureAttachmentStore({ rootDir: config.attachmentsDir });
await attachmentStore.init();
const operationalEntityStore = new OperationalEntityStore({ filePath: config.operationalEntitiesFile });
await operationalEntityStore.init();
const deviceRegistry = new DeviceRegistry({ filePath: `${config.dataDir}/devices/registry.json` });
await deviceRegistry.init();
const missionStore = new PersistentMissionStore({
  filePath: `${config.dataDir}/operations/mission-records.jsonl`
});
await missionStore.init();
const mediaStore = new PersistentMediaSessionStore({
  filePath: `${config.dataDir}/operations/media-sessions.json`
});
await mediaStore.init();
const airSimulator = new AirSimulator({
  filePath: `${config.dataDir}/operations/air-state.json`
});
await airSimulator.init();
const syncTransport = await createTakGatewayTransport(config.takGateway);
const syncService = new OfflineSyncService({ store, transport: syncTransport });
const fieldValidationStore = new FieldValidationStore({
  filePath: `${config.dataDir}/validation/field-validation.json`
});
await fieldValidationStore.init();
const releaseReadinessStore = new ReleaseReadinessStore({
  filePath: `${config.dataDir}/release/readiness.json`
});
await releaseReadinessStore.init();
const deploymentDrillStore = new DeploymentDrillStore({
  filePath: `${config.dataDir}/validation/deployment-drill.json`
});
await deploymentDrillStore.init();
syncService.startScheduler({
  intervalMs: config.takGateway.syncIntervalMs,
  onRun: (result) => securityAudit.record({
    event: result.ok ? "tak_auto_sync_completed" : "tak_auto_sync_unavailable",
    actor: "system:auto-sync",
    processed: result.processed ?? 0,
    reason: result.error
  })
});

const server = createApp({
  store,
  publicDir: config.publicDir,
  maxBodyBytes: config.maxBodyBytes,
  authService,
  securityControl,
  securityAudit,
  missionConfigStore,
  missionPlanStore,
  chatStore,
  attachmentStore,
  operationalEntityStore,
  deviceRegistry,
  missionStore,
  mediaStore,
  airSimulator,
  syncService,
  fieldValidationStore,
  releaseReadinessStore,
  recoveryDir: `${config.dataDir}/recovery`,
  releaseSignatureConfigured: config.releaseSignatureConfigured,
  backhaulConfigured: Boolean(
    config.takGateway.endpoint &&
    config.takGateway.clientCertPath &&
    config.takGateway.clientKeyPath &&
    config.takGateway.caCertPath
  ),
  deploymentDrillStore,
  mapsDir: config.mapsDir,
  operationExportDir: config.operationExportDir,
  authRequired: true
});

server.listen(config.port, config.host, () => {
  console.log(`TRILYNK Core listening on http://${config.host}:${config.port}`);
});
