import { useCallback, useEffect, useRef, useState } from "react"
import { ApiError, api, onRealtimeChange, type RequestOptions } from "../services/api"

type Query = NonNullable<RequestOptions["query"]>

export type ApiData<T> = {
  data: T | null
  error: string | null
  loading: boolean
  reload: () => Promise<void>
  setData: (next: T) => void
}

/**
 * GET a list or object on mount and whenever `key` changes. `path` of null
 * pauses the fetch, which is how a page waits for a route param to arrive.
 */
export function useApiData<T>(
  path: string | null,
  query?: Query,
  deps: unknown[] = [],
  refreshIntervalMs = 0,
): ApiData<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(path !== null)
  const mounted = useRef(true)
  const queryString = query ? JSON.stringify(query) : ""

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const load = useCallback(async () => {
    if (path === null) return
    setLoading(true)
    try {
      const result = await api.get<T>(path, query ? JSON.parse(queryString) : undefined)
      if (mounted.current) {
        setData(result)
        setError(null)
      }
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : "Could not load this data.")
    } finally {
      if (mounted.current) setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, queryString, ...deps])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (path === null || refreshIntervalMs <= 0) return
    const timer = window.setInterval(() => void load(), refreshIntervalMs)
    return () => window.clearInterval(timer)
  }, [load, path, refreshIntervalMs])

  useEffect(() => {
    if (path === null) return
    let timer = 0
    const unsubscribe = onRealtimeChange(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void load(), 120)
    })
    return () => {
      window.clearTimeout(timer)
      unsubscribe()
    }
  }, [load, path])

  return { data, error, loading, reload: load, setData }
}

export type ActionState = {
  pending: boolean
  error: string | null
  message: string | null
  reset: () => void
}

/**
 * Wraps a mutation so pages get one place for pending/error state instead of a
 * hand-rolled setTimeout pretending to wait for a server.
 */
export function useAction<TBody, TResult>(
  run: (body: TBody) => Promise<TResult>,
  onDone?: (result: TResult, body: TBody) => void,
) {
  const [state, setState] = useState<ActionState>({ pending: false, error: null, message: null, reset: () => {} })

  const reset = useCallback(() => setState((s) => ({ ...s, error: null, message: null })), [])

  const execute = useCallback(
    async (body: TBody, successMessage?: string) => {
      setState((s) => ({ ...s, pending: true, error: null, message: null }))
      try {
        const result = await run(body)
        setState({
          pending: false,
          error: null,
          message: successMessage ?? null,
          reset,
        })
        onDone?.(result, body)
        return result
      } catch (cause) {
        setState({
          pending: false,
          error: cause instanceof ApiError ? cause.message : "The request could not be completed.",
          message: null,
          reset,
        })
        return null
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, onDone, reset],
  )

  return { ...state, execute }
}
