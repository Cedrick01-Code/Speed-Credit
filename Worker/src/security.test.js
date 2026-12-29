import test from "node:test";
import assert from "node:assert/strict";
import { ipMatchesRule, handleSecurityRequest } from "./security.js";

test("matches IPv4 exact and CIDR access rules", () => {
  assert.equal(ipMatchesRule("192.168.1.25","192.168.1.0/24"),true);
  assert.equal(ipMatchesRule("192.168.2.25","192.168.1.0/24"),false);
  assert.equal(ipMatchesRule("10.0.0.1","10.0.0.1"),true);
});

test("matches IPv6 exact and CIDR access rules", () => {
  assert.equal(ipMatchesRule("2001:db8::1","2001:db8::/32"),true);
  assert.equal(ipMatchesRule("2001:db9::1","2001:db8::/32"),false);
  assert.equal(ipMatchesRule("::ffff:192.0.2.10","192.0.2.0/24"),true);
});

test("rejects invalid IP/CIDR input", () => {
  assert.equal(ipMatchesRule("not-an-ip","10.0.0.0/8"),false);
  assert.equal(ipMatchesRule("10.0.0.1","10.0.0.0/33"),false);
});

test("security administration requires a security-admin session", async () => {
  const response = await handleSecurityRequest(new Request("https://api.test/api/v1/security/overview"), {}, "/overview");
  assert.equal(response.status,401);
  assert.equal((await response.json()).message,"Authentication required.");
});
