/* Service worker do InVertex Solutions (PWA sempre atualizado).
 *
 * Atualização: cada deploy publica um sw.js novo; o navegador detecta,
 * a página mostra "Nova versão disponível — atualizar" e, ao tocar, o
 * worker novo assume e a página recarrega uma vez. Ninguém precisa
 * desinstalar/reinstalar o aplicativo para receber alterações.
 *
 * Cache: só a casca pública (ícones, manifest, offline) e os arquivos
 * estáticos com hash do Next. HTML é sempre rede primeiro (versão nova
 * aparece na hora); API, autenticação e dados logados nunca são cacheados.
 * Nunca cacheia HTML autenticado, respostas de API ou dado do negócio.
 *
 * Push: recebe a notificação, mostra na barra do celular/computador e
 * avisa as janelas abertas (venda toca o som de caixa registradora).
 */
const CACHE = "invertex-shell-v10";
const SHELL = [
  "/manifest.webmanifest",
  "/pwa-icons/icon-192.png?v=4",
  "/pwa-icons/icon-512.png?v=4",
  "/pwa-icons/icon-maskable-512.png?v=4",
  "/pwa-icons/apple-touch-icon.png?v=4",
  "/brand/icon.png?v=4",
  "/offline.html",
];

self.addEventListener("install", (event) => {
  // Sem skipWaiting aqui: se já existe uma versão rodando, a nova espera
  // a pessoa tocar em "atualizar". Na primeira instalação não há versão
  // anterior, então ela ativa sozinha.
  // Um arquivo da casca falhando não pode travar a instalação inteira.
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.allSettled(SHELL.map((url) => cache.add(url)))),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;

  // Páginas: rede primeiro — deploy novo aparece sem reinstalar.
  // Sem internet, mostra a tela offline (nunca HTML logado velho).
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(() => caches.match("/offline.html")),
    );
    return;
  }

  // Estáticos com hash e casca pública: cache primeiro, rede completa.
  if (SHELL.includes(url.pathname + url.search) || SHELL.includes(url.pathname) || url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(event.request).then((hit) => hit || fetch(event.request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => new Response("", { status: 504 }))),
    );
  }
});

/* ------------------------------------------------------------ push */
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "InVertex Solutions", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "InVertex Solutions";
  const options = {
    body: data.body || "",
    icon: data.type === "whatsapp_ia" ? "/brand/whatsapp.png" : "/pwa-icons/notification-192.png",
    badge: "/pwa-icons/badge-96.png",
    tag: data.tag || "invertex",
    renotify: true,
    data: { url: data.url || "/dashboard", type: data.type || "" },
  };
  event.waitUntil(
    self.registration.showNotification(title, options).then(async () => {
      // Janelas abertas ouvem para tocar o som de venda (se ligado).
      const windows = await self.clients.matchAll({
        type: "window", includeUncontrolled: true,
      });
      for (const client of windows) {
        client.postMessage({ type: "PUSH_RECEIVED", payload: data });
      }
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/dashboard";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true })
      .then((windows) => {
        for (const client of windows) {
          const url = new URL(client.url);
          if (url.origin === self.location.origin && "focus" in client) {
            client.navigate(target);
            return client.focus();
          }
        }
        return self.clients.openWindow(target);
      }),
  );
});

/* O serviço de push trocou a assinatura: reassina e registra de novo. */
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil((async () => {
    try {
      const old = event.oldSubscription;
      const options = old && old.options ? old.options : { userVisibleOnly: true };
      const subscription = event.newSubscription
        || await self.registration.pushManager.subscribe(options);
      const json = subscription.toJSON();
      await fetch("/api/notifications/subscriptions", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint, keys: json.keys,
          userAgent: self.navigator ? self.navigator.userAgent : "",
        }),
      });
    } catch {
      // Sem sessão/sem rede agora: a tela de Configurações mostra o
      // estado real e a pessoa reativa com um toque.
    }
  })());
});
