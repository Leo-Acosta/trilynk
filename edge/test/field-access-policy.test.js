import assert from "node:assert/strict";
import test from "node:test";
import { createFieldAccessPolicy, parseAllowedIps } from "../src/field-access-policy.js";

test("field access requires explicit private client addresses", () => {
  assert.throws(() => createFieldAccessPolicy({ allowedIps: "" }), /field_allowed_ips_required/);
  assert.throws(() => parseAllowedIps("8.8.8.8"), /invalid_private_field_ip/);
  assert.deepEqual(parseAllowedIps("192.168.1.20, 192.168.1.21,192.168.1.20"), ["192.168.1.20", "192.168.1.21"]);
});

test("field access blocks unknown clients and administrative mutations", () => {
  const policy = createFieldAccessPolicy({ allowedIps: "192.168.1.20" });
  assert.equal(policy.inspect({ remoteAddress: "192.168.1.99", method: "GET", pathname: "/command" }).error, "field_client_not_allowed");
  assert.equal(policy.inspect({ remoteAddress: "::ffff:192.168.1.20", method: "GET", pathname: "/command" }).ok, true);
  assert.equal(policy.inspect({ remoteAddress: "192.168.1.20", method: "POST", pathname: "/v1/security/mission-mode" }).error, "field_route_not_allowed");
});

test("field access allows drill, sensor and offline-operation routes", () => {
  const policy = createFieldAccessPolicy({ allowedIps: ["192.168.1.20"] });
  const routes = [
    ["PATCH", "/v1/deployment-drill/steps/tablet-gps"],
    ["POST", "/v1/location/records"],
    ["POST", "/v1/compass/audit"],
    ["POST", "/v1/chat/messages"],
    ["POST", "/v1/mission/records"],
    ["POST", "/v1/sync/run"]
  ];
  for (const [method, pathname] of routes) {
    assert.equal(policy.inspect({ remoteAddress: "192.168.1.20", method, pathname }).ok, true, pathname);
  }
});
