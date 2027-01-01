import { useRef, useState } from "react"
import { useAuth } from "../../contexts/AuthContext"
import { useAction } from "../../hooks/useApi"
import { newIdempotencyKey, mutate } from "../../services/api"
import type { ApiApplication, PaymentFrequency } from "../../types"
import {
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  AlertCircle,
  Loader2,
} from "lucide-react"

const repaymentOptions = [1, 2, 3, 4, 5, 6]

/** The server runs KYC and rejects the application itself when it fails. */
type KycResult = {
  verified: boolean
  provider: string
  reference: string
  message: string
}

type ApplicationBody = {
  fullName: string
  nationalId: string
  address?: string
  phone?: string
  email?: string
  amount: number
  repaymentPeriod: number
  paymentFrequency: PaymentFrequency
  purpose?: string
}

/** Returned in place of a server response when the write is parked offline. */
const QUEUED_SENTINEL = { queued: true } as unknown as ApplicationResponse

type ApplicationResponse = {
  application: ApiApplication
  kyc: KycResult
}

export default function ClientLoanApplication() {
  const { user } = useAuth()
  const [form, setForm] = useState({
    fullName: user?.fullName ?? "",
    nationalId: "",
    phone: user?.phone ?? "",
    email: user?.email ?? "",
    address: "",
    amount: "0",
    repaymentPeriod: "3",
    paymentFrequency: "MONTHLY" as PaymentFrequency,
    purpose: "",
  })
  const [result, setResult] = useState<ApplicationResponse | null>(null)
  const [formError, setFormError] = useState("")

  // A key minted up front means the server can answer a queued replay with the
  // application it already created instead of opening a second one.
  const keyRef = useRef<string>("")

  const submit = useAction<ApplicationBody, ApplicationResponse | null>(async (body) => {
    keyRef.current = newIdempotencyKey()
    const result = await mutate<ApplicationResponse>("/api/v1/client/applications", {
      method: "POST",
      body,
      idempotencyKey: keyRef.current,
      scope: "loan-application",
    })
    if (result.status === "sent") return result.data
    return null
  })

  const setField =
    (field: keyof typeof form) =>
    (
      event: React.ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >,
    ) => {
      const value = event.target.value
      setForm((previous) => ({ ...previous, [field]: value }))
    }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setResult(null)
    setFormError("")
    const requestedAmount = Number(form.amount)
    if (form.fullName.trim().length < 3) { setFormError("Enter your full name (at least 3 characters)."); return }
    if (!form.phone.trim() && !form.email.trim()) { setFormError("Provide the phone number or email registered to your account."); return }
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) { setFormError("Enter a valid email address."); return }
    if (!/^\d{16}$/.test(form.nationalId.trim())) { setFormError("National ID must contain exactly 16 digits."); return }
    if (!Number.isSafeInteger(requestedAmount) || requestedAmount <= 0) { setFormError("Requested amount must be a positive whole number of RWF."); return }
    if (![1,2,3,4,5,6].includes(Number(form.repaymentPeriod))) { setFormError("Choose a valid repayment period."); return }
    if (!["WEEKLY","BIWEEKLY","MONTHLY"].includes(form.paymentFrequency)) { setFormError("Choose a valid payment frequency."); return }

    const body: ApplicationBody = {
      fullName: form.fullName.trim(),
      nationalId: form.nationalId.trim(),
      amount: requestedAmount,
      repaymentPeriod: Number(form.repaymentPeriod),
      paymentFrequency: form.paymentFrequency,
    }
    // Optional fields are omitted rather than sent as empty strings, which the
    // server's validation would reject.
    const address = form.address.trim()
    if (address) body.address = address
    const phone = form.phone.trim()
    if (phone) body.phone = phone
    const email = form.email.trim()
    if (email) body.email = email
    const purpose = form.purpose.trim()
    if (purpose) body.purpose = purpose

    const response = await submit.execute(body)
    if (response) setResult(response)
    else if (keyRef.current) setResult(QUEUED_SENTINEL)
  }

  if (result) {
    if (result === QUEUED_SENTINEL) {
      return (
        <div className="mx-auto max-w-2xl p-6 md:p-8">
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-8 text-center">
            <p className="font-medium text-amber-300">Application saved on this device</p>
            <p className="mt-2 text-sm text-amber-200/80">
              You are offline. The application will be sent automatically as soon as the
              connection returns - it keeps the same idempotency key, so reconnecting cannot
              create a second application.
            </p>
            <button
              type="button"
              onClick={() => setResult(null)}
              className="mt-6 rounded-xl border border-amber-500/40 px-4 py-2 text-sm text-amber-200 hover:bg-amber-500/10"
            >
              Back to the form
            </button>
          </div>
        </div>
      )
    }

    const verified = result.kyc.verified
    return (
      <div className="mx-auto max-w-4xl p-6 md:p-8">
        <div
          className={`rounded-2xl border p-8 text-center ${
            verified
              ? "border-emerald-500/30 bg-emerald-500/10"
              : "border-red-500/30 bg-red-500/10"
          }`}
        >
          {verified ? (
            <CheckCircle2 className="mx-auto mb-4 text-emerald-400" size={32} />
          ) : (
            <AlertCircle className="mx-auto mb-4 text-red-400" size={32} />
          )}
          <h2 className="font-display text-2xl md:text-3xl text-white">
            {verified ? "Application submitted" : "Application auto-rejected"}
          </h2>
          <p className="mt-3 text-sm text-slate-300">
            {verified
              ? "Your identity check passed and the request is now pending review by the loan administrator. A repayment schedule is created only after approval."
              : `KYC did not pass: ${result.kyc.message}`}
          </p>
          <dl className="mt-5 text-sm text-slate-400 grid gap-1.5">
            <div className="flex items-center justify-center gap-2">
              <dt>Reference</dt>
              <dd className="font-mono text-slate-200">
                {result.application.reference}
              </dd>
            </div>
            <div className="flex items-center justify-center gap-2">
              <dt>Status</dt>
              <dd className="font-mono text-slate-200">
                {result.application.status}
              </dd>
            </div>
            <div className="flex items-center justify-center gap-2">
              <dt>KYC provider</dt>
              <dd className="font-mono text-slate-200">{result.kyc.provider}</dd>
            </div>
          </dl>
          <button
            onClick={() => {
              setResult(null)
              submit.reset()
            }}
            className="mt-6 inline-flex items-center gap-2 rounded-xl border border-[#1e2d45] bg-[#0d1626] px-5 py-2.5 text-sm text-slate-200 hover:border-emerald-500/50 transition-colors"
          >
            {verified ? "Back to the form" : "Correct my details and retry"}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-4xl p-6 md:p-8">
      <div className="mb-8">
        <p className="text-xs uppercase tracking-[0.2em] text-emerald-400">
          New application
        </p>
        <h1 className="mt-2 font-display text-3xl text-slate-100">
          Apply for a loan
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Submit details and loan requirements for review.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-2xl border border-[#1e2d45] bg-[#111827] p-6 md:p-8"
      >
        <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-4">
          <p className="flex items-center gap-2 text-sm text-blue-300 font-medium">
            <ShieldCheck size={16} /> Identity verification
          </p>
          <p className="mt-2 text-xs text-slate-400 leading-relaxed">
            Your full name and one registered contact must match the account you
            opened Speed Credit with — restate your registered phone number{" "}
            <span className="text-slate-200">or</span> email address below.
            Registered phone:{" "}
            <span className="font-mono text-slate-300">
              {user?.phone ?? "not on file"}
            </span>
            , registered email:{" "}
            <span className="font-mono text-slate-300">
              {user?.email ?? "not on file"}
            </span>
            .
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <label className="mb-2 block text-xs uppercase tracking-wider text-slate-500">
              Full name
            </label>
            <input
              required
              minLength={3}
              autoComplete="name"
              value={form.fullName}
              onChange={setField("fullName")}
              placeholder="Enter your full name"
              className="w-full rounded-xl border border-[#1e2d45] bg-[#0d1626] px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-500/50"
            />
          </div>
          <div>
            <label className="mb-2 block text-xs uppercase tracking-wider text-slate-500">
              National ID
            </label>
            <input
              required
              inputMode="numeric"
              pattern="[0-9]{16}"
              minLength={16}
              maxLength={16}
              value={form.nationalId}
              onChange={setField("nationalId")}
              placeholder="Enter your national ID"
              className="w-full rounded-xl border border-[#1e2d45] bg-[#0d1626] px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-500/50"
            />
          </div>
          <div>
            <label className="mb-2 block text-xs uppercase tracking-wider text-slate-500">
              Phone
            </label>
            <input
              type="tel"
              autoComplete="tel"
              value={form.phone}
              onChange={setField("phone")}
              placeholder="Enter your phone number"
              className="w-full rounded-xl border border-[#1e2d45] bg-[#0d1626] px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-500/50"
            />
            <p className="mt-1.5 text-xs text-slate-600">
              Must equal your registered number to pass KYC.
            </p>
          </div>
          <div>
            <label className="mb-2 block text-xs uppercase tracking-wider text-slate-500">
              Email
            </label>
            <input
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={setField("email")}
              placeholder="Enter your email address"
              className="w-full rounded-xl border border-[#1e2d45] bg-[#0d1626] px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-500/50"
            />
            <p className="mt-1.5 text-xs text-slate-600">
              Or use this instead of the phone number.
            </p>
          </div>
          <div className="md:col-span-2">
            <label className="mb-2 block text-xs uppercase tracking-wider text-slate-500">
              Address
            </label>
            <input
              value={form.address}
              onChange={setField("address")}
              placeholder="Enter your address"
              className="w-full rounded-xl border border-[#1e2d45] bg-[#0d1626] px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-500/50"
            />
          </div>
          <div>
            <label className="mb-2 block text-xs uppercase tracking-wider text-slate-500">
              Requested amount (RWF)
            </label>
            <input
              type="text"
              inputMode="numeric"
              required
              value={form.amount ? Number(form.amount).toLocaleString("en-RW") : ""}
              onChange={(event) => setForm((previous) => ({ ...previous, amount: event.target.value.replace(/\D/g, "") }))}
              placeholder="Enter requested amount"
              className="w-full rounded-xl border border-[#1e2d45] bg-[#0d1626] px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-500/50"
            />
          </div>
          <div>
            <label className="mb-2 block text-xs uppercase tracking-wider text-slate-500">
              Repayment period (months)
            </label>
            <select
              value={form.repaymentPeriod}
              onChange={setField("repaymentPeriod")}
              className="w-full rounded-xl border border-[#1e2d45] bg-[#0d1626] px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-500/50"
            >
              {repaymentOptions.map((option) => (
                <option key={option} value={String(option)}>
                  {option} months
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-2 block text-xs uppercase tracking-wider text-slate-500">
              Payment frequency
            </label>
            <select
              value={form.paymentFrequency}
              onChange={setField("paymentFrequency")}
              className="w-full rounded-xl border border-[#1e2d45] bg-[#0d1626] px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-500/50"
            >
              <option value="WEEKLY">Weekly</option>
              <option value="BIWEEKLY">Bi-weekly</option>
              <option value="MONTHLY">Monthly</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="mb-2 block text-xs uppercase tracking-wider text-slate-500">
              Purpose
            </label>
            <textarea
              value={form.purpose}
              onChange={setField("purpose")}
              placeholder="Describe the purpose of the loan, such as business expansion."
              rows={4}
              className="w-full resize-none rounded-xl border border-[#1e2d45] bg-[#0d1626] px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-500/50"
            />
          </div>
        </div>

        <p className="text-xs text-slate-600">
          No repayment schedule is calculated here — installments are generated
          by the loan administrator once your application is approved.
        </p>

        {formError && <p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">{formError}</p>}

        {submit.error && (
          <div className="flex items-center gap-2.5 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-400">
            <AlertCircle size={15} className="flex-shrink-0" />
            {submit.error}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submit.pending}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submit.pending ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <ArrowRight size={16} />
            )}
            {submit.pending ? "Submitting…" : "Submit application"}
          </button>
        </div>
      </form>
    </div>
  )
}
