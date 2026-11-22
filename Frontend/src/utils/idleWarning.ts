import { useEffect, useState } from "react"

/**
 * The AuthProvider stamps this key on every user action and ends the session
 * itself when it goes stale; layouts only read it so the warning can count down
 * against the same clock without ever duplicating the sign-out.
 */
const ACTIVITY_KEY = "sc.lastActivity"

/**
 * Returns the milliseconds left before the idle sign-out, but only once the
 * remaining time drops into the final minute - otherwise null, so the header
 * stays quiet while the session is healthy.
 */
export function useIdleCountdown(
  idleLimitMs: number,
  enabled: boolean,
): number | null {
  const [remainingMs, setRemainingMs] = useState<number | null>(null)

  useEffect(() => {
    if (!enabled) {
      setRemainingMs(null)
      return
    }
    const mountedAt = Date.now()
    const tick = () => {
      const lastActivity =
        Number(localStorage.getItem(ACTIVITY_KEY) ?? 0) || mountedAt
      setRemainingMs(Math.max(0, idleLimitMs - (Date.now() - lastActivity)))
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [enabled, idleLimitMs])

  if (remainingMs === null) return null
  const warningWindow = Math.min(60_000, Math.max(15_000, idleLimitMs / 3))
  return remainingMs <= warningWindow ? remainingMs : null
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = String(totalSeconds % 60).padStart(2, "0")
  return minutes > 0 ? `${minutes}:${seconds}` : `${seconds}s`
}
