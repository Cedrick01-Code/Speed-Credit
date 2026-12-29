import test from "node:test";
import assert from "node:assert/strict";
import {
  getSecurityPolicy, recordSecurityEvent, recordAudit, findRecoveryContact,
  replaceVerificationCode, findVerificationCode, incrementVerificationAttempts,
  consumeVerificationCode, createPasswordChangeRequest, findPendingPasswordChangeRequest,
} from "./security-db.js";

function mockD1({ firstRows = [], changes = 1 } = {}) {
  const calls = [];
  const db = {
    calls,
    prepare(sql) {
      return {
        async first() {
          calls.push({ kind: "first", sql, values: [] });
          return firstRows.shift() ?? null;
        },
        bind(...values) {
          return {
            async first() {
              calls.push({ kind: "first", sql, values });
              return firstRows.shift() ?? null;
            },
            async run() {
              calls.push({ kind: "run", sql, values });
              return { success: true, meta: { changes } };
            },
          };
        },
      };
    },
    async batch(statements) {
      calls.push({ kind: "batch", count: statements.length });
      return [];
    },
  };
  return db;
}

test("security policy defaults and D1 JSON/boolean mapping", async () => {
  assert.equal((await getSecurityPolicy(mockD1())).sessionTimeoutMinutes, 5);
  const policy = await getSecurityPolicy(mockD1({
    firstRows: [{
      id: "GLOBAL_POLICY",
      requireMfaForLoanAdmins: 1,
      requireMfaForSecurityAdmins: 0,
      allowedCountries: '["RW"]',
      allowedUploadMimeTypes: '["application/pdf"]',
    }],
  }));
  assert.equal(policy.requireMfaForLoanAdmins, true);
  assert.equal(policy.requireMfaForSecurityAdmins, false);
  assert.deepEqual(policy.allowedCountries, ["RW"]);
});

test("security events and audit logs are parameterized", async () => {
  const db = mockD1();
  await recordSecurityEvent(db, { eventType: "LOGIN_FAILED", userId: "u1", metadata: { attempts: 2 } });
  await recordAudit(db, { action: "LOGIN", userId: "u1", entityType: "Session", entityId: "s1" });
  assert.match(db.calls[0].sql, /INSERT INTO SecurityEvent/);
  assert.deepEqual(JSON.parse(db.calls[0].values[9]), { attempts: 2 });
  assert.match(db.calls[1].sql, /INSERT INTO AuditLog/);
});

test("recovery contact lookup only returns verified contacts", async () => {
  const db = mockD1();
  await findRecoveryContact(db, "u1", "recovery@example.com");
  assert.match(db.calls[0].sql, /verified = 1/);
});

test("verification code replacement batches delete and insert", async () => {
  const db = mockD1();
  await replaceVerificationCode(db, {
    target: "u@example.com",
    purpose: "PASSWORD_RECOVERY",
    codeHash: "hash",
    userId: "u1",
    expiresAt: new Date("2027-01-01T00:00:00Z"),
  });
  assert.deepEqual(db.calls[0], { kind: "batch", count: 2 });
});

test("verification code operations enforce expiry and one-time use", async () => {
  const db = mockD1({ changes: 0 });
  await findVerificationCode(db, "u@example.com", "ADMIN_MFA");
  await incrementVerificationAttempts(db, "c1");
  assert.equal(await consumeVerificationCode(db, "c1"), false);
  assert.match(db.calls[2].sql, /consumedAt IS NULL AND expiresAt >/);
});

test("password-change requests are stored pending and queried", async () => {
  const db = mockD1({ firstRows: [{ id: "p1", status: "PENDING" }] });
  const created = await createPasswordChangeRequest(db, "u1", "u1", "approval required");
  assert.equal(created.status, "PENDING");
  assert.equal((await findPendingPasswordChangeRequest(db, "u1")).id, "p1");
});
