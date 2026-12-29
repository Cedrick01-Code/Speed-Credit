import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import type { ApiUser, UserRole } from "../types"
import { api, publicApi, onSignedOut, clearSession, getAccessToken, readStoredUser, storeTokens, writeStoredUser, startRealtime } from "../services/api"
import { getApps } from "firebase/app"
import { getAuth, signOut } from "firebase/auth"

type LoginResult = {
  success: boolean
  role?: UserRole
  mfaRequired?: boolean
  challenge?: string
  channel?: string
  error?: string
}

interface AuthContextValue {
  user: ApiUser | null
  /** Set when the server ended the session, so the UI can say why. */
  signedOutReason: string | null
  idleLimitMs: number
  isLoading: boolean
  login: (identifier: string, password: string) => Promise<LoginResult>
  loginMfa: (challenge: string, code: string) => Promise<LoginResult>
  loginFirebase: (idToken: string) => Promise<LoginResult & { mfaEnrollmentRequired?: boolean }>
  logout: () => Promise<void>
  refreshUser: () => Promise<ApiUser | null>
  clearSignedOutReason: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

const ACTIVITY_KEY = "sc.lastActivity"
const IDLE_POLL_MS = 15_000

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<ApiUser | null>(() => readStoredUser<ApiUser>())
  const [signedOutReason, setSignedOutReason] = useState<string | null>(null)
  const [idleLimitMs, setIdleLimitMs] = useState(300_000)
  const [isLoading, setIsLoading] = useState(true)
  const bootstrapped = useRef(false)

  const applySession = useCallback((next: { token: string; refreshToken?: string; user: ApiUser }) => {
    storeTokens(next)
    writeStoredUser(next.user)
    localStorage.setItem(ACTIVITY_KEY, String(Date.now()))
    setUser(next.user)
    return next.user
  }, [])

  useEffect(() => {
    if (bootstrapped.current) return
    bootstrapped.current = true
    if (!getAccessToken()) {
      setIsLoading(false)
      return
    }
    // /auth/me is the source of truth: the account may have been suspended or
    // revoked while the tab was closed.
    api
      .get<{ user: ApiUser; idleTimeoutMs: number }>("/api/v1/auth/me")
      .then((result) => {
        writeStoredUser(result.user)
        setUser(result.user)
        setIdleLimitMs(result.idleTimeoutMs ?? 300_000)
      })
      .catch(() => {
        clearSession()
        setUser(null)
      })
      .finally(() => setIsLoading(false))
  }, [])

  useEffect(
    () =>
      onSignedOut((reason) => {
        setUser(null)
        setSignedOutReason(reason === "expired" ? "idle" : "signed-out")
      }),
    [],
  )

  useEffect(() => {
    if (!user) return
    return startRealtime((topic) => window.dispatchEvent(new CustomEvent('sc:realtime', { detail: topic })))
  }, [user?.id])

  const logout = async (reason: "idle" | "signed-out" = "signed-out"): Promise<void> => {
    try {
      await api.post("/api/v1/auth/logout")
    } catch {
      // A dead or already-revoked session still ends locally.
    }
    clearSession()
    if (getApps().length) await signOut(getAuth()).catch(() => undefined)
    setUser(null)
    setSignedOutReason(reason)
  }

  // Activity is recorded locally; the API independently revokes an idle session,
  // so a stale tab gets bounced at its next request rather than staying usable.
  useEffect(() => {
    if (!user) return
    const mark = () => localStorage.setItem(ACTIVITY_KEY, String(Date.now()))
    const events = ["mousedown", "keydown", "scroll", "touchstart"] as const
    events.forEach((event) => window.addEventListener(event, mark, { passive: true }))

    const timer = window.setInterval(() => {
      const last = Number(localStorage.getItem(ACTIVITY_KEY) ?? 0)
      if (last && Date.now() - last > idleLimitMs) void logout("idle")
    }, IDLE_POLL_MS)

    return () => {
      events.forEach((event) => window.removeEventListener(event, mark))
      window.clearInterval(timer)
    }
  }, [user, idleLimitMs])

  const login = async (identifier: string, password: string): Promise<LoginResult> => {
    try {
      const result = await publicApi.post<{
        token?: string
        refreshToken?: string
        user?: ApiUser
        mfaRequired?: boolean
        challenge?: string
        channel?: string
      }>("/api/v1/auth/login", { identifier, password })

      if (result.mfaRequired) {
        return { success: false, mfaRequired: true, challenge: result.challenge, channel: result.channel }
      }
      const next = applySession(result as { token: string; refreshToken?: string; user: ApiUser })
      return { success: true, role: next.role }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : "Sign-in failed." }
    }
  }

  const loginMfa = async (challenge: string, code: string): Promise<LoginResult> => {
    try {
      const result = await publicApi.post<{ token: string; refreshToken?: string; user: ApiUser }>(
        "/api/v1/auth/login-mfa",
        { challenge, code },
      )
      const next = applySession(result)
      return { success: true, role: next.role }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : "Verification failed." }
    }
  }

  const loginFirebase = async (idToken: string): Promise<LoginResult & { mfaEnrollmentRequired?: boolean }> => {
    try {
      const result = await publicApi.post<{
        token?: string
        refreshToken?: string
        user?: ApiUser
        mfaEnrollmentRequired?: boolean
      }>("/api/v1/auth/firebase-session", { idToken })
      if (result.mfaEnrollmentRequired) return { success: false, mfaEnrollmentRequired: true }
      if (!result.token || !result.user) throw new Error("The API returned an incomplete Firebase session.")
      const next = applySession({ token: result.token, refreshToken: result.refreshToken, user: result.user })
      return { success: true, role: next.role }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : "Sign-in failed." }
    }
  }

  const refreshUser = async (): Promise<ApiUser | null> => {
    try {
      const result = await api.get<{ user: ApiUser; idleTimeoutMs: number }>("/api/v1/auth/me")
      writeStoredUser(result.user)
      setUser(result.user)
      setIdleLimitMs(result.idleTimeoutMs ?? 300_000)
      return result.user
    } catch {
      return null
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        signedOutReason,
        idleLimitMs,
        isLoading,
        login,
        loginMfa,
        loginFirebase,
        logout,
        refreshUser,
        clearSignedOutReason: () => setSignedOutReason(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider")
  return ctx
}

/** Convenience for pages that only render the CLIENT portal. */
export function useCurrentUser() {
  const { user } = useAuth()
  return user
}
