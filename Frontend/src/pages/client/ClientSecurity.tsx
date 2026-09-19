import { Shield, Lock, Eye, EyeOff } from "lucide-react";
import { useState } from "react";

export default function ClientSecurity() {
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);

  return (
    <div className="p-6 md:p-8 max-w-2xl mx-auto">
      <div className="mb-8">
        <h1 className="font-display text-3xl text-slate-100 mb-1">Security</h1>
        <p className="text-slate-500 text-sm">Manage your password and account security.</p>
      </div>

      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6 mb-5">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
            <Lock size={16} className="text-indigo-400" />
          </div>
          <h2 className="text-slate-200 font-semibold">Change Password</h2>
        </div>
        <div className="space-y-4">
          <div>
            <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">Current Password</label>
            <div className="relative">
              <input type={showCurrent ? "text" : "password"} placeholder="••••••••" className="w-full bg-[#0d1626] border border-[#1e2d45] focus:border-indigo-500/50 rounded-xl px-4 py-2.5 pr-10 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors" />
              <button type="button" onClick={() => setShowCurrent(!showCurrent)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300">
                {showCurrent ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">New Password</label>
            <div className="relative">
              <input type={showNew ? "text" : "password"} placeholder="Min 8 characters" className="w-full bg-[#0d1626] border border-[#1e2d45] focus:border-indigo-500/50 rounded-xl px-4 py-2.5 pr-10 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors" />
              <button type="button" onClick={() => setShowNew(!showNew)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300">
                {showNew ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-500 uppercase tracking-wider block mb-1.5">Confirm New Password</label>
            <input type="password" placeholder="Repeat new password" className="w-full bg-[#0d1626] border border-[#1e2d45] focus:border-indigo-500/50 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors" />
          </div>
          <button className="bg-indigo-500 hover:bg-indigo-400 text-white px-5 py-2.5 rounded-xl text-sm font-medium transition-colors">Update Password</button>
        </div>
      </div>

      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
            <Shield size={16} className="text-emerald-400" />
          </div>
          <h2 className="text-slate-200 font-semibold">Account Security</h2>
        </div>
        <div className="space-y-3 text-sm text-slate-400">
          <p>• Your account uses secure authentication with session tokens.</p>
          <p>• Passwords are encrypted and never stored in plain text.</p>
          <p>• Only your own data is accessible to your account.</p>
          <p>• Contact support immediately if you suspect unauthorized access.</p>
        </div>
      </div>
    </div>
  );
}
