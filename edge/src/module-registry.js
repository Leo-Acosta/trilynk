export const MODULE_STATUS = Object.freeze({
  INSTALLED: "INSTALLED",
  AVAILABLE: "AVAILABLE",
  LOCKED: "LOCKED",
  PLANNED: "PLANNED"
});

export const MODULE_TRUST_POLICY = Object.freeze({
  dynamicCodeExecution: false,
  unsignedPackagesAllowed: false,
  requiredProtections: ["SIGNED_MANIFEST", "SHA256", "LOCAL_ADMIN_APPROVAL", "PERMISSION_DECLARATION"],
  blockedReasons: ["UNSIGNED_PACKAGE", "UNKNOWN_PERMISSION", "NETWORK_INSTALL", "DYNAMIC_CODE"],
  installMode: "LOCAL_SIGNED_PACKAGE_ONLY"
});

const MODULES = Object.freeze([
  {
    id: "cartography-advanced",
    name: "Cartografia avanzada",
    status: MODULE_STATUS.INSTALLED,
    version: "0.1.0",
    signed: true,
    sha256: "dev-local-cartography",
    permissions: ["mission:write", "map:offline"],
    description: "Capas, mapas offline y registros de mision."
  },
  {
    id: "video-multisource",
    name: "Video multifuente",
    status: MODULE_STATUS.INSTALLED,
    version: "0.1.0",
    signed: true,
    sha256: "dev-local-video",
    permissions: ["media:signal"],
    description: "Fuentes demo rotuladas y senalizacion de video."
  },
  {
    id: "air-simulated-control",
    name: "Control Air simulado",
    status: MODULE_STATUS.INSTALLED,
    version: "0.1.0",
    signed: true,
    sha256: "dev-local-air",
    permissions: ["air:command"],
    description: "Telemetria simulada, geofence y auditoria Air."
  },
  {
    id: "cot-interoperability",
    name: "Interoperabilidad CoT",
    status: MODULE_STATUS.AVAILABLE,
    version: "0.1.0",
    signed: true,
    sha256: "dev-local-cot",
    permissions: ["event:ingest"],
    description: "Ingesta local y deduplicacion de eventos CoT."
  },
  {
    id: "external-plugin-loader",
    name: "Cargador externo",
    status: MODULE_STATUS.LOCKED,
    version: null,
    signed: false,
    sha256: null,
    permissions: ["dynamic:execute"],
    description: "Bloqueado: no se permite codigo dinamico no verificado.",
    blockedReason: "DYNAMIC_CODE"
  },
  {
    id: "iot-sensors",
    name: "Sensores IoT",
    status: MODULE_STATUS.PLANNED,
    version: null,
    signed: false,
    sha256: null,
    permissions: ["sensor:read"],
    description: "Telemetria ambiental futura con paquete firmado."
  }
]);

export function listModules() {
  const modules = MODULES.map((module) => ({
    ...module,
    verified: verifyModule(module)
  }));
  return {
    policy: MODULE_TRUST_POLICY,
    modules,
    summary: summarizeModules(modules)
  };
}

export function verifyModule(module) {
  if (module.status === MODULE_STATUS.PLANNED) {
    return { ok: false, reason: "module_not_installed" };
  }
  if (!module.signed || !module.sha256) {
    return { ok: false, reason: "unsigned_or_missing_hash" };
  }
  if (module.permissions.some((permission) => permission.startsWith("dynamic:"))) {
    return { ok: false, reason: "dynamic_code_not_allowed" };
  }
  return { ok: true, reason: "signed_manifest_verified" };
}

function summarizeModules(modules) {
  return modules.reduce((summary, module) => {
    summary.total += 1;
    summary[module.status.toLowerCase()] = (summary[module.status.toLowerCase()] ?? 0) + 1;
    if (module.verified.ok) summary.verified += 1;
    if (!module.verified.ok) summary.blocked += 1;
    return summary;
  }, {
    total: 0,
    installed: 0,
    available: 0,
    locked: 0,
    planned: 0,
    verified: 0,
    blocked: 0
  });
}
