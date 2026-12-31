import { useState } from "react"
import { NavLink, Navigate, Outlet } from "react-router"
import {
  Activity,
  AlertTriangle,
  Database,
  KeyRound,
  LogOut,
  Monitor,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Menu,
  X,
  MessageCircle,
} from "lucide-react"
import { useAuth } from "../../contexts/AuthContext"
import { formatCountdown, useIdleCountdown } from "../../utils/idleWarning"
import SupportChat from "../SupportChat"
import LiveLocationTracker from "../LiveLocationTracker"

/** Every surface is a sub-path of /Maverickbugs handled by SecurityDashboard. */
const navItems = [
  { label: "Overview", to: "/Maverickbugs/dashboard", icon: Activity },
  { label: "Accounts", to: "/Maverickbugs/users", icon: Users },
  { label: "Loan admins", to: "/Maverickbugs/loan-admins", icon: KeyRound },
  { label: "Sessions", to: "/Maverickbugs/sessions", icon: Monitor },
  { label: "Events", to: "/Maverickbugs/security-events", icon: AlertTriangle },
  {
    label: "Alerts & audit",
    to: "/Maverickbugs/security-alerts",
    icon: ScrollText,
  },
  { label: "Controls", to: "/Maverickbugs/controls", icon: SlidersHorizontal },
  { label: "Backup & Restore", to: "/Maverickbugs/backups", icon: Database },
  { label: "WhatsApp link", to: "/Maverickbugs/whatsapp", icon: MessageCircle },
]

export default function SecurityLayout() {
  const { user, isLoading, idleLimitMs, logout } = useAuth()
  const [signingOut, setSigningOut] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  const warningMs = useIdleCountdown(idleLimitMs, Boolean(user))

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0b1120] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!user) return <Navigate to="/login" replace />
  if (user.role !== "SECURITY_ADMIN")
    return (
      <Navigate
        to={
          user.role === "LOAN_ADMIN"
            ? "/Loanadmin/dashboard"
            : "/client/dashboard"
        }
        replace
      />
    )

  const handleLogout = async () => {
    if (signingOut) return
    setSigningOut(true)
    await logout()
    setSigningOut(false)
  }

  return (
    <div className="min-h-screen bg-[#0b1120] text-slate-200">
      <header className="border-b border-[#1e2d45] bg-[#0d1626]/90 px-3 py-3 sm:px-6 sm:py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.2em] text-red-400">
              Maverickbugs
            </p>
            <h1 className="font-display text-xl text-white sm:text-2xl">
              Security Operations
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => setNavOpen((open) => !open)} className="rounded-lg border border-[#1e2d45] p-2 text-slate-300 lg:hidden" aria-label={navOpen ? "Close navigation" : "Open navigation"} aria-expanded={navOpen}>
              {navOpen ? <X size={17} /> : <Menu size={17} />}
            </button>
            <div className="flex items-center gap-2 rounded-full border border-[#1e2d45] bg-[#111827] px-3 py-1.5">
              <ShieldCheck size={13} className="text-red-400" />
              <span className="hidden text-[11px] text-slate-400 sm:inline">
                {user.fullName ?? user.email ?? user.phone}
              </span>
            </div>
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
              onClick={handleLogout}
              disabled={signingOut}
              className="flex items-center gap-1.5 rounded-lg border border-[#1e2d45] px-3 py-1.5 text-xs text-slate-400 transition-colors hover:border-red-500/40 hover:text-red-300 disabled:opacity-60"
            >
              <LogOut size={12} />
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>

        <nav className={`mx-auto mt-4 max-w-6xl flex-wrap gap-1 ${navOpen ? "flex" : "hidden lg:flex"}`}>
          {navItems.map(({ label, to, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex flex-shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs transition-colors ${
                  isActive
                    ? "border border-red-500/30 bg-red-500/10 text-red-300"
                    : "border border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200"
                }`
              }
              onClick={() => setNavOpen(false)}
            >
              <Icon size={13} />
              {label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="mx-auto min-w-0 max-w-6xl px-3 py-5 sm:px-6 sm:py-8">
        <Outlet />
      </main>
      <SupportChat />
      <LiveLocationTracker enabled={user.role === "SECURITY_ADMIN"} />
    </div>
  )
}
