import { useEffect, useState } from "react"
import { Link } from "react-router"
import { useApiData } from "../../hooks/useApi"
import type { ApiClientRow } from "../../types"
import { formatDate, formatShortDate } from "../../utils/format"
import { ClientStatusBadge } from "../../components/ui/Badge"
import { Search, Eye, AlertTriangle, Users } from "lucide-react"

const DEBOUNCE_MS = 350

export default function AdminClients() {
  const [q, setQ] = useState("")
  const [debouncedQ, setDebouncedQ] = useState("")

  // The search box debounces locally, but the matching itself is done by the server.
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQ(q.trim()), DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [q])

  const { data, error, loading, reload } = useApiData<ApiClientRow[]>(
    "/api/v1/admin/clients",
    { search: debouncedQ || undefined },
  )

  const clients = data ?? []
  const searching = debouncedQ.length > 0

  return (
    <div className="p-6 md:p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="font-display text-3xl text-slate-100 mb-1">Clients</h1>
          <p className="text-slate-500 text-sm">
            {loading
              ? "Loading clients…"
              : error
                ? "Could not load clients"
                : `${clients.length} ${searching ? "matching" : "registered"} clients`}
          </p>
        </div>
      </div>

      <div className="mb-5">
        <div className="relative max-w-sm">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500"
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, email or phone…"
            className="w-full pl-9 pr-4 py-2.5 bg-[#111827] border border-[#1e2d45] focus:border-emerald-500/50 rounded-xl text-sm text-slate-200 placeholder-slate-600 focus:outline-none transition-colors"
          />
        </div>
        {loading && !data && (
          <p className="text-xs text-slate-600 mt-2 ml-1">
            Searching the server…
          </p>
        )}
      </div>

      <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl overflow-hidden">
        {error ? (
          <div className="p-12 text-center">
            <AlertTriangle size={24} className="text-red-400 mx-auto mb-3" />
            <p className="text-slate-300 text-sm mb-1">
              Could not load clients
            </p>
            <p className="text-slate-500 text-xs mb-4">{error}</p>
            <button
              onClick={() => void reload()}
              className="px-4 py-2 text-xs bg-emerald-500 hover:bg-emerald-400 text-white rounded-lg transition-colors"
            >
              Retry
            </button>
          </div>
        ) : loading ? (
          <div className="p-16 flex items-center justify-center">
            <div className="w-8 h-8 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
          </div>
        ) : clients.length === 0 ? (
          <div className="py-12 text-center">
            <Users size={24} className="text-slate-600 mx-auto mb-3" />
            <p className="text-slate-400 text-sm">
              {searching
                ? "No clients match your search."
                : "No clients registered yet."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2d45]">
                  {[
                    "Name",
                    "National ID",
                    "Phone",
                    "Email",
                    "Loans",
                    "Last Login",
                    "Status",
                    "Joined",
                    "Actions",
                  ].map((h) => (
                    <th
                      key={h}
                      className="text-left px-4 py-3 text-xs text-slate-500 uppercase tracking-wider font-medium whitespace-nowrap"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {clients.map((c) => (
                  <tr
                    key={c.id}
                    className="border-b border-[#1e2d45] last:border-0 hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-xs font-semibold text-emerald-400">
                          {c.fullName?.[0] ?? "?"}
                        </div>
                        <span className="text-slate-200 font-medium whitespace-nowrap">
                          {c.fullName ?? "Unnamed client"}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-slate-500 font-mono text-xs">
                      {c.nationalId ?? "—"}
                    </td>
                    <td className="px-4 py-3.5 text-slate-400 whitespace-nowrap">
                      {c.phone ?? "—"}
                    </td>
                    <td className="px-4 py-3.5 text-slate-400">
                      {c.email ?? "—"}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <span className="text-slate-200 font-mono">
                        {c._count?.loans ?? 0}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-400 whitespace-nowrap">
                      {c.lastLoginAt ? (
                        formatShortDate(c.lastLoginAt)
                      ) : c.firstLoginAt ? (
                        <span className="text-slate-600">First login pending</span>
                      ) : (
                        <span className="text-slate-600">Never</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <ClientStatusBadge status={c.status} />
                    </td>
                    <td className="px-4 py-3.5 text-slate-500 whitespace-nowrap">
                      {formatDate(c.createdAt)}
                    </td>
                    <td className="px-4 py-3.5">
                      <Link
                        to={`/admin/clients/${c.id}`}
                        className="flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap"
                      >
                        <Eye size={13} />
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
