import { useEffect, useState } from "react"
import { BellRing, BellOff, CheckCircle2, AlertCircle, Loader2 } from "lucide-react"
import { api } from "../../services/api"

type PushStatus = { enabled: boolean; devices: number }
type PushKey = { publicKey: string }

function decodeKey(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/")
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4)
  const raw = atob(padded)
  return Uint8Array.from(raw, (char) => char.charCodeAt(0))
}

export default function PushNotifications({ basePath }: { basePath: "/api/v1/admin" | "/api/v1/client" }) {
  const [status, setStatus] = useState<PushStatus | null>(null)
  const [localEnabled, setLocalEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const supported = typeof window !== "undefined" && "serviceWorker" in navigator &&
    "PushManager" in window && "Notification" in window

  const refresh = async () => {
    try {
      const result = await api.get<PushStatus>(`${basePath}/push/status`)
      setStatus(result)
      const registration = await navigator.serviceWorker?.getRegistration("/")
      const localSubscription = await registration?.pushManager.getSubscription()
      setLocalEnabled(Boolean(localSubscription))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not check notification settings.")
    }
  }

  useEffect(() => { void refresh() }, [basePath])

  const enable = async () => {
    setBusy(true); setError(null); setMessage(null)
    try {
      if (!supported) throw new Error("This browser does not support web push notifications.")
      if (!window.isSecureContext) throw new Error("Push notifications require a secure HTTPS connection.")
      let permission = Notification.permission
      if (permission === "default") permission = await Notification.requestPermission()
      if (permission !== "granted") throw new Error(permission === "denied"
        ? "Notifications are blocked in browser settings. Allow them for Speed Credit, then try again."
        : "Notification permission was not granted.")
      const config = await api.get<PushKey>(`${basePath}/push/public-key`)
      const registration = await navigator.serviceWorker.register("/service-worker.js", { scope: "/" })
      await navigator.serviceWorker.ready
      let subscription = await registration.pushManager.getSubscription()
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeKey(config.publicKey) as BufferSource,
        })
      }
      await api.post(`${basePath}/push/subscribe`, {
        ...subscription.toJSON(),
        userAgent: navigator.userAgent,
      })
      setLocalEnabled(true)
      await refresh()
      setMessage("Browser notifications are enabled on this device.")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not enable browser notifications.")
    } finally { setBusy(false) }
  }

  const disable = async () => {
    setBusy(true); setError(null); setMessage(null)
    try {
      const registration = await navigator.serviceWorker.getRegistration("/")
      const subscription = await registration?.pushManager.getSubscription()
      if (subscription) {
        await api.del(`${basePath}/push/subscribe`, { endpoint: subscription.endpoint })
        await subscription.unsubscribe()
      }
      setLocalEnabled(false)
      await refresh()
      setMessage("Browser notifications were disabled on this device.")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not disable browser notifications.")
    } finally { setBusy(false) }
  }

  return (
    <section className="mb-6 rounded-2xl border border-[#1e2d45] bg-[#111827] p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
            <BellRing size={18} className="text-emerald-400" />
          </div>
          <div>
            <h2 className="font-semibold text-slate-100">Device notifications</h2>
            <p className="mt-1 max-w-xl text-sm text-slate-400">
              Receive important Speed Credit alerts on this browser or installed app, even when it is closed.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {status?.enabled ? `Enabled on ${status.devices} device(s)` : "No devices have enabled push notifications"}
            </p>
          </div>
        </div>
        {localEnabled ? (
          <button onClick={() => void disable()} disabled={busy}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-600 px-4 py-2.5 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-50">
            {busy ? <Loader2 size={15} className="animate-spin"/> : <BellOff size={15}/>} Disable on this device
          </button>
        ) : (
          <button onClick={() => void enable()} disabled={busy || !supported}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-400 disabled:opacity-50">
            {busy ? <Loader2 size={15} className="animate-spin"/> : <BellRing size={15}/>} Enable notifications
          </button>
        )}
      </div>
      {!supported && <p className="mt-3 text-xs text-amber-400">This browser does not support device push notifications.</p>}
      {error && <p className="mt-3 flex items-center gap-2 text-sm text-red-400"><AlertCircle size={14}/>{error}</p>}
      {message && <p className="mt-3 flex items-center gap-2 text-sm text-emerald-400"><CheckCircle2 size={14}/>{message}</p>}
    </section>
  )
}
