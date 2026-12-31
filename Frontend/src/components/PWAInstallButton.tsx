import { useEffect, useState } from "react"

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>
}

export default function PWAInstallButton() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(false)

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault()
      setInstallEvent(event as InstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setInstallEvent(null)
    }
    if (
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone
    ) {
      setInstalled(true)
    }
    window.addEventListener("beforeinstallprompt", onPrompt)
    window.addEventListener("appinstalled", onInstalled)
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt)
      window.removeEventListener("appinstalled", onInstalled)
    }
  }, [])

  if (installed) return null

  const install = async () => {
    if (!installEvent) {
      window.alert(/Android/i.test(navigator.userAgent) ? "To install Speed Credit, open the Chrome menu (⋮) and tap Install app or Add to Home screen. If the option is missing, open this site in Chrome and reload it." : "To install Speed Credit, use your browser menu and choose Add to Home Screen or Install app.")
      return
    }
    await installEvent.prompt()
    const choice = await installEvent.userChoice
    if (choice.outcome === "accepted") setInstalled(true)
    setInstallEvent(null)
  }

  return (
    <button
      type="button"
      onClick={install}
      aria-label="Install Speed Credit app"
      className="fixed bottom-4 left-1/2 z-[100] -translate-x-1/2 rounded-full border border-white/20 bg-emerald-700 px-6 py-3 text-sm font-semibold text-white shadow-2xl shadow-emerald-950/30 transition hover:bg-emerald-600 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300"
    >
      Install Speed Credit
    </button>
  )
}
