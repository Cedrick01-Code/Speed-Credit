import test from "node:test";
import assert from "node:assert/strict";
import { planScheduleAdjustment, calculateScheduleAdjustment } from "./financial-ledger.js";

const rows = [
  { id:"s1", installmentNumber:1, dueDate:"2027-01-01", amountPaid:0, remainingBalance:10000 },
  { id:"s2", installmentNumber:2, dueDate:"2027-02-01", amountPaid:4000, remainingBalance:6000 },
  { id:"s3", installmentNumber:3, dueDate:"2027-03-01", amountPaid:10000, remainingBalance:0 },
];

test("extra repayment allocates oldest outstanding installments first", () => {
  const result=planScheduleAdjustment(rows,12000n,"ADJUSTMENT");
  assert.deepEqual(result.map(x=>[x.schedule.id,x.applied]),[["s1",10000n],["s2",2000n]]);
});

test("repayment reversal unwinds the newest actually-paid installments first", () => {
  const result=planScheduleAdjustment(rows,7000n,"REVERSAL");
  assert.deepEqual(result.map(x=>[x.schedule.id,x.applied]),[["s3",7000n]]);
});

test("adjustment cannot exceed total scheduled outstanding", () => {
  assert.throws(()=>planScheduleAdjustment(rows,17001n,"ADJUSTMENT"),/exceeds the remaining scheduled balance/);
});

test("reversal cannot exceed posted installment payments", () => {
  assert.throws(()=>planScheduleAdjustment(rows,14001n,"REVERSAL"),/exceeds the amount actually allocated/);
});

test("partial extra repayment updates paid and remaining without changing due amount", () => {
  const result=calculateScheduleAdjustment(rows[1],2000n,"ADJUSTMENT","2026-12-29T12:00:00.000Z");
  assert.deepEqual(result,{amountPaid:6000n,remainingBalance:4000n,status:"PARTIALLY_PAID",paidAt:null});
});

test("reversal reopens a paid installment with its original due-date status", () => {
  const paid={...rows[2],dueDate:"2027-03-01",amountPaid:10000,remainingBalance:0};
  const result=calculateScheduleAdjustment(paid,2500n,"REVERSAL","2026-12-29T12:00:00.000Z",Date.parse("2026-12-29T12:00:00.000Z"));
  assert.deepEqual(result,{amountPaid:7500n,remainingBalance:2500n,status:"PARTIALLY_PAID",paidAt:null});
});

test("full settlement remains PAID and records the settlement timestamp", () => {
  const result=calculateScheduleAdjustment(rows[1],6000n,"ADJUSTMENT","2026-12-29T12:00:00.000Z");
  assert.deepEqual(result,{amountPaid:10000n,remainingBalance:0n,status:"PAID",paidAt:"2026-12-29T12:00:00.000Z"});
});

test("loan reconciliation reports matching D1 loan, schedules and ledger", async () => {
  const db={prepare(sql){return {bind(){return {async first(){
    if(sql.includes("FROM Loan WHERE"))return {id:"loan-1",principalAmount:30000,totalInterest:3000,totalPenalties:300,totalPaid:10000,outstandingBalance:23300};
    if(sql.includes("FROM LoanSchedule"))return {principal:30000,interest:3000,penalties:300,paid:10000,outstanding:23300};
    return {netPaid:10000,penalties:300};
  }};}};}};
  const {getLoanFinancialReconciliation}=await import("./financial-ledger.js");
  const result=await getLoanFinancialReconciliation(db,"loan-1");
  assert.equal(result.consistent,true);
  assert.ok(Object.values(result.checks).every(Boolean));
});

test("loan reconciliation identifies schedule and ledger drift", async () => {
  const db={prepare(sql){return {bind(){return {async first(){
    if(sql.includes("FROM Loan WHERE"))return {id:"loan-1",principalAmount:30000,totalInterest:3000,totalPenalties:300,totalPaid:10000,outstandingBalance:23300};
    if(sql.includes("FROM LoanSchedule"))return {principal:30000,interest:3000,penalties:300,paid:9000,outstanding:24300};
    return {netPaid:9000,penalties:300};
  }};}};}};
  const {getLoanFinancialReconciliation}=await import("./financial-ledger.js");
  const result=await getLoanFinancialReconciliation(db,"loan-1");
  assert.equal(result.consistent,false);
  assert.equal(result.checks.paid,false);
  assert.equal(result.checks.outstanding,false);
});
