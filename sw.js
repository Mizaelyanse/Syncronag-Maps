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
// aviso de serviço novo, mesmo com a página fechada
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* sem texto: avisa assim mesmo */ }
  e.waitUntil(self.registration.showNotification(d.titulo ?? 'Novo serviço', { body: d.texto ?? 'Abra o Syncronag Maps.', icon: 'icon-192.png', tag: d.id, vibrate: [300, 150, 300], requireInteraction: true }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((all) => {
    const open = all.find((c) => c.url.startsWith(self.registration.scope) && !c.url.includes('?tv'));
    return open ? open.focus() : self.clients.openWindow(self.registration.scope);
  }));
});
