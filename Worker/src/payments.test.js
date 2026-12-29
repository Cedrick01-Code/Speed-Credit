import test from "node:test";
import assert from "node:assert/strict";
import { handlePaymentRequest, paymentEvidenceFingerprint } from "./payments.js";

test("client payment evidence endpoints require a valid client session", async () => {
  const response = await handlePaymentRequest(new Request("https://api.test/api/v1/client/payment-evidence"), {}, "/api/v1/client");
  assert.equal(response.status, 401);
  assert.equal((await response.json()).message, "Authentication required.");
});

test("admin payment review endpoints require loan-admin authorization", async () => {
  const response = await handlePaymentRequest(new Request("https://api.test/api/v1/admin/payment-evidence"), {}, "/api/v1/admin");
  assert.equal(response.status, 401);
  assert.equal((await response.json()).message, "Authentication required.");
});


test("payment evidence idempotency fingerprint includes every field and file bytes", async () => {
  const base = {
    loanId: "loan-1",
    scheduleId: "schedule-1",
    amount: 5000n,
    paymentDate: "2026-12-29T10:00:00.000Z",
    method: "MOBILE_MONEY",
    carrier: "MTN",
    reference: "TX-123",
    notes: "December installment",
    fileName: "receipt.png",
    mimeType: "image/png",
    bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]),
  };
  const first = await paymentEvidenceFingerprint(base);
  assert.equal(await paymentEvidenceFingerprint({ ...base, bytes: new Uint8Array(base.bytes) }), first);
  assert.notEqual(await paymentEvidenceFingerprint({ ...base, notes: "Different notes" }), first);
  assert.notEqual(await paymentEvidenceFingerprint({ ...base, paymentDate: "2026-12-28T10:00:00.000Z" }), first);
  assert.notEqual(await paymentEvidenceFingerprint({ ...base, reference: "TX-124" }), first);
  assert.notEqual(await paymentEvidenceFingerprint({ ...base, bytes: new Uint8Array([...base.bytes, 4]) }), first);
});
