import test from "node:test";
import assert from "node:assert/strict";
import { handleReportsRequest, toPdf, customerRows } from "./reports.js";

test("report datasets require a loan-admin session", async () => {
  const response=await handleReportsRequest(new Request("https://api.test/api/v1/reports/portfolio"),{},"/portfolio");
  assert.equal(response.status,401);
  assert.equal((await response.json()).message,"Authentication required.");
});

test("public report verification rejects malformed tokens", async () => {
  const response=await handleReportsRequest(new Request("https://api.test/api/v1/reports/public/not-a-token"),{DB:{}}, "/public/not-a-token");
  assert.equal(response.status,404);
});

test("branded PDF reports can be generated without optional QR bytes", async () => {
  const bytes=await toPdf({
    title:"Loan Portfolio Report",
    subtitle:"2026-12-01 to 2026-12-31",
    generatedAt:"2026-12-31T12:00:00.000Z",
    columns:[{key:"loanNumber",label:"Loan #"}],
    rows:[{loanNumber:"SC-TEST-001"}],
    summary:[{label:"Records",value:1}],
    reportReference:"SC-20261231-TEST"
  });
  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.byteLength>500);
});

test("branded PDF includes a locally generated QR verification page", async () => {
  const bytes=await toPdf({
    title:"Payments Report",
    subtitle:"2026-12-01 to 2026-12-31",
    generatedAt:"2026-12-31T12:00:00.000Z",
    columns:[{key:"amount",label:"Amount (RWF)"}],
    rows:[{amount:12000}],
    summary:[{label:"Records",value:1}],
    reportReference:"SC-20261231-QRTEST"
  },{reportUrl:"https://api.example.test/api/v1/reports/public/"+"a".repeat(64)});
  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.byteLength>1200);
});

test("customer report includes customers registered before the selected period", async () => {
  const clients=[
    {id:"old",fullName:"Aline Mukamana",email:"aline@example.test",createdAt:"2024-02-03T00:00:00.000Z",status:"ACTIVE"},
    {id:"new",fullName:"Jean",email:"jean@example.test",createdAt:"2026-12-30T00:00:00.000Z",status:"ACTIVE"}
  ];
  const loans={old:[{principalAmount:100000,totalPaid:35000,outstandingBalance:65000},{principalAmount:50000,totalPaid:10000,outstandingBalance:40000}],new:[]};
  const db={prepare(sql){return {bind(id){return {all:async()=>({results:loans[id]??[]})};},all:async()=>({results:clients})};}};
  const rows=await customerRows(db,{from:new Date("2026-12-01"),to:new Date("2026-12-31")});
  assert.equal(rows.length,2);
  assert.equal(rows[0].name,"Aline Mukamana");
  assert.equal(rows[0].borrowed,150000);
  assert.equal(rows[0].repaid,45000);
  assert.equal(rows[0].outstanding,105000);
  assert.equal(rows[1].loans,0);
});

test("customer report safely returns an empty dataset", async () => {
  const db={prepare(){return {all:async()=>({results:[]})};}};
  assert.deepEqual(await customerRows(db,{from:new Date("2026-12-01"),to:new Date("2026-12-31")}),[]);
});
