import test from "node:test";
import assert from "node:assert/strict";
import { calculatePenaltyDelta } from "./financial-jobs.js";

test("penalty delta accrues only the remaining cumulative target", () => {
  assert.equal(calculatePenaltyDelta({
    baseBalance: 100000n, penaltyRate: 3, daysOverdue: 30, alreadyApplied: 1000n,
  }), 2000n);
});

test("penalty delta is zero when the cumulative target is already applied", () => {
  assert.equal(calculatePenaltyDelta({
    baseBalance: 100000n, penaltyRate: 3, daysOverdue: 30, alreadyApplied: 3000n,
  }), 0n);
});

test("penalty delta is zero for non-overdue or non-positive balances", () => {
  assert.equal(calculatePenaltyDelta({
    baseBalance: 100000n, penaltyRate: 3, daysOverdue: 0, alreadyApplied: 0n,
  }), 0n);
  assert.equal(calculatePenaltyDelta({
    baseBalance: 0n, penaltyRate: 3, daysOverdue: 30, alreadyApplied: 0n,
  }), 0n);
});

test("penalty delta follows the legacy monthly prorating and rounding rule", () => {
  assert.equal(calculatePenaltyDelta({
    baseBalance: 50000n, penaltyRate: 6, daysOverdue: 15, alreadyApplied: 0n,
  }), 1500n);
});
