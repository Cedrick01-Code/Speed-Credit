import test from "node:test";
import assert from "node:assert/strict";
import { handleRealtimeRequest } from "./realtime.js";

test("realtime stream requires an authenticated session", async () => {
  const response=await handleRealtimeRequest(new Request("https://api.test/api/v1/realtime"),{});
  assert.equal(response.status,401);
  assert.equal((await response.json()).message,"Authentication required.");
});
