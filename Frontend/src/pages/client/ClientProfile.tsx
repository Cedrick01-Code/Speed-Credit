import { useAuth } from "../../contexts/AuthContext";
import { ClientStatusBadge } from "../../components/ui/Badge";
import { formatDate } from "../../utils/format";
import { User, Phone, Mail, MapPin, CreditCard, Calendar } from "lucide-react";

export default function ClientProfile() {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <div className="p-6 md:p-8 max-w-2xl mx-auto">
      <div className="mb-8">
        <h1 className="font-display text-3xl text-slate-100 mb-1">My Profile</h1>
        <p className="text-slate-500 text-sm">Your personal information on file.</p>
      </div>

      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden mb-5">
        <div className="p-6 border-b border-[#1e2d45] flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-2xl font-display text-blue-400">
            {user.fullName[0]}
          </div>
          <div>
            <h2 className="text-slate-100 font-semibold text-lg">{user.fullName}</h2>
            <p className="text-slate-500 text-sm">{user.email}</p>
            <div className="mt-1"><ClientStatusBadge status={user.status} /></div>
          </div>
        </div>

        <div className="p-6 space-y-0">
          {[
            { icon: User, label: "Full Name", value: user.fullName },
            { icon: CreditCard, label: "National ID", value: user.nationalId ?? "—" },
            { icon: Phone, label: "Phone Number", value: user.phone },
            { icon: Mail, label: "Email Address", value: user.email },
            { icon: MapPin, label: "Address", value: user.address ?? "—" },
            { icon: Calendar, label: "Member Since", value: formatDate(user.createdAt) },
          ].map(({ icon: Icon, label, value }) => (
            <div key={label} className="flex items-center gap-4 py-3.5 border-b border-[#1e2d45] last:border-0">
              <Icon size={15} className="text-slate-600 flex-shrink-0" />
              <div className="flex-1 flex justify-between items-center min-w-0">
                <span className="text-sm text-slate-500">{label}</span>
                <span className="text-sm text-slate-200 text-right">{value}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <p className="text-xs text-slate-600 text-center">To update your information, please contact support at info@speedcredit.rw</p>
    </div>
  );
}
