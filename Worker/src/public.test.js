import test from "node:test";
import assert from "node:assert/strict";
import { handlePublicRequest } from "./public.js";

test("public support chat falls back to local help without a Gemini secret", async () => {
  const response=await handlePublicRequest(new Request("https://api.test/api/v1/public/chat",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({message:"How do I make a payment?"})}),{},"/chat");
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.data.source,"local-help");
  assert.match(result.data.reply,/Payment Evidence/);
});

test("public guide is served as HTML", async () => {
  const response=await handlePublicRequest(new Request("https://api.test/api/v1/public/guide"),{},"/guide");
  assert.equal(response.status,200);
  assert.match(response.headers.get("content-type"),/text\/html/);
});

test("removed email webhook endpoint is not exposed", async () => {
  const response=await handlePublicRequest(new Request("https://api.test/api/v1/public/webhooks/removed",{method:"POST"}),{},"/webhooks/removed");
  assert.equal(response.status,404);
});


test("public support chat uses Cloudflare Workers AI before external providers", async () => {
  let calledModel = "";
  const response=await handlePublicRequest(new Request("https://api.test/api/v1/public/chat",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({message:"How do I make a payment?",history:[{role:"user",text:"Hello"}]})}),{
    AI:{run:async(model,input)=>{calledModel=model;assert.equal(input.messages.at(-1).content,"How do I make a payment?");return {response:"Open Payment Evidence and select the installment."};}}
  },"/chat");
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(calledModel,"@cf/google/gemma-4-26b-a4b-it");
  assert.equal(result.data.source,"cloudflare-workers-ai");
  assert.match(result.data.reply,/Payment Evidence/);
});


test("personal loan context calculates the customer's remaining time and installments", async () => {
  const calls=[];
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          calls.push({ sql, args });
          return {
            all: async () => {
              if (sql.includes("FROM Loan WHERE clientId")) return { results: [{ id: "loan-1", loanNumber: "SC-2027-0001", status: "ACTIVE", principalAmount: 100000, totalInterest: 5000, totalPenalties: 0, totalPaid: 25000, outstandingBalance: 80000, paymentFrequency: "MONTHLY", repaymentPeriod: 3, startDate: "2026-11-01" }] };
              if (sql.includes("FROM LoanSchedule")) return { results: [
                { id: "s1", installmentNumber: 1, dueDate: "2026-12-01", amountDue: 35000, amountPaid: 25000, remainingBalance: 10000, penaltyAmount: 0, status: "PARTIALLY_PAID" },
                { id: "s2", installmentNumber: 2, dueDate: "2027-01-15", amountDue: 35000, amountPaid: 0, remainingBalance: 35000, penaltyAmount: 0, status: "UPCOMING" },
                { id: "s3", installmentNumber: 3, dueDate: "2027-02-15", amountDue: 35000, amountPaid: 0, remainingBalance: 35000, penaltyAmount: 0, status: "UPCOMING" },
              ] };
              if (sql.includes("FROM PaymentSubmission")) return { results: [{ scheduleId: "s2", pendingAmount: 5000 }] };
              if (sql.includes("FROM LoanApplication")) return { results: [] };
              return { results: [] };
            },
          };
        },
      };
    },
  };
  const {loadPersonalLoanContext}=await import("./public.js");
  const context=await loadPersonalLoanContext(db,{id:"client-1",fullName:"Test Client"},new Date("2027-01-01T12:00:00Z"));
  assert.equal(context.loans[0].calculatedScheduleBalance,80000);
  assert.equal(context.loans[0].unpaidInstallments,3);
  assert.equal(context.loans[0].nextInstallment.installmentNumber,1);
  assert.equal(context.loans[0].nextInstallment.daysUntilDue,-31);
  assert.equal(context.loans[0].daysUntilFinalDue,45);
  assert.equal(context.loans[0].scheduledInstallments[1].pendingAmount,5000);
  assert.equal(context.loans[0].scheduledInstallments[1].amountStillToSubmit,30000);
  assert.ok(calls.every(call=>call.args.includes("client-1")||call.args.includes("loan-1")));
});
