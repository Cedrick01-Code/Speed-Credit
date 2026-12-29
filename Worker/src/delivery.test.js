import test from "node:test";
import assert from "node:assert/strict";
import { queueNotificationDeliveries, processNotificationDeliveries } from "./delivery.js";

test("notification queue creates email and WhatsApp deliveries for available contacts", async () => {
  let batch = [];
  const db = {
    prepare(sql) {
      return { bind(...values) { return { sql, values, async first() { return { email:"borrower@example.com",phone:"+250788000000" }; } }; } };
    },
    async batch(statements) { batch = statements; return statements.map(() => ({ meta:{changes:1} })); },
  };
  const result = await queueNotificationDeliveries(db,"n1","u1");
  assert.equal(result.queued,2);
  assert.equal(batch.length,2);
  assert.match(batch[0].sql,/\'EMAIL\'/);
  assert.match(batch[1].sql,/\'WHATSAPP\'/);
});

test("notification worker sends queued email and stores provider reference", async () => {
  const originalFetch=globalThis.fetch;
  let updateValues=null;
  globalThis.fetch=async()=>new Response(JSON.stringify({id:"resend-message-1"}),{status:200,headers:{"content-type":"application/json"}});
  const db={
    prepare(sql){
      return {bind(...values){
        return {
          async all(){
            if(sql.includes("JOIN Notification n")) return {results:[{id:"d1",channel:"EMAIL",target:"borrower@example.com",provider:"resend",attempts:0,title:"Payment due",message:"Please pay."}]};
            return {results:[]};
          },
          async run(){if(sql.startsWith("UPDATE NotificationDelivery SET provider="))updateValues=values;return {meta:{changes:1}};}
        };
      }};
    }
  };
  try{
    const result=await processNotificationDeliveries(db,{RESEND_API_KEY:"test",RESEND_FROM:"Speed Credit <notify@example.com>"},new Date("2026-12-29T12:00:00.000Z"));
    assert.equal(result.scanned,1);
    assert.equal(result.sent,1);
    assert.equal(result.failed,0);
    assert.equal(updateValues[1],"SENT");
    assert.equal(updateValues[4],"resend-message-1");
    assert.equal(updateValues[2],1);
  }finally{globalThis.fetch=originalFetch;}
});

test("notification worker schedules a retry after provider failure", async () => {
  let updateValues=null;
  const db={
    prepare(sql){return {bind(...values){return {
      async all(){return sql.includes("JOIN Notification n")?{results:[{id:"d2",channel:"EMAIL",target:"borrower@example.com",provider:"resend",attempts:0,title:"Reminder",message:"Due"}]}:{results:[]};},
      async run(){if(sql.startsWith("UPDATE NotificationDelivery SET provider="))updateValues=values;return {meta:{changes:1}};}
    };}};}
  };
  const now=new Date("2026-12-29T12:00:00.000Z");
  const result=await processNotificationDeliveries(db,{},now);
  assert.equal(result.failed,1);
  assert.equal(updateValues[1],"FAILED");
  assert.equal(updateValues[2],1);
  assert.equal(updateValues[7],new Date(now.getTime()+60000).toISOString());
});
