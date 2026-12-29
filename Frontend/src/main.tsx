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

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
