export class EdgeTransportClient {
  constructor({
    baseUrl,
    timeoutMs = 2_000,
    maxAttempts = 3,
    fetchImpl = globalThis.fetch
  }) {
    if (!baseUrl) throw new Error("baseUrl is required");
    if (!fetchImpl) throw new Error("fetch implementation is required");
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.timeoutMs = timeoutMs;
    this.maxAttempts = maxAttempts;
    this.fetchImpl = fetchImpl;
  }

  async status() {
    const response = await this.fetchImpl(`${this.baseUrl}/v1/transport/status`, {
      method: "GET",
      signal: AbortSignal.timeout(this.timeoutMs)
    });
    if (!response.ok) {
      throw new Error(`transport status failed: ${response.status}`);
    }
    return response.json();
  }

  async sendCot(payload) {
    let lastError;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      try {
        const response = await this.fetchImpl(`${this.baseUrl}/v1/events`, {
          method: "POST",
          headers: {
            "content-type": "application/cot+xml",
            "x-trilynk-attempt": String(attempt)
          },
          body: payload,
          signal: AbortSignal.timeout(this.timeoutMs)
        });
        const body = await response.json();
        if (!response.ok) {
          throw new Error(body.error ?? `send failed: ${response.status}`);
        }
        return {
          ...body,
          attempts: attempt
        };
      } catch (error) {
        lastError = error;
        if (attempt === this.maxAttempts) break;
      }
    }
    throw lastError;
  }
}
