import test from "node:test";
import assert from "node:assert/strict";
import {
  createClientUser, findUserByIdentifier, recordFailedLogin, recordSuccessfulLogin,
  createSessionRecord, findSessionByRefreshHash, revokeSession, revokeUserSessions,
} from "./db.js";

function mockD1({ firstRows = [] } = {}) {
  const calls = [];
  const db = {
    calls,
    prepare(sql) {
      return {
        bind(...values) {
          return {
            sql, values,
            async first() { calls.push({ kind: "first", sql, values }); return firstRows.shift() ?? null; },
            async run() { calls.push({ kind: "run", sql, values }); return { success: true, meta: { changes: 1 } }; },
          };
        },
      };
    },
    async batch(statements) {
      calls.push({ kind: "batch", statements: statements.map((s) => ({ sql: s.sql, values: s.values })) });
      return statements.map(() => ({ success: true, meta: { changes: 1 } }));
    },
  };
  return db;
}

const userRow = {
  id: "u1", email: "user@example.com", phone: null, passwordHash: "hash", fullName: "Test User",
  role: "CLIENT", status: "ACTIVE", mfaEnabled: 0, forcePasswordReset: 0, emailVerified: 0,
  phoneVerified: 0, failedLoginCount: 0, passwordChangedAt: "2026-01-01T00:00:00.000Z",
  firstLoginAt: null, lastLoginAt: null, createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

test("identifier lookup normalizes email and maps SQLite booleans/dates", async () => {
  const db = mockD1({ firstRows: [userRow] });
  const user = await findUserByIdentifier(db, " USER@EXAMPLE.COM ");
  assert.equal(db.calls[0].values[0], "user@example.com");
  assert.equal(user.emailVerified, false);
  assert.equal(user.passwordChangedAt.toISOString(), userRow.passwordChangedAt);
});

test("client creation rejects missing contacts before writing", async () => {
  const db = mockD1();
  await assert.rejects(() => createClientUser(db, { passwordHash: "hash", fullName: "Test" }), /email address or phone/);
  assert.equal(db.calls.length, 0);
});

test("failed login applies lockout at configured threshold", async () => {
  const db = mockD1();
  const now = new Date("2026-12-29T00:00:00.000Z");
  const result = await recordFailedLogin(db, { id: "u1", failedLoginCount: 4 }, 5, 15, now);
  assert.equal(result.locked, true);
  assert.equal(result.attempts, 5);
  assert.equal(result.lockedUntil.toISOString(), "2026-12-29T00:15:00.000Z");
  assert.equal(db.calls[0].values[0], 0);
});

test("successful login clears lockout and updates login timestamps", async () => {
  const db = mockD1();
  await recordSuccessfulLogin(db, "u1", new Date("2026-12-29T00:00:00.000Z"));
  assert.match(db.calls[0].sql, /firstLoginAt = COALESCE/);
});

test("session creation and revocation bind values safely", async () => {
  const db = mockD1();
  await createSessionRecord(db, { userId: "u1", sessionId: "s1", refreshTokenHash: "h1", expiresAt: "2027-01-01T00:00:00Z" });
  await revokeSession(db, "s1", "LOGOUT");
  await revokeUserSessions(db, "u1", "PASSWORD_RESET");
  assert.equal(db.calls.length, 3);
  assert.equal(db.calls[0].kind, "batch");
  assert.match(db.calls[0].statements[0].sql, /INSERT INTO Session/);
  assert.match(db.calls[0].statements[0].sql, /authMethod/);
  assert.equal(db.calls[0].statements[0].values.at(-1), "password");
  assert.match(db.calls[0].statements[1].sql, /INSERT INTO RefreshToken/);
  assert.equal(db.calls[1].values[1], "LOGOUT");
  assert.equal(db.calls[2].values[1], "PASSWORD_RESET");
});

test("refresh session lookup maps revocation and expiry dates", async () => {
  const db = mockD1({ firstRows: [{ sessionId: "s1", refreshTokenId: "rt1", refreshTokenConsumedAt: null, isPwaInstalled: 1, lastActivity: "2026-12-29T00:00:00Z", expiresAt: "2027-01-01T00:00:00Z", revokedAt: null, createdAt: "2026-12-29T00:00:00Z" }] });
  const session = await findSessionByRefreshHash(db, "hash");
  assert.equal(session.isPwaInstalled, true);
  assert.equal(session.revokedAt, null);
  assert.equal(session.refreshTokenConsumedAt, null);
  assert.ok(session.expiresAt instanceof Date);
  assert.match(db.calls[0].sql, /FROM RefreshToken rt JOIN Session/);
});
