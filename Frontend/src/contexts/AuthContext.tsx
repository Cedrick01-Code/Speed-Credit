import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import { MapPin } from "lucide-react"
import type { ApiUser, UserRole } from "../types"
import type { VerifiedLocation } from "../components/LocationGate"
import LiveLocationTracker from "../components/LiveLocationTracker"
import { api, publicApi, onSignedOut, clearSession, getAccessToken, readStoredUser, storeTokens, writeStoredUser, startRealtime } from "../services/api"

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
  login: (identifier: string, password: string, verifiedLocation?: VerifiedLocation | null) => Promise<LoginResult>
  loginMfa: (challenge: string, code: string, verifiedLocation?: VerifiedLocation | null) => Promise<LoginResult>
  logout: () => Promise<void>
  refreshUser: () => Promise<ApiUser | null>
  clearSignedOutReason: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

const ACTIVITY_KEY = "sc.lastActivity"
const LOCATION_CONSENT_KEY = "sc.liveLocationConsent.v1"

function readLocationConsent(): string | null {
  try { return localStorage.getItem(LOCATION_CONSENT_KEY) } catch { return null }
}

function saveLocationConsent(value: "granted" | "declined"): boolean {
  try { localStorage.setItem(LOCATION_CONSENT_KEY, value); return true } catch { return false }
}

function LocationConsentPrompt({ user }: { user: ApiUser | null }) {
  const [visible, setVisible] = useState(false)
  const [rememberChoice, setRememberChoice] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [dismissedForSession, setDismissedForSession] = useState(false)

  useEffect(() => {
    if (!user || dismissedForSession) {
      setVisible(false)
      return
    }
    const choice = readLocationConsent()
    if (choice === "granted" || choice === "declined") {
      setVisible(false)
      return
    }
    setVisible(true)
    if (!("geolocation" in navigator)) {
      setMessage("This browser does not provide location access. You can continue using Speed Credit without it.")
      return
    }
    if (navigator.permissions?.query) {
      void navigator.permissions.query({ name: "geolocation" }).then((permission) => {
        if (permission.state === "denied") {
          setMessage("Location is blocked by your browser. Open your browser's site settings, change Location to Allow, then return and retry. You can continue without location.")
        }
      }).catch(() => undefined)
    }
  }, [user?.id, dismissedForSession])

  const enable = async () => {
    if (!("geolocation" in navigator)) {
      setMessage("Location is unavailable in this browser. You can continue without location.")
      return
    }
    setBusy(true)
    setMessage("Waiting for your device's location permission…")
    navigator.geolocation.getCurrentPosition(
      () => {
        if (!saveLocationConsent("granted")) {
          setBusy(false)
          setMessage("Your browser granted location, but blocked Speed Credit from saving your choice on this device. Location tracking will stay off and you may be asked again next time. Allow site data/storage for this website, then retry.")
          return
        }
        window.dispatchEvent(new Event("sc:location-consent-changed"))
        setMessage("Location permission granted. Your location can now be recorded while you are signed in.")
        setVisible(false)
        setBusy(false)
      },
      (error) => {
        setBusy(false)
        if (error.code === error.PERMISSION_DENIED) {
          setMessage("Permission was not granted or is blocked. Open your browser's site settings, set Location to Allow, then return and retry. Your login remains active.")
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          setMessage("Your device could not determine its location. Turn on device Location and retry. You can continue without location.")
        } else {
          setMessage("Location request timed out. Check device Location and your connection, then retry.")
        }
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
    )
  }

  const continueWithout = () => {
    if (rememberChoice && !saveLocationConsent("declined")) {
      setMessage("Your browser blocked saving this choice. You can still continue, but Speed Credit may ask again the next time you sign in. Uncheck the remember option and continue.")
      return
    }
    if (rememberChoice) window.dispatchEvent(new Event("sc:location-consent-changed"))
    setDismissedForSession(true)
    setVisible(false)
  }

  if (!user || !visible) return null
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 px-4 py-6" role="dialog" aria-modal="true" aria-labelledby="location-consent-title">
      <section className="w-full max-w-md rounded-2xl border border-[#26364e] bg-[#111827] p-6 text-slate-100 shadow-2xl">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
          <MapPin size={24} />
        </div>
        <p className="mb-1 text-xs uppercase tracking-[0.18em] text-emerald-400">Optional security feature</p>
        <h2 id="location-consent-title" className="mb-2 text-xl font-semibold">Allow location access?</h2>
        <p className="mb-4 text-sm leading-6 text-slate-400">Location can help Speed Credit attach a recent device position to security and audit records. You can use your account without enabling it. Your browser or device controls the actual permission.</p>
        {message && <p role="status" aria-live="polite" className="mb-4 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 text-sm leading-6 text-amber-200">{message}</p>}
        <label className="mb-5 flex cursor-pointer items-start gap-3 text-sm text-slate-300">
          <input type="checkbox" checked={rememberChoice} onChange={(event) => setRememberChoice(event.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-500" />
          <span><strong className="font-medium text-slate-100">Don't ask me again on this device</strong><span className="mt-1 block text-xs leading-5 text-slate-500">If you continue without location, save that choice on this browser. You can change it later in browser settings and by clearing the site's saved choice.</span></span>
        </label>
        <button onClick={() => void enable()} disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-400 disabled:opacity-60">
          {busy ? "Requesting permission…" : "Enable location"}
        </button>
        <button onClick={continueWithout} disabled={busy} className="mt-3 w-full rounded-xl border border-[#26364e] px-4 py-3 text-sm text-slate-300 hover:bg-white/5 disabled:opacity-60">Continue without location</button>
      </section>
    </div>
  )
}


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
        window.SpeedCreditNative?.stopTracking()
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
    window.SpeedCreditNative?.stopTracking()
    try { await api.post("/api/v1/location/stop") } catch { /* tracking row expires automatically */ }
    try {
      await api.post("/api/v1/auth/logout")
    } catch {
      // A dead or already-revoked session still ends locally.
    }
    clearSession()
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

  const login = async (identifier: string, password: string, verifiedLocation?: VerifiedLocation | null): Promise<LoginResult> => {
    try {
      const result = await publicApi.post<{
        token?: string
        refreshToken?: string
        user?: ApiUser
        mfaRequired?: boolean
        challenge?: string
        channel?: string
      }>("/api/v1/auth/login", { identifier, password, ...(verifiedLocation ? { verifiedLocation } : {}) })

      if (result.mfaRequired) {
        return { success: false, mfaRequired: true, challenge: result.challenge, channel: result.channel }
      }
      const next = applySession(result as { token: string; refreshToken?: string; user: ApiUser })
      return { success: true, role: next.role }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : "Sign-in failed." }
    }
  }

  const loginMfa = async (challenge: string, code: string, verifiedLocation?: VerifiedLocation | null): Promise<LoginResult> => {
    try {
      const result = await publicApi.post<{ token: string; refreshToken?: string; user: ApiUser }>(
        "/api/v1/auth/login-mfa",
        { challenge, code, ...(verifiedLocation ? { verifiedLocation } : {}) },
      )
      const next = applySession(result)
      return { success: true, role: next.role }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : "Verification failed." }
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
        logout,
        refreshUser,
        clearSignedOutReason: () => setSignedOutReason(null),
      }}
    >
      {children}
      <LiveLocationTracker enabled={Boolean(user)} />
      <LocationConsentPrompt user={user} />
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
