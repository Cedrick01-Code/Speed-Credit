import test from "node:test";
import assert from "node:assert/strict";
import { handleAuthRequest } from "./auth.js";

function mockD1(refreshRow){
  const calls=[];
  return {
    calls,
    prepare(sql){
      return {bind(...values){return {
        async first(){calls.push({kind:"first",sql,values});return refreshRow;},
        async run(){calls.push({kind:"run",sql,values});return {success:true,meta:{changes:1}};},
      };}};
    },
    async batch(statements){calls.push({kind:"batch",count:statements.length});return statements.map(()=>({success:true,meta:{changes:1}}));},
  };
}

test("reusing a consumed refresh token revokes the user session family",async()=>{
  const db=mockD1({
    id:"session-row",userId:"u1",sessionId:"session-1",refreshTokenHash:"old-hash",
    refreshTokenId:"refresh-1",refreshTokenConsumedAt:new Date("2026-12-29T00:00:00Z"),
    revokedAt:null,expiresAt:new Date("2027-01-01T00:00:00Z"),lastActivity:new Date(),
  });
  const response=await handleAuthRequest(
    new Request("https://api.test/api/v1/auth/refresh",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({refreshToken:"reused-token-value"})}),
    {DB:db},
    "/refresh",
  );
  assert.equal(response.status,401);
  assert.match((await response.json()).message,/Session revoked/);
  assert.ok(db.calls.some(call=>call.kind==="run"&&/UPDATE Session SET revokedAt/.test(call.sql)));
  assert.ok(db.calls.some(call=>call.kind==="run"&&/INSERT INTO SecurityEvent/.test(call.sql)));
});

test("unknown refresh tokens are rejected without changing sessions",async()=>{
  const db=mockD1(null);
  const response=await handleAuthRequest(
    new Request("https://api.test/api/v1/auth/refresh",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({refreshToken:"unknown-token-value"})}),
    {DB:db},
    "/refresh",
  );
  assert.equal(response.status,401);
  assert.match((await response.json()).message,/Invalid refresh token/);
  assert.equal(db.calls.filter(call=>call.kind==="run").length,0);
});

test("Firebase session exchange fails closed when project verification is not configured", async () => {
  const db = mockD1(null);
  const response = await handleAuthRequest(
    new Request("https://api.test/api/v1/auth/firebase-session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken: "header.payload.signature" }),
    }),
    { DB: db },
    "/firebase-session",
  );
  assert.equal(response.status, 503);
  assert.match((await response.json()).message, /Firebase Authentication is not configured/);
  assert.equal(db.calls.length, 0);
});

test("Firebase session exchange rejects tokens for another project before user lookup", async () => {
  const payload = btoa(JSON.stringify({ aud: "another-project" }))
    .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const db = mockD1(null);
  const response = await handleAuthRequest(
    new Request("https://api.test/api/v1/auth/firebase-session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken: `e30.${payload}.signature` }),
    }),
    { DB: db, FIREBASE_PROJECT_ID: "speed-credit-d6443" },
    "/firebase-session",
  );
  assert.equal(response.status, 401);
  assert.match((await response.json()).message, /Invalid Firebase ID token/);
  assert.equal(db.calls.length, 0);
});
