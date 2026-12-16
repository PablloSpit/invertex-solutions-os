/* Service worker mínimo e seguro.
   Cacheia apenas o shell estático público. Nunca cacheia HTML autenticado,
   respostas de API, Supabase ou qualquer dado do negócio. */
const CACHE = "invertex-shell-v2";
const SHELL = ["/manifest.webmanifest", "/pwa-icons/icon-192.png", "/pwa-icons/icon-512.png", "/pwa-icons/icon-maskable-512.png", "/pwa-icons/apple-touch-icon.png", "/brand/icon.png", "/offline.html"];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;
  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).catch(() => caches.match("/offline.html")));
    return;
  }
  if (SHELL.includes(url.pathname) || url.pathname.startsWith("/_next/static/")) {
    event.respondWith(caches.match(event.request).then((hit) => hit || fetch(event.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(event.request, copy));
      return res;
    })));
  }
});
