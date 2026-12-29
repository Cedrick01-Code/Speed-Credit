import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createClientUser, findUserByIdentifier, recordSuccessfulLogin,
  createSessionRecord, findSessionByRefreshHash,
} from "./db.js";
import {
  getSecurityPolicy, recordSecurityEvent, recordAudit,
  replaceVerificationCode, findVerificationCode, consumeVerificationCode,
  createPasswordChangeRequest, findPendingPasswordChangeRequest,
} from "./security-db.js";
import { queueNotificationDeliveries, processNotificationDeliveries } from "./delivery.js";
import {
  runFinancialMaintenance, runReminderMaintenance,
  runSuspensionMaintenance, runAuditRetentionMaintenance,
} from "./financial-jobs.js";
import { runCloudinaryOrphanCleanup } from "./cloudinary-cleanup.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const baseline = readFileSync(resolve(root, "schema/0000_initial_schema.sql"), "utf8");
const migrationFiles = [
  "0001_refresh_token_history.sql",
  "0002_notification_delivery_retries.sql",
  "0003_operational_query_indexes.sql",
  "0004_admin_inbox_ordering.sql",
];

function createD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  sqlite.exec(baseline);
  for (const file of migrationFiles) {
    sqlite.exec(readFileSync(resolve(root, "migrations", file), "utf8"));
  }

  const db = {
    prepare(sql) {
      let values = [];
      const statement = {
        bind(...args) { values = args; return statement; },
        first() { return sqlite.prepare(sql).get(...values) ?? null; },
        all() { return { results: sqlite.prepare(sql).all(...values) }; },
        run() {
          const result = sqlite.prepare(sql).run(...values);
          return { success: true, meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } };
        },
      };
      return statement;
    },
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((statement) => statement.run());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    close() { sqlite.close(); },
  };
  return db;
}

test("real SQLite D1 adapter exercises repositories and scheduled SQL against the migrated schema", async () => {
  const db = createD1();
  try {
    const now = new Date("2026-12-29T12:00:00.000Z");
    const user = await createClientUser(db, {
      email: "d1-client@example.com",
      phone: "+250788000001",
      passwordHash: "test-hash",
      fullName: "D1 Integration Client",
    }, now);
    assert.ok(user.id);
    assert.equal((await findUserByIdentifier(db, "D1-CLIENT@EXAMPLE.COM")).id, user.id);

    await recordSuccessfulLogin(db, user.id, now);
    const session = {
      userId: user.id, sessionId: "d1-session-1", refreshTokenHash: "d1-refresh-hash",
      expiresAt: "2027-01-29T12:00:00.000Z", device: "integration-test",
    };
    await createSessionRecord(db, session, now);
    const storedSession = await findSessionByRefreshHash(db, "d1-refresh-hash");
    assert.equal(storedSession.userId, user.id);
    assert.equal(storedSession.sessionId, "d1-session-1");

    const policy = await getSecurityPolicy(db);
    assert.equal(policy.maxFailedLoginAttempts, 5);
    await recordSecurityEvent(db, { userId: user.id, eventType: "D1_INTEGRATION_TEST" }, now);
    await recordAudit(db, { userId: user.id, actorId: user.id, action: "D1_INTEGRATION_TEST" }, now);
    assert.equal(Number((await db.prepare("SELECT COUNT(*) AS total FROM SecurityEvent").first()).total), 1);
    assert.equal(Number((await db.prepare("SELECT COUNT(*) AS total FROM AuditLog").first()).total), 1);

    await replaceVerificationCode(db, {
      userId: user.id, target: user.email, codeHash: "hashed-code",
      purpose: "EMAIL_VERIFICATION", expiresAt: "2026-12-29T13:00:00.000Z",
    }, now);
    const verification = await findVerificationCode(db, user.email, "EMAIL_VERIFICATION");
    assert.ok(verification?.id);
    assert.equal(await consumeVerificationCode(db, verification.id, now), true);
    assert.equal(await consumeVerificationCode(db, verification.id, now), false);

    const passwordRequest = await createPasswordChangeRequest(db, user.id, user.id, "D1 test", now);
    assert.equal((await findPendingPasswordChangeRequest(db, user.id)).id, passwordRequest.id);

    await db.prepare("INSERT INTO Notification (id,userId,title,message,type,createdAt) VALUES (?,?,?,?,?,?)")
      .bind("d1-notification-1", user.id, "Test", "Test delivery", "INFO", now.toISOString()).run();
    const queued = await queueNotificationDeliveries(db, "d1-notification-1", user.id);
    assert.equal(queued.queued, 2);
    await processNotificationDeliveries(db, {}, new Date(Date.now() + 1000), 10);
    const deliveries = await db.prepare("SELECT channel,status,attempts FROM NotificationDelivery ORDER BY channel").all();
    assert.equal(deliveries.results.length, 2);
    assert.ok(deliveries.results.every((row) => row.status === "FAILED" && row.attempts === 1));

    await runFinancialMaintenance(db, now, 90);
    await runReminderMaintenance(db, now, 3);
    await runSuspensionMaintenance(db, now, 3);
    await runAuditRetentionMaintenance(db, now);
    const cleanup = await runCloudinaryOrphanCleanup(db, {}, now, 24, 10);
    assert.equal(cleanup.scanned, 0);
  } finally {
    db.close();
  }
});
