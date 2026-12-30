import { useState } from "react"
import { Link } from "react-router"
import {
  Wallet,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle,
  ArrowLeft,
} from "lucide-react"
import { API_BASE_URL, ApiError, publicApi } from "../../services/api"
import type { ApiUser } from "../../types"
import { registerAndVerify, resendVerificationEmail } from "../../services/firebaseAuth"

const inputClass =
  "w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors"
const labelClass =
  "text-xs text-slate-500 uppercase tracking-wider block mb-1.5"
const primaryClass =
  "w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-white py-2.5 rounded-xl text-sm font-medium transition-all mt-2 flex items-center justify-center gap-2"

type RegisterResponse = {
  user: ApiUser
  verificationRequired: false
}

/** Client signup codes are paused, so signup moves directly to completion. */
type Step = "form" | "verify" | "done"

function describeError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message
  const message = error instanceof Error ? error.message : ""
  if (/failed to fetch|networkerror|load failed|err_/i.test(message)) {
    return `Cannot reach the Speed Credit API at ${API_BASE_URL}. Check that the backend is running.`
  }
  return message || fallback
}

export default function SignupPage() {
  const [step, setStep] = useState<Step>("form")
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
    terms: false,
  })
  const [showPw, setShowPw] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({
      ...f,
      [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value,
    }))

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const email = form.email.trim()
    const phone = form.phone.trim()
    if (!form.fullName.trim() || !email) {
      setError(
        "Please enter your full name, email address and password.",
      )
      return
    }
    if (form.password.length < 8) {
      setError("Password must be at least 8 characters.")
      return
    }
    if (form.password !== form.confirmPassword) {
      setError("Passwords do not match.")
      return
    }
    if (!form.terms) {
      setError("You must accept the Terms of Service.")
      return
    }

    setPending(true)
    try {
      const firebaseRegistration = await registerAndVerify(email, form.password)
      await publicApi.post<RegisterResponse>(
        "/api/v1/auth/register",
        {
          fullName: form.fullName.trim(),
          password: form.password,
          ...(email ? { email } : {}),
          ...(phone ? { phone } : {}),
        },
      )
      setStep("verify")
      if (!firebaseRegistration.verificationEmailSent) {
        setError("Your account was created, but Firebase could not send the verification email. Use Resend verification email below.")
      }
    } catch (cause) {
      setError(describeError(cause, "Could not create your account."))
    } finally {
      setPending(false)
    }
  }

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
      <div className="flex-1 flex items-center justify-center px-6 py-8">
        <div className="w-full max-w-md">
          <div className="text-center mb-7">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500 flex items-center justify-center mx-auto mb-3">
              <Wallet size={20} className="text-white" />
            </div>
            <h1 className="font-display text-3xl text-slate-100 mb-1">
              {step === "form"
                ? "Create Account"
                : "Account created"}
            </h1>
            <p className="text-sm text-slate-500">
              {step === "form"
                ? "Join SpeedCredit to manage your loans"
                : "Your account is active and ready to use"}
            </p>
          </div>

          <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-7">
            {error && (
              <div className="mb-4 flex items-start gap-2.5 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-400">
                <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />
                {error}
              </div>
            )}

            {step === "form" && (
              <form onSubmit={submitForm} className="space-y-4">
                {[
                  {
                    key: "fullName",
                    label: "Full Name",
                    type: "text",
                    placeholder: "Jean Claude Habimana",
                  },
                  {
                    key: "email",
                    label: "Email Address",
                    type: "email",
                    placeholder: "you@example.rw",
                  },
                  {
                    key: "phone",
                    label: "Phone Number (optional)",
                    type: "tel",
                    placeholder: "+250788000000",
                  },
                ].map(({ key, label, type, placeholder }) => (
                  <div key={key}>
                    <label className={labelClass}>{label}</label>
                    <input
                      type={type}
                      value={(form as Record<string, unknown>)[key] as string}
                      onChange={set(key)}
                      placeholder={placeholder}
                      autoComplete={
                        key === "email"
                          ? "email"
                          : key === "phone"
                            ? "tel"
                            : "name"
                      }
                      className={inputClass}
                    />
                  </div>
                ))}

                <p className="text-[11px] text-slate-600 -mt-1">
                  A valid email address is required. We will send a verification link before allowing sign-in.
                </p>

                <div>
                  <label className={labelClass}>Password</label>
                  <div className="relative">
                    <input
                      type={showPw ? "text" : "password"}
                      value={form.password}
                      onChange={set("password")}
                      placeholder="Min 8 characters"
                      autoComplete="new-password"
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
                </div>

                <div>
                  <label className={labelClass}>Confirm Password</label>
                  <input
                    type="password"
                    value={form.confirmPassword}
                    onChange={set("confirmPassword")}
                    placeholder="Repeat password"
                    autoComplete="new-password"
                    className={inputClass}
                  />
                </div>

                <label className="flex items-start gap-3 cursor-pointer group">
                  <input
                    type="checkbox"
                    checked={form.terms}
                    onChange={set("terms")}
                    className="mt-0.5 w-4 h-4 rounded accent-emerald-500"
                  />
                  <span className="text-xs text-slate-500 leading-relaxed">
                    I agree to the{" "}
                    <a
                      href="#"
                      className="text-emerald-400 hover:text-emerald-300"
                    >
                      Terms of Service
                    </a>{" "}
                    and{" "}
                    <a
                      href="#"
                      className="text-emerald-400 hover:text-emerald-300"
                    >
                      Privacy Policy
                    </a>
                    .
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={pending}
                  className={primaryClass}
                >
                  {pending ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      Creating account…
                    </>
                  ) : (
                    "Create Account"
                  )}
                </button>
              </form>
            )}

            {step === "verify" && (
              <div className="text-center">
                <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto mb-5">
                  <CheckCircle size={28} className="text-emerald-400" />
                </div>
                <p className="text-sm text-slate-300 mb-2">Check your email to verify your account.</p>
                <p className="text-xs text-slate-500 mb-5">
                  Open the verification link sent to {form.email}. You must verify this address before signing in.
                </p>
                <button type="button" disabled={pending} onClick={async () => {
                  setPending(true); setError(null)
                  try { await resendVerificationEmail(); setError("A new verification link has been sent.") }
                  catch (cause) { setError(describeError(cause, "Could not resend verification email.")) }
                  finally { setPending(false) }
                }} className={primaryClass}>Resend verification email</button>
                <Link to="/login" className={primaryClass}>Go to sign in</Link>
              </div>
            )}

            {step === "done" && (
              <div className="text-center">
                <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto mb-5">
                  <CheckCircle size={28} className="text-emerald-400" />
                </div>
                <p className="text-sm text-slate-300 mb-1.5">
                  Your account is ready.
                </p>
                <p className="text-xs text-slate-500 mb-5">
                  Sign in to complete your profile and apply for a loan.
                </p>
                <Link to="/login" className={primaryClass}>
                  Go to sign in
                </Link>
              </div>
            )}
          </div>

          <p className="text-center text-sm text-slate-500 mt-5">
            Already have an account?{" "}
            <Link
              to="/login"
              className="text-emerald-400 hover:text-emerald-300 transition-colors font-medium"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
