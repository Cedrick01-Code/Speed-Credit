import test from "node:test";
import assert from "node:assert/strict";
import { queueNotificationDeliveries, processNotificationDeliveries } from "./delivery.js";

test("notification queue creates email and WhatsApp deliveries for available contacts", async () => {
  let batch = [];
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return { sql, values, async first() { return { email: "borrower@example.com", phone: "+250788000000" }; }, async all() { return { results: [] }; } };
        },
      };
    },
    async batch(statements) {
      batch = statements;
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
  };
  const result = await queueNotificationDeliveries(db, "n1", "u1");
  assert.equal(result.queued, 2);
  assert.equal(batch.length, 2);
});

function deliveryDb(delivery, onUpdate) {
  return {
    async batch() { return []; },
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async all() {
              return sql.includes("JOIN Notification n") ? { results: [delivery] } : { results: [] };
            },
            async run() {
              if (sql.startsWith("UPDATE NotificationDelivery SET provider=")) onUpdate(values);
              return { meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };
}

test("notification worker sends queued email through the configured generic HTTP gateway", async () => {
  const originalFetch = globalThis.fetch;
  let updateValues = null;
  let requestBody = null;
  globalThis.fetch = async (_url, options) => {
    requestBody = JSON.parse(options.body);
    return new Response(JSON.stringify({ id: "mail-1" }), { status: 200 });
  };
  try {
    const db = deliveryDb(
      { id: "d1", channel: "EMAIL", target: "borrower@example.com", provider: "email-http", attempts: 0, title: "Payment due", message: "Please pay." },
      (values) => { updateValues = values; },
    );
    const result = await processNotificationDeliveries(
      db,
      { EMAIL_API_URL: "https://mail.test/send", EMAIL_API_KEY: "test", EMAIL_FROM: "notify@example.com" },
      new Date("2026-12-29T12:00:00.000Z"),
    );
    assert.equal(result.sent, 1);
    assert.equal(requestBody.to, "borrower@example.com");
    assert.equal(updateValues[0], "email-http");
    assert.equal(updateValues[4], "mail-1");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("notification worker schedules a retry when the generic email gateway is not configured", async () => {
  let updateValues = null;
  const now = new Date("2026-12-29T12:00:00.000Z");
  const db = deliveryDb(
    { id: "d2", channel: "EMAIL", target: "borrower@example.com", provider: "email-http", attempts: 0, title: "Reminder", message: "Due" },
    (values) => { updateValues = values; },
  );
  const result = await processNotificationDeliveries(db, {}, now);
  assert.equal(result.failed, 1);
  assert.equal(updateValues[1], "FAILED");
  assert.equal(updateValues[2], 1);
  assert.equal(updateValues[7], new Date(now.getTime() + 60000).toISOString());
});
