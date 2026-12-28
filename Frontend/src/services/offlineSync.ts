import { request } from "./api"
import { drainQueue, onQueueDropped, type StoredRequest } from "./offlineQueue"

/** Sends one parked write with the caller's live session token and original key. */
async function replay(entry: StoredRequest): Promise<void> {
  if (entry.form) {
    const form = new FormData()
    for (const [name, value] of entry.form) form.append(name, value as string | Blob)
    await request(entry.path, { method: entry.method as "POST", form, idempotencyKey: entry.idempotencyKey, offlineSync: true, offlineQueuedAt: entry.createdAt })
    return
  }
  await request(entry.path, { method: entry.method as "POST", body: entry.body, idempotencyKey: entry.idempotencyKey, offlineSync: true, offlineQueuedAt: entry.createdAt })
}

export type DrainResult = { sent: number; failed: number }

/**
 * Replays the queue now, on reconnect, and whenever the tab regains focus -
 * a phone that slept through the drop should not wait for the next reload.
 */
export function startOfflineSync(onDrain?: (result: DrainResult) => void): () => void {
  const run = () => {
    if (!navigator.onLine) return
    drainQueue(replay).then((result) => onDrain?.(result), () => {})
  }

  window.addEventListener("online", run)
  window.addEventListener("focus", run)
  run()

  return () => {
    window.removeEventListener("online", run)
    window.removeEventListener("focus", run)
  }
}

export { onQueueDropped }
