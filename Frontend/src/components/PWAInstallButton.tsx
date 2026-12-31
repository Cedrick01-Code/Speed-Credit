import { useEffect, useState } from "react"
import { Capacitor } from "@capacitor/core"

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>
}

// This is the APK asset itself, not the GitHub release page.
const ANDROID_APK_URL =
  "https://github.com/Cedrick01-Code/Speed-Credit/releases/download/android-latest/speed-credit.apk"

export default function PWAInstallButton() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(false)

  useEffect(() => {
    // A native Capacitor build is already installed; never show an APK download
    // button inside the installed Android application.
    if (Capacitor.isNativePlatform()) {
      setInstalled(true)
      return
    }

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
    if (/Android/i.test(navigator.userAgent)) {
      // Trigger a real file download from the user's tap. The release asset
      // responds as an Android package attachment, so the browser download
      // manager receives speed-credit.apk instead of showing GitHub's page.
      const link = document.createElement("a")
      link.href = ANDROID_APK_URL
      link.download = "speed-credit.apk"
      link.rel = "noopener"
      link.style.display = "none"
      document.body.appendChild(link)
      link.click()
      link.remove()
      return
    }

    if (!installEvent) {
      window.alert("To install Speed Credit, use your browser menu and choose Install app or Add to Home Screen.")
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
