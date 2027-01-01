/* PsiCuidar service worker: guarda a página para o sistema abrir sem internet.
   Página: rede primeiro (sempre a versão nova quando há conexão); sem resposta em 4 s ou sem internet, a cópia guardada.
   Ícones, logo e fontes: cópia guardada primeiro. Dados (Supabase) ficam no IndexedDB do app. */
const VER = 'psi-__VER__';
const PAGES = ['/', '/privacidade', '/termos'];
const SHELL = [...PAGES, '/manifest.webmanifest', '/icon.svg', '/logo.svg', '/figtree.woff2', '/gabarito.woff2', '/icon-192.png', '/icon-32.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VER).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url), mine = url.origin === location.origin;
  if (mine && ['/ws', '/ice', '/health'].includes(url.pathname)) return;
  if (req.mode === 'navigate' && mine) {
    /* cada endereço guarda a própria página: a política de privacidade nunca ocupa o lugar do sistema */
    const key = PAGES.includes(url.pathname) ? url.pathname : '/';
    const net = fetch(req);
    e.waitUntil(net.then(r => { if (r.ok && !r.redirected && url.pathname === key) { const cp = r.clone(); return caches.open(VER).then(c => c.put(key, cp)); } }).catch(() => { }));
    e.respondWith(caches.match(key).then(hit => hit ? Promise.race([net.catch(() => hit), new Promise(s => setTimeout(() => s(hit), 4000))]) : net));
    return;
  }
  const staticHit = (mine && (/\.(png|svg|woff2)$/.test(url.pathname) || url.pathname === '/manifest.webmanifest'))
    || (url.hostname.endsWith('.supabase.co') && url.pathname.includes('/object/public/marcas/'));
  if (staticHit) e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok || r.type === 'opaque') { const cp = r.clone(); caches.open(VER).then(c => c.put(req, cp)); } return r; })));
});
