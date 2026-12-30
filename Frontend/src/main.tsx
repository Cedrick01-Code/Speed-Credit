import React from "react"
import ReactDOM from "react-dom/client"
import { Capacitor } from "@capacitor/core"
import App from "./App"
import "./index.css"

// PWA recovery is for browser-installed web apps only. A native Capacitor
// WebView must not unregister service workers or force a startup reload.
if (!Capacitor.isNativePlatform() && "serviceWorker" in navigator) {
  const recoveryUrl = new URL(window.location.href)
  const alreadyRecovered = recoveryUrl.searchParams.get("__sc_pwa_recovered") === "1"

  if (alreadyRecovered) {
    recoveryUrl.searchParams.delete("__sc_pwa_recovered")
    window.history.replaceState({}, "", recoveryUrl)
    void navigator.serviceWorker.register("/service-worker.js", { scope: "/" }).catch((error) => {
      console.warn("Speed Credit service worker registration failed:", error)
    })
  } else {
    recoveryUrl.searchParams.set("__sc_pwa_recovered", "1")
    window.history.replaceState({}, "", recoveryUrl)
    void (async () => {
      try {
        const registrations = await navigator.serviceWorker.getRegistrations()
        await Promise.all(registrations.map((registration) => registration.unregister()))
        if ("caches" in window) {
          const keys = await caches.keys()
          await Promise.all(keys.map((key) => caches.delete(key)))
        }
        window.location.reload()
      } catch (error) {
        console.warn("Speed Credit PWA recovery failed:", error)
      }
    })()
  }
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error) {
    console.error("Speed Credit render failure:", error)
  }

  render() {
    if (this.state.failed) {
      return (
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#0b1120", color: "#e2e8f0", fontFamily: "system-ui, sans-serif" }}>
          <section style={{ maxWidth: 420, textAlign: "center" }}>
            <h1 style={{ fontSize: 24, marginBottom: 12 }}>Speed Credit could not load</h1>
            <p style={{ color: "#94a3b8", lineHeight: 1.6 }}>The application encountered an unexpected error. Reload the page to try again.</p>
            <button onClick={() => window.location.reload()} style={{ marginTop: 20, padding: "12px 20px", border: 0, borderRadius: 10, background: "#10b981", color: "white", fontWeight: 600 }}>Reload application</button>
          </section>
        </main>
      )
    }
    return this.props.children
  }
}

const root = document.getElementById("root")
if (!root) throw new Error("Speed Credit root element is missing")

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>,
)
