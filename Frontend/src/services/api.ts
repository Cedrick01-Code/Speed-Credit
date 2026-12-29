/**
 * The single place the browser talks to the Speed Credit API.
 *
 * Everything the backend returns is wrapped in { status, data }, money arrives
 * as plain numbers (whole RWF) and dates as ISO strings. A 401 retries once
 * after rotating the refresh token; if that fails the session is over.
 */

export const API_BASE_URL =
  (import.meta.env.VITE_API_URL as string | undefined) ??
  (import.meta.env.DEV ? "http://localhost:4000" : "https://speed-credit-api.ahub-api.workers.dev")

import { enqueue } from "./offlineQueue"

const ACCESS_KEY = "sc.token"
const REFRESH_KEY = "sc.refreshToken"
const USER_KEY = "sc.user"

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message)
    this.name = "ApiError"
  }
}

type Tokens = { token: string; refreshToken?: string }

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_KEY)
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_KEY)
}

export function storeTokens(tokens: Tokens): void {
  localStorage.setItem(ACCESS_KEY, tokens.token)
  if (tokens.refreshToken) localStorage.setItem(REFRESH_KEY, tokens.refreshToken)
}

export function clearSession(): void {
  localStorage.removeItem(ACCESS_KEY)
  localStorage.removeItem(REFRESH_KEY)
  localStorage.removeItem(USER_KEY)
}

export function readStoredUser<T = unknown>(): T | null {
  const raw = localStorage.getItem(USER_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    localStorage.removeItem(USER_KEY)
    return null
  }
}

export function writeStoredUser(user: unknown): void {
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}

/** Keep a single authenticated event stream open for the signed-in browser. */
export function startRealtime(onChange: (topic: string) => void): () => void {
  let stopped = false
  let controller: AbortController | null = null
  let retryTimer = 0
  let retryDelay = 1_000

  const connect = async () => {
    const token = getAccessToken()
    if (stopped || !token) return
    controller = new AbortController()
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/realtime`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
        signal: controller.signal,
      })
      if (response.status === 401) {
        if (await refreshAccessToken()) {
          if (!stopped) void connect()
        } else {
          stopped = true
          emitSignedOut('expired')
        }
        return
      }
      if (response.status === 403) {
        stopped = true
        return
      }
      if (!response.ok || !response.body) throw new Error('Realtime connection failed')
      retryDelay = 1_000
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      while (!stopped) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const events = buffer.split('\n\n')
        buffer = events.pop() ?? ''
        for (const event of events) {
          if (!event.includes('event: invalidate')) continue
          const dataLine = event.split('\n').find((line) => line.startsWith('data:'))
          if (!dataLine) continue
          try {
            const data = JSON.parse(dataLine.slice(5).trim()) as { topic?: string }
            if (data.topic) onChange(data.topic)
          } catch {
            // Ignore malformed events and keep the stream alive.
          }
        }
      }
    } catch {
      // A disconnected tab reconnects below; aborts during cleanup are expected.
    }
    if (!stopped) {
      retryTimer = window.setTimeout(() => void connect(), retryDelay)
      retryDelay = Math.min(retryDelay * 2, 30_000)
    }
  }

  void connect()
  return () => {
    stopped = true
    controller?.abort()
    window.clearTimeout(retryTimer)
  }
}

export function onRealtimeChange(listener: (topic: string) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<string>).detail)
  window.addEventListener('sc:realtime', handler)
  return () => window.removeEventListener('sc:realtime', handler)
}

type SignedOutListener = (reason: string) => void
const signedOutListeners = new Set<SignedOutListener>()

/** Called when the refresh token no longer works, so the app can drop to /login. */
export function onSignedOut(listener: SignedOutListener): () => void {
  signedOutListeners.add(listener)
  return () => signedOutListeners.delete(listener)
}

function emitSignedOut(reason: string): void {
  clearSession()
  signedOutListeners.forEach((listener) => listener(reason))
}

let refreshInFlight: Promise<boolean> | null = null

async function refreshAccessToken(): Promise<boolean> {
  const refreshToken = getRefreshToken()
  if (!refreshToken) return false
  refreshInFlight ??= (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      })
      if (!response.ok) return false
      const body = (await response.json()) as { data?: Tokens }
      if (!body.data?.token) return false
      storeTokens(body.data)
      return true
    } catch {
      return false
    } finally {
      refreshInFlight = null
    }
  })()
  return refreshInFlight
}

export type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
  body?: unknown
  form?: FormData
  query?: Record<string, string | number | boolean | undefined>
  headers?: Record<string, string>
  idempotencyKey?: string
  /** Marks a request replayed from the IndexedDB offline queue. */
  offlineSync?: boolean
  offlineQueuedAt?: string
  /** Set for the auth endpoints themselves, which must not trigger a refresh loop. */
  skipAuth?: boolean
}

function joinUrl(path: string, query?: RequestOptions["query"]): string {
  const url = new URL(`${API_BASE_URL}${path}`)
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value))
  }
  return url.toString()
}

async function parse(response: Response): Promise<any> {
  try {
    return await response.json()
  } catch {
    return {}
  }
}

async function send(path: string, options: RequestOptions, token: string | null): Promise<Response> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) }
  const standalone = typeof window !== "undefined" && (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
  headers["X-PWA-Installed"] = String(Boolean(standalone))
  if (options.offlineSync) headers["X-PWA-Offline-Sync"] = "true"
  if (options.offlineQueuedAt) headers["X-PWA-Queued-At"] = options.offlineQueuedAt
  if (token && !options.skipAuth) headers.Authorization = `Bearer ${token}`
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey
  if (options.body !== undefined) headers["Content-Type"] = "application/json"

  return fetch(joinUrl(path, options.query), {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : options.form,
  })
}

/** Returns the unwrapped `data` payload, or throws ApiError with the server's message. */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response = await send(path, options, getAccessToken())

  if (response.status === 401 && !options.skipAuth) {
    const renewed = await refreshAccessToken()
    if (!renewed) {
      emitSignedOut("expired")
      throw new ApiError(401, "Your session expired. Please sign in again.")
    }
    response = await send(path, options, getAccessToken())
  }

  const body = await parse(response)
  if (!response.ok) {
    throw new ApiError(
      response.status,
      (body as { message?: string }).message ?? `Request failed (${response.status}).`,
      (body as { details?: unknown }).details,
    )
  }
  return (body as { data?: T }).data as T
}

export async function fetchBlob(path: string, options: RequestOptions = {}): Promise<Blob> {
  let response = await send(path, options, getAccessToken())
  if (response.status === 401 && !options.skipAuth) {
    const renewed = await refreshAccessToken()
    if (!renewed) {
      emitSignedOut("expired")
      throw new ApiError(401, "Your session expired. Please sign in again.")
    }
    response = await send(path, options, getAccessToken())
  }
  if (!response.ok) {
    const body = await parse(response)
    throw new ApiError(response.status, (body as { message?: string }).message ?? "Download failed.")
  }
  return response.blob()
}

/** Triggers a browser download for an authenticated export endpoint. */
export async function downloadFile(path: string, fallbackName: string, options: RequestOptions = {}): Promise<void> {
  const response = await send(path, options, getAccessToken())
  if (!response.ok) {
    const body = await parse(response)
    throw new ApiError(response.status, (body as { message?: string }).message ?? "Export failed.")
  }
  const blob = await response.blob()
  const disposition = response.headers.get("content-disposition") ?? ""
  const match = /filename="?([^";]+)"?/i.exec(disposition)
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = match?.[1] ?? fallbackName
  anchor.click()
  URL.revokeObjectURL(url)
}

export function signOutEverywhere(): void {
  emitSignedOut("manual")
}

export const api = {
  get: <T>(path: string, query?: RequestOptions["query"]) => request<T>(path, { query }),
  post: <T>(path: string, body?: unknown, options: Pick<RequestOptions, "idempotencyKey" | "skipAuth"> = {}) =>
    request<T>(path, { method: "POST", body: body ?? {}, ...options }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: "PUT", body: body ?? {} }),
  del: <T>(path: string, body?: unknown) => request<T>(path, { method: "DELETE", body: body ?? {} }),
  form: <T>(path: string, form: FormData, idempotencyKey?: string) =>
    request<T>(path, { method: "POST", form, idempotencyKey }),
  authOnly: <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body: body ?? {}, skipAuth: true }),
}

export function newIdempotencyKey(): string {
  return crypto.randomUUID()
}

export type MutationResult<T> = { status: "sent"; data: T } | { status: "queued"; queuedId: number }

/**
 * A write the user should not lose when the network is gone: if the request
 * cannot reach the server at all it is parked in IndexedDB with the same
 * Idempotency-Key and replayed by the offline sync loop.
 */
export async function mutate<T>(
  path: string,
  options: RequestOptions & { scope: string },
): Promise<MutationResult<T>> {
  const idempotencyKey = options.idempotencyKey ?? newIdempotencyKey()
  try {
    const data = await request<T>(path, { ...options, idempotencyKey })
    return { status: "sent", data }
  } catch (cause) {
    if (!(cause instanceof TypeError)) throw cause
    const form = options.form
    const queuedId = await enqueue({
      scope: options.scope,
      path,
      method: options.method ?? "POST",
      body: options.body,
      form: form ? Array.from(form.entries()) : undefined,
      idempotencyKey,

    })
    return { status: "queued", queuedId }
  }
}

/** Public endpoints do not need a session, and 401s there must not refresh. */
export const publicApi = {
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body: body ?? {}, skipAuth: true }),
  get: <T>(path: string, query?: RequestOptions["query"]) => request<T>(path, { query, skipAuth: true }),
}
