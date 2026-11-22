/**
 * Offline write queue.
 *
 * A borrower in a rural area can lose the network halfway through submitting a
 * payment receipt. Those writes are parked in IndexedDB and replayed verbatim
 * once the connection is back, still carrying their original Idempotency-Key,
 * so a queued submission that actually reached the server before the drop is
 * answered with the stored response instead of posting the money twice.
 *
 * Only writes are queued. Reads stay network-first through the service worker
 * and simply show their error state when there is no connection.
 */

const DB_NAME = "speed-credit-offline"
const STORE = "queue"
const MAX_ATTEMPTS = 3

export type QueuedRequest = {
  id?: number
  scope: string
  path: string
  method: string
  /** Plain object for JSON bodies; undefined when `form` is set. */
  body?: unknown
  /** FormData is stored as [name, value] pairs - File objects survive structured clone. */
  form?: [string, unknown][]
  idempotencyKey: string
  createdAt?: string
  attempts?: number
  lastError?: string
}

export type StoredRequest = QueuedRequest & { id: number }

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return dbPromise
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(STORE, mode)
        const request = run(transaction.objectStore(STORE))
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      }),
  )
}

export async function enqueue(entry: QueuedRequest): Promise<number> {
  const record: QueuedRequest = { ...entry, createdAt: new Date().toISOString(), attempts: 0 }
  const id = await tx<IDBValidKey>("readwrite", (store) => store.add(record as StoredRequest))
  emit()
  return Number(id)
}

export async function listQueue(): Promise<StoredRequest[]> {
  const rows = await tx<StoredRequest[]>("readonly", (store) => store.getAll())
  return rows.sort((a, b) => (a.id ?? 0) - (b.id ?? 0))
}

export async function queueCount(): Promise<number> {
  return tx<number>("readonly", (store) => store.count())
}

async function remove(id: number): Promise<void> {
  await tx("readwrite", (store) => store.delete(id))
  emit()
}

async function failed(entry: StoredRequest, error: string): Promise<void> {
  const attempts = (entry.attempts ?? 0) + 1
  if (attempts >= MAX_ATTEMPTS) {
    await remove(entry.id)
    droppedListeners.forEach((listener) => listener(entry, error))
    return
  }
  await tx("readwrite", (store) => store.put({ ...entry, attempts, lastError: error }))
  emit()
}

export async function clearQueue(): Promise<void> {
  await tx("readwrite", (store) => store.clear())
  emit()
}

/** Rebuilds the FormData a queued upload was stored with. */
function toForm(entries: [string, unknown][]): FormData {
  const form = new FormData()
  for (const [name, value] of entries) {
    form.append(name, value as string | Blob)
  }
  return form
}

export type Replay = (entry: StoredRequest) => Promise<void>

let draining: Promise<{ sent: number; failed: number }> | null = null

/**
 * Sends everything queued, oldest first, and stops the moment a request cannot
 * reach the server - the rest of the queue simply waits for the next attempt.
 */
export function drainQueue(replay: Replay): Promise<{ sent: number; failed: number }> {
  if (draining) return draining
  draining = (async () => {
    let sent = 0
    let failedCount = 0
    for (const entry of await listQueue()) {
      try {
        await replay(entry)
        await remove(entry.id)
        sent += 1
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "Replay failed."
        if (cause instanceof TypeError) break // still offline: keep the rest queued
        await failed(entry, message)
        failedCount += 1
      }
    }
    emit()
    return { sent, failed: failedCount }
  })().finally(() => {
    draining = null
  })
  return draining
}

type QueueListener = (count: number) => void
const listeners = new Set<QueueListener>()
const droppedListeners = new Set<(entry: StoredRequest, error: string) => void>()

export function onQueueChange(listener: QueueListener): () => void {
  listeners.add(listener)
  queueCount().then(listener, () => {})
  return () => listeners.delete(listener)
}

/** Fires when a queued write was discarded after MAX_ATTEMPTS server rejections. */
export function onQueueDropped(listener: (entry: StoredRequest, error: string) => void): () => void {
  droppedListeners.add(listener)
  return () => droppedListeners.delete(listener)
}

function emit(): void {
  queueCount().then(
    (count) => listeners.forEach((listener) => listener(count)),
    () => {},
  )
}
