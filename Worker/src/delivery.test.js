import test from "node:test";
import assert from "node:assert/strict";
import { queueNotificationDeliveries, processNotificationDeliveries } from "./delivery.js";

test("notification queue creates email deliveries only; WhatsApp is reserved for feedback replies", async () => {
  let batch = [];
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return { sql, values, async first() { return { email: "borrower@example.com", phone: "+250788000000" }; } };
        },
      };
    },
    async batch(statements) {
      batch = statements;
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
  };
  const result = await queueNotificationDeliveries(db, "n1", "u1");
  assert.equal(result.queued, 1);
  assert.equal(batch.length, 1);
  assert.match(batch[0].sql, /\x27EMAIL\x27/);
  assert.doesNotMatch(batch[0].sql, /WHATSAPP/);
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

