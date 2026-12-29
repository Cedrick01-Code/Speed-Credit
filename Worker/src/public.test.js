import test from "node:test";
import assert from "node:assert/strict";
import { handlePublicRequest, verifyResendWebhookSignature } from "./public.js";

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

async function signedHeaders(rawBody,secret,seconds){
  const id="webhook-test-1",timestamp=String(seconds);
  const keyBytes=Uint8Array.from(atob(secret.slice(6)),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey("raw",keyBytes,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const signed=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(id+"."+timestamp+"."+rawBody));
  const signature=btoa(String.fromCharCode(...new Uint8Array(signed)));
  return new Headers({"svix-id":id,"svix-timestamp":timestamp,"svix-signature":"v1,"+signature});
}

test("Resend webhook signature verification rejects invalid signatures", async () => {
  const secret="whsec_"+btoa("01234567890123456789012345678901");
  const headers=new Headers({"svix-id":"id1","svix-timestamp":"1798545000","svix-signature":"v1,invalid"});
  assert.equal(await verifyResendWebhookSignature("{}",headers,secret,1798545000),false);
});

test("Resend delivered webhook updates the matching D1 delivery row", async () => {
  const secret="whsec_"+btoa("01234567890123456789012345678901");
  const nowSeconds=Math.floor(Date.now()/1000);
  const raw=JSON.stringify({type:"email.delivered",created_at:new Date(nowSeconds*1000).toISOString(),data:{email_id:"resend-id-1"}});
  const headers=await signedHeaders(raw,secret,nowSeconds);
  let values=null;
  const db={prepare(sql){return {bind(...args){return {async run(){values=args;return {meta:{changes:1}};}};}};}};
  const request=new Request("https://api.test/api/v1/public/webhooks/resend",{method:"POST",headers,body:raw});
  const response=await handlePublicRequest(request,{RESEND_WEBHOOK_SECRET:secret,DB:db},"/webhooks/resend");
  assert.equal(response.status,200);
  assert.equal(values[0],"DELIVERED");
  assert.equal(values[5],"resend-id-1");
  assert.equal((await response.json()).data.matched,true);
});
