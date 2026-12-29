import { useCallback, useEffect, useState } from "react"
import { Link, Navigate, useLocation } from "react-router"
import {
  Wallet,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowLeft,
  CheckCircle,
  ShieldCheck,
  MessageSquare,
} from "lucide-react"
import {
  getMultiFactorResolver,
  signInWithEmailAndPassword,
  signOut,
  type MultiFactorError,
  type MultiFactorResolver,
  type User,
} from "firebase/auth"
import { useAuth } from "../../contexts/AuthContext"
import { API_BASE_URL, ApiError, publicApi } from "../../services/api"
import {
  applyFirebaseEmailVerification,
  checkFirebasePasswordResetCode,
  confirmFirebasePasswordReset,
  getFirebaseAuth,
  sendAdminPasswordReset,
  sendAdminVerificationEmail,
} from "../../services/firebaseAuth"
import AdminMfaChallenge from "./AdminMfaChallenge"
import AdminMfaSetup from "./AdminMfaSetup"
import type { UserRole } from "../../types"

const inputClass =
  "w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors"
const labelClass =
  "text-xs text-slate-500 uppercase tracking-wider block mb-1.5"
const primaryClass =
  "w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-white py-2.5 rounded-xl text-sm font-medium transition-all mt-2 flex items-center justify-center gap-2"

/** A surface is chosen from the URL because one component serves four routes. */
type Surface = "login" | "forgot" | "reset" | "verify"
/** After the password is accepted an admin has to confirm the delivered code. */
type Step = "credentials" | "mfa" | "firebase-mfa" | "firebase-enroll" | "email-verification" | "sent" | "done"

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
  const { user, login, loginMfa, loginFirebase, signedOutReason, clearSignedOutReason } =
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
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null)
  const [resolver, setResolver] = useState<MultiFactorResolver | null>(null)
  const [firebaseActionCode, setFirebaseActionCode] = useState("")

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

  useEffect(() => {
    if (portal === "client" || surface === "login" || surface === "forgot") return
    const params = new URLSearchParams(location.search)
    const actionCode = params.get("oobCode") ?? ""
    if (surface === "verify" && params.get("mode") === "verifyEmail" && actionCode) {
      setPending(true)
      void applyFirebaseEmailVerification(actionCode)
        .then(() => setStep("done"))
        .catch((cause) => setError(describeError(cause, "This verification link is invalid or expired.")))
        .finally(() => setPending(false))
    } else if (surface === "reset" && params.get("mode") === "resetPassword" && actionCode) {
      setPending(true)
      void checkFirebasePasswordResetCode(actionCode)
        .then(() => setFirebaseActionCode(actionCode))
        .catch((cause) => setError(describeError(cause, "This password-reset link is invalid or expired.")))
        .finally(() => setPending(false))
    }
  }, [location.search, portal, surface])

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
    if (portal !== "client") {
      try {
        if (!identifier.trim().includes("@")) {
          setError("Admin sign-in requires the email address on the account.")
          return
        }
        const credential = await signInWithEmailAndPassword(
          getFirebaseAuth(),
          identifier.trim().toLowerCase(),
          password,
        )
        setFirebaseUser(credential.user)
        const result = await loginFirebase(await credential.user.getIdToken(true))
        if (result.success) return
        if (result.mfaEnrollmentRequired) {
          setStep("firebase-enroll")
          return
        }
        if (result.error?.includes("Verify your admin email")) {
          setError(result.error)
          setStep("email-verification")
          return
        }
        setError(result.error ?? "Sign-in failed.")
      } catch (cause) {
        if (
          typeof cause === "object" &&
          cause !== null &&
          "code" in cause &&
          cause.code === "auth/multi-factor-auth-required"
        ) {
          setResolver(getMultiFactorResolver(getFirebaseAuth(), cause as MultiFactorError))
          setStep("firebase-mfa")
        } else {
          setError(describeError(cause, "Firebase admin sign-in failed."))
        }
      } finally {
        setPending(false)
      }
      return
    }
    const result = await login(identifier.trim(), password)
    setPending(false)
    if (result.success) return // the <Navigate> below takes over as soon as `user` is set
    if (result.mfaRequired && result.challenge) {
      setChallenge(result.challenge)
      setChannel(result.channel)
      setCode("")
      setStep("mfa")
      return
    }
    setError(result.error ?? "Sign-in failed.")
  }

  const completeFirebaseMfa = async (verifiedUser: User) => {
    const result = await loginFirebase(await verifiedUser.getIdToken(true))
    if (result.success) return
    if (result.mfaEnrollmentRequired) {
      setFirebaseUser(verifiedUser)
      setStep("firebase-enroll")
      return
    }
    setError(result.error ?? "Could not create an authenticated session.")
  }

  const finishMfaEnrollment = async () => {
    await signOut(getFirebaseAuth())
    setFirebaseUser(null)
    setResolver(null)
    setPassword("")
    setStep("credentials")
    setNotice("MFA is enabled. Sign in again to verify your second factor.")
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
    const result = await loginMfa(challenge, code)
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
    if (portal !== "client") {
      try {
        await sendAdminPasswordReset(target.trim())
        setNotice("If the admin account exists, Firebase sent a password-reset link to its email.")
        setStep("done")
      } catch (cause) {
        setError(describeError(cause, "Could not send the Firebase password-reset link."))
      } finally {
        setPending(false)
      }
      return
    }
    try {
      const result = await publicApi.post<{
        requested: boolean
        message: string
      }>("/api/v1/auth/forgot-password", { target: target.trim() })
      setNotice(
        result.message ??
          "If that contact is registered, a recovery code has been sent.",
      )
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
    if (portal !== "client") {
      if (!firebaseActionCode || newPassword.length < 8) {
        setError("Open a valid Firebase reset link and enter a password of at least 8 characters.")
        return
      }
      if (newPassword !== confirmPassword) {
        setError("The new passwords do not match.")
        return
      }
      setPending(true)
      try {
        await confirmFirebasePasswordReset(firebaseActionCode, newPassword)
        setStep("done")
      } catch (cause) {
        setError(describeError(cause, "Could not reset the Firebase password."))
      } finally {
        setPending(false)
      }
      return
    }
    if (
      target.trim().length < 3 ||
      !/^\d{6}$/.test(code) ||
      newPassword.length < 8
    ) {
      setError(
        "Enter the contact, the 6-digit code and a new password of at least 8 characters.",
      )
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

  const resendAdminVerification = async () => {
    if (!firebaseUser) return
    setPending(true)
    setError(null)
    try {
      await sendAdminVerificationEmail(firebaseUser)
      setNotice("Firebase sent a new verification link to your admin email.")
    } catch (cause) {
      setError(describeError(cause, "Could not resend the Firebase verification link."))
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
          : "Firebase will send a secure password-reset link to your admin email."
      : surface === "reset"
          ? portal === "client"
            ? "Use the recovery code to choose a new password."
            : "Use the Firebase email link to choose a new password."
        : surface === "verify"
            ? portal === "client"
              ? "Enter the verification code sent when you registered."
              : "Firebase is confirming your admin email address."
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

            {surface === "login" && step === "firebase-mfa" && resolver && (
              <AdminMfaChallenge
                resolver={resolver}
                onVerified={(verifiedUser) => void completeFirebaseMfa(verifiedUser)}
              />
            )}

            {surface === "login" && step === "firebase-enroll" && firebaseUser && (
              <div className="space-y-4">
                <p className="text-sm text-slate-400">
                  Admin sign-in requires Firebase MFA. Enroll an authenticator app or an SMS factor before continuing.
                </p>
                <AdminMfaSetup user={firebaseUser} onComplete={() => void finishMfaEnrollment()} />
              </div>
            )}

            {surface === "login" && step === "email-verification" && (
              <div className="space-y-4">
                <p className="text-sm text-slate-300">
                  Verify your admin email with the link Firebase sent before signing in.
                </p>
                <button
                  type="button"
                  onClick={() => void resendAdminVerification()}
                  disabled={pending || !firebaseUser}
                  className={primaryClass}
                >
                  {pending ? "Sending…" : "Resend verification link"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStep("credentials")
                    setFirebaseUser(null)
                    setPassword("")
                    resetFlow()
                  }}
                  className="w-full text-xs text-slate-500 hover:text-slate-300 py-1"
                >
                  Back to sign in
                </button>
              </div>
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
                {portal !== "client" ? (
                  <>
                    <div>
                      <label className={labelClass}>Admin email</label>
                      <input
                        type="email"
                        required
                        value={target}
                        onChange={(e) => setTarget(e.target.value)}
                        placeholder="admin@example.com"
                        autoComplete="email"
                        className={inputClass}
                      />
                    </div>
                    <button type="submit" disabled={pending} className={primaryClass}>
                      {pending ? <><Spinner /> Sending link…</> : "Send password-reset link"}
                    </button>
                  </>
                ) : step === "sent" ? (
                  <>
                    <div>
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
                    <button
                      type="submit"
                      disabled={pending}
                      className={primaryClass}
                    >
                      {pending ? (
                        <>
                          <Spinner />
                          Sending…
                        </>
                      ) : (
                        "Send recovery code"
                      )}
                    </button>
                  </>
                )}
              </form>
            )}

            {/* ---------- reset password straight from a link ---------- */}
            {surface === "reset" && step !== "done" && (
              <form onSubmit={submitReset} className="space-y-4">
                {portal === "client" && <div>
                  <label className={labelClass}>Email or Phone</label>
                  <input
                    type="text"
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    placeholder="the contact on your account"
                    className={inputClass}
                  />
                </div>}
                {portal === "client" && <div>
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
            {surface === "verify" && portal !== "client" && step !== "done" && (
              <p className="text-sm text-slate-400">
                {pending ? "Checking the Firebase verification link…" : "Open the verification link from your Firebase email to continue."}
              </p>
            )}
            {surface === "verify" && portal === "client" && step !== "done" && (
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
                      ? "Password-reset instructions were sent."
                      : "Your password has been updated."}
                </p>
                <p className="text-xs text-slate-500 mb-5">
                  {surface === "verify"
                    ? portal === "client"
                      ? "You can now sign in and apply for a loan."
                      : "You can now sign in to the admin portal."
                    : surface === "forgot"
                      ? "Check your email for the link from Firebase."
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
            <p className="text-center text-sm text-slate-500 mt-5">
              Don&apos;t have an account?{" "}
              <Link
                to="/signup"
                className="text-emerald-400 hover:text-emerald-300 transition-colors font-medium"
              >
                Create one
              </Link>
            </p>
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
