/* Manajemen FT — service worker (PWA + Web Push)
 * Jangan cache dokumen navigasi / RSC — itu memicu refresh loop di Next.js App Router.
 */
const CACHE = "mft-shell-v3";
const PRECACHE = ["/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Biarkan network murni: halaman app, RSC, API, Next assets, auth
  if (
    req.mode === "navigate" ||
    req.headers.get("accept")?.includes("text/html") ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/_next/") ||
    url.pathname.startsWith("/login") ||
    url.searchParams.has("_rsc") ||
    url.searchParams.has("__next")
  ) {
    return;
  }

  // Hanya cache aset statis ringan (ikon / manifest)
  if (url.pathname.startsWith("/icons/") || url.pathname.endsWith(".webmanifest")) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (!res.ok) return res;
          const copy = res.clone();
          void caches.open(CACHE).then((c) => c.put(req, copy));
          return res;
        });
      }),
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {
    title: "Manajemen FT",
    body: "Ada pemberitahuan baru",
    url: "/notifikasi",
    tag: "mft-" + Date.now(),
  };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch {
    /* ignore */
  }

  event.waitUntil(
    self.registration.showNotification(data.title || "Manajemen FT", {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: data.url || "/notifikasi" },
      // Tag unik agar notifikasi baru tidak menimpa diam-diam di beberapa HP
      tag: data.tag || "mft-" + Date.now(),
      renotify: true,
      vibrate: [160, 80, 160],
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const isInstall =
    event.action === "install" ||
    event.notification.tag === "mft-install" ||
    data.action === "install";
  // Publik & dashboard: pakai url dari notif (mis. /kirim?install=1), jangan paksa ke beranda
  const target = isInstall
    ? data.url || "/?install=1"
    : data.url || "/notifikasi";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          if (typeof client.navigate === "function") {
            try {
              const cur = new URL(client.url);
              const next = new URL(target, self.location.origin);
              if (cur.pathname !== next.pathname || cur.search !== next.search) {
                void client.navigate(target);
              }
            } catch {
              void client.navigate(target);
            }
          }
          try {
            client.postMessage({ type: "mft-install-focus" });
          } catch {
            /* ignore */
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    }),
  );
});
