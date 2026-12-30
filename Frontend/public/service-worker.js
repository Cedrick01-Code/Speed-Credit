const SHELL_CACHE = "speed-credit-shell-v5"
const ASSET_CACHE = "speed-credit-assets-v5"
const APP_SHELL = ["/", "/index.html", "/manifest.webmanifest"]

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== ASSET_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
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

  // API responses are per-session: they are always fetched live and never
  // written to cache, so one borrower's data can never be served to another.
  if (isApiRequest(url)) {
    event.respondWith(fetch(request))
    return
  }

  // Built assets are content-hashed, so a cache hit is always the right file.
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached
        return fetch(request).then((response) => {
          const clone = response.clone()
          caches.open(ASSET_CACHE).then((cache) => cache.put(request, clone))
          return response
        })
      }),
    )
    return
  }

  // Everything else (the shell, pages) is network-first so a deployed build is
  // picked up immediately, falling back to cache when offline.
  event.respondWith(
    fetch(request)
      .then((response) => {
        const clone = response.clone()
        caches.open(SHELL_CACHE).then((cache) => cache.put(request, clone))
        return response
      })
      .catch(() =>
        caches
          .match(request)
          .then((cached) => cached ?? caches.match("/index.html")),
      ),
  )
})

// A queued write replayed by the page: tell every tab so their badges update.
self.addEventListener("message", (event) => {
  if (event.data?.type === "queue-changed") {
    self.clients.matchAll().then((clients) =>
      clients.forEach((client) => client.postMessage(event.data)),
    )
  }
})

self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch {
    payload = { title: "Speed Credit", body: event.data?.text() ?? "You have a new account notification." };
  }
  const title = payload.title || "Speed Credit";
  const options = {
    body: payload.body || "You have a new account notification.",
    icon: "/icons/icon.svg",
    badge: "/icons/icon.svg",
    tag: payload.tag || "speed-credit-notification",
    renotify: false,
    data: { url: payload.url || "/" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if ("focus" in client) {
        await client.navigate(target.href);
        return client.focus();
      }
    }
    return self.clients.openWindow(target.href);
  })());
});
