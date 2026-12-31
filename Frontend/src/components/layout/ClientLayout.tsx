import { Outlet, Navigate } from "react-router"
import ClientSidebar from "./ClientSidebar"
import { useAuth } from "../../contexts/AuthContext"
import { useEffect, useState } from "react"
import { AlertTriangle, LogOut, Menu } from "lucide-react"
import { formatCountdown, useIdleCountdown } from "../../utils/idleWarning"
import OfflineBanner from "./OfflineBanner"
import SupportChat from "../SupportChat"
import LiveLocationTracker from "../LiveLocationTracker"

export default function ClientLayout() {
  const { user, isLoading, idleLimitMs, logout } = useAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const warningMs = useIdleCountdown(idleLimitMs, Boolean(user))

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 1024)
    checkMobile()
    window.addEventListener("resize", checkMobile)
    return () => window.removeEventListener("resize", checkMobile)
  }, [])

  if (isLoading)
    return (
      <div className="min-h-screen bg-[#0b1120] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )

  if (!user) return <Navigate to="/login" replace />
  if (user.role !== "CLIENT")
    return (
      <Navigate
        to={
          user.role === "SECURITY_ADMIN"
            ? "/Maverickbugs/dashboard"
            : "/Loanadmin/dashboard"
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
    <div className="flex min-h-screen bg-[#0b1120]">
      {isMobile && sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <ClientSidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        isMobile={isMobile}
      />
      <main className="min-w-0 flex-1 overflow-auto">
        <header className="sticky top-0 z-30 bg-[#0d1626] border-b border-[#1e2d45] px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/5 transition-colors lg:hidden"
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>
            <span className="font-display text-lg text-slate-100">
              SpeedCredit
            </span>
          </div>
          <div className="flex items-center gap-3">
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
              className="flex items-center gap-1.5 rounded-lg border border-[#1e2d45] px-3 py-1.5 text-xs text-slate-400 transition-colors hover:border-red-500/30 hover:text-red-400 disabled:opacity-60"
            >
              <LogOut size={12} />
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </header>
        <div className="p-4 md:p-6 lg:p-8">
          <OfflineBanner />
        <Outlet />
        </div>
      </main>
      <SupportChat />
      <LiveLocationTracker enabled={user.role === "CLIENT"} />
    </div>
  )
}
