// Macht das Spiel offline spielbar (gegen den Computer). Neue Dateien in docs/ hier eintragen, sonst fehlen sie offline.
const LAGER = 'scala40-1';
const KERN = ['./', 'style.css', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'fonts/shrikhand.woff2', 'fonts/instrument-sans.woff2',
  ...['app', 'bewegung', 'bilder', 'bot', 'game', 'klang', 'mqtt', 'net', 'rules', 'sprueche', 'tables'].map(n => `${n}.js`),
  ...['mischen', 'ziehen1', 'ziehen2', 'ziehen3', 'ablegen1', 'ablegen2', 'ablegen3', 'auslegen', 'zurueck', 'joker', 'balle', 'dran', 'runde', 'draussen', 'sieg', 'jubel', 'barmusik'].map(n => `klang/${n}.mp3`)];
const ICH = new URL('./', location.href);

addEventListener('install', e => { skipWaiting(); e.waitUntil(caches.open(LAGER).then(c => c.addAll(KERN.map(f => new Request(f, { cache: 'no-cache' }))))); });
addEventListener('activate', e => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith('scala40-') && n !== LAGER) await caches.delete(n);
  await clients.claim();
})()));

/** Audio wird in Teilbereichen verlangt: aus der ganzen Datei im Lager ausschneiden. */
async function part(res, range) {
  const m = /^bytes=(\d+)-(\d*)$/.exec(range), all = await res.arrayBuffer();
  if (!m || +m[1] >= all.byteLength) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${all.byteLength}` } });
  const from = +m[1], to = Math.min(m[2] ? +m[2] : Infinity, all.byteLength - 1);
  return new Response(all.slice(from, to + 1), { status: 206, headers: { 'content-type': res.headers.get('content-type') || 'audio/mpeg', 'accept-ranges': 'bytes', 'content-length': String(to - from + 1), 'content-range': `bytes ${from}-${to}/${all.byteLength}` } });
}

addEventListener('fetch', e => {
  const u = new URL(e.request.url), range = e.request.headers.get('range');
  if (e.request.method !== 'GET' || !u.href.startsWith(ICH.href)) return;
  const name = u.pathname === ICH.pathname + 'index.html' ? ICH.href : u.origin + u.pathname;
  // Zuerst das Netz, damit alle am Tisch die gleiche Fassung haben. Ohne Empfang oder nach 4 Sekunden das Lager.
  const net = fetch(e.request).then(async a => {
    if (a.status === 200 && !range) { const copy = a.clone(); e.waitUntil(caches.open(LAGER).then(c => c.put(name, copy)).catch(() => {})); }
    return a;
  });
  net.catch(() => {});
  e.respondWith((async () => {
    const old = await (await caches.open(LAGER)).match(name);
    if (!old) return net;
    const stored = () => (range ? part(old, range) : old);
    return Promise.race([net.catch(stored), new Promise(ok => setTimeout(() => ok(stored()), 4000))]);
  })());
});
