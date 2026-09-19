import { Settings, Percent, Clock, DollarSign, Bell } from "lucide-react";

export default function AdminSettings() {
  const fieldClass = "w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors";
  const labelClass = "text-xs text-slate-500 uppercase tracking-wider block mb-1.5";

  return (
    <div className="p-6 md:p-8 max-w-3xl mx-auto">
      <div className="mb-8">
        <h1 className="font-display text-3xl text-slate-100 mb-1">Settings</h1>
        <p className="text-slate-500 text-sm">Configure system-wide interest, penalties, and notifications.</p>
      </div>

      {/* Interest Configuration */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6 mb-5">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
            <Percent size={16} className="text-amber-400" />
          </div>
          <div>
            <h2 className="text-slate-200 font-semibold">Interest Configuration</h2>
            <p className="text-xs text-slate-500">Default interest settings for new loans</p>
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>Default Interest Rate (% p.a.)</label>
            <input type="number" defaultValue="18" step="0.5" className={fieldClass} />
          </div>
          <div>
            <label className={labelClass}>Default Interest Method</label>
            <select className={fieldClass}>
              <option value="REDUCING_BALANCE">Reducing Balance</option>
              <option value="FLAT">Flat Rate</option>
            </select>
          </div>
        </div>
      </div>

      {/* Penalty Configuration */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6 mb-5">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-9 h-9 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
            <DollarSign size={16} className="text-red-400" />
          </div>
          <div>
            <h2 className="text-slate-200 font-semibold">Penalty Configuration</h2>
            <p className="text-xs text-slate-500">Late-payment penalty rules</p>
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>Default Penalty Rate (% per month)</label>
            <input type="number" defaultValue="2" step="0.5" className={fieldClass} />
          </div>
          <div>
            <label className={labelClass}>Grace Period (days)</label>
            <input type="number" defaultValue="0" min="0" className={fieldClass} />
          </div>
          <div>
            <label className={labelClass}>Calculation Frequency</label>
            <select className={fieldClass}>
              <option>Monthly</option>
              <option>Daily</option>
              <option>Weekly</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Maximum Penalty Cap (% of principal)</label>
            <input type="number" defaultValue="20" step="1" className={fieldClass} />
          </div>
        </div>
        <div className="mt-4 p-4 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-400">
          Changes to penalty configuration apply only to new loans. Existing loans retain the penalty rate set at origination.
        </div>
      </div>

      {/* Payment Allocation */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6 mb-5">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
            <Settings size={16} className="text-indigo-400" />
          </div>
          <div>
            <h2 className="text-slate-200 font-semibold">Payment Allocation Order</h2>
            <p className="text-xs text-slate-500">Priority order for applying incoming payments</p>
          </div>
        </div>
        <div className="space-y-2">
          {["Penalty", "Fees", "Interest", "Principal"].map((item, i) => (
            <div key={item} className="flex items-center gap-3 px-4 py-3 bg-[#0d1626] border border-[#1e2d45] rounded-xl">
              <span className="text-xs font-mono text-slate-500 w-5">{i + 1}.</span>
              <span className="text-sm text-slate-300">{item}</span>
              <span className="ml-auto text-xs text-slate-600">Applied first ↑</span>
            </div>
          ))}
        </div>
      </div>

      {/* Notifications */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6 mb-6">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
            <Bell size={16} className="text-blue-400" />
          </div>
          <div>
            <h2 className="text-slate-200 font-semibold">Notification Settings</h2>
            <p className="text-xs text-slate-500">Configure overdue thresholds for alerts</p>
          </div>
        </div>
        <div className="grid sm:grid-cols-3 gap-4">
          {["Days before due (early reminder)", "Days overdue for 30-day alert", "Days overdue for 90-day alert"].map((l, i) => (
            <div key={l}>
              <label className={labelClass}>{l}</label>
              <input type="number" defaultValue={[3, 30, 90][i]} className={fieldClass} />
            </div>
          ))}
        </div>
        <div className="mt-4 p-4 bg-[#0d1626] border border-[#1e2d45] rounded-xl text-xs text-slate-500">
          SMS and email delivery requires provider credentials. Currently running in log-only mode.
        </div>
      </div>

      <div className="flex gap-3">
        <button className="px-6 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-white text-sm rounded-xl transition-colors font-medium">Save Settings</button>
        <button className="px-5 py-2.5 border border-[#1e2d45] text-slate-400 hover:text-slate-200 rounded-xl text-sm transition-colors">Reset to Defaults</button>
      </div>
    </div>
  );
}
