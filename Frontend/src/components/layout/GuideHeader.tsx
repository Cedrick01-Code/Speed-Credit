import { useState } from "react"
import { Link, useNavigate } from "react-router"
import { Menu, X, LogOut, Wallet, LayoutDashboard, CreditCard, PlusCircle, CalendarDays, FileText, History, Bell, User, Shield, MessageCircle, BookOpen, Home } from "lucide-react"
import { useAuth } from "../../contexts/AuthContext"

const guideLinks = [
  { label: "Home", to: "/", icon: Home },
  { label: "Dashboard", to: "/client/dashboard", icon: LayoutDashboard },
  { label: "My Loans", to: "/client/loans", icon: CreditCard },
  { label: "Apply Loan", to: "/client/apply", icon: PlusCircle },
  { label: "Schedule", to: "/client/schedule", icon: CalendarDays },
  { label: "Payment Evidence", to: "/client/payment-evidence", icon: FileText },
  { label: "Payment History", to: "/client/payments", icon: History },
  { label: "Notifications", to: "/client/notifications", icon: Bell },
  { label: "Profile", to: "/client/profile", icon: User },
  { label: "Security", to: "/client/security", icon: Shield },
  { label: "Assistant", to: "/client/assistant", icon: MessageCircle },
  { label: "System Guide", to: "/guide", icon: BookOpen },
  { label: "Account Guide", to: "/account-guide", icon: BookOpen },
]

export default function GuideHeader() {
  const [open, setOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const signOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    try {
      await logout()
    } finally {
      navigate("/login", { replace: true })
      setSigningOut(false)
    }
  }

  return (
    <>
      <header className="sticky top-0 z-40 flex h-[72px] items-center justify-between border-b border-[#1e2d45] bg-[#0d1626] px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setOpen(true)} aria-label="Open navigation" className="rounded-lg p-2 text-slate-400 transition hover:bg-white/5 hover:text-white">
            <Menu size={22} />
          </button>
          <Link to="/" className="font-display text-xl text-slate-100">SpeedCredit</Link>
        </div>
        <button type="button" onClick={() => void signOut()} disabled={signingOut} className="flex items-center gap-2 rounded-lg border border-[#1e2d45] px-3 py-2 text-sm text-slate-300 transition hover:border-red-500/30 hover:text-red-300 disabled:opacity-60">
          <LogOut size={15} /> {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </header>
      {open && (
        <div className="fixed inset-0 z-50">
          <button type="button" aria-label="Close navigation" onClick={() => setOpen(false)} className="absolute inset-0 bg-black/60" />
          <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-[#1e2d45] bg-[#0d1626] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#1e2d45] px-5 py-5">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-white"><Wallet size={16} /></span>
                <span className="font-display text-lg text-slate-100">SpeedCredit</span>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white"><X size={20} /></button>
            </div>
            {user && <div className="border-b border-[#1e2d45] px-5 py-3 text-xs text-slate-400">{user.fullName || "Account"}<p className="mt-1 truncate text-slate-500">{user.email}</p></div>}
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {guideLinks.map(({ label, to, icon: Icon }) => (
                <Link key={to} to={to} onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm text-slate-300 transition hover:bg-emerald-500/10 hover:text-emerald-300">
                  <Icon size={17} /> {label}
                </Link>
              ))}
            </nav>
            <div className="border-t border-[#1e2d45] p-3">
              <button type="button" onClick={() => void signOut()} className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm text-slate-400 hover:bg-red-500/10 hover:text-red-300"><LogOut size={17} /> Sign out</button>
            </div>
          </aside>
        </div>
      )}
    </>
  )
}
