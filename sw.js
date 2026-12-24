// Abre o app sem internet. Dados e satélite não passam por aqui.
const CACHE = 'app-v2';
const any = { ignoreVary: true };
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope) || request.url.endsWith('.apk')) return;
  const store = async (res) => {
    if (res.ok) await (await caches.open(CACHE)).put(request, res.clone());
    return res;
  };
  // arquivos em assets/ têm nome único por versão; o resto busca primeiro na rede
  e.respondWith(request.url.includes('/assets/')
    ? caches.match(request, any).then((hit) => hit ?? fetch(request).then(store))
    : fetch(request, { cache: 'no-cache' }).then(store).catch(async () => (await caches.match(request, any)) ?? (request.mode === 'navigate' ? caches.match(self.registration.scope, any) : undefined) ?? Response.error()));
});
// na primeira visita a página carrega antes deste arquivo: ela informa o que guardar
self.addEventListener('message', (e) => e.waitUntil(caches.open(CACHE).then(async (c) => {
  const keep = new Set(e.data);
  for (const r of await c.keys()) if (r.url.includes('/assets/') && !keep.has(r.url)) await c.delete(r);
  await Promise.all(e.data.map(async (u) => (await c.match(u, any)) ?? c.add(u)));
})));
