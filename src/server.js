// HTTP (statische Dateien) + WebSocket (Tische). Alle Tische liegen im Speicher und werden nach data/ gesichert.
import http from 'node:http';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createTables } from '../docs/tables.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const DATA = process.env.DATA_DIR || join(ROOT, '..', 'data');
const PORT = Number(process.env.PORT ?? 8040);

// ---------- Statische Dateien ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
const server = http.createServer(async (req, res) => {
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (path === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }).end('ok'); return; }
  if (path === '/') path = '/index.html';
  const file = normalize(join(ROOT, path));
  const type = MIME[extname(file)];
  if (!file.startsWith(ROOT) || !type || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(404).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': type,
      'cache-control': extname(file) === '.woff2' ? 'public, max-age=31536000' : 'no-cache',
      'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch { res.writeHead(404).end(); }
});

// ---------- Verbindungen ----------
const tables = createTables({
  botMs: Number(process.env.BOT_MS ?? 1100),
  offlineMs: Number(process.env.OFFLINE_MS ?? 45_000),
  onChange: () => saveSoon(),
});
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
wss.on('connection', ws => {
  const sock = { seat: null, send: m => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); }, close: (c, why) => ws.close(c, why) };
  let tokens = 30, stamp = Date.now();
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('close', () => tables.close(sock));
  ws.on('message', raw => {
    const now = Date.now();
    tokens = Math.min(30, tokens + (now - stamp) / 125); stamp = now;
    if (--tokens < 0) return ws.close(4008, 'zu viele Nachrichten');
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    tables.message(sock, m);
  });
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false; ws.ping();
  }
  tables.sweep(48 * 3600_000);
}, 20_000).unref();

// ---------- Sichern ----------
let saveTimer = null;
const FILE = join(DATA, 'tables.json');
function saveSoon() { saveTimer ??= setTimeout(() => { saveTimer = null; saveNow(); }, 2000); }
let saving = Promise.resolve();
function saveNow() {
  const body = JSON.stringify(tables.dump());
  return saving = saving.then(async () => {
    await mkdir(DATA, { recursive: true });
    await writeFile(FILE + '.tmp', body, { mode: 0o600 });
    await rename(FILE + '.tmp', FILE);
  }).catch(e => console.error('Sichern fehlgeschlagen:', e.message));
}
try {
  tables.load(JSON.parse(await readFile(FILE, 'utf8')));
} catch (e) { if (e.code !== 'ENOENT') console.error('Gesicherte Tische nicht lesbar:', e.message); }
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, async () => { await saveNow(); process.exit(0); });

server.listen(PORT, () => console.log(`Scala 40 läuft auf Port ${server.address().port}, ${tables.rooms.size} Tische geladen`));
