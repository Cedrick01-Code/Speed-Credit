import test from "node:test";
import assert from "node:assert/strict";
import { handleReportsRequest } from "./reports.js";

test("report datasets require a loan-admin session", async () => {
  const response=await handleReportsRequest(new Request("https://api.test/api/v1/reports/portfolio"),{},"/portfolio");
  assert.equal(response.status,401);
  assert.equal((await response.json()).message,"Authentication required.");
});
