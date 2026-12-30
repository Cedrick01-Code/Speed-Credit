import { useState } from "react"
import { useAuth } from "../../contexts/AuthContext"
import { useAction } from "../../hooks/useApi"
import { api } from "../../services/api"
import {
  KeyRound,
  Clock,
  ShieldCheck,
  AlertCircle,
  Loader2,
  CheckCircle2,
  XCircle,
} from "lucide-react"
import { getApps } from "firebase/app"
import { getAuth } from "firebase/auth"
import AdminMfaSetup from "../auth/AdminMfaSetup"

/** POST /api/v1/auth/change-password — either applied or queued for security approval. */
type ChangePasswordResult = { changed?: boolean; pendingApproval?: boolean; requestId?: string }

export default function AdminSettings() {
  const { user, signedOutReason, idleLimitMs, clearSignedOutReason } = useAuth()
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [result, setResult] = useState<ChangePasswordResult | null>(null)

  const fieldClass =
    "w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors"
  const labelClass = "text-xs text-slate-500 uppercase tracking-wider block mb-1.5"

  const change = useAction<undefined, ChangePasswordResult>(
    () =>
      api.post<ChangePasswordResult>("/api/v1/auth/change-password", {
        currentPassword,
        newPassword,
      }),
    (response) => {
      setResult(response)
      setCurrentPassword("")
      setNewPassword("")
    },
  )

  const ready = currentPassword.length > 0 && newPassword.length >= 8
  const firebaseAdminUser = getApps().length > 0 ? getAuth().currentUser : null

  return (
    <div className="p-6 md:p-8 max-w-3xl mx-auto">
      <div className="mb-8">
        <h1 className="font-display text-3xl text-slate-100 mb-1">Settings</h1>
        <p className="text-slate-500 text-sm">
          Account security for this session. Interest, penalty and notification rules are set by the server and
          captured per loan at approval time, so they are not editable here.
        </p>
      </div>

      {/* Change password */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6 mb-5">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
            <KeyRound size={16} className="text-emerald-400" />
          </div>
          <div>
            <h2 className="text-slate-200 font-semibold">Change password</h2>
            <p className="text-xs text-slate-500">Minimum 8 characters for the new password.</p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label className={labelClass}>Current password</label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => {
                setCurrentPassword(e.target.value)
                setResult(null)
              }}
              autoComplete="current-password"
              className={fieldClass}
            />
          </div>
          <div>
            <label className={labelClass}>New password</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value)
                setResult(null)
              }}
              autoComplete="new-password"
              className={fieldClass}
            />
            {newPassword.length > 0 && newPassword.length < 8 && (
              <p className="text-xs text-amber-400 mt-1.5">At least 8 characters are required.</p>
            )}
          </div>

          {change.error && (
            <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-400 flex items-start gap-2">
              <XCircle size={15} className="mt-0.5 flex-shrink-0" />
              <span>{change.error}</span>
            </div>
          )}

          {result?.pendingApproval && (
            <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-xl text-sm text-amber-400 space-y-1">
              <p className="flex items-center gap-2 font-medium">
                <AlertCircle size={15} /> Change pending approval — not applied yet
              </p>
              <p className="text-xs text-amber-300/80">
                A {user?.role === "LOAN_ADMIN" ? "loan-admin" : "admin"} password change needs a security
                administrator to approve it
                {result.requestId ? ` (request ${result.requestId}).` : "."} Your current password is still the one
                that works, and the new one is not stored: you will re-enter it during approval.
              </p>
            </div>
          )}

          {result?.changed && (
            <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-sm text-emerald-400 flex items-start gap-2">
              <CheckCircle2 size={15} className="mt-0.5 flex-shrink-0" />
              <span>Your password has been changed.</span>
            </div>
          )}

          <button
            onClick={() => void change.execute(undefined)}
            disabled={!ready || change.pending}
            className="w-full flex items-center justify-center gap-2 px-6 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-white text-sm rounded-xl transition-colors font-medium disabled:opacity-50"
          >
            {change.pending ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
            Change password
          </button>
        </div>
      </div>

      {/* Session */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6 mb-5">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
            <ShieldCheck size={16} className="text-indigo-400" />
          </div>
          <div>
            <h2 className="text-slate-200 font-semibold">This session</h2>
            <p className="text-xs text-slate-500">Reported by the server for the signed-in account.</p>
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-4 text-sm">
          <div className="p-4 bg-[#0d1626] border border-[#1e2d45] rounded-xl">
            <p className="text-xs text-slate-500 uppercase tracking-wider mb-1">Account</p>
            <p className="text-slate-200 truncate">{user?.fullName ?? user?.email ?? user?.phone ?? "—"}</p>
            <p className="text-xs text-slate-500 truncate">{user?.email ?? "no email on file"}</p>
          </div>
          <div className="p-4 bg-[#0d1626] border border-[#1e2d45] rounded-xl">
            <p className="text-xs text-slate-500 uppercase tracking-wider mb-1">Role</p>
            <p className="text-slate-200 font-mono">{user?.role ?? "—"}</p>
          </div>
          <div className="p-4 bg-[#0d1626] border border-[#1e2d45] rounded-xl">
            <p className="text-xs text-slate-500 uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <Clock size={12} /> Idle sign-out limit
            </p>
            <p className="text-slate-200 font-mono">{Math.round(idleLimitMs / 60000)} minutes</p>
            <p className="text-xs text-slate-500 mt-1">Set by the server; sessions are revoked after this idle time.</p>
          </div>
          <div className="p-4 bg-[#0d1626] border border-[#1e2d45] rounded-xl">
            <p className="text-xs text-slate-500 uppercase tracking-wider mb-1">Last sign-in</p>
            <p className="text-slate-200 font-mono">
              {user?.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString("en-RW") : "—"}
            </p>
          </div>
        </div>

        {signedOutReason && (
          <div className="mt-4 p-4 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-400 flex items-start justify-between gap-3">
            <span>
              The last session ended ({signedOutReason === "idle" ? "idle timeout" : "signed out"}). Sign in again if a
              request starts failing.
            </span>
            <button
              onClick={clearSignedOutReason}
              className="px-2 py-1 border border-amber-500/30 rounded-lg text-amber-300 hover:bg-amber-500/10 transition-colors whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      <p className="text-xs text-slate-600">
        Password changes are the only settings this screen can write; every other rule lives on the server.
      </p>
      {user?.role !== "CLIENT" && firebaseAdminUser && (
        <section className="mt-5 bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
              <ShieldCheck size={16} className="text-indigo-400" />
            </div>
            <div>
              <h2 className="text-slate-200 font-semibold">Firebase multi-factor authentication</h2>
              <p className="text-xs text-slate-500">Add an authenticator app or SMS as another sign-in factor.</p>
            </div>
          </div>
          <AdminMfaSetup
            user={firebaseAdminUser}
            onComplete={() => window.location.reload()}
          />
        </section>
      )}
    </div>
  )
}
