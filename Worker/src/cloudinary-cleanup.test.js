import test from "node:test";
import assert from "node:assert/strict";
import { runCloudinaryOrphanCleanup } from "./cloudinary-cleanup.js";

function storageKey() {
  const payload = JSON.stringify({ resourceType: "image", publicId: "speed-credit/u1/test", format: "jpg" });
  return "cld_" + btoa(payload).replace(/=/g,"").replace(/\\+/g,"-").replace(/\\//g,"_");
}

test("orphan cleanup deletes an unreferenced Cloudinary asset and its D1 record", async () => {
  const originalFetch = globalThis.fetch;
  let deletedAsset = false, deletedRow = false;
  globalThis.fetch = async (url, init) => {
    deletedAsset = String(url).includes("/image/destroy") && init?.method === "POST";
    return { ok: true, json: async () => ({ result: "ok" }) };
  };
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async all() { return { results: [{ id: "file1", storageKey: storageKey() }] }; },
            async run() { deletedRow = sql.startsWith("DELETE FROM FileRecord") && values[0] === "file1"; return { meta: { changes: 1 } }; },
          };
        },
      };
    },
  };
  try {
    const result = await runCloudinaryOrphanCleanup(db, {
      CLOUDINARY_CLOUD_NAME: "demo", CLOUDINARY_API_KEY: "key", CLOUDINARY_API_SECRET: "secret",
    }, new Date("2026-12-29T12:00:00.000Z"));
    assert.equal(result.scanned, 1);
    assert.equal(result.deleted, 1);
    assert.equal(result.failed, 0);
    assert.equal(deletedAsset, true);
    assert.equal(deletedRow, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("orphan cleanup leaves linked records alone", async () => {
  const db = { prepare: () => ({ bind: () => ({ all: async () => ({ results: [] }) }) }) };
  const result = await runCloudinaryOrphanCleanup(db, {}, new Date("2026-12-29T12:00:00.000Z"));
  assert.deepEqual({ scanned: result.scanned, deleted: result.deleted, failed: result.failed },
    { scanned: 0, deleted: 0, failed: 0 });
});
