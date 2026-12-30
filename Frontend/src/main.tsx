import React from "react"
import ReactDOM from "react-dom/client"
import App from "./App"
import "./index.css"

if ("serviceWorker" in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller)
  let reloadingForUpdate = false
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController && !reloadingForUpdate) {
      reloadingForUpdate = true
      window.location.reload()
    }
  })

  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/service-worker.js", { updateViaCache: "none" }).catch((error) => {
      console.warn("Service worker registration failed:", error)
    })
  })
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

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>,
)
