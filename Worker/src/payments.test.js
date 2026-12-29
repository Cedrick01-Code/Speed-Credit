import test from "node:test";
import assert from "node:assert/strict";
import { handlePaymentRequest } from "./payments.js";

test("client payment evidence endpoints require a valid client session", async () => {
  const response = await handlePaymentRequest(new Request("https://api.test/api/v1/client/payment-evidence"), {}, "/api/v1/client");
  assert.equal(response.status, 401);
  assert.equal((await response.json()).message, "Authentication required.");
});

test("admin payment review endpoints require loan-admin authorization", async () => {
  const response = await handlePaymentRequest(new Request("https://api.test/api/v1/admin/payment-evidence"), {}, "/api/v1/admin");
  assert.equal(response.status, 401);
  assert.equal((await response.json()).message, "Authentication required.");
});
