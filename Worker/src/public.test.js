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
