import { useState } from "react"
import { useApiData, useAction } from "../../hooks/useApi"
import { api } from "../../services/api"
import { formatDate } from "../../utils/format"
import type { ApiNotification } from "../../types"
import PushNotifications from "../../components/PushNotifications"
import {
  Bell,
  CheckCircle,
  AlertTriangle,
  Info,
  Clock,
  Trash2,
  Loader2,
  AlertCircle,
  Search,
} from "lucide-react"

const typeConfig: Record<ApiNotification["type"], {
  icon: typeof Bell
  color: string
}> = {
  LOAN_APPROVED: { icon: CheckCircle, color: "text-emerald-400" },
  LOAN_APPLICATION_SUBMITTED: { icon: Bell, color: "text-blue-400" },
  PAYMENT_DUE: { icon: Clock, color: "text-amber-400" },
  PAYMENT_RECEIVED: { icon: CheckCircle, color: "text-emerald-400" },
  OVERDUE: { icon: AlertTriangle, color: "text-red-400" },
  LOAN_COMPLETED: { icon: CheckCircle, color: "text-indigo-400" },
  INFO: { icon: Info, color: "text-blue-400" },
}

export default function ClientNotifications() {
  const notifications = useApiData<ApiNotification[]>(
    "/api/v1/client/notifications",
  )
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [query, setQuery] = useState("")

  const markAll = useAction<{ all: true }, { read: number }>(() =>
    api.post<{ read: number }>("/api/v1/client/notifications/read-all"),
  )

  const rows = (notifications.data ?? []).filter((n) => `${n.title} ${n.message} ${n.type}`.toLowerCase().includes(query.toLowerCase()))
  const unread = rows.filter((n) => !n.read).length

  const markOne = async (id: string) => {
    setBusyId(id)
    setActionError(null)
    try {
      await api.post(`/api/v1/client/notifications/${id}/read`)
      await notifications.reload()
    } catch (cause) {
      setActionError(
        cause instanceof Error ? cause.message : "Could not update notification.",
      )
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (id: string) => {
    setBusyId(id)
    setActionError(null)
    try {
      await api.del(`/api/v1/client/notifications/${id}`)
      await notifications.reload()
    } catch (cause) {
      setActionError(
        cause instanceof Error ? cause.message : "Could not delete notification.",
      )
    } finally {
      setBusyId(null)
    }
  }

  if (notifications.loading && !notifications.data) {
    return (
      <div className="flex items-center gap-3 text-slate-400 text-sm py-16 justify-center">
        <Loader2 size={16} className="animate-spin" /> Loading notifications…
      </div>
    )
  }

  if (notifications.error) {
    return (
      <div className="bg-[#111827] border border-red-500/30 rounded-2xl p-6 flex items-start gap-3">
        <AlertCircle size={18} className="text-red-400 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-slate-200 font-medium text-sm">
            Could not load your notifications
          </p>
          <p className="text-slate-500 text-sm mt-1">{notifications.error}</p>
          <button
            onClick={() => void notifications.reload()}
            className="mt-3 text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
          >
            Try again
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">\n      <PushNotifications basePath="/api/v1/client" />
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-8">
        <div>
          <h1 className="font-display text-2xl md:text-3xl text-slate-100 mb-1">
            Notifications
          </h1>
          <p className="text-slate-500 text-sm">{unread} unread</p>
        </div>
        <button
          onClick={() =>
            void markAll
              .execute({ all: true }, "All notifications marked as read.")
              .then(() => notifications.reload())
          }
          disabled={markAll.pending || unread === 0}
          className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
        >
          {markAll.pending && (
            <Loader2 size={11} className="animate-spin" />
          )}
          Mark all read
        </button>
      </div>

      {actionError && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-400">
          <AlertCircle size={14} className="flex-shrink-0" /> {actionError}
        </div>
      )}
      <label className="flex items-center gap-2 rounded-xl border border-[#1e2d45] bg-[#111827] px-3 py-2.5 text-slate-400"><Search size={16}/><input aria-label="Search notifications" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search notifications" className="w-full bg-transparent text-sm text-slate-200 outline-none placeholder:text-slate-600"/></label>
      {markAll.error && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-400">
          <AlertCircle size={14} className="flex-shrink-0" /> {markAll.error}
        </div>
      )}
      {markAll.message && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-sm text-emerald-400">
          <CheckCircle size={14} className="flex-shrink-0" /> {markAll.message}
        </div>
      )}

      {rows.length === 0 ? (
        <div className="bg-[#111827] border border-[#1e2d45] rounded-2xl p-8 md:p-12 text-center">
          <Bell size={24} className="text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400">No notifications.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((n) => {
            const { icon: Icon, color } = typeConfig[n.type] ?? typeConfig.INFO
            return (
              <div
                key={n.id}
                onClick={() => {
                  if (!n.read && busyId !== n.id) void markOne(n.id)
                }}
                className={`flex items-start gap-4 p-4 rounded-xl border cursor-pointer transition-colors ${
                  n.read
                    ? "bg-[#111827] border-[#1e2d45] opacity-60"
                    : "bg-[#111827] border-[#1e2d45] hover:border-slate-600"
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 ${
                    n.read ? "bg-slate-800" : "bg-slate-800"
                  }`}
                >
                  <Icon size={15} className={color} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                    <p className="text-sm font-medium text-slate-200">
                      {n.title}
                    </p>
                    {!n.read && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 flex-shrink-0" />
                    )}
                  </div>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    {n.message}
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    {formatDate(n.createdAt)}
                  </p>
                </div>
                {busyId === n.id ? (
                  <Loader2 size={14} className="animate-spin text-slate-500 mt-1" />
                ) : (
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {!n.read && (
                      <button
                        onClick={(event) => {
                          event.stopPropagation()
                          void markOne(n.id)
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-400 hover:bg-white/5 transition-colors"
                        aria-label="Mark as read"
                      >
                        <CheckCircle size={14} />
                      </button>
                    )}
                    <button
                      onClick={(event) => {
                        event.stopPropagation()
                        void remove(n.id)
                      }}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-white/5 transition-colors"
                      aria-label="Delete notification"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
