import { config } from "./config.js";
import { AirSimulator } from "./air-simulator.js";
import { LocalAuthService } from "./auth.js";
import { PersistentChatStore } from "./chat-store.js";
import { createApp } from "./http.js";
import { PersistentMediaSessionStore } from "./media-store.js";
import { SecurityAuditLog } from "./security-audit.js";
import { SecurityControlState } from "./security-control.js";
import { MissionConfigStore } from "./mission-config-store.js";
import { MissionPlanStore } from "./mission-plan-store.js";
import { PersistentMissionStore } from "./mission-store.js";
import { JsonlStore } from "./store.js";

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
const chatStore = new PersistentChatStore({
  filePath: `${config.dataDir}/operations/chat.jsonl`
});
await chatStore.init();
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
  missionStore,
  mediaStore,
  airSimulator,
  authRequired: true
});

server.listen(config.port, config.host, () => {
  console.log(`TRILYNK Core listening on http://${config.host}:${config.port}`);
});
