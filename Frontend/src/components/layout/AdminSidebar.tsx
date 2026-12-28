import { NavLink, useNavigate } from "react-router"
import {
  LayoutDashboard,
  Users,
  CreditCard,
  Receipt,
  AlertTriangle,
  BarChart3,
  Settings,
  FileText,
  LogOut,
  Wallet,
  ChevronRight,
  Bell,
  MessageSquare,
  X,
  BookOpen,
} from "lucide-react"
import { useAuth } from "../../contexts/AuthContext"
import { useApiData } from "../../hooks/useApi"
import type { ApiNotification } from "../../types"

const navItems = [
  { label: "Dashboard", to: "/admin/dashboard", icon: LayoutDashboard },
  { label: "Clients", to: "/admin/clients", icon: Users },
  { label: "Loans", to: "/admin/loans", icon: CreditCard },
  { label: "Repayments", to: "/admin/repayments", icon: Receipt },
  { label: "Payment Evidence", to: "/admin/payment-evidence", icon: FileText },
  { label: "Overdue", to: "/admin/overdue", icon: AlertTriangle },
  { label: "Reports", to: "/admin/reports", icon: BarChart3 },
  { label: "Notifications", to: "/admin/notifications", icon: Bell },
  { label: "Messages", to: "/admin/messages", icon: MessageSquare },
  { label: "Settings", to: "/admin/settings", icon: Settings },
  { label: "System Guide", to: "/guide", icon: BookOpen },
]

export default function AdminSidebar({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const notifications = useApiData<ApiNotification[]>(
    "/api/v1/client/notifications",
    undefined,
    [],
    30_000,
  )
  const unreadCount = notifications.data?.filter((item) => !item.read).length ?? 0

  const handleLogout = () => {
    logout()
    navigate("/login")
  }

  return (
    <aside className={`fixed inset-y-0 left-0 z-50 flex h-screen w-60 flex-shrink-0 flex-col border-r border-[#1e2d45] bg-[#0d1626] transition-transform duration-200 lg:sticky lg:translate-x-0 ${isOpen ? "translate-x-0" : "-translate-x-full"}`}>
      <div className="border-b border-[#1e2d45] px-4 py-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500">
              <Wallet size={16} className="text-white" />
            </div>
            <span className="truncate font-display text-lg text-slate-100">SpeedCredit</span>
          </div>
          <button onClick={onClose} className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-white/5 lg:hidden" aria-label="Close navigation"><X size={19} /></button>
        </div>
        <p className="mt-1 pl-10 font-mono text-[10px] uppercase tracking-widest text-emerald-500">
          Admin Portal
        </p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
        {navItems.map(({ label, to, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all group ${
                isActive
                  ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                  : "text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent"
              }`
            }
            onClick={onClose}
          >
            <Icon size={16} />
            <span className="flex-1">{label}</span>
            {label === "Notifications" && unreadCount > 0 && (
              <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
            <ChevronRight
              size={12}
              className="opacity-0 group-hover:opacity-50 transition-opacity"
            />
          </NavLink>
        ))}
      </nav>

      <div className="px-3 py-4 border-t border-[#1e2d45]">
        <div className="flex items-center gap-3 px-3 py-2 mb-2">
          <div className="w-7 h-7 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-xs font-semibold text-emerald-400">
            {user?.fullName?.[0] ?? "A"}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-slate-200 truncate">
              {user?.fullName}
            </p>
            <p className="text-[10px] text-slate-500 truncate">{user?.email}</p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="flex items-center gap-3 px-3 py-2 w-full text-sm text-slate-400 hover:text-red-400 hover:bg-red-500/5 rounded-lg transition-colors"
        >
          <LogOut size={14} />
          Sign Out
        </button>
      </div>
    </aside>
  )
}
