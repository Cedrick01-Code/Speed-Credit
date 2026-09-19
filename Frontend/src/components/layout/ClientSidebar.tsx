import { NavLink, useNavigate } from "react-router";
import { LayoutDashboard, CreditCard, CalendarDays, History, Bell, User, LogOut, Wallet, ChevronRight, Shield } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";

const navItems = [
  { label: "Dashboard", to: "/client/dashboard", icon: LayoutDashboard },
  { label: "My Loans", to: "/client/loans", icon: CreditCard },
  { label: "Schedule", to: "/client/schedule", icon: CalendarDays },
  { label: "Payment History", to: "/client/payments", icon: History },
  { label: "Notifications", to: "/client/notifications", icon: Bell },
  { label: "Profile", to: "/client/profile", icon: User },
  { label: "Security", to: "/client/security", icon: Shield },
];

export default function ClientSidebar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <aside className="h-screen w-60 flex-shrink-0 bg-[#0d1626] border-r border-[#1e2d45] flex flex-col sticky top-0">
      <div className="px-5 py-5 border-b border-[#1e2d45]">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-emerald-500 flex items-center justify-center">
            <Wallet size={16} className="text-white" />
          </div>
          <span className="font-display text-lg text-slate-100">SpeedCredit</span>
        </div>
        <p className="text-[10px] text-blue-400 mt-1 font-mono uppercase tracking-widest pl-10">Client Portal</p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
        {navItems.map(({ label, to, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all group ${isActive
                ? "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                : "text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent"
              }`
            }
          >
            <Icon size={16} />
            <span className="flex-1">{label}</span>
            <ChevronRight size={12} className="opacity-0 group-hover:opacity-50 transition-opacity" />
          </NavLink>
        ))}
      </nav>

      <div className="px-3 py-4 border-t border-[#1e2d45]">
        <div className="flex items-center gap-3 px-3 py-2 mb-2">
          <div className="w-7 h-7 rounded-full bg-blue-500/20 border border-blue-500/30 flex items-center justify-center text-xs font-semibold text-blue-400">
            {user?.fullName?.[0] ?? "C"}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-slate-200 truncate">{user?.fullName}</p>
            <p className="text-[10px] text-slate-500 truncate">{user?.email}</p>
          </div>
        </div>
        <button onClick={() => { logout(); navigate("/login"); }} className="flex items-center gap-3 px-3 py-2 w-full text-sm text-slate-400 hover:text-red-400 hover:bg-red-500/5 rounded-lg transition-colors">
          <LogOut size={14} />
          Sign Out
        </button>
      </div>
    </aside>
  );
}
