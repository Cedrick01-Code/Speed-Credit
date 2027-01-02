import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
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

test("registration rejects a missing verified GPS location with 403",async()=>{
  const db=mockD1(null);
  const response=await handleAuthRequest(
    new Request("https://api.test/api/v1/auth/register",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({fullName:"Test User",email:"test@example.com",password:"password123"})}),
    {DB:db},
    "/register",
  );
  assert.equal(response.status,403);
  assert.match((await response.json()).message,/GPS location is required/);
});

test("login rejects out-of-range GPS coordinates with 403",async()=>{
  const db=mockD1(null);
  const response=await handleAuthRequest(
    new Request("https://api.test/api/v1/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({identifier:"test@example.com",password:"password123",verifiedLocation:{lat:95,lng:30,district:"Kigali",sector:"Nyarugenge"}})}),
    {DB:db},
    "/login",
  );
  assert.equal(response.status,403);
  assert.match((await response.json()).message,/GPS location is required/);
});


test("login rejects a valid account when the wrong portal is requested", async () => {
  const passwordHash = await bcrypt.hash("correct-password", 4);
  const db = mockD1({
    id: "client-1",
    email: "client@example.com",
    phone: null,
    passwordHash,
    fullName: "Test Client",
    role: "CLIENT",
    status: "ACTIVE",
    mfaEnabled: 0,
    forcePasswordReset: 0,
    emailVerified: 1,
    phoneVerified: 0,
    failedLoginCount: 0,
    lockedUntil: null,
    passwordChangedAt: "2026-12-01T00:00:00.000Z",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  });
  const response = await handleAuthRequest(
    new Request("https://api.test/api/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        identifier: "client@example.com",
        password: "correct-password",
        portal: "loan-admin",
        verifiedLocation: { lat: -1.95, lng: 30.06, district: "Kigali", sector: "Nyarugenge" },
      }),
    }),
    { DB: db, JWT_ACCESS_SECRET: "test-secret-with-more-than-thirty-two-characters" },
    "/login",
  );
  assert.equal(response.status, 403);
  assert.match((await response.json()).message, /assigned portal/);
  assert.ok(db.calls.some((call) => call.kind === "run" && /LOGIN_PORTAL_DENIED|INSERT INTO SecurityEvent/.test(call.sql)));
});
