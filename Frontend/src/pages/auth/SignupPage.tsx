import { useState } from "react"
import { Link } from "react-router"
import {
  Wallet,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle,
  ArrowLeft,
  ShieldQuestion,
} from "lucide-react"
import { API_BASE_URL, ApiError, publicApi } from "../../services/api"
import type { ApiUser } from "../../types"

const inputClass =
  "w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors"
const labelClass =
  "text-xs text-slate-500 uppercase tracking-wider block mb-1.5"
const primaryClass =
  "w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-white py-2.5 rounded-xl text-sm font-medium transition-all mt-2 flex items-center justify-center gap-2"

type Verification = {
  target: string
  channel: string
  delivered: boolean
  expiresAt: string
}

type RegisterResponse = {
  user: ApiUser
  verification: Verification
}

/** Step 1 is the form, step 2 is the code the server just delivered. */
type Step = "form" | "code" | "done"

function describeError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message
  const message = error instanceof Error ? error.message : ""
  if (/failed to fetch|networkerror|load failed|err_/i.test(message)) {
    return `Cannot reach the Speed Credit API at ${API_BASE_URL}. Check that the backend is running.`
  }
  return message || fallback
}

function channelLabel(channel: string): string {
  return channel === "WHATSAPP"
    ? "WhatsApp"
    : channel === "SMS"
      ? "SMS"
      : "email"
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
  const [verification, setVerification] = useState<Verification | null>(null)
  const [code, setCode] = useState("")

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
    if (!form.fullName.trim() || (!email && !phone)) {
      setError(
        "Please fill in all required fields (Full name, Email or Phone, Password).",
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
      const result = await publicApi.post<RegisterResponse>(
        "/api/v1/auth/register",
        {
          fullName: form.fullName.trim(),
          password: form.password,
          ...(email ? { email } : {}),
          ...(phone ? { phone } : {}),
        },
      )
      setVerification(result.verification)
      setCode("")
      setStep("code")
    } catch (cause) {
      setError(describeError(cause, "Could not create your account."))
    } finally {
      setPending(false)
    }
  }

  const submitCode = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!verification) {
      setStep("form")
      return
    }
    if (!/^\d{4,10}$/.test(code)) {
      setError("Enter the code exactly as it was delivered.")
      return
    }
    setPending(true)
    try {
      await publicApi.post("/api/v1/auth/verify", {
        target: verification.target,
        code,
      })
      setStep("done")
    } catch (cause) {
      setError(describeError(cause, "Could not verify this code."))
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
                : step === "code"
                  ? "Confirm it is you"
                  : "Account verified"}
            </h1>
            <p className="text-sm text-slate-500">
              {step === "form"
                ? "Join SpeedCredit to manage your loans"
                : step === "code"
                  ? "Enter the verification code we just sent"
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
                    label: "Email Address (optional)",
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
                  At least one of email or phone is required — it is both your
                  sign-in contact and where your verification code goes.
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

            {step === "code" && verification && (
              <form onSubmit={submitCode} className="space-y-4">
                <div className="flex items-start gap-2.5 px-4 py-3 bg-blue-500/10 border border-blue-500/30 rounded-xl text-sm text-blue-300">
                  <ShieldQuestion size={15} className="mt-0.5 flex-shrink-0" />
                  <div className="space-y-1">
                    <p>
                      A 6-digit code was sent by{" "}
                      <strong className="font-semibold text-blue-200">
                        {channelLabel(verification.channel)}
                      </strong>{" "}
                      to{" "}
                      <span className="font-mono">{verification.target}</span>.
                    </p>
                    <p className="text-xs text-blue-400/80">
                      It expires at{" "}
                      {new Date(verification.expiresAt).toLocaleTimeString(
                        "en-RW",
                        {
                          hour: "2-digit",
                          minute: "2-digit",
                        },
                      )}
                      .
                    </p>
                    {!verification.delivered && (
                      <p className="text-xs text-amber-300">
                        The messaging provider did not confirm delivery, so the
                        code may only appear in the server log for this
                        environment.
                      </p>
                    )}
                  </div>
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
                  disabled={pending || code.length < 4}
                  className={primaryClass}
                >
                  {pending ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      Verifying…
                    </>
                  ) : (
                    "Verify account"
                  )}
                </button>

                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Until the code is confirmed your account stays PENDING: you
                  cannot sign in or apply for a loan. You can finish this later
                  on the{" "}
                  <Link
                    to="/verify"
                    className="text-emerald-400 hover:text-emerald-300"
                  >
                    verification page
                  </Link>
                  .
                </p>
              </form>
            )}

            {step === "done" && (
              <div className="text-center">
                <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto mb-5">
                  <CheckCircle size={28} className="text-emerald-400" />
                </div>
                <p className="text-sm text-slate-300 mb-1.5">
                  Your account is verified.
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
