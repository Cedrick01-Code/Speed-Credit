import { useState } from "react";
import { useAuth } from "../../contexts/AuthContext";
import { MOCK_NOTIFICATIONS } from "../../data/mockData";
import { formatDate } from "../../utils/format";
import { Bell, CheckCircle, AlertTriangle, Info, Clock } from "lucide-react";
import type { Notification } from "../../types";

const typeConfig: Record<Notification["type"], { icon: typeof Bell; color: string }> = {
  LOAN_APPROVED: { icon: CheckCircle, color: "text-emerald-400" },
  PAYMENT_DUE: { icon: Clock, color: "text-amber-400" },
  PAYMENT_RECEIVED: { icon: CheckCircle, color: "text-emerald-400" },
  OVERDUE: { icon: AlertTriangle, color: "text-red-400" },
  LOAN_COMPLETED: { icon: CheckCircle, color: "text-indigo-400" },
  INFO: { icon: Info, color: "text-blue-400" },
};

export default function ClientNotifications() {
  const { user } = useAuth();
  const initial = MOCK_NOTIFICATIONS[user?.id ?? ""] ?? [];
  const [notifications, setNotifications] = useState(initial);

  const markAll = () => setNotifications((n) => n.map((x) => ({ ...x, read: true })));

  return (
    <div className="p-6 md:p-8 max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="font-display text-3xl text-slate-100 mb-1">Notifications</h1>
          <p className="text-slate-500 text-sm">{notifications.filter((n) => !n.read).length} unread</p>
        </div>
        <button onClick={markAll} className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors">Mark all read</button>
      </div>

      {notifications.length === 0 ? (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-12 text-center">
          <Bell size={24} className="text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400">No notifications.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {notifications.map((n) => {
            const { icon: Icon, color } = typeConfig[n.type];
            return (
              <div key={n.id} onClick={() => setNotifications((ns) => ns.map((x) => x.id === n.id ? { ...x, read: true } : x))}
                className={`flex items-start gap-4 p-4 rounded-xl border cursor-pointer transition-colors ${n.read ? "bg-[#111827] border-[#1e2d45] opacity-60" : "bg-[#111827] border-[#1e2d45] hover:border-slate-600"}`}>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 ${n.read ? "bg-slate-800" : "bg-slate-800"}`}>
                  <Icon size={15} className={color} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <p className="text-sm font-medium text-slate-200">{n.title}</p>
                    {!n.read && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 flex-shrink-0" />}
                  </div>
                  <p className="text-sm text-slate-400 leading-relaxed">{n.message}</p>
                  <p className="text-xs text-slate-600 mt-1">{formatDate(n.createdAt)}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
