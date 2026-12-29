import { deleteCloudinaryFile } from "./cloudinary.js";

const iso = (date = new Date()) => date.toISOString();

export async function runCloudinaryOrphanCleanup(db, env, now = new Date(), graceHours = 24, batchSize = 50) {
  if (!db?.prepare || !env) throw new Error("D1 and Worker environment are required.");
  const cutoff = new Date(now.getTime() - Math.max(1, Number(graceHours)) * 3600000).toISOString();
  const rows = await db.prepare(`SELECT f.id,f.storageKey FROM FileRecord f
    WHERE f.createdAt < ?
      AND NOT EXISTS (
        SELECT 1 FROM PaymentSubmission p
        WHERE p.evidenceUrl = '/api/v1/client/payment-evidence/file/' || f.storageKey
      )
    ORDER BY f.createdAt ASC LIMIT ?`).bind(cutoff, Math.min(100, Math.max(1, Number(batchSize)))).all();

  let deleted = 0, failed = 0;
  for (const file of rows.results ?? []) {
    try {
      await deleteCloudinaryFile(env, file.storageKey);
      const result = await db.prepare(`DELETE FROM FileRecord WHERE id=? AND storageKey=?
        AND NOT EXISTS (SELECT 1 FROM PaymentSubmission
          WHERE evidenceUrl = '/api/v1/client/payment-evidence/file/' || ?)`)
        .bind(file.id, file.storageKey, file.storageKey).run();
      if (Number(result.meta?.changes ?? 0) === 1) deleted++;
    } catch {
      failed++;
    }
  }
  return { scanned: (rows.results ?? []).length, deleted, failed, cutoff };
}
