import { useParams, Link } from "react-router";
import { MOCK_USERS, MOCK_LOANS, MOCK_PAYMENTS } from "../../data/mockData";
import { formatRWF, formatDate } from "../../utils/format";
import { ClientStatusBadge, LoanStatusBadge } from "../../components/ui/Badge";
import { ArrowLeft, User, Phone, Mail, MapPin, CreditCard, Calendar } from "lucide-react";

export default function AdminClientDetail() {
  const { clientId } = useParams<{ clientId: string }>();
  const client = MOCK_USERS.find((u) => u.id === clientId);
  if (!client) return <div className="p-8 text-slate-400">Client not found.</div>;

  const loans = MOCK_LOANS.filter((l) => l.clientId === clientId);
  const payments = MOCK_PAYMENTS.filter((p) => loans.some((l) => l.id === p.loanId));
  const totalOutstanding = loans.filter((l) => l.status === "ACTIVE").reduce((s, l) => s + l.outstandingBalance, 0);

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto">
      <Link to="/admin/clients" className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-300 text-sm mb-6 transition-colors">
        <ArrowLeft size={14} />Back to Clients
      </Link>

      <div className="flex items-start justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-2xl font-display text-emerald-400">{client.fullName[0]}</div>
          <div>
            <h1 className="font-display text-3xl text-slate-100">{client.fullName}</h1>
            <p className="text-slate-500 text-sm">{client.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <ClientStatusBadge status={client.status} />
          <button className="text-xs px-3 py-1.5 border border-[#1e2d45] text-slate-400 hover:text-slate-200 rounded-lg transition-colors">Edit</button>
          <button className={`text-xs px-3 py-1.5 border rounded-lg transition-colors ${client.status === "ACTIVE" ? "border-red-500/30 text-red-400 hover:bg-red-500/10" : "border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10"}`}>
            {client.status === "ACTIVE" ? "Suspend" : "Reactivate"}
          </button>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-5 mb-6">
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">Personal Information</h2>
          {[
            { icon: User, label: "Full Name", value: client.fullName },
            { icon: CreditCard, label: "National ID", value: client.nationalId ?? "—" },
            { icon: Phone, label: "Phone", value: client.phone },
            { icon: Mail, label: "Email", value: client.email },
            { icon: MapPin, label: "Address", value: client.address ?? "—" },
            { icon: Calendar, label: "Joined", value: formatDate(client.createdAt) },
          ].map(({ icon: Icon, label, value }) => (
            <div key={label} className="flex items-center gap-4 py-2.5 border-b border-[#1e2d45] last:border-0">
              <Icon size={14} className="text-slate-600 flex-shrink-0" />
              <div className="flex-1 flex justify-between">
                <span className="text-sm text-slate-500">{label}</span>
                <span className="text-sm text-slate-200">{value}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
          <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">Loan Summary</h2>
          {[
            { label: "Total Loans", value: loans.length },
            { label: "Active Loans", value: loans.filter((l) => l.status === "ACTIVE").length },
            { label: "Completed Loans", value: loans.filter((l) => l.status === "COMPLETED").length },
            { label: "Total Loaned", value: formatRWF(loans.reduce((s, l) => s + l.principalAmount, 0)) },
            { label: "Total Paid", value: formatRWF(loans.reduce((s, l) => s + l.totalPaid, 0)) },
            { label: "Outstanding Balance", value: formatRWF(totalOutstanding) },
          ].map(({ label, value }) => (
            <div key={label} className="flex justify-between py-2.5 border-b border-[#1e2d45] last:border-0">
              <span className="text-sm text-slate-500">{label}</span>
              <span className="text-sm font-mono text-slate-200">{value}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Loans */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden mb-5">
        <div className="px-6 py-4 border-b border-[#1e2d45] flex items-center justify-between">
          <h2 className="text-slate-200 font-semibold">Loans</h2>
          <Link to="/admin/loans/create" className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors">+ New Loan</Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#1e2d45]">
                {["Loan #", "Principal", "Outstanding", "Start", "End", "Status"].map((h) => (
                  <th key={h} className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loans.map((l) => (
                <tr key={l.id} className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-mono text-xs text-slate-500">{l.loanNumber}</td>
                  <td className="px-4 py-3 font-mono text-slate-200">{formatRWF(l.principalAmount)}</td>
                  <td className="px-4 py-3 font-mono text-amber-400">{formatRWF(l.outstandingBalance)}</td>
                  <td className="px-4 py-3 text-slate-400 whitespace-nowrap">{formatDate(l.startDate)}</td>
                  <td className="px-4 py-3 text-slate-400 whitespace-nowrap">{formatDate(l.endDate)}</td>
                  <td className="px-4 py-3"><LoanStatusBadge status={l.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payments */}
      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1e2d45]">
          <h2 className="text-slate-200 font-semibold">Payment History</h2>
        </div>
        {payments.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">No payments recorded.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {["Date", "Loan", "Amount", "Principal", "Interest", "Method", "Ref"].map((h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02]">
                    <td className="px-4 py-3 text-slate-300 whitespace-nowrap">{formatDate(p.paymentDate)}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{p.loanNumber}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-emerald-400">{formatRWF(p.amount)}</td>
                    <td className="px-4 py-3 font-mono text-slate-300">{formatRWF(p.principalComponent)}</td>
                    <td className="px-4 py-3 font-mono text-amber-400/80">{formatRWF(p.interestComponent)}</td>
                    <td className="px-4 py-3 text-slate-400">{p.paymentMethod.replace(/_/g, " ")}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{p.reference}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
