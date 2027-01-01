const SHELL_CACHE = "speed-credit-shell-v6"
const ASSET_CACHE = "speed-credit-assets-v6"
const APP_SHELL = ["/", "/index.html", "/manifest.webmanifest"]

async function safeCachePut(cacheName, request, response) {
  if (!response || !response.ok || response.type === "opaque") return
  try {
    const cache = await caches.open(cacheName)
    await cache.put(request, response.clone())
  } catch (error) {
    // Cache quota/storage failures must never turn a successful network
    // response into a failed page or asset request.
    console.warn("Speed Credit: cache write skipped:", request.url, error)
  }
}

async function cachedOrOfflineResponse(request, fallbackText) {
  try {
    const cached = await caches.match(request)
    if (cached) return cached
  } catch (error) {
    console.warn("Speed Credit: cache lookup failed:", request.url, error)
  }

  return new Response(fallbackText, {
    status: 503,
    statusText: "Service Unavailable",
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  })
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(SHELL_CACHE)
        await cache.addAll(APP_SHELL)
      } catch (error) {
        // Installation can still proceed when the shell cannot be prefetched.
        // The active worker will retry requests when the network is available.
        console.warn("Speed Credit: app-shell precache failed:", error)
      }
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys()
        await Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== ASSET_CACHE)
            .map((key) => caches.delete(key)),
        )
      } catch (error) {
        console.warn("Speed Credit: old cache cleanup failed:", error)
      }
      await self.clients.claim()
    })(),
  )
})

function isApiRequest(url) {
  return url.pathname.startsWith("/api/")
}

self.addEventListener("fetch", (event) => {
  const { request } = event
  if (request.method !== "GET") return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // API data is user/session-specific. Never cache it or serve another
  // session's response; report a clear offline response if the API is down.
  if (isApiRequest(url)) {
    event.respondWith(
      fetch(request).catch((error) => {
        console.warn("Speed Credit: API request failed:", request.url, error)
        return new Response(
          JSON.stringify({
            success: false,
            message: "The server is temporarily unreachable. Check your connection and try again.",
            offline: true,
          }),
          {
            status: 503,
            statusText: "Service Unavailable",
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        )
      }),
    )
    return
  }

  // Vite build assets are content-hashed: cache-first is safe and efficient.
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      (async () => {
        try {
          const cached = await caches.match(request)
          if (cached) return cached
        } catch (error) {
          console.warn("Speed Credit: asset cache lookup failed:", request.url, error)
        }

        try {
          const response = await fetch(request)
          if (response.ok) await safeCachePut(ASSET_CACHE, request, response)
          return response
        } catch (error) {
          console.warn("Speed Credit: asset fetch failed:", request.url, error)
          return new Response(
            "This application asset is temporarily unavailable. Check your connection and reload.",
            {
              status: 503,
              statusText: "Service Unavailable",
              headers: {
                "Content-Type": "text/plain; charset=utf-8",
                "Cache-Control": "no-store",
              },
            },
          )
        }
      })(),
    )
    return
  }

  // Navigation and shell resources are network-first so new deployments are
  // picked up immediately, with cached content used when the network is down.
  event.respondWith(
    (async () => {
      try {
        const response = await fetch(request)
        if (response.ok) await safeCachePut(SHELL_CACHE, request, response)
        return response
      } catch (error) {
        console.warn("Speed Credit: shell request failed:", request.url, error)
        try {
          const cached = await caches.match(request)
          if (cached) return cached

          if (request.mode === "navigate") {
            const shell = await caches.match("/index.html")
            if (shell) return shell
          }
        } catch (cacheError) {
          console.warn("Speed Credit: offline shell lookup failed:", cacheError)
        }

        return new Response(
          "Speed Credit is offline and this page is not available in the saved app shell. Reconnect and try again.",
          {
            status: 503,
            statusText: "Service Unavailable",
            headers: {
              "Content-Type": "text/plain; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        )
      }
    })(),
  )
})

// A queued write replayed by the page: tell every tab so their badges update.
self.addEventListener("message", (event) => {
  if (event.data?.type === "queue-changed") {
    event.waitUntil(
      self.clients.matchAll().then((clients) =>
        clients.forEach((client) => client.postMessage(event.data)),
      ),
    )
  }
})

self.addEventListener("push", (event) => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = {
      title: "Speed Credit",
      body: event.data?.text() ?? "You have a new account notification.",
    }
  }

  const title = payload.title || "Speed Credit"
  const options = {
    body: payload.body || "You have a new account notification.",
    icon: "/icons/icon.svg",
    badge: "/icons/icon.svg",
    tag: payload.tag || "speed-credit-notification",
    renotify: false,
    data: { url: payload.url || "/" },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || "/", self.location.origin)
  if (target.origin !== self.location.origin) return

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      })
      for (const client of windows) {
        if ("focus" in client) {
          await client.navigate(target.href)
          return client.focus()
        }
      }
      return self.clients.openWindow(target.href)
    })(),
  )
})
