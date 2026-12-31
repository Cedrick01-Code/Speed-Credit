import { useState } from "react"
import { Navigate, Outlet } from "react-router"
import { AlertTriangle, LogOut, Menu } from "lucide-react"
import AdminSidebar from "./AdminSidebar"
import { useAuth } from "../../contexts/AuthContext"
import { formatCountdown, useIdleCountdown } from "../../utils/idleWarning"
import OfflineBanner from "./OfflineBanner"
import SupportChat from "../SupportChat"
import LiveLocationTracker from "../LiveLocationTracker"

/** The roles the backend admin router accepts (Backend/src/routes/admin.ts). */
const ADMIN_ROLES: string[] = ["LOAN_ADMIN", "SECURITY_ADMIN"]

export default function AdminLayout() {
  const { user, isLoading, idleLimitMs, logout } = useAuth()
  const [signingOut, setSigningOut] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  const warningMs = useIdleCountdown(idleLimitMs, Boolean(user))

  if (isLoading)
    return (
      <div className="min-h-screen bg-[#0b1120] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )

  if (!user) return <Navigate to="/login" replace />
  if (!ADMIN_ROLES.includes(user.role))
    return <Navigate to="/client/dashboard" replace />

  return (
    <div className="flex min-h-screen min-w-0 overflow-x-hidden bg-[#0b1120]">
      {navOpen && <button className="fixed inset-0 z-40 bg-black/60 lg:hidden" aria-label="Close navigation" onClick={() => setNavOpen(false)} />}
      <AdminSidebar isOpen={navOpen} onClose={() => setNavOpen(false)} />
      <main className="min-w-0 flex-1 overflow-auto">
        <div className="sticky top-0 z-30 flex min-h-12 items-center justify-between gap-3 border-b border-[#1e2d45] bg-[#0d1626]/95 px-3 py-2.5 backdrop-blur sm:px-6">
          <button onClick={() => setNavOpen(true)} className="rounded-lg p-2 text-slate-400 hover:bg-white/5 lg:hidden" aria-label="Open navigation"><Menu size={19} /></button>
          <span className="hidden font-mono text-[10px] uppercase tracking-widest text-slate-600 sm:inline">
            {user.role === "SECURITY_ADMIN"
              ? "Security admin session"
              : "Loan admin session"}
          </span>
          {warningMs !== null && (
            <span
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] sm:flex ${
                warningMs <= 20_000
                  ? "border-red-500/40 bg-red-500/10 text-red-300"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-300"
              }`}
              title={`Sessions end automatically after ${Math.round(idleLimitMs / 60000)} minutes without activity.`}
            >
              <AlertTriangle size={11} />
              Auto sign-out in {formatCountdown(warningMs)}
            </span>
          )}
          <button
            onClick={async () => {
              if (signingOut) return
              setSigningOut(true)
              await logout()
              setSigningOut(false)
            }}
            disabled={signingOut}
            className="flex items-center gap-1.5 rounded-lg border border-[#1e2d45] px-3 py-1.5 text-xs text-slate-400 transition-colors hover:border-red-500/30 hover:text-red-400 disabled:opacity-60"
          >
            <LogOut size={12} />
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
        <div className="p-4 md:p-6 lg:p-8">
          <OfflineBanner />
        <Outlet />
        </div>
      </main>
      <SupportChat />
      <LiveLocationTracker enabled={user.role === "LOAN_ADMIN"} />
    </div>
  )
}
