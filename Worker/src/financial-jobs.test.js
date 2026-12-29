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

function pendingEvidenceDb(paymentDate) {
  const schedule={id:"schedule-1",loanId:"loan-1",status:"DUE",dueDate:"2026-12-28T00:00:00.000Z",
    remainingBalance:50000,penaltyAmount:0,clientId:"client-1",loanNumber:"SC-1",penaltyRate:3,installmentNumber:1};
  return {
    async batch(){return [];},
    prepare(sql){
      return {
        bind(...values){return {
          async all(){
            if(sql.includes("FROM LoanSchedule s JOIN Loan l"))return {results:[schedule]};
            return {results:[]};
          },
          async first(){
            if(sql.includes("FROM PaymentSubmission"))return {id:"payment-1",paymentDate};
            return null;
          },
          async run(){return {meta:{changes:1}};}
        };},
        async all(){return {results:[]};}
      };
    }
  };
}

test("on-time payment evidence holds an overdue installment for review", async () => {
  const db=pendingEvidenceDb("2026-12-28T10:00:00.000Z");
  const result=await runFinancialMaintenance(db,new Date("2026-12-29T12:00:00.000Z"));
  assert.equal(result.heldForReview,1);
  assert.equal(result.markedOverdue,0);
  assert.equal(result.penaltiesApplied,0);
});

test("late payment evidence also pauses accrual until an admin reviews it", async () => {
  const db=pendingEvidenceDb("2026-12-29T10:00:00.000Z");
  const result=await runFinancialMaintenance(db,new Date("2026-12-29T12:00:00.000Z"));
  assert.equal(result.heldForReview,0);
  assert.equal(result.markedOverdue,0);
  assert.equal(result.penaltiesApplied,0);
});
