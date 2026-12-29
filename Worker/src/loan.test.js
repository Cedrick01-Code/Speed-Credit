import test from "node:test";
import assert from "node:assert/strict";
import { buildSchedule, installmentsForTerm, handleLoanRequest } from "./loan.js";

test("loan schedule preserves integer RWF totals for flat interest", () => {
  const { rows, totalInterest } = buildSchedule({
    principal: 600000n, interestRate: 12, interestMethod: "FLAT",
    periods: 6, frequency: "MONTHLY", startDate: new Date("2027-01-01T00:00:00.000Z"),
  });
  assert.equal(rows.length, 6);
  assert.equal(totalInterest, 36000n);
  assert.equal(rows.reduce((sum, row) => sum + row.amountDue, 0n), 636000n);
  assert.equal(rows[5].remainingBalance, 106000n);
});

test("reducing-balance schedule calculates interest on the opening balance", () => {
  const { rows, totalInterest } = buildSchedule({
    principal: 600000n, interestRate: 12, interestMethod: "REDUCING_BALANCE",
    periods: 6, frequency: "MONTHLY", startDate: new Date("2027-01-01T00:00:00.000Z"),
  });
  assert.equal(totalInterest, 21000n);
  assert.deepEqual(rows.map((row) => row.interestAmount), [6000n,5000n,4000n,3000n,2000n,1000n]);
  assert.equal(rows.reduce((sum, row) => sum + row.amountDue, 0n), 621000n);
});

test("term-to-installment conversion preserves the six-month cadence rules", () => {
  assert.equal(installmentsForTerm(6, "MONTHLY"), 6);
  assert.equal(installmentsForTerm(6, "BIWEEKLY"), 13);
  assert.equal(installmentsForTerm(6, "WEEKLY"), 26);
});

test("client loan routes require a valid authenticated D1 session", async () => {
  const response = await handleLoanRequest(
    new Request("https://api.test/api/v1/client/profile"),
    {},
    "/api/v1/client",
  );
  assert.equal(response.status, 401);
  assert.equal((await response.json()).message, "Authentication required.");
});
