import { useState } from "react";
import { useNavigate, Link } from "react-router";
import { MOCK_USERS } from "../../data/mockData";
import { ArrowLeft, CheckCircle } from "lucide-react";

const clients = MOCK_USERS.filter((u) => u.role === "CLIENT" && u.status === "ACTIVE");

export default function AdminCreateLoan() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    clientId: "", amount: "", period: "", interestRate: "", interestMethod: "REDUCING_BALANCE",
    startDate: "", endDate: "", frequency: "MONTHLY", penaltyRate: "2", notes: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    await new Promise((r) => setTimeout(r, 1000));
    setSubmitting(false);
    setDone(true);
    setTimeout(() => navigate("/admin/loans"), 2000);
  };

  const fieldClass = "w-full bg-[#0d1626] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors";
  const labelClass = "text-xs text-slate-500 uppercase tracking-wider block mb-1.5";

  if (done) return (
    <div className="p-8 flex items-center justify-center min-h-[60vh]">
      <div className="text-center">
        <div className="w-14 h-14 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto mb-4">
          <CheckCircle size={24} className="text-emerald-400" />
        </div>
        <h2 className="font-display text-2xl text-slate-100 mb-2">Loan Created</h2>
        <p className="text-slate-500 text-sm">Redirecting to loans list…</p>
      </div>
    </div>
  );

  return (
    <div className="p-6 md:p-8 max-w-3xl mx-auto">
      <Link to="/admin/loans" className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-300 text-sm mb-6 transition-colors">
        <ArrowLeft size={14} />Back to Loans
      </Link>

      <div className="mb-8">
        <h1 className="font-display text-3xl text-slate-100 mb-1">Create New Loan</h1>
        <p className="text-slate-500 text-sm">Fill in the loan terms. The repayment schedule will be calculated automatically.</p>
      </div>

      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-7">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className={labelClass}>Select Client</label>
            <select value={form.clientId} onChange={set("clientId")} required className={fieldClass}>
              <option value="">— choose a client —</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.fullName} ({c.email})</option>)}
            </select>
          </div>

          <div className="grid sm:grid-cols-2 gap-5">
            <div>
              <label className={labelClass}>Loan Amount (RWF)</label>
              <input type="number" value={form.amount} onChange={set("amount")} required placeholder="500000" className={fieldClass} />
            </div>
            <div>
              <label className={labelClass}>Repayment Period (months)</label>
              <input type="number" value={form.period} onChange={set("period")} required placeholder="12" className={fieldClass} />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-5">
            <div>
              <label className={labelClass}>Interest Rate (% p.a.)</label>
              <input type="number" value={form.interestRate} onChange={set("interestRate")} required placeholder="18" step="0.1" className={fieldClass} />
            </div>
            <div>
              <label className={labelClass}>Interest Method</label>
              <select value={form.interestMethod} onChange={set("interestMethod")} className={fieldClass}>
                <option value="REDUCING_BALANCE">Reducing Balance</option>
                <option value="FLAT">Flat Rate</option>
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-5">
            <div>
              <label className={labelClass}>Start Date</label>
              <input type="date" value={form.startDate} onChange={set("startDate")} required className={fieldClass} />
            </div>
            <div>
              <label className={labelClass}>End Date</label>
              <input type="date" value={form.endDate} onChange={set("endDate")} required className={fieldClass} />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-5">
            <div>
              <label className={labelClass}>Payment Frequency</label>
              <select value={form.frequency} onChange={set("frequency")} className={fieldClass}>
                <option value="WEEKLY">Weekly</option>
                <option value="BIWEEKLY">Biweekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="CUSTOM">Custom</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Penalty Rate (% per month)</label>
              <input type="number" value={form.penaltyRate} onChange={set("penaltyRate")} placeholder="2" step="0.1" className={fieldClass} />
            </div>
          </div>

          <div>
            <label className={labelClass}>Notes (optional)</label>
            <textarea value={form.notes} onChange={set("notes")} rows={3} placeholder="Additional context…" className={`${fieldClass} resize-none`} />
          </div>

          <div className="flex gap-3 pt-2">
            <button type="submit" disabled={submitting} className="flex-1 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-white py-2.5 rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-2">
              {submitting ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Creating…</> : "Create Loan"}
            </button>
            <Link to="/admin/loans" className="px-5 py-2.5 border border-[#1e2d45] text-slate-400 hover:text-slate-200 rounded-xl text-sm transition-colors">Cancel</Link>
          </div>
        </form>
      </div>
    </div>
  );
}
