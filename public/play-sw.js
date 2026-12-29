// Service worker do totem do Órbita Play (spec 0204, RF-15). Guarda só a casca da tela para abrir sem
// internet; os dados do jogo e o sorteio sempre vêm do servidor.
const CACHE = "orbita-play-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(["/totem", "/play/icon-192.png", "/play/icon-512.png"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  const isPage = request.mode === "navigate" && url.pathname.startsWith("/totem");
  const isStatic = url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/play/");
  if (!isPage && !isStatic) return;
  // Rede primeiro; sem internet, usa a última cópia.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match("/totem"))),
  );
});
