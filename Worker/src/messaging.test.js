import test from "node:test";
import assert from "node:assert/strict";
import { handleMessagingRequest } from "./messaging.js";

test("admin message inbox requires a loan-admin session", async () => {
  const response=await handleMessagingRequest(new Request("https://api.test/api/v1/admin/messages"),{},"/messages");
  assert.equal(response.status,401);
  assert.equal((await response.json()).message,"Authentication required.");
});
