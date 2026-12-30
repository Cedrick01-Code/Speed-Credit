import { useMemo, useState } from "react"
import { useApiData, useAction } from "../../hooks/useApi"
import { api } from "../../services/api"
import type { ApiNotification } from "../../types"
import PushNotifications from "../../components/PushNotifications"
import {
  Bell,
  CheckCheck,
  CheckCircle,
  AlertTriangle,
  Clock,
  Wallet,
  PartyPopper,
  X,
  Loader2,
  AlertCircle,
  RefreshCw,
} from "lucide-react"

const iconMap: Record<ApiNotification["type"], { icon: typeof Bell; color: string }> = {
  LOAN_APPLICATION_SUBMITTED: { icon: Wallet, color: "text-sky-400" },
  LOAN_APPROVED: { icon: CheckCircle, color: "text-emerald-400" },
  PAYMENT_DUE: { icon: Clock, color: "text-amber-400" },
  PAYMENT_RECEIVED: { icon: Wallet, color: "text-emerald-400" },
  OVERDUE: { icon: AlertTriangle, color: "text-red-400" },
  LOAN_COMPLETED: { icon: PartyPopper, color: "text-indigo-400" },
  INFO: { icon: Bell, color: "text-blue-400" },
}

function stamp(iso: string): string {
  const date = new Date(iso)
  return `${date.toLocaleDateString("en-RW")} · ${date.toLocaleTimeString("en-RW", {
    hour: "2-digit",
    minute: "2-digit",
  })}`
}

export default function AdminNotifications() {
  const [filter, setFilter] = useState<"all" | "unread">("all")
  const [busyId, setBusyId] = useState<string | null>(null)

  // The notification routes live under /client but authorise any signed-in user
  // for their own rows.
  const feed = useApiData<ApiNotification[]>(
    "/api/v1/admin/notifications",
    undefined,
    [],
    15_000,
  )
  const notifications = useMemo(() => feed.data ?? [], [feed.data])
  const visible = filter === "unread" ? notifications.filter((n) => !n.read) : notifications
  const unreadCount = notifications.filter((n) => !n.read).length

  const markRead = useAction<ApiNotification, { read: boolean }>(
    (notification) => api.post<{ read: boolean }>(`/api/v1/admin/notifications/${notification.id}/read`),
    () => {
      setBusyId(null)
      void feed.reload()
    },
  )

  const markAllRead = useAction<undefined, { read: number }>(
    () => api.post<{ read: number }>("/api/v1/admin/notifications/read-all"),
    () => {
      setBusyId(null)
      void feed.reload()
    },
  )

  const remove = useAction<ApiNotification, { deleted: boolean }>(
    (notification) => api.del<{ deleted: boolean }>(`/api/v1/admin/notifications/${notification.id}`),
    () => {
      setBusyId(null)
      void feed.reload()
    },
  )

  return (
    <div className="p-6 space-y-6">\n      <PushNotifications basePath="/api/v1/admin" />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-slate-100 mb-1 flex items-center gap-2">
            Notifications
            {unreadCount > 0 && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                {unreadCount} unread
              </span>
            )}
          </h1>
          <p className="text-slate-500 text-sm">System alerts and important events for this account.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#111827] border border-[#1e2d45] rounded-xl">
            {(["all", "unread"] as const).map((key) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 text-xs rounded-lg capitalize transition-colors ${
                  filter === key
                    ? "bg-emerald-500/15 text-emerald-400"
                    : "text-slate-500 hover:text-slate-300"
                }`}
              >
                {key}
              </button>
            ))}
          </div>
          <button
            onClick={() => void feed.reload()}
            disabled={feed.loading}
            className="flex items-center gap-2 px-3 py-2 border border-[#1e2d45] text-slate-400 hover:text-slate-200 text-xs rounded-xl transition-colors disabled:opacity-50"
          >
            <RefreshCw size={13} className={feed.loading ? "animate-spin" : ""} />
            Refresh
          </button>
          <button
            onClick={() => void markAllRead.execute(undefined)}
            disabled={markAllRead.pending || unreadCount === 0}
            className="flex items-center gap-2 px-3 py-2 bg-emerald-500 hover:bg-emerald-400 text-white text-xs rounded-xl transition-colors font-medium disabled:opacity-50"
          >
            {markAllRead.pending ? <Loader2 size={13} className="animate-spin" /> : <CheckCheck size={13} />}
            Mark all read
          </button>
        </div>
      </div>

      {feed.error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 flex items-start gap-3">
          <AlertCircle size={16} className="text-red-400 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-red-400 text-sm font-medium">{feed.error}</p>
            <p className="text-red-300/70 text-xs mt-1">Your notifications could not be loaded.</p>
          </div>
          <button
            onClick={() => void feed.reload()}
            className="px-3 py-1.5 text-xs border border-red-500/30 rounded-lg text-red-300 hover:bg-red-500/10 transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      {remove.error && (
        <p className="text-red-400 text-sm">Action failed: {remove.error}</p>
      )}
      {markRead.error && <p className="text-red-400 text-sm">Action failed: {markRead.error}</p>}
      {markAllRead.error && <p className="text-red-400 text-sm">Action failed: {markAllRead.error}</p>}

      {feed.loading && notifications.length === 0 ? (
        <div className="p-12 flex items-center justify-center gap-3 text-slate-400 bg-[#111827] border border-[#1e2d45] rounded-xl">
          <Loader2 size={18} className="animate-spin" />
          <span className="text-sm">Loading notifications...</span>
        </div>
      ) : visible.length === 0 ? (
        <div className="p-8 text-center text-slate-500 text-sm bg-[#111827] border border-[#1e2d45] rounded-xl">
          {filter === "unread" ? "Nothing unread." : "No notifications."}
        </div>
      ) : (
        <div className={`space-y-3 ${feed.loading ? "opacity-60" : ""}`}>
          {visible.map((notification) => {
            const { icon: Icon, color } = iconMap[notification.type] ?? { icon: Bell, color: "text-slate-400" }
            const busy = busyId === notification.id
            return (
              <div
                key={notification.id}
                className={`flex items-start gap-4 p-4 bg-[#111827] border rounded-xl transition-colors ${
                  notification.read ? "border-[#1e2d45]" : "border-emerald-500/30"
                }`}
              >
                <Icon size={18} className={`${color} flex-shrink-0 mt-0.5`} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-200 mb-0.5">
                    {notification.title}
                    {!notification.read && (
                      <span className="ml-2 inline-flex px-2 py-0.5 text-[10px] uppercase tracking-wider rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                        new
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-slate-400 leading-relaxed">{notification.message}</p>
                  <p className="text-xs text-slate-600 mt-1.5 flex items-center gap-1">
                    <Clock size={11} />
                    {stamp(notification.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2 ml-4">
                  {!notification.read && (
                    <button
                      onClick={() => {
                        setBusyId(notification.id)
                        void markRead.execute(notification)
                      }}
                      disabled={busy}
                      aria-label={`Mark ${notification.title} as read`}
                      className="p-1.5 text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 rounded-lg transition-colors disabled:opacity-50"
                    >
                      {busy ? <Loader2 size={14} className="animate-spin" /> : <CheckCheck size={14} />}
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setBusyId(notification.id)
                      void remove.execute(notification)
                    }}
                    disabled={busy}
                    aria-label={`Delete notification ${notification.title}`}
                    className="p-1.5 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg transition-colors disabled:opacity-50"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
