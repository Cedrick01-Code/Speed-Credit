import { useEffect, useState } from "react"
import { CloudOff, RefreshCw } from "lucide-react"
import { onQueueChange, onQueueDropped, type StoredRequest } from "../../services/offlineQueue"
import { startOfflineSync, type DrainResult } from "../../services/offlineSync"

/**
 * Offline posture of the app: whether the browser can reach the API, and how
 * many writes are still parked in IndexedDB waiting to be replayed.
 */
export default function OfflineBanner() {
  const [online, setOnline] = useState(navigator.onLine)
  const [queued, setQueued] = useState(0)
  const [dropped, setDropped] = useState<StoredRequest | null>(null)
  const [lastDrain, setLastDrain] = useState<DrainResult | null>(null)

  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener("online", up)
    window.addEventListener("offline", down)

    const stopQueueWatch = onQueueChange(setQueued)
    const stopDropWatch = onQueueDropped((entry) => setDropped(entry))
    const stopSync = startOfflineSync((result) => {
      if (result.sent || result.failed) setLastDrain(result)
    })

    return () => {
      window.removeEventListener("online", up)
      window.removeEventListener("offline", down)
      stopQueueWatch()
      stopDropWatch()
      stopSync()
    }
  }, [])

  if (online && queued === 0 && !dropped && !lastDrain) return null

  return (
    <div className="mb-4 space-y-2">
      {!online && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
          <CloudOff size={14} />
          You are offline. Payment evidence and applications are saved on this device
          {queued > 0 ? ` (${queued} queued)` : ""} and sent when the connection returns.
        </div>
      )}
      {online && queued > 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-xs text-blue-300">
          <RefreshCw size={14} />
          {queued} write(s) still waiting to be sent.
        </div>
      )}
      {lastDrain && online && queued === 0 && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          {lastDrain.sent} queued write(s) sent.
        </div>
      )}
      {dropped && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          A queued {dropped.scope} was rejected by the server after {dropped.attempts ?? 3}{" "}
          attempts: {dropped.lastError ?? "no reason given"}. Submit it again from the form.
        </div>
      )}
    </div>
  )
}
