import { useEffect, useState } from "react"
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

type EditableProfile = {
  fullName?: string
  nationalId?: string
  address?: string
}

type ProfileFormValues = {
  fullName: string
  nationalId: string
  address: string
}

type ContactResult = {
  contact: { id: string; type: string; value: string; verified: boolean }
  delivered: boolean
}

export default function ClientProfile() {
  const { refreshUser } = useAuth()
  const profile = useApiData<ApiClientProfile>("/api/v1/client/profile")

  const [form, setForm] = useState<ProfileFormValues>({
    fullName: "",
    nationalId: "",
    address: "",
  })

  useEffect(() => {
    if (!profile.data) return
    setForm({
      fullName: profile.data.fullName ?? "",
      nationalId: profile.data.nationalId ?? "",
      address: profile.data.address ?? "",
    })
  }, [profile.data])

  const save = useAction<EditableProfile, ApiClientProfile>((body) =>
    api.put<ApiClientProfile>("/api/v1/client/profile", body),
  )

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

  const [contactType, setContactType] = useState<"EMAIL" | "PHONE">("EMAIL")
  const [contactValue, setContactValue] = useState("")
  const [code, setCode] = useState("")
  const [pendingVerification, setPendingVerification] = useState<string | null>(null)
  const [saveHint, setSaveHint] = useState<string | null>(null)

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

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault()
    // The server validates each optional field with a minimum length, so blank
    // values are left out of the request instead of being sent as empty strings.
    const body: EditableProfile = {}
    const fullName = form.fullName.trim()
    const nationalId = form.nationalId.trim()
    const address = form.address.trim()
    if (fullName.length >= 2 && fullName !== (user.fullName ?? "")) body.fullName = fullName
    if (nationalId.length >= 5 && nationalId !== (user.nationalId ?? "")) body.nationalId = nationalId
    if (address.length >= 3 && address !== (user.address ?? "")) body.address = address

    if (Object.keys(body).length === 0) {
      setSaveHint("Nothing to save — make a change first.")
      return
    }

    const updated = await save.execute(body, "Profile updated.")
    if (updated) {
      setSaveHint(null)
      await profile.reload()
      await refreshUser()
    }
  }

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

      {/* Editable details */}
      <form
        onSubmit={handleSave}
        className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-4 md:p-6 space-y-4"
      >
        <h2 className="text-slate-200 font-semibold">Update My Details</h2>
        <p className="text-xs text-slate-500">
          Your email and phone are managed by support so they stay tied to your
          verified identity. Everything else you can edit here.
        </p>

        <div className="space-y-3">
          <div>
            <label className="mb-1.5 block text-xs uppercase tracking-wider text-slate-500">
              Full name
            </label>
            <input
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-500/50"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs uppercase tracking-wider text-slate-500">
              National ID
            </label>
            <input
              value={form.nationalId}
              onChange={(e) => setForm({ ...form, nationalId: e.target.value })}
              className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-500/50"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs uppercase tracking-wider text-slate-500">
              Address
            </label>
            <input
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full bg-[#0d1626] border border-[#1e2d45] rounded-xl px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-500/50"
            />
          </div>
        </div>

        {saveHint && (
          <p className="text-xs text-amber-400 flex items-center gap-1.5">
            <AlertCircle size={12} /> {saveHint}
          </p>
        )}
        {save.error && (
          <p className="text-xs text-red-400 flex items-center gap-1.5">
            <AlertCircle size={12} /> {save.error}
          </p>
        )}
        {save.message && (
          <p className="text-xs text-emerald-400 flex items-center gap-1.5">
            <CheckCircle size={12} /> {save.message}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={save.pending}
            className="px-5 py-2.5 rounded-xl bg-emerald-500 text-white text-sm font-medium hover:bg-emerald-400 transition-colors disabled:opacity-50 flex items-center gap-2"
          >
            {save.pending && <Loader2 size={13} className="animate-spin" />}
            Save changes
          </button>
        </div>
      </form>

      <p className="text-xs text-slate-600 text-center">
        To update your information, please contact support at
        info@speedcredit.rw
      </p>
    </div>
  )
}
