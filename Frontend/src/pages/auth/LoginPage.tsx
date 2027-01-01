import { useCallback, useEffect, useState } from "react"
import { Link, Navigate, useLocation } from "react-router"
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle,
  Eye,
  EyeOff,
  MessageSquare,
  ShieldCheck,
  Wallet,
} from "lucide-react"
import { useAuth } from "../../contexts/AuthContext"
import type { VerifiedLocation } from "../../components/LocationGate"
import { API_BASE_URL, ApiError, publicApi } from "../../services/api"
import type { UserRole } from "../../types"

const inputClass =
  "w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors"
const labelClass =
  "text-xs text-slate-500 uppercase tracking-wider block mb-1.5"
const primaryClass =
  "w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-white py-2.5 rounded-xl text-sm font-medium transition-all mt-2 flex items-center justify-center gap-2"

const LOCATION_CONSENT_KEY = "sc.liveLocationConsent.v1"

function requireCurrentLocation(): Promise<VerifiedLocation> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("This browser does not support location. Enable location in a supported browser to sign in."))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const location: VerifiedLocation = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
          district: "",
          sector: "",
        }
        try {
          localStorage.setItem(LOCATION_CONSENT_KEY, "granted")
        } catch {
          reject(new Error("Your browser blocked site storage. Allow cookies/site data for Speed Credit and try again."))
          return
        }
        resolve(location)
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          reject(new Error("Location permission is required to sign in. Allow Location for Speed Credit in your browser or Android app settings, then return and try again."))
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          reject(new Error("Your device could not determine your location. Turn on Android Location/GPS and try again."))
        } else {
          reject(new Error("Location request timed out. Turn on device Location, check your connection, and try again."))
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    )
  })
}

/** A surface is chosen from the URL because one component serves four routes. */
type Surface = "login" | "forgot" | "reset" | "verify"
/** After the password is accepted an admin has to confirm the delivered code. */
type Step = "credentials" | "mfa" | "sent" | "done"

type Portal = "client" | "loan-admin" | "security-admin"

function surfaceOf(pathname: string): Surface {
  if (pathname.endsWith("/forgot-password")) return "forgot"
  if (pathname.endsWith("/reset-password")) return "reset"
  if (pathname.endsWith("/verify") || pathname.endsWith("/verify-email")) return "verify"
  return "login"
}

function portalOf(pathname: string, search = ""): Portal {
  if (pathname.startsWith("/Maverickbugs")) return "security-admin"
  if (pathname.startsWith("/Loanadmin")) return "loan-admin"
  if (new URLSearchParams(search).get("portal") === "admin") return "loan-admin"
  return "client"
}

/** Landing paths are the ones the router already defines for each role. */
function landingPath(role: UserRole, pathname: string): string {
  if (role === "SECURITY_ADMIN") return "/Maverickbugs/dashboard"
  if (role === "LOAN_ADMIN")
    return portalOf(pathname) === "loan-admin"
      ? "/Loanadmin/dashboard"
      : "/admin/dashboard"
  return "/client/dashboard"
}

/**
 * A failed fetch throws a TypeError with no useful text, so it becomes a real
 * connection error instead of a fake session.
 */
function describeError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message
  const message = error instanceof Error ? error.message : ""
  if (/failed to fetch|networkerror|load failed|err_/i.test(message)) {
    return `Cannot reach the Speed Credit API at ${API_BASE_URL}. Check that the backend is running.`
  }
  return message || fallback
}

function channelLabel(channel?: string): string {
  switch (channel) {
    case "EMAIL":
      return "email"
    case "WHATSAPP":
      return "WhatsApp"
    case "SMS":
      return "SMS"
    default:
      return "your registered contact"
  }
}

function Spinner() {
  return (
    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
  )
}

export default function LoginPage() {
  const location = useLocation()
  const surface = surfaceOf(location.pathname)
  const portal = portalOf(location.pathname, location.search)
  const { user, login, loginMfa, signedOutReason, clearSignedOutReason } =
    useAuth()

  const [identifier, setIdentifier] = useState("")
  const [password, setPassword] = useState("")
  const [showPw, setShowPw] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState<Step>("credentials")
  const [challenge, setChallenge] = useState<string | null>(null)
  const [channel, setChannel] = useState<string | undefined>(undefined)
  const [code, setCode] = useState("")

  // Recovery / reset / verify state.
  const [target, setTarget] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  // The signed-out reason is shown once for this visit, then dropped so it
  // cannot leak into the next sign-in.
  const [notice, setNotice] = useState<string | null>(signedOutReason)
  useEffect(() => {
    clearSignedOutReason()
  }, [clearSignedOutReason])

  const resetFlow = useCallback(() => {
    setError(null)
    setNotice(null)
  }, [])

  const submitLogin = async (event: React.FormEvent) => {
    event.preventDefault()
    resetFlow()
    if (!identifier.trim() || !password) {
      setError("Enter your email or phone number and your password.")
      return
    }
    setPending(true)
    let verifiedLocation: VerifiedLocation
    try {
      verifiedLocation = await requireCurrentLocation()
    } catch (cause) {
      setPending(false)
      setError(cause instanceof Error ? cause.message : "Location is required to sign in.")
      return
    }
    const result = await login(identifier.trim(), password, verifiedLocation)
    setPending(false)
    if (result.success) return
    if (result.mfaRequired && result.challenge) {
      setChallenge(result.challenge)
      setChannel(result.channel)
      setCode("")
      setStep("mfa")
      return
    }
    setError(result.error ?? "Sign-in failed.")
  }

  const submitMfa = async (event: React.FormEvent) => {
    event.preventDefault()
    resetFlow()
    if (!challenge) {
      setError("Your sign-in challenge expired. Please sign in again.")
      setStep("credentials")
      return
    }
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the 6-digit code.")
      return
    }
    setPending(true)
    let verifiedLocation: VerifiedLocation
    try {
      verifiedLocation = await requireCurrentLocation()
    } catch (cause) {
      setPending(false)
      setError(cause instanceof Error ? cause.message : "Location is required to verify sign-in.")
      return
    }
    const result = await loginMfa(challenge, code, verifiedLocation)
    setPending(false)
    if (result.success) return
    setError(result.error ?? "Verification failed.")
  }

  const submitForgot = async (event: React.FormEvent) => {
    event.preventDefault()
    resetFlow()
    if (target.trim().length < 3) {
      setError("Enter the email or phone number on the account.")
      return
    }
    setPending(true)
    try {
      const result = await publicApi.post<{ requested: boolean; message: string }>(
        "/api/v1/auth/forgot-password",
        { target: target.trim() },
      )
      setNotice(result.message ?? "If that contact is registered, a recovery code has been sent.")
      setStep("sent")
    } catch (cause) {
      setError(describeError(cause, "Could not request a recovery code."))
    } finally {
      setPending(false)
    }
  }

  const submitReset = async (event: React.FormEvent) => {
    event.preventDefault()
    resetFlow()
    if (target.trim().length < 3 || !/^\d{6}$/.test(code) || newPassword.length < 8) {
      setError("Enter the contact, the 6-digit recovery code and a new password of at least 8 characters.")
      return
    }
    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.")
      return
    }
    setPending(true)
    try {
      await publicApi.post("/api/v1/auth/reset-password", {
        target: target.trim(),
        code,
        newPassword,
      })
      setStep("done")
    } catch (cause) {
      setError(describeError(cause, "Could not reset the password."))
    } finally {
      setPending(false)
    }
  }

  const submitVerify = async (event: React.FormEvent) => {
    event.preventDefault()
    resetFlow()
    if (target.trim().length < 3 || !/^\d{4,10}$/.test(code)) {
      setError(
        "Enter the email or phone you signed up with and the code it received.",
      )
      return
    }

    setPending(true)
    try {
      await publicApi.post("/api/v1/auth/verify", {
        target: target.trim(),
        code,
      })
      setStep("done")
    } catch (cause) {
      setError(describeError(cause, "Could not verify this account."))
    } finally {
      setPending(false)
    }
  }

  if (surface === "login" && user)
    return <Navigate to={landingPath(user.role, location.pathname)} replace />

  const title =
    surface === "forgot"
      ? "Reset your password"
      : surface === "reset"
        ? "Enter your recovery code"
        : surface === "verify"
          ? "Verify your account"
          : portal === "loan-admin"
            ? "Loan admin sign-in"
            : portal === "security-admin"
              ? "Security admin sign-in"
              : "Welcome back"

  const subtitle =
    surface === "forgot"
        ? portal === "client"
          ? "We will send a code to your registered email or phone."
          : "We will send a recovery code to your registered email or phone."
      : surface === "reset"
          ? portal === "client"
            ? "Use the recovery code to choose a new password."
            : "Use the recovery code to choose a new password."
        : surface === "verify"
            ? portal === "client"
              ? "Enter the verification code sent when you registered."
              : "Enter the verification code sent to your registered contact."
          : `Sign in to your ${
              portal === "security-admin"
                ? "security console"
                : portal === "loan-admin"
                  ? "admin workspace"
                  : "SpeedCredit account"
            }`

  return (
    <div className="min-h-screen bg-[#0b1120] flex flex-col">
      <div className="px-6 py-5">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-300 text-sm transition-colors"
        >
          <ArrowLeft size={14} />
          Back to Home
        </Link>
      </div>

      <div className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="text-center mb-8">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-4 ${
                portal === "security-admin" || surface === "verify"
                  ? "bg-red-500"
                  : "bg-emerald-500"
              }`}
            >
              <Wallet size={22} className="text-white" />
            </div>
            <h1 className="font-display text-3xl text-slate-100 mb-1">
              {title}
            </h1>
            <p className="text-sm text-slate-500">{subtitle}</p>
          </div>

          <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-7">
            {notice && surface === "login" && (
              <div className="mb-4 flex items-start gap-2.5 px-4 py-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-sm text-amber-300">
                <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />
                <span>
                  {notice === "idle"
                    ? "You were signed out after 5 minutes of inactivity."
                    : "You were successfully logged out."}
                </span>
              </div>
            )}
            {notice && surface !== "login" && (
              <div className="mb-4 flex items-start gap-2.5 px-4 py-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-sm text-emerald-300">
                <MessageSquare size={15} className="mt-0.5 flex-shrink-0" />
                <span>{notice}</span>
              </div>
            )}

            {error && (
              <div className="mb-4 flex items-start gap-2.5 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-400">
                <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />
                {error}
              </div>
            )}

            {/* ---------- password sign-in ---------- */}
            {surface === "login" && step === "credentials" && (
              <form onSubmit={submitLogin} className="space-y-4">
                <div>
                  <label className={labelClass}>Email or Phone</label>
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="you@example.rw or +250788000000"
                    autoComplete="username"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>Password</label>
                  <div className="relative">
                    <input
                      type={showPw ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="current-password"
                      className={`${inputClass} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw(!showPw)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                      aria-label={showPw ? "Hide password" : "Show password"}
                    >
                      {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                  <div className="flex justify-end mt-1.5">
                    <Link
                      to={
                        portal === "security-admin"
                          ? "/forgot-password?portal=admin"
                          : portal === "loan-admin"
                            ? "/forgot-password?portal=admin"
                            : "/forgot-password"
                      }
                      className="text-xs text-emerald-500 hover:text-emerald-400 transition-colors"
                    >
                      Forgot password?
                    </Link>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={pending}
                  className={primaryClass}
                >
                  {pending ? (
                    <>
                      <Spinner />
                      Signing in…
                    </>
                  ) : (
                    "Sign In"
                  )}
                </button>
              </form>
            )}

            {/* ---------- admin MFA ---------- */}
            {surface === "login" && step === "mfa" && (
              <form onSubmit={submitMfa} className="space-y-4">
                <div className="flex items-start gap-2.5 px-4 py-3 bg-blue-500/10 border border-blue-500/30 rounded-xl text-sm text-blue-300">
                  <ShieldCheck size={15} className="mt-0.5 flex-shrink-0" />
                  <span>
                    Admin accounts need a second step. A 6-digit code was sent
                    by{" "}
                    <strong className="font-semibold text-blue-200">
                      {channelLabel(channel)}
                    </strong>{" "}
                    and expires in 5 minutes.
                  </span>
                </div>

                <div>
                  <label className={labelClass}>Verification code</label>
                  <input
                    value={code}
                    onChange={(e) =>
                      setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    placeholder="000000"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={6}
                    className={`${inputClass} font-mono text-center tracking-[0.4em]`}
                  />
                </div>

                <button
                  type="submit"
                  disabled={pending || code.length !== 6}
                  className={primaryClass}
                >
                  {pending ? (
                    <>
                      <Spinner />
                      Verifying…
                    </>
                  ) : (
                    "Confirm code"
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStep("credentials")
                    setChallenge(null)
                    setCode("")
                    resetFlow()
                  }}
                  className="w-full text-xs text-slate-500 hover:text-slate-300 py-1 transition-colors"
                >
                  Use a different account
                </button>
              </form>
            )}

            {/* ---------- forgot password: request a code ---------- */}
            {surface === "forgot" && step !== "done" && (
              <form
                onSubmit={step === "sent" ? submitReset : submitForgot}
                className="space-y-4"
              >
                {step === "sent" ? (
                  <>
                    <div>
                      <label className={labelClass}>Recovery code</label>
                      <input
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        placeholder="000000"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        className={`${inputClass} font-mono text-center tracking-[0.4em]`}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>New password</label>
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Min 8 characters"
                        autoComplete="new-password"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Confirm new password</label>
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repeat password"
                        autoComplete="new-password"
                        className={inputClass}
                      />
                    </div>
                    <button type="submit" disabled={pending} className={primaryClass}>
                      {pending ? <><Spinner /> Updating password…</> : "Set new password"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStep("credentials")
                        setNotice(null)
                        resetFlow()
                      }}
                      className="w-full text-xs text-slate-500 hover:text-slate-300 py-1 transition-colors"
                    >
                      Send the code again
                    </button>
                  </>
                ) : (
                  <>
                    <div>
                      <label className={labelClass}>Email or Phone</label>
                      <input
                        type="text"
                        value={target}
                        onChange={(e) => setTarget(e.target.value)}
                        placeholder="you@example.rw or +250788000000"
                        autoComplete="username"
                        className={inputClass}
                      />
                    </div>
                    <button type="submit" disabled={pending} className={primaryClass}>
                      {pending ? <><Spinner /> Sending…</> : "Send recovery code"}
                    </button>
                  </>
                )}
              </form>
            )}

            {/* ---------- reset password straight from a link ---------- */}
            {surface === "reset" && step !== "done" && (
              <form onSubmit={submitReset} className="space-y-4">
                {true && <div>
                  <label className={labelClass}>Email or Phone</label>
                  <input
                    type="text"
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    placeholder="the contact on your account"
                    className={inputClass}
                  />
                </div>}
                {true && <div>
                  <label className={labelClass}>Recovery code</label>
                  <input
                    value={code}
                    onChange={(e) =>
                      setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    placeholder="000000"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    className={`${inputClass} font-mono text-center tracking-[0.4em]`}
                  />
                </div>}
                <div>
                  <label className={labelClass}>New password</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 characters"
                    autoComplete="new-password"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Confirm new password</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    autoComplete="new-password"
                    className={inputClass}
                  />
                </div>
                <button
                  type="submit"
                  disabled={pending}
                  className={primaryClass}
                >
                  {pending ? (
                    <>
                      <Spinner />
                      Updating password…
                    </>
                  ) : (
                    "Set new password"
                  )}
                </button>
              </form>
            )}

            {/* ---------- signup verification ---------- */}
            {surface === "verify" && true && step !== "done" && (
              <form onSubmit={submitVerify} className="space-y-4">
                <div>
                  <label className={labelClass}>Email or Phone</label>
                  <input
                    type="text"
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    placeholder="the contact you signed up with"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Verification code</label>
                  <input
                    value={code}
                    onChange={(e) =>
                      setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    placeholder="000000"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    className={`${inputClass} font-mono text-center tracking-[0.4em]`}
                  />
                </div>
                <button
                  type="submit"
                  disabled={pending}
                  className={primaryClass}
                >
                  {pending ? (
                    <>
                      <Spinner />
                      Verifying…
                    </>
                  ) : (
                    "Verify account"
                  )}
                </button>
              </form>
            )}

            {/* ---------- completed flows ---------- */}
            {step === "done" && (
              <div className="text-center">
                <div className="w-14 h-14 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto mb-4">
                  <CheckCircle size={26} className="text-emerald-400" />
                </div>
                <p className="text-sm text-slate-300 mb-1.5">
                  {surface === "verify"
                    ? portal === "client"
                      ? "Your account is verified and active."
                      : "Your admin email is verified."
                    : surface === "forgot"
                      ? "Your password has been updated."
                      : "Your password has been updated."}
                </p>
                <p className="text-xs text-slate-500 mb-5">
                  {surface === "verify"
                    ? portal === "client"
                      ? "You can now sign in and apply for a loan."
                      : "You can now sign in to the admin portal."
                    : surface === "forgot"
                      ? "Check your registered email or WhatsApp for the recovery code."
                      : "Every other session was signed out for safety."}
                </p>
                <Link
                  to={
                    portal === "security-admin"
                      ? "/Maverickbugs/login"
                      : portal === "loan-admin"
                        ? "/Loanadmin/login"
                        : "/login"
                  }
                  className={primaryClass}
                >
                  Sign in
                </Link>
              </div>
            )}
          </div>

          {surface === "login" && step === "credentials" && portal === "client" && (
            <div className="mt-5 space-y-3 text-center text-sm text-slate-500">
              <p>
                Don&apos;t have an account?{" "}
                <Link
                  to="/guide"
                  className="text-emerald-400 hover:text-emerald-300 transition-colors font-medium"
                >
                  Guide me
                </Link>
                {" "}to learn how to get started.
              </p>
              <p>
                Already have an account?{" "}
                <Link
                  to="/account-guide"
                  className="text-emerald-400 hover:text-emerald-300 transition-colors font-medium"
                >
                  View the account user guide
                </Link>
              </p>
            </div>
          )}

          {surface === "login" && (
            <div className="mt-6 p-4 bg-[#111827] border border-[#1e2d45] rounded-xl">
              <p className="text-xs text-slate-600 font-mono mb-2 uppercase tracking-wide">
                Portals
              </p>
              <div className="space-y-1.5">
                <Link
                  to="/Loanadmin/login"
                  className="block text-xs text-slate-400 hover:text-emerald-400 transition-colors"
                >
                  Loan admin sign-in → /Loanadmin/login
                </Link>
                <Link
                  to="/Maverickbugs/login"
                  className="block text-xs text-slate-400 hover:text-red-400 transition-colors"
                >
                  Security admin sign-in → /Maverickbugs/login
                </Link>
                <Link
                  to="/verify"
                  className="block text-xs text-slate-400 hover:text-emerald-400 transition-colors"
                >
                  Enter a verification code → /verify
                </Link>
              </div>
            </div>
          )}

          {(surface === "forgot" ||
            surface === "reset" ||
            surface === "verify") && (
            <p className="text-center text-sm text-slate-500 mt-5">
              Remembered it?{" "}
              <Link
                to={
                  portal === "security-admin"
                    ? "/Maverickbugs/login"
                    : portal === "loan-admin"
                      ? "/Loanadmin/login"
                      : "/login"
                }
                className="text-emerald-400 hover:text-emerald-300 transition-colors font-medium"
              >
                Back to sign in
              </Link>
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
