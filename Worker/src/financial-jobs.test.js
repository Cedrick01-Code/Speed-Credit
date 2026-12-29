import test from "node:test";
import assert from "node:assert/strict";
import { calculatePenaltyDelta, runFinancialMaintenance, runReminderMaintenance, runSuspensionMaintenance, runAuditRetentionMaintenance } from "./financial-jobs.js";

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

test("financial maintenance safely reports an empty portfolio", async () => {
  const db={async batch(){return [];},prepare(){return {all:async()=>({results:[]}),bind(){return {all:async()=>({results:[]})};}};}};
  const result=await runFinancialMaintenance(db,new Date("2026-12-29T12:00:00.000Z"));
  assert.deepEqual(result,{markedOverdue:0,heldForReview:0,penaltiesApplied:0,defaulted:0,completed:0,runDate:"2026-12-29"});
});

test("reminder and suspension jobs are no-ops when there are no eligible rows", async () => {
  const db={async batch(){return [];},prepare(){return {all:async()=>({results:[]}),bind(){return {all:async()=>({results:[]})};}};}};
  assert.deepEqual(await runReminderMaintenance(db,new Date("2026-12-29T12:00:00.000Z")),{remindersSent:0,overdueNotices:0});
  assert.deepEqual(await runSuspensionMaintenance(db,new Date("2026-12-29T12:00:00.000Z")),{suspended:0});
});

test("audit retention uses the configured policy window", async () => {
  const statements=[];
  const db={prepare(sql){return {
    async first(){return {auditLogRetentionDays:90};},
    bind(...values){return {async run(){statements.push({sql,values});return {meta:{changes:5}};}};}
  };}};
  const result=await runAuditRetentionMaintenance(db,new Date("2026-12-29T12:00:00.000Z"));
  assert.equal(result.retentionDays,90);
  assert.equal(result.deleted,5);
  assert.equal(statements[0].sql,"DELETE FROM AuditLog WHERE createdAt<?");
});
