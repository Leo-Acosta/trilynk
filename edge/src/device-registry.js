import fs from "node:fs/promises";
import path from "node:path";

export const DEVICE_STATES = Object.freeze([
  "NO_CONFIGURADO",
  "CONFIGURADO",
  "DETECTADO",
  "CONECTADO",
  "DEGRADADO",
  "DESCONECTADO",
  "NO_COMPATIBLE",
  "SIMULADO"
]);

export const ADAPTER_CONTRACTS = Object.freeze([
  "DeviceAdapter",
  "LocationAdapter",
  "OrientationAdapter",
  "MediaCaptureAdapter",
  "NetworkTransportAdapter",
  "LoRaGatewayAdapter",
  "HaLowGatewayAdapter",
  "AirTelemetryAdapter"
]);

const DEFAULT_DEVICES = Object.freeze([
  {
    id: "core-local",
    name: "TRILYNK Core local",
    type: "CORE",
    adapter: "DeviceAdapter",
    state: "CONECTADO",
    capability: true,
    configured: true,
    detected: true,
    physicallyConnected: true,
    evidence: "LOCAL_PROCESS"
  },
  {
    id: "browser-location",
    name: "GPS del navegador",
    type: "LOCATION",
    adapter: "LocationAdapter",
    state: "NO_CONFIGURADO",
    capability: true,
    configured: false,
    detected: false,
    physicallyConnected: false,
    evidence: "BROWSER_RUNTIME_REQUIRED"
  },
  {
    id: "browser-orientation",
    name: "Orientacion del dispositivo",
    type: "ORIENTATION",
    adapter: "OrientationAdapter",
    state: "NO_CONFIGURADO",
    capability: true,
    configured: false,
    detected: false,
    physicallyConnected: false,
    evidence: "BROWSER_RUNTIME_REQUIRED"
  },
  {
    id: "browser-media",
    name: "Camara y microfono",
    type: "MEDIA_CAPTURE",
    adapter: "MediaCaptureAdapter",
    state: "NO_CONFIGURADO",
    capability: true,
    configured: false,
    detected: false,
    physicallyConnected: false,
    evidence: "BROWSER_PERMISSION_REQUIRED"
  },
  {
    id: "halow-gateway",
    name: "Gateway HaLow/IP",
    type: "HALOW",
    adapter: "HaLowGatewayAdapter",
    state: "SIMULADO",
    capability: true,
    configured: false,
    detected: false,
    physicallyConnected: false,
    evidence: "LOCAL_FIXTURE"
  },
  {
    id: "lora-gateway",
    name: "Gateway LoRa",
    type: "LORA",
    adapter: "LoRaGatewayAdapter",
    state: "SIMULADO",
    capability: true,
    configured: false,
    detected: false,
    physicallyConnected: false,
    evidence: "LOCAL_FIXTURE"
  },
  {
    id: "air-telemetry",
    name: "Telemetria Air",
    type: "AIR",
    adapter: "AirTelemetryAdapter",
    state: "SIMULADO",
    capability: true,
    configured: false,
    detected: false,
    physicallyConnected: false,
    evidence: "ISOLATED_SIMULATOR"
  }
]);

export class DeviceRegistry {
  constructor({ filePath = null, now = () => new Date().toISOString() } = {}) {
    this.filePath = filePath;
    this.now = now;
    this.devices = new Map(DEFAULT_DEVICES.map((record) => {
      const device = normalizeDevice(record, this.now());
      return [device.id, device];
    }));
  }

  async init() {
    let records = null;
    if (this.filePath) {
      try {
        records = JSON.parse(await fs.readFile(this.filePath, "utf8"));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    for (const record of Array.isArray(records) ? records : DEFAULT_DEVICES) {
      const device = normalizeDevice(record, this.now());
      this.devices.set(device.id, device);
    }
    await this.persist();
    return this.snapshot();
  }

  list() {
    return [...this.devices.values()].map((device) => structuredClone(device));
  }

  snapshot() {
    const devices = this.list();
    return {
      observedAt: this.now(),
      adapters: [...ADAPTER_CONTRACTS],
      summary: Object.fromEntries(DEVICE_STATES.map((state) => [
        state,
        devices.filter((device) => device.state === state).length
      ])),
      devices
    };
  }

  async upsert(input) {
    const previous = this.devices.get(input.id);
    const device = normalizeDevice({ ...previous, ...input }, this.now());
    this.devices.set(device.id, device);
    await this.persist();
    return structuredClone(device);
  }

  async persist() {
    if (!this.filePath) return;
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.tmp`;
    await fs.writeFile(temporary, `${JSON.stringify(this.list(), null, 2)}\n`, "utf8");
    await fs.rename(temporary, this.filePath);
  }
}

function normalizeDevice(input, observedAt) {
  if (!input?.id || !input?.name || !input?.type) throw new Error("invalid_device_identity");
  if (!DEVICE_STATES.includes(input.state)) throw new Error("invalid_device_state");
  if (!ADAPTER_CONTRACTS.includes(input.adapter)) throw new Error("invalid_device_adapter");
  return {
    id: String(input.id),
    name: String(input.name),
    type: String(input.type),
    adapter: input.adapter,
    state: input.state,
    capability: Boolean(input.capability),
    configured: Boolean(input.configured),
    detected: Boolean(input.detected),
    physicallyConnected: Boolean(input.physicallyConnected),
    evidence: String(input.evidence ?? "NONE"),
    observedAt: input.observedAt ?? observedAt,
    detail: input.detail ? String(input.detail) : null
  };
}
