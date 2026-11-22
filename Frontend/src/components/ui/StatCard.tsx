import type { ReactNode } from "react"

interface StatCardProps {
  label: string
  value: string | number
  sub?: string
  icon?: ReactNode
  accent?: "emerald" | "indigo" | "amber" | "red" | "slate"
  mono?: boolean
}

const accentClasses = {
  emerald: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
  indigo: "text-indigo-400 bg-indigo-500/10 border-indigo-500/20",
  amber: "text-amber-400 bg-amber-500/10 border-amber-500/20",
  red: "text-red-400 bg-red-500/10 border-red-500/20",
  slate: "text-slate-400 bg-slate-500/10 border-slate-500/20",
}

export default function StatCard({
  label,
  value,
  sub,
  icon,
  accent = "emerald",
  mono = true,
}: StatCardProps) {
  return (
    <div className="bg-[#111827] border border-[#1e2d45] rounded-xl p-5 flex flex-col gap-3 hover:border-[#2a3f5f] transition-colors">
      {icon && (
        <div
          className={`w-9 h-9 rounded-lg border flex items-center justify-center ${accentClasses[accent]}`}
        >
          {icon}
        </div>
      )}
      <div>
        <p className="text-xs text-slate-500 uppercase tracking-wider font-medium mb-1">
          {label}
        </p>
        <p
          className={`text-2xl font-semibold text-slate-100 ${
            mono ? "font-mono" : ""
          }`}
          style={{ fontFamily: mono ? "var(--font-data)" : undefined }}
        >
          {value}
        </p>
        {sub && <p className="text-xs text-slate-500 mt-1">{sub}</p>}
      </div>
    </div>
  )
}
