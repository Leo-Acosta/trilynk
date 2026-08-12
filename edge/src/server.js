import { config } from "./config.js";
import { LocalAuthService } from "./auth.js";
import { createApp } from "./http.js";
import { SecurityAuditLog } from "./security-audit.js";
import { SecurityControlState } from "./security-control.js";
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

const server = createApp({
  store,
  publicDir: config.publicDir,
  maxBodyBytes: config.maxBodyBytes,
  authService,
  securityControl,
  securityAudit,
  authRequired: true
});

server.listen(config.port, config.host, () => {
  console.log(`TRILYNK Core listening on http://${config.host}:${config.port}`);
});
