import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { createTakGatewayTransport, TakGatewayTransport } from "../src/tak-gateway-transport.js";

const certificateInfo = {
  fingerprint256: "AA:BB",
  subject: "CN=TRILYNK test",
  issuer: "CN=TRILYNK test CA",
  validFrom: "2099-01-01T00:00:00.000Z",
  validTo: "2101-01-01T00:00:00.000Z"
};

test("TAK gateway requires HTTPS and mTLS material", () => {
  assert.throws(() => new TakGatewayTransport({ endpoint: "http://tak.example/events", cert: "c", key: "k", ca: "a" }), /requires_https/);
  assert.throws(() => new TakGatewayTransport({ endpoint: "https://tak.example/events" }), /requires_mtls/);
});

test("TAK gateway sends CoT with TLS 1.3 and validates idempotent receipt", async () => {
  let captured;
  const request = fakeRequest((options, body) => {
    captured = { options, body };
    return {
      statusCode: 202,
      body: JSON.stringify({ accepted: true, receiptId: "receipt-1", idempotencyKey: "outbox-1", eventId: "event-1" })
    };
  });
  const transport = new TakGatewayTransport({
    endpoint: "https://tak.example:8443/v1/cot",
    cert: "client-cert",
    key: "client-key",
    ca: "trusted-ca",
    request,
    certificateInfo,
    now: () => new Date("2100-01-01T00:00:00.000Z")
  });

  const receipt = await transport.send({
    idempotencyKey: "outbox-1",
    eventId: "event-1",
    payload: "<event><point/></event>",
    contentType: "application/cot+xml",
    baseRevision: 7
  });

  assert.equal(receipt.receiptId, "receipt-1");
  assert.equal(captured.options.minVersion, "TLSv1.3");
  assert.equal(captured.options.rejectUnauthorized, true);
  assert.equal(captured.options.headers["idempotency-key"], "outbox-1");
  assert.equal(captured.options.headers["if-match"], "7");
  assert.equal(captured.body, "<event><point/></event>");
  assert.equal(transport.status().mutualTls, true);
});

test("TAK gateway rejects an ambiguous or mismatched receipt", async () => {
  const request = fakeRequest(() => ({
    statusCode: 200,
    body: JSON.stringify({ accepted: true, receiptId: "receipt-2", idempotencyKey: "different-key" })
  }));
  const transport = new TakGatewayTransport({
    endpoint: "https://tak.example/v1/cot",
    cert: "client-cert",
    key: "client-key",
    ca: "trusted-ca",
    request,
    certificateInfo,
    now: () => new Date("2100-01-01T00:00:00.000Z")
  });

  await assert.rejects(() => transport.send({
    idempotencyKey: "outbox-2",
    eventId: "event-2",
    payload: "<event><point/></event>"
  }), /idempotency_mismatch/);
  assert.equal(transport.status().lastAttempt.ok, false);
});

test("incomplete configured gateway stays observable and cannot drain the queue", async () => {
  const transport = await createTakGatewayTransport({ endpoint: "https://tak.example/v1/cot" });
  assert.equal(transport.isReady(), false);
  assert.match(transport.status().configurationError, /missing_client/);
  await assert.rejects(() => transport.send({}), /not_ready/);
});

function fakeRequest(responder) {
  return (options, onResponse) => {
    const request = new EventEmitter();
    const chunks = [];
    request.setTimeout = () => request;
    request.destroy = (error) => request.emit("error", error);
    request.write = (chunk) => chunks.push(Buffer.from(chunk));
    request.end = (chunk) => {
      if (chunk) chunks.push(Buffer.from(chunk));
      queueMicrotask(() => {
        const result = responder(options, Buffer.concat(chunks).toString("utf8"));
        const response = new EventEmitter();
        response.statusCode = result.statusCode;
        onResponse(response);
        if (result.body) response.emit("data", Buffer.from(result.body));
        response.emit("end");
      });
    };
    return request;
  };
}
