/* Service worker: abre offline, mas NUNCA prende a pessoa na versão
   antiga (correção 28/12/2026: celular mostrava a tela Dinheiro velha
   depois da publicação).

   Regras:
   - Página (navegação/index.html): REDE PRIMEIRO, sem cache HTTP
     (cache:"no-cache"). Publicou versão nova -> a próxima abertura já
     é a nova. Sem rede, cai para a cópia guardada (offline).
   - Arquivos estáticos (css/js/ícones/manifest): cache primeiro com
     atualização em segundo plano (stale-while-revalidate).
   - /api nunca vai para o cache: placar e conta são sempre ao vivo.
   - install com skipWaiting + activate com clients.claim: a versão
     nova assume sem fechar aba, mas o app NÃO recarrega no meio do
     uso (reorganização 29/12/2026): como a página é rede-primeiro,
     a versão nova entra na próxima abertura, sem jogar a pessoa
     para a tela inicial.
   Ao mudar este arquivo, o navegador detecta a troca e instala a
   versão nova; o nome do cache sobe junto para apagar o antigo. */
const CACHE = "exercito-do-povo-v4";
const ARQUIVOS = [
  ".", "index.html", "styles.css", "app.js", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"
];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(ARQUIVOS.map(u => new Request(u, { cache: "no-cache" }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(chaves => Promise.all(chaves.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
function ehPagina(req, url) {
  return req.mode === "navigate" ||
    url.pathname.endsWith("/") || url.pathname.endsWith("/index.html");
}
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.pathname.startsWith("/api/")) return;
  if (ehPagina(e.request, url)) {
    // Rede primeiro: versão publicada aparece na hora; cache é só o
    // plano offline, atualizado a cada abertura com rede.
    e.respondWith(
      fetch(e.request, { cache: "no-cache" })
        .then(resp => {
          const copia = resp.clone();
          caches.open(CACHE).then(c => c.put("index.html", copia));
          return resp;
        })
        .catch(() => caches.match("index.html", { ignoreSearch: true }))
    );
    return;
  }
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(cache => {
      const rede = fetch(e.request).then(resp => {
        if (resp && resp.ok) {
          const copia = resp.clone();
          caches.open(CACHE).then(c => c.put(e.request, copia));
        }
        return resp;
      }).catch(() => cache);
      return cache || rede;
    })
  );
});
