import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "./index.js";

const request = (path, init = {}) => new Request(`https://speed-credit-api.test${path}`, init);

test("health reports connected D1 but never claims the API is ready", async () => {
  const env = {
    DB: { prepare: (sql) => ({ first: async () => sql === "SELECT 1 AS ok" ? { ok: 1 } : null }) },
    FRONTEND_URL: "https://speed-credit.example",
    CLOUDINARY_CLOUD_NAME: "demo",
    CLOUDINARY_API_KEY: "key",
    CLOUDINARY_API_SECRET: "secret",
  };
  const response = await handleRequest(request("/health", { headers: { Origin: env.FRONTEND_URL } }), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.database, "connected");
  assert.equal(body.cloudinary, "configured");
  assert.equal(body.apiReady, false);
  assert.equal(body.migrationStatus, "backend_migration_in_progress");
});

test("health reports unavailable when the D1 binding is missing", async () => {
  const response = await handleRequest(request("/health"), {});
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.database, "unavailable");
  assert.equal(body.apiReady, false);
});

test("version endpoint refuses to imply route parity", async () => {
  const response = await handleRequest(request("/api/v1"), {});
  assert.equal(response.status, 503);
  assert.equal((await response.json()).status, "migration_in_progress");
});

test("auth login requires a verified Firebase identity before D1 session creation", async () => {
  const response = await handleRequest(request("/api/v1/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) }), { DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) }, JWT_ACCESS_SECRET: "x".repeat(40), FRONTEND_URL: "https://speed-credit.example" });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).status, "error");
});

test("throttles authentication requests when the edge limit is exceeded", async () => {
  const response = await handleRequest(request("/api/v1/auth/login", { method: "POST", headers: { Origin: "https://speed-credit.example" } }), { FRONTEND_URL: "https://speed-credit.example", AUTH_RATE_LIMITER: { limit: async () => ({ success: false }) } });
  assert.equal(response.status, 429);
});

test("requires authentication before per-user application API throttling", async () => {
  let limiterCalled = false;
  const response = await handleRequest(request("/api/v1/client/profile", { headers: { Origin: "https://speed-credit.example" } }), {
    FRONTEND_URL: "https://speed-credit.example",
    API_RATE_LIMITER: { limit: async () => { limiterCalled = true; return { success: false }; } },
  });
  assert.equal(response.status, 401);
  assert.equal(limiterCalled, false);
});

test("rejects an unapproved browser origin", async () => {
  const response = await handleRequest(request("/health", { headers: { Origin: "https://attacker.example" } }), { FRONTEND_URL: "https://speed-credit.example" });
  assert.equal(response.status, 403);
});

test("unknown routes return JSON 404", async () => {
  const response = await handleRequest(request("/not-a-route"), {});
  assert.equal(response.status, 404);
  assert.equal((await response.json()).message, "Endpoint not found.");
});

test("preflight responds without touching D1", async () => {
  const response = await handleRequest(request("/health", { method: "OPTIONS" }), { FRONTEND_URL: "https://speed-credit.example" });
  assert.equal(response.status, 204);
  assert.match(response.headers.get("access-control-allow-headers"), /X-PWA-Queued-At/);
});

test("Firebase protected route rejects requests without a bearer token", async () => {
  const response = await handleRequest(request("/api/protected"), {
    FIREBASE_PROJECT_ID: "speed-credit-d6443",
    FRONTEND_URL: "https://speed-credit.example",
  });
  assert.equal(response.status, 401);
  assert.match((await response.json()).message, /Firebase bearer token is required/);
});
