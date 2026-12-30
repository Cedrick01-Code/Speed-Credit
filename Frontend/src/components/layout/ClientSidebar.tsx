import { NavLink, useNavigate } from "react-router"
import {
  LayoutDashboard,
  CreditCard,
  CalendarDays,
  History,
  Bell,
  User,
  LogOut,
  Wallet,
  ChevronRight,
  Shield,
  PlusCircle,
  FileText,
  MessageCircle,
  BookOpen,
} from "lucide-react"
import { useAuth } from "../../contexts/AuthContext"
import { X } from "lucide-react"

const navItems = [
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
]

interface ClientSidebarProps {
  isOpen: boolean
  onClose: () => void
  isMobile: boolean
}

export default function ClientSidebar({
  isOpen,
  onClose,
  isMobile,
}: ClientSidebarProps) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  if (isMobile && !isOpen) return null

  return (
    <aside
      className={`flex flex-col bg-[#0d1626] border-r border-[#1e2d45] sticky top-0 transition-transform duration-300 ease-in-out z-50 ${
        isMobile
          ? "fixed inset-y-0 left-0 w-64 transform lg:hidden " +
            (isOpen ? "translate-x-0" : "-translate-x-full")
          : "w-60 flex-shrink-0 hidden lg:flex"
      }`}
      role="navigation"
      aria-label="Client navigation"
    >
      <div className="px-5 py-5 border-b border-[#1e2d45] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-emerald-500 flex items-center justify-center">
            <Wallet size={16} className="text-white" />
          </div>
          <span className="font-display text-lg text-slate-100">
            SpeedCredit
          </span>
        </div>
        {isMobile && (
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/5 transition-colors"
          >
            <X size={20} />
          </button>
        )}
      </div>

      {/* User profile at top - always visible */}
      <div className="px-3 py-3 border-b border-[#1e2d45]">
        <div className="flex items-center gap-3 px-2 py-2">
          <div className="w-8 h-8 rounded-full bg-blue-500/20 border border-blue-500/30 flex items-center justify-center text-xs font-semibold text-blue-400 flex-shrink-0">
            {user?.fullName?.[0] ?? "C"}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-slate-200 truncate">
              {user?.fullName}
            </p>
            <p className="text-[10px] text-slate-500 truncate">{user?.email}</p>
          </div>
        </div>
        <button
          onClick={() => {
            logout()
            navigate("/login")
            onClose()
          }}
          className="flex items-center gap-2 px-3 py-2 w-full text-xs text-slate-400 hover:text-red-400 hover:bg-red-500/5 rounded-lg transition-colors"
        >
          <LogOut size={12} />
          <span>Sign Out</span>
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
        {navItems.map(({ label, to, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={onClose}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all group ${
                isActive
                  ? "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                  : "text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent"
              }`
            }
          >
            <Icon size={16} />
            <span className="flex-1">{label}</span>
            <ChevronRight
              size={12}
              className="opacity-0 group-hover:opacity-50 transition-opacity"
            />
          </NavLink>
        ))}
      </nav>

      <div className="px-3 py-3 border-t border-[#1e2d45] hidden lg:block">
        <p className="text-[10px] text-blue-400 font-mono uppercase tracking-widest">
          Client Portal
        </p>
      </div>
    </aside>
  )
}
