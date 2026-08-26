import crypto from "node:crypto";

const MAX_RECENT_ERRORS = 20;

export class LocalObservability {
  constructor({ startedAt = new Date().toISOString() } = {}) {
    this.startedAt = startedAt;
    this.requests = 0;
    this.inFlight = 0;
    this.totalDurationMs = 0;
    this.maxDurationMs = 0;
    this.statusClasses = { "2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0 };
    this.routes = new Map();
    this.recentErrors = [];
  }

  begin(req, pathname) {
    const requestId = crypto.randomUUID();
    const started = process.hrtime.bigint();
    const route = normalizeRoute(pathname);
    this.inFlight += 1;
    let completed = false;

    return {
      requestId,
      complete: (statusCode = 500) => {
        if (completed) return;
        completed = true;
        const durationMs = Number(process.hrtime.bigint() - started) / 1_000_000;
        this.inFlight = Math.max(0, this.inFlight - 1);
        this.requests += 1;
        this.totalDurationMs += durationMs;
        this.maxDurationMs = Math.max(this.maxDurationMs, durationMs);
        const statusClass = classifyStatus(statusCode);
        this.statusClasses[statusClass] = (this.statusClasses[statusClass] ?? 0) + 1;
        const current = this.routes.get(route) ?? { requests: 0, errors: 0, totalDurationMs: 0, maxDurationMs: 0 };
        current.requests += 1;
        current.errors += statusCode >= 400 ? 1 : 0;
        current.totalDurationMs += durationMs;
        current.maxDurationMs = Math.max(current.maxDurationMs, durationMs);
        this.routes.set(route, current);
        if (statusCode >= 500) {
          this.recentErrors.unshift({ requestId, route, statusCode, at: new Date().toISOString() });
          this.recentErrors = this.recentErrors.slice(0, MAX_RECENT_ERRORS);
        }
      }
    };
  }

  snapshot() {
    const routes = [...this.routes.entries()]
      .map(([route, value]) => ({
        route,
        requests: value.requests,
        errors: value.errors,
        averageDurationMs: round(value.totalDurationMs / value.requests),
        maxDurationMs: round(value.maxDurationMs)
      }))
      .sort((left, right) => right.requests - left.requests)
      .slice(0, 25);
    return {
      mode: "LOCAL_AGGREGATED_NO_PAYLOADS",
      startedAt: this.startedAt,
      observedAt: new Date().toISOString(),
      uptimeSeconds: Math.max(0, Math.floor((Date.now() - new Date(this.startedAt).getTime()) / 1000)),
      requests: this.requests,
      inFlight: this.inFlight,
      statusClasses: { ...this.statusClasses },
      averageDurationMs: this.requests ? round(this.totalDurationMs / this.requests) : 0,
      maxDurationMs: round(this.maxDurationMs),
      routes,
      recentErrors: [...this.recentErrors],
      privacy: {
        bodiesCollected: false,
        queryStringsCollected: false,
        remoteAddressesExposed: false,
        usernamesCollected: false
      }
    };
  }
}

function normalizeRoute(pathname = "/") {
  return String(pathname)
    .split(/[?#]/, 1)[0]
    .replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, "/:id")
    .replace(/\/(?:att|msg|conv|call|sec|evt|outbox)-[A-Za-z0-9._-]+/g, "/:id")
    .replace(/\/\d+(?=\/|$)/g, "/:n")
    .slice(0, 180);
}

function classifyStatus(statusCode) {
  const group = Math.floor(Number(statusCode) / 100);
  return group >= 2 && group <= 5 ? `${group}xx` : "5xx";
}

function round(value) {
  return Number(Number(value || 0).toFixed(2));
}
