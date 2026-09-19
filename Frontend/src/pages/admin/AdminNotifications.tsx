import { Bell, CheckCircle, AlertTriangle, Clock } from "lucide-react";

const notifications = [
  { id: "1", title: "Patrick Niyonsaba — 35 Days Overdue", message: "SC-2024-0003 is 35 days past due. Outstanding: RWF 495,000.", type: "OVERDUE", time: "2 hours ago" },
  { id: "2", title: "Aline Mutesi — 93 Days Overdue (Defaulted)", message: "SC-2024-0004 has been flagged as DEFAULTED. Outstanding: RWF 245,000.", type: "OVERDUE", time: "5 hours ago" },
  { id: "3", title: "New Loan Application", message: "Jean Claude Habimana submitted a new loan application for RWF 200,000.", type: "INFO", time: "1 day ago" },
  { id: "4", title: "Payment Received", message: "Marie Uwimana paid RWF 52,500 for SC-2024-0002.", type: "PAID", time: "2 days ago" },
];

const iconMap: Record<string, { icon: typeof Bell; color: string }> = {
  OVERDUE: { icon: AlertTriangle, color: "text-red-400" },
  INFO: { icon: Clock, color: "text-blue-400" },
  PAID: { icon: CheckCircle, color: "text-emerald-400" },
};

export default function AdminNotifications() {
  return (
    <div className="p-6 md:p-8 max-w-3xl mx-auto">
      <div className="mb-8">
        <h1 className="font-display text-3xl text-slate-100 mb-1">Notifications</h1>
        <p className="text-slate-500 text-sm">System alerts and important events.</p>
      </div>
      <div className="space-y-2">
        {notifications.map((n) => {
          const { icon: Icon, color } = iconMap[n.type] ?? { icon: Bell, color: "text-slate-400" };
          return (
            <div key={n.id} className="flex items-start gap-4 p-4 bg-[#111827] border border-[#1e2d45] rounded-xl hover:border-slate-600 transition-colors">
              <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Icon size={15} className={color} />
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium text-slate-200 mb-0.5">{n.title}</p>
                <p className="text-sm text-slate-400 leading-relaxed">{n.message}</p>
                <p className="text-xs text-slate-600 mt-1">{n.time}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
