import { useState } from "react"
import { Shield, Lock, Eye, EyeOff, AlertCircle, CheckCircle, Loader2, Clock, Search, Download, MapPin } from "lucide-react"
import { useAction, useApiData } from "../../hooks/useApi"
import { api, fetchBlob } from "../../services/api"
import { useAuth } from "../../contexts/AuthContext"

type ChangePasswordResult = {
  changed?: boolean
  pendingApproval?: boolean
  requestId?: string
}
type Activity = { action: string; category: string; severity: string; outcome: string; ipAddress?: string | null; deviceInfo?: string; createdAt: string }
type MyLocation = { location: { lat:number; lng:number; accuracy:number|null; district:string|null; sector:string|null; updatedAt:string|null } | null; sharing:boolean }

export default function ClientSecurity() {
  const { user, signedOutReason, idleLimitMs, clearSignedOutReason } = useAuth()
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showCurrent, setShowCurrent] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [mismatch, setMismatch] = useState("")
  const [result, setResult] = useState<ChangePasswordResult | null>(null)
  const activity = useApiData<Activity[]>('/api/v1/client/activity')
  const myLocation = useApiData<MyLocation>("/api/v1/location/me")
  const [activityQuery, setActivityQuery] = useState('')
  const exportActivity = async () => {
    const blob = await fetchBlob('/api/v1/client/activity/export')
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a'); link.href = url; link.download = 'my-account-activity.pdf'; link.click()
    URL.revokeObjectURL(url)
  }

  const changePassword = useAction<
    { currentPassword: string; newPassword: string },
    ChangePasswordResult
  >((body) =>
    api.post<ChangePasswordResult>("/api/v1/auth/change-password", body),
  )

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setMismatch("")
    setResult(null)

    if (newPassword !== confirmPassword) {
      setMismatch("The two new passwords do not match.")
      return
    }

    const response = await changePassword.execute({
      currentPassword,
      newPassword,
    })
    if (response) {
      setResult(response)
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
    }
  }

  const idleMinutes = Math.max(1, Math.round(idleLimitMs / 60_000))

  return (
    <div className="p-6 md:p-8 max-w-2xl mx-auto">
      <div className="mb-8">
        <h1 className="font-display text-3xl text-slate-100 mb-1">Security</h1>
        <p className="text-slate-500 text-sm">
          Manage your password and account security.
        </p>
      </div>

      {signedOutReason && (
        <div className="mb-5 flex items-start gap-3 p-4 bg-amber-500/10 border border-amber-500/30 rounded-xl text-sm text-amber-300">
          <Clock size={16} className="flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-medium">
              {signedOutReason === "idle"
                ? `Your previous session was ended after ${idleMinutes} minutes of inactivity.`
                : "You were signed out of your previous session."}
            </p>
            <p className="text-xs text-amber-200/80 mt-1">
              The server revokes idle sessions on its own — nothing you left
              unsent was saved.
            </p>
          </div>
          <button
            onClick={clearSignedOutReason}
            className="text-xs text-amber-300 hover:text-amber-200 underline flex-shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6 mb-5"
      >
        <div className="flex items-center gap-3 mb-5">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
            <Lock size={16} className="text-indigo-400" />
          </div>
          <h2 className="text-slate-200 font-semibold">Change Password</h2>
        </div>

        {changePassword.error && (
          <div className="mb-4 flex items-center gap-2.5 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-400">
            <AlertCircle size={15} className="flex-shrink-0" />
            {changePassword.error}
          </div>
        )}

        {result?.pendingApproval && (
          <div className="mb-4 flex items-start gap-3 p-4 bg-blue-500/10 border border-blue-500/30 rounded-xl text-sm text-blue-300">
            <Clock size={16} className="flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-slate-200">
                Awaiting security approval
              </p>
              <p className="mt-1 text-slate-400">
                Password changes on privileged accounts are not applied
                directly. A security administrator has been notified and must
                approve request{" "}
                <span className="font-mono text-xs">
                  {result.requestId ?? "—" }
                </span>{" "}
                before your password changes.
              </p>
            </div>
          </div>
        )}

        {result && !result.pendingApproval && result.changed && (
          <div className="mb-4 flex items-start gap-3 p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-sm text-emerald-400">
            <CheckCircle size={16} className="flex-shrink-0 mt-0.5" />
            <p>Your password has been updated.</p>
          </div>
        )}

        {mismatch && (
          <div className="mb-4 flex items-center gap-2.5 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-400">
            <AlertCircle size={15} className="flex-shrink-0" />
            {mismatch}
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">
              Current Password
            </label>
            <div className="relative">
              <input
                type={showCurrent ? "text" : "password"}
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-[#0d1626] border border-[#1e2d45] focus:border-indigo-500/50 rounded-xl px-4 py-2.5 pr-10 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors"
                required
              />
              <button
                type="button"
                onClick={() => setShowCurrent(!showCurrent)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
              >
                {showCurrent ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">
              New Password
            </label>
            <div className="relative">
              <input
                type={showNew ? "text" : "password"}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 characters"
                minLength={8}
                className="w-full bg-[#0d1626] border border-[#1e2d45] focus:border-indigo-500/50 rounded-xl px-4 py-2.5 pr-10 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors"
                required
              />
              <button
                type="button"
                onClick={() => setShowNew(!showNew)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
              >
                {showNew ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">
              Confirm New Password
            </label>
            <input
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repeat new password"
              className="w-full bg-[#0d1626] border border-[#1e2d45] focus:border-indigo-500/50 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors"
              required
            />
          </div>
          <button
            type="submit"
            disabled={changePassword.pending}
            className="bg-indigo-500 hover:bg-indigo-400 text-white px-5 py-2.5 rounded-xl text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {changePassword.pending && (
              <Loader2 size={14} className="animate-spin" />
            )}
            {changePassword.pending ? "Updating…" : "Update Password"}
          </button>
        </div>
      </form>

      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
            <Shield size={16} className="text-emerald-400" />
          </div>
          <h2 className="text-slate-200 font-semibold">Account Security</h2>
        </div>
        <div className="space-y-3 text-sm text-slate-400">
          <p>• Your session is ended automatically after {idleMinutes} minutes without activity.</p>
          <p>• Passwords are hashed and never stored in plain text.</p>
          <p>• Only your own data is accessible to your account.</p>
          {user?.role === "LOAN_ADMIN" && (
            <p>
              • As a loan administrator, your password change needs approval
              from a security administrator.
            </p>
          )}
          <p>
            • Contact support immediately if you suspect unauthorized access.
          </p>
        </div>
      </div>

      <section className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-5 md:p-6 space-y-3">
        <div className="flex items-center gap-3"><div className="grid h-9 w-9 place-items-center rounded-xl border border-emerald-500/20 bg-emerald-500/10"><MapPin size={16} className="text-emerald-400"/></div><div><h2 className="text-slate-200 font-semibold">My location record</h2><p className="mt-1 text-xs text-slate-500">Only you can view this record from your client account.</p></div></div>
        {myLocation.loading && <p className="text-sm text-slate-500">Loading your location…</p>}
        {myLocation.error && <p className="text-sm text-red-400">{myLocation.error}</p>}
        {!myLocation.loading && !myLocation.error && !myLocation.data?.location && <p className="text-sm text-slate-500">No GPS location has been recorded for this account yet.</p>}
        {myLocation.data?.location && <div className="rounded-xl border border-[#1e2d45] bg-[#0d1626] p-4">
          <p className="text-sm text-slate-200">{myLocation.data.location.district || "District unavailable"} · {myLocation.data.location.sector || "Sector unavailable"}</p>
          <p className="mt-1 break-all font-mono text-xs text-slate-400">{myLocation.data.location.lat.toFixed(6)}, {myLocation.data.location.lng.toFixed(6)}</p>
          <p className="mt-1 text-xs text-slate-500">{myLocation.data.location.accuracy != null ? "GPS accuracy ±" + Math.round(myLocation.data.location.accuracy) + " m · " : ""}{myLocation.data.location.updatedAt ? new Date(myLocation.data.location.updatedAt).toLocaleString() : "Time unavailable"}</p>
          <a href={"https://www.google.com/maps?q=" + myLocation.data.location.lat + "," + myLocation.data.location.lng} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-emerald-400 hover:text-emerald-300">View my location on map ↗</a>
          <p className="mt-2 text-[11px] text-slate-500">{myLocation.data.sharing ? "Live sharing is active while you are signed in." : "Showing your last recorded GPS location."}</p>
        </div>}
      </section>
      <section className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-slate-200 font-semibold">Account activity</h2><p className="text-xs text-slate-500 mt-1">Recent security and account events visible to you.</p></div><button onClick={() => void exportActivity()} className="inline-flex items-center gap-2 rounded-lg border border-[#1e2d45] px-3 py-2 text-sm text-slate-300 hover:border-emerald-500/50"><Download size={15}/> Export PDF</button></div>
        <label className="flex items-center gap-2 rounded-xl border border-[#1e2d45] bg-[#0d1626] px-3 py-2.5 text-slate-400"><Search size={15}/><input value={activityQuery} onChange={e => setActivityQuery(e.target.value)} placeholder="Search activity, result, or IP" className="w-full bg-transparent text-sm text-slate-200 outline-none placeholder:text-slate-600"/></label>
        {activity.error && <p className="text-sm text-red-400">{activity.error}</p>}
        <div className="divide-y divide-[#1e2d45]">{(activity.data ?? []).filter(row => `${row.action} ${row.category} ${row.outcome} ${row.ipAddress ?? ''} ${row.deviceInfo ?? ''}`.toLowerCase().includes(activityQuery.toLowerCase())).map((row, i) => <div key={`${row.createdAt}-${i}`} className="grid gap-1 py-3 sm:grid-cols-[1fr_auto] sm:items-center"><div><p className="text-sm text-slate-200">{row.action.replace(/_/g, ' ')}</p><p className="text-xs text-slate-500">{row.outcome} · {row.deviceInfo || 'Device unavailable'} · {row.ipAddress || 'IP unavailable'}</p></div><time className="text-xs text-slate-500">{new Date(row.createdAt).toLocaleString()}</time></div>)}</div>
        {activity.loading && <p className="text-sm text-slate-500">Loading activity…</p>}
        {!activity.loading && !activity.error && activity.data?.length === 0 && <p className="text-sm text-slate-500">No account activity recorded yet.</p>}
      </section>
    </div>
  )
}
