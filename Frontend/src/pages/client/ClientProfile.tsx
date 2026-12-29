import { useState } from "react"
import { useAuth } from "../../contexts/AuthContext"
import { useAction, useApiData } from "../../hooks/useApi"
import { api } from "../../services/api"
import { ClientStatusBadge } from "../../components/ui/Badge"
import { formatDate } from "../../utils/format"
import type { UserRole, UserStatus } from "../../types"
import {
  User,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  Calendar,
  ShieldCheck,
  ShieldAlert,
  Loader2,
  AlertCircle,
  CheckCircle,
} from "lucide-react"

/** GET /client/profile returns more of the account than ApiUser does. */
interface ApiClientProfile {
  id: string
  fullName: string | null
  email: string | null
  phone: string | null
  nationalId: string | null
  address: string | null
  status: UserStatus
  role: UserRole
  emailVerified: boolean
  phoneVerified: boolean
  createdAt: string
  lastLoginAt: string | null
  firstLoginAt: string | null
  recoveryContacts: {
    id: string
    type: "EMAIL" | "PHONE"
    value: string
    verified: boolean
  }[]
}

type ContactResult = {
  contact: { id: string; type: string; value: string; verified: boolean }
  delivered: boolean
}

export default function ClientProfile() {
  const { refreshUser } = useAuth()
  const profile = useApiData<ApiClientProfile>("/api/v1/client/profile")

  const addContact = useAction<{ type: "EMAIL" | "PHONE"; value: string }, ContactResult>(
    (body) =>
      api.post<ContactResult>("/api/v1/client/profile/recovery-contact", body),
    () => void profile.reload(),
  )

  const verifyContact = useAction<{ value: string; code: string }, { verified: boolean }>(
    (body) =>
      api.post<{ verified: boolean }>(
        "/api/v1/client/recovery-contact/verify",
        body,
      ),
    () => void profile.reload(),
  )

  const [whatsappNumber, setWhatsappNumber] = useState("")\n  const [whatsappSaved, setWhatsappSaved] = useState(false)\n  const saveWhatsapp = useAction<{ whatsappNumber: string }, { whatsappNumber: string | null }>((body) => api.put("/api/v1/client/profile", body), () => { setWhatsappSaved(true); void profile.reload() })\n  const [contactType, setContactType] = useState<"EMAIL" | "PHONE">("EMAIL")
  const [contactValue, setContactValue] = useState("")
  const [code, setCode] = useState("")
  const [pendingVerification, setPendingVerification] = useState<string | null>(null)
  const [changeType, setChangeType] = useState<"EMAIL" | "PHONE">("EMAIL")
  const [changeValue, setChangeValue] = useState("")
  const [changeCode, setChangeCode] = useState("")
  const [contactChangePending, setContactChangePending] = useState(false)
  const [newContactVerificationPending, setNewContactVerificationPending] = useState(false)
  const [newContactCode, setNewContactCode] = useState("")
  const requestContactChange = useAction<{ type: "EMAIL" | "PHONE"; value: string }, { requested: boolean; verifiedVia: string }>((body) => api.post("/api/v1/client/profile/contact-change/request", body))
  const confirmContactChange = useAction<{ type: "EMAIL" | "PHONE"; value: string; code: string }, { changed: boolean }>((body) => api.post("/api/v1/client/profile/contact-change/confirm", body))
  const verifyChangedContact = useAction<{ type: "EMAIL" | "PHONE"; code: string }, { verified: boolean }>((body) => api.post("/api/v1/client/profile/contact-change/verify-new", body))

  if (profile.loading && !profile.data) {
    return (
      <div className="flex items-center gap-3 text-slate-400 text-sm py-16 justify-center">
        <Loader2 size={16} className="animate-spin" /> Loading your profile…
      </div>
    )
  }

  if (profile.error || !profile.data) {
    return (
      <div className="max-w-2xl mx-auto bg-[#111827] border border-red-500/30 rounded-2xl p-6 flex items-start gap-3">
        <AlertCircle size={18} className="text-red-400 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-slate-200 font-medium text-sm">
            Could not load your profile
          </p>
          <p className="text-slate-500 text-sm mt-1">
            {profile.error ?? "No profile on file for this account."}
          </p>
          <button
            onClick={() => void profile.reload()}
            className="mt-3 text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
          >
            Try again
          </button>
        </div>
      </div>
    )
  }

  const user = profile.data
  const nameInitial = user.fullName?.trim().charAt(0) ?? user.email?.charAt(0) ?? user.phone?.charAt(0) ?? "S"

  const handleAddContact = async (event: React.FormEvent) => {
    event.preventDefault()
    const result = await addContact.execute(
      { type: contactType, value: contactValue.trim() },
      "A verification code was sent to this contact.",
    )
    if (result) {
      setPendingVerification(result.contact.value)
      setCode("")
      setContactValue("")
    }
  }

  const handleVerify = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!pendingVerification) return
    const result = await verifyContact.execute(
      { value: pendingVerification, code: code.trim() },
      "Recovery contact verified.",
    )
    if (result?.verified) {
      setPendingVerification(null)
      setCode("")
    }
  }

  const handleRequestPrimaryContactChange = async (event: React.FormEvent) => {
    event.preventDefault()
    const result = await requestContactChange.execute({ type: changeType, value: changeValue.trim() }, "A verification code was sent to your existing contact.")
    if (result) { setContactChangePending(true); setChangeCode("") }
  }
  const handleConfirmPrimaryContactChange = async (event: React.FormEvent) => {
    event.preventDefault()
    const result = await confirmContactChange.execute({ type: changeType, value: changeValue.trim(), code: changeCode.trim() }, "Contact updated. Verify the new contact to restore its verified status.")
    if (result) { setContactChangePending(false); setChangeCode(""); setNewContactCode(""); setNewContactVerificationPending(true); await profile.reload(); await refreshUser() }
  }

  const handleVerifyChangedContact = async (event: React.FormEvent) => {
    event.preventDefault()
    const result = await verifyChangedContact.execute({ type: changeType, code: newContactCode.trim() }, "New contact verified.")
    if (result) { setNewContactVerificationPending(false); setChangeValue(""); setNewContactCode(""); await profile.reload(); await refreshUser() }
  }

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <div>
        <h1 className="font-display text-2xl md:text-3xl text-slate-100 mb-1">
          My Profile
        </h1>
        <p className="text-slate-500 text-sm">
          Your personal information on file.
        </p>
      </div>

      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden mb-5">
        <div className="p-4 md:p-6 border-b border-[#1e2d45] flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-2xl font-display text-blue-400">
            {nameInitial}
          </div>
          <div>
            <h2 className="text-slate-100 font-semibold text-lg">
              {user.fullName ?? "Unnamed account"}
            </h2>
            <p className="text-slate-500 text-sm">
              {user.email ?? user.phone ?? "No contact on file"}
            </p>
            <div className="mt-1">
              <ClientStatusBadge status={user.status} />
            </div>
          </div>
        </div>

        <div className="p-4 md:p-6 space-y-0">
          {[
            { icon: User, label: "Full Name", value: user.fullName ?? "—" },
            {
              icon: CreditCard,
              label: "National ID",
              value: user.nationalId ?? "—",
            },
            { icon: Phone, label: "Phone Number", value: user.phone ?? "—" },
            { icon: Mail, label: "Email Address", value: user.email ?? "—" },
            { icon: MapPin, label: "Address", value: user.address ?? "—" },
            {
              icon: Calendar,
              label: "Member Since",
              value: formatDate(user.createdAt),
            },
          ].map(({ icon: Icon, label, value }) => (
            <div
              key={label}
              className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-3.5 border-b border-[#1e2d45] last:border-0"
            >
              <div className="flex items-center gap-3">
                <Icon size={15} className="text-slate-600 flex-shrink-0" />
                <span className="text-sm text-slate-500">{label}</span>
              </div>
              <span className="text-sm text-slate-200 text-right sm:text-left">
                {value}
              </span>
            </div>
          ))}
        </div>
      </div>

      <form onSubmit={(event) => { event.preventDefault(); void saveWhatsapp.execute({ whatsappNumber: whatsappNumber.trim() }) }} className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-4 md:p-6 space-y-3">
        <div>
          <h2 className="text-slate-200 font-semibold">WhatsApp feedback number</h2>
          <p className="mt-1 text-xs text-slate-500">Save the number you use on WhatsApp. It stays in your account until you update it and is used for feedback conversations only.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <input value={whatsappNumber || user.whatsappNumber || ""} onChange={(event) => { setWhatsappNumber(event.target.value); setWhatsappSaved(false) }} placeholder="+2507XXXXXXXX" inputMode="tel" className="flex-1 bg-[#0d1626] border border-[#1e2d45] rounded-xl px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-500/50" />
          <button type="submit" disabled={saveWhatsapp.pending || !(whatsappNumber || user.whatsappNumber)} className="rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50">{saveWhatsapp.pending ? "Saving…" : "Save number"}</button>
        </div>
        {saveWhatsapp.error && <p role="alert" className="text-xs text-red-300">{saveWhatsapp.error}</p>}
        {whatsappSaved && <p className="text-xs text-emerald-400">WhatsApp number saved to your account.</p>}
      </form>

      {/* Verification state */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-4 md:p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
            <ShieldCheck size={16} className="text-emerald-400" />
          </div>
          <h2 className="text-slate-200 font-semibold">Verification Status</h2>
        </div>

        <div className="space-y-2 text-sm">
          <div className="flex items-center justify-between gap-3 py-2 border-b border-[#1e2d45]">
            <span className="text-slate-400">Email</span>
            <span
              className={`flex items-center gap-1.5 ${
                user.emailVerified ? "text-emerald-400" : "text-amber-400"
              }`}
            >
              {user.emailVerified ? (
                <CheckCircle size={13} />
              ) : (
                <ShieldAlert size={13} />
              )}
              {user.email ? user.email : "No email on file"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 py-2 border-b border-[#1e2d45]">
            <span className="text-slate-400">Phone</span>
            <span
              className={`flex items-center gap-1.5 ${
                user.phoneVerified ? "text-emerald-400" : "text-amber-400"
              }`}
            >
              {user.phoneVerified ? (
                <CheckCircle size={13} />
              ) : (
                <ShieldAlert size={13} />
              )}
              {user.phone ? user.phone : "No phone on file"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 py-2">
            <span className="text-slate-400">Account status</span>
            <span className="text-slate-300 font-mono text-xs">
              {user.status}
            </span>
          </div>
        </div>

        <div className="mt-4">
          <p className="text-xs uppercase tracking-wider text-slate-500 mb-2">
            Recovery contacts
          </p>
          {user.recoveryContacts.length === 0 ? (
            <p className="text-sm text-slate-500">
              None added yet. A verified recovery contact is what password reset
              can send a code to.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {user.recoveryContacts.map((contact) => (
                <li
                  key={contact.id}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <span className="text-slate-300 font-mono truncate">
                    {contact.value}
                  </span>
                  <span
                    className={
                      contact.verified
                        ? "text-emerald-400 flex items-center gap-1 text-xs"
                        : "text-amber-400 flex items-center gap-1 text-xs"
                    }
                  >
                    {contact.verified ? (
                      <CheckCircle size={12} />
                    ) : (
                      <AlertCircle size={12} />
                    )}
                    {contact.type === "EMAIL" ? "Email" : "Phone"} ·{" "}
                    {contact.verified ? "verified" : "pending"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <form onSubmit={handleAddContact} className="mt-5 space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <select
              value={contactType}
              onChange={(e) =>
                setContactType(e.target.value as "EMAIL" | "PHONE")
              }
              className="sm:w-32 bg-[#0d1626] border border-[#1e2d45] rounded-xl px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-500/50"
            >
              <option value="EMAIL">Email</option>
              <option value="PHONE">Phone</option>
            </select>
            <input
              value={contactValue}
              onChange={(e) => setContactValue(e.target.value)}
              placeholder={contactType === "EMAIL" ? "you@example.rw" : "+250 7…"}
              className="flex-1 bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-500/50"
              required
            />
            <button
              type="submit"
              disabled={addContact.pending}
              className="px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm hover:bg-emerald-500/20 transition-colors disabled:opacity-50 flex items-center gap-2 justify-center"
            >
              {addContact.pending && <Loader2 size={13} className="animate-spin" />}
              Send code
            </button>
          </div>
          {addContact.error && (
            <p className="text-xs text-red-400 flex items-center gap-1.5">
              <AlertCircle size={12} /> {addContact.error}
            </p>
          )}
          {addContact.message && (
            <p className="text-xs text-emerald-400 flex items-center gap-1.5">
              <CheckCircle size={12} /> {addContact.message}
            </p>
          )}
        </form>

        {pendingVerification && (
          <form
            onSubmit={handleVerify}
            className="mt-4 p-4 bg-[#0d1626] border border-[#1e2d45] rounded-xl space-y-3"
          >
            <p className="text-sm text-slate-300">
              Enter the code sent to{" "}
              <span className="font-mono text-emerald-400">
                {pendingVerification}
              </span>
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Verification code"
                className="flex-1 bg-[#0b1120] border border-[#1e2d45] rounded-xl px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-500/50"
                required
              />
              <button
                type="submit"
                disabled={verifyContact.pending}
                className="px-4 py-2.5 rounded-xl bg-emerald-500 text-white text-sm hover:bg-emerald-400 transition-colors disabled:opacity-50 flex items-center gap-2 justify-center"
              >
                {verifyContact.pending && (
                  <Loader2 size={13} className="animate-spin" />
                )}
                Verify
              </button>
            </div>
            {verifyContact.error && (
              <p className="text-xs text-red-400 flex items-center gap-1.5">
                <AlertCircle size={12} /> {verifyContact.error}
              </p>
            )}
            {verifyContact.message && verifyContact.error === null && (
              <p className="text-xs text-emerald-400 flex items-center gap-1.5">
                <CheckCircle size={12} /> {verifyContact.message}
              </p>
            )}
            <button
              type="button"
              onClick={() => setPendingVerification(null)}
              className="text-xs text-slate-500 hover:text-slate-300"
            >
              Cancel
            </button>
          </form>
        )}
      </div>

      <section className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-4 md:p-6">
        <h2 className="text-slate-200 font-semibold">Change email or phone</h2>
        <p className="text-xs text-slate-500 mt-1">We send the verification code to your existing contact: changing email uses your current phone, and changing phone uses your current email.</p>
        <form onSubmit={handleRequestPrimaryContactChange} className="mt-4 flex flex-col sm:flex-row gap-3">
          <select value={changeType} onChange={e => setChangeType(e.target.value as "EMAIL" | "PHONE")} className="sm:w-32 bg-[#0d1626] border border-[#1e2d45] rounded-xl px-3 py-2.5 text-sm text-slate-200"><option value="EMAIL">Email</option><option value="PHONE">Phone</option></select>
          <input required type={changeType === "EMAIL" ? "email" : "tel"} value={changeValue} onChange={e => setChangeValue(e.target.value)} placeholder={changeType === "EMAIL" ? "new@example.rw" : "+250 7…"} className="flex-1 bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 text-sm text-slate-200"/>
          <button disabled={requestContactChange.pending || contactChangePending} className="px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm disabled:opacity-50">Send code</button>
        </form>
        {requestContactChange.error && <p className="text-xs text-red-400 mt-2">{requestContactChange.error}</p>}
        {requestContactChange.message && <p className="text-xs text-emerald-400 mt-2">{requestContactChange.message}</p>}
        {contactChangePending && <form onSubmit={handleConfirmPrimaryContactChange} className="mt-3 flex flex-col sm:flex-row gap-3"><input required inputMode="numeric" maxLength={10} value={changeCode} onChange={e => setChangeCode(e.target.value)} placeholder="Code from existing contact" className="flex-1 bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 text-sm text-slate-200"/><button disabled={confirmContactChange.pending} className="px-4 py-2.5 rounded-xl bg-emerald-500 text-white text-sm disabled:opacity-50">Verify and update</button>{confirmContactChange.error && <p className="text-xs text-red-400">{confirmContactChange.error}</p>}</form>}
        {newContactVerificationPending && <form onSubmit={handleVerifyChangedContact} className="mt-3 space-y-2"><p className="text-xs text-slate-400">We sent a verification code to your new contact. Enter it to finish verifying the account contact.</p><div className="flex flex-col sm:flex-row gap-3"><input required inputMode="numeric" maxLength={10} value={newContactCode} onChange={e => setNewContactCode(e.target.value)} placeholder="Code sent to new contact" className="flex-1 bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 text-sm text-slate-200"/><button disabled={verifyChangedContact.pending} className="px-4 py-2.5 rounded-xl bg-emerald-500 text-white text-sm disabled:opacity-50">Verify new contact</button></div>{verifyChangedContact.error && <p className="text-xs text-red-400">{verifyChangedContact.error}</p>}</form>}
      </section>

      <p className="text-xs text-slate-600 text-center">
        For corrections to identity details, contact support at info@speedcredit.rw. Email and phone changes can be requested above.
      </p>
    </div>
  )
}
