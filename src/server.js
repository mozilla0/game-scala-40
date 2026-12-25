// HTTP (statische Dateien) + WebSocket (Tische). Alle Tische liegen im Speicher und werden nach data/ gesichert.
import http from 'node:http';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { newGame, deal, act, view, cleanOpts, RuleError } from './game.js';
import { botStep, simpleTurn } from './bot.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const DATA = process.env.DATA_DIR || join(ROOT, '..', 'data');
const PORT = Number(process.env.PORT ?? 8040);
const BOT_MS = Number(process.env.BOT_MS ?? 1100);
const OFFLINE_MS = Number(process.env.OFFLINE_MS ?? 45_000);
const NEXT_MS = 60_000;
const ROOM_TTL = 48 * 3600_000;
const MAX_ROOMS = 500, MAX_PLAYERS = 5;
const BOT_NAMES = ['Nonna Pina', 'Beppe', 'Ornella', 'Tino', 'Zio Aldo'];
const REACTIONS = ['bravo', 'mist', 'schnell', 'glueck', 'ciao'];

const rooms = new Map();
const newId = () => randomBytes(18).toString('base64url');
const cleanName = n => String(n ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 16);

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

// ---------- Tische ----------
function makeCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code;
  do code = Array.from({ length: 5 }, () => abc[randomInt(abc.length)]).join(''); while (rooms.has(code));
  return code;
}
const humans = r => r.players.filter(p => !p.bot);
const online = p => !!p.sock;
const send = (sock, m) => { if (sock?.readyState === 1) sock.send(JSON.stringify(m)); };
const fail = msg => { throw new RuleError(msg); };

function broadcast(r) {
  r.touched = Date.now();
  const players = r.players.map(p => ({ pid: p.pid, name: p.name, bot: p.bot, online: p.bot || online(p), ready: r.ready.has(p.pid) }));
  r.players.forEach((p, seat) => {
    if (p.sock) send(p.sock, { t: 'state', code: r.code, you: seat, host: r.host, opts: r.opts, players, deadline: r.deadline ? Math.max(0, r.deadline - Date.now()) : null, game: r.game && view(r.game, seat) });
  });
  saveSoon();
}

/** Plant den nächsten automatischen Schritt (Computer, Abwesende, Zugzeit, nächste Runde). */
function schedule(r) {
  clearTimeout(r.timer);
  r.deadline = null;
  const g = r.game;
  if (!g || g.phase === 'gameEnd' || !humans(r).some(online)) return;
  const run = (ms, fn) => {
    r.timer = setTimeout(() => {
      try { fn(); } catch (e) { console.error(r.code, e); }
      update(r);
    }, Math.max(0, ms));
  };
  if (g.phase === 'handEnd') {
    const wait = humans(r).filter((p) => online(p) && !g.out[r.players.indexOf(p)] && !r.ready.has(p.pid));
    if (humans(r).some(p => r.ready.has(p.pid)) && !wait.length) return run(0, () => nextHand(r));
    // Sind nur noch Computer im Spiel, geht es für die Zuschauenden rasch weiter.
    return run(wait.length ? NEXT_MS : 8000, () => nextHand(r));
  }
  const p = r.players[g.cur];
  const turn = `${g.handNo}/${g.cur}`;
  if (r.turnKey !== turn) { r.turnKey = turn; r.turnStart = Date.now(); }
  if (p.bot) return run(BOT_MS, () => botStep(g, g.cur));
  const ends = [];
  if (g.opts.timer) ends.push(r.turnStart + g.opts.timer * 1000);
  if (!online(p)) ends.push(Math.max(r.turnStart, p.since || 0) + OFFLINE_MS);
  if (!ends.length) return;
  r.deadline = Math.min(...ends);
  run(r.deadline - Date.now(), () => simpleTurn(g, g.cur));
}
const update = r => { schedule(r); broadcast(r); };

function nextHand(r) { r.ready.clear(); deal(r.game); }

function addPlayer(r, name, bot, sock) {
  if (r.players.length >= MAX_PLAYERS) fail('Der Tisch ist voll (höchstens 5 Personen).');
  const p = { pid: newId().slice(0, 8), token: newId(), name, bot, sock: null, since: Date.now() };
  r.players.push(p);
  if (sock) attach(r, p, sock);
  return p;
}
function attach(r, p, sock) {
  detach(sock);
  if (p.sock && p.sock !== sock) { p.sock.seat = null; p.sock.close(4001, 'anderswo geöffnet'); }
  p.sock = sock; p.since = null;
  sock.seat = { r, p };
  send(sock, { t: 'seat', code: r.code, token: p.token });
}
function detach(sock) {
  const s = sock.seat;
  sock.seat = null;
  if (!s || s.p.sock !== sock) return;
  s.p.sock = null; s.p.since = Date.now();
  update(s.r);
}
function passHost(r) {
  if (humans(r).some(p => p.pid === r.host)) return;
  const h = humans(r).find(online) || humans(r)[0];
  if (h) r.host = h.pid;
  else { clearTimeout(r.timer); rooms.delete(r.code); saveSoon(); }
}
const same = (a, b) => { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && timingSafeEqual(a, b); };

const handlers = {
  create(sock, m) {
    const name = cleanName(m.name) || fail('Gib zuerst deinen Namen ein.');
    if (rooms.size >= MAX_ROOMS) fail('Im Moment sind zu viele Tische offen. Versuch es später nochmals.');
    const r = { code: makeCode(), players: [], host: null, opts: cleanOpts(m.opts), game: null, ready: new Set(), touched: Date.now() };
    rooms.set(r.code, r);
    r.host = addPlayer(r, name, false, sock).pid;
    update(r);
  },
  join(sock, m) {
    const name = cleanName(m.name) || fail('Gib zuerst deinen Namen ein.');
    const r = rooms.get(String(m.code ?? '').toUpperCase().trim()) || fail('Diesen Tisch gibt es nicht. Prüf den Code.');
    if (r.game) fail('An diesem Tisch läuft schon eine Partie.');
    if (r.players.some(p => p.name.toLowerCase() === name.toLowerCase())) fail('Dieser Name sitzt schon am Tisch. Nimm einen anderen.');
    addPlayer(r, name, false, sock);
    update(r);
  },
  resume(sock, m) {
    const r = rooms.get(String(m.code));
    const p = r?.players.find(p => !p.bot && same(p.token, m.token));
    if (!p) return send(sock, { t: 'gone' });
    attach(r, p, sock);
    update(r);
  },
};
const seated = {
  opts(r, p, m) { hostOnly(r, p); inLobby(r); r.opts = cleanOpts(m.opts); },
  addbot(r, p) {
    hostOnly(r, p); inLobby(r);
    addPlayer(r, BOT_NAMES.find(n => !r.players.some(q => q.name === n)) || 'Computer', true);
  },
  kick(r, p, m) {
    hostOnly(r, p); inLobby(r);
    const q = r.players.find(q => q.pid === m.pid && q !== p);
    if (!q) return;
    r.players.splice(r.players.indexOf(q), 1);
    if (q.sock) { send(q.sock, { t: 'gone' }); q.sock.seat = null; }
  },
  start(r, p) {
    hostOnly(r, p); inLobby(r);
    if (r.players.length < 2) fail('Es braucht mindestens zwei am Tisch.');
    r.ready.clear();
    r.game = newGame(r.players.length, r.opts);
    r.turnKey = null;
  },
  act(r, p, m) {
    if (!r.game) fail('Die Partie hat noch nicht begonnen.');
    act(r.game, r.players.indexOf(p), m.a && typeof m.a === 'object' ? m.a : {});
  },
  ready(r, p) { if (r.game?.phase === 'handEnd') r.ready.add(p.pid); },
  again(r, p) { hostOnly(r, p); if (r.game?.phase === 'gameEnd') { r.game = null; r.ready.clear(); r.players = r.players.filter(q => !q.gone); } },
  leave(r, p) {
    const sock = p.sock;
    p.sock = null; sock.seat = null;
    // Mitten in der Partie übernimmt der Computer den Platz.
    if (r.game) Object.assign(p, { bot: true, gone: true, token: newId() });
    else r.players.splice(r.players.indexOf(p), 1);
    send(sock, { t: 'gone' });
    passHost(r);
  },
  react(r, p, m) {
    if (!REACTIONS.includes(m.e)) return;
    r.players.forEach(q => send(q.sock, { t: 'react', pid: p.pid, e: m.e }));
    return true; // kein neuer Spielstand nötig
  },
};
const hostOnly = (r, p) => { if (r.host !== p.pid) fail('Das kann nur, wer den Tisch eröffnet hat.'); };
const inLobby = r => { if (r.game) fail('Die Partie läuft schon.'); };
const own = (o, k) => (typeof k === 'string' && Object.hasOwn(o, k) ? o[k] : null);

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
wss.on('connection', sock => {
  sock.alive = true; sock.seat = null; sock.tokens = 30; sock.stamp = Date.now();
  sock.on('pong', () => { sock.alive = true; });
  sock.on('error', () => {});
  sock.on('close', () => detach(sock));
  sock.on('message', raw => {
    const now = Date.now();
    sock.tokens = Math.min(30, sock.tokens + (now - sock.stamp) / 125); sock.stamp = now;
    if (--sock.tokens < 0) return sock.close(4008, 'zu viele Nachrichten');
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    try {
      const h = own(handlers, m.t);
      if (h) return h(sock, m);
      const s = own(seated, m.t);
      if (!s) return;
      if (!sock.seat) return send(sock, { t: 'gone' });
      const { r, p } = sock.seat;
      if (!s(r, p, m) && rooms.has(r.code)) update(r);
    } catch (e) {
      if (!(e instanceof RuleError)) console.error(e);
      send(sock, { t: 'err', m: e instanceof RuleError ? e.message : 'Das hat nicht geklappt. Versuch es nochmals.' });
    }
  });
});

setInterval(() => {
  for (const s of wss.clients) {
    if (!s.alive) { s.terminate(); continue; }
    s.alive = false; s.ping();
  }
  for (const r of rooms.values()) if (!humans(r).some(online) && Date.now() - r.touched > ROOM_TTL) { clearTimeout(r.timer); rooms.delete(r.code); }
}, 20_000).unref();

// ---------- Sichern ----------
let saveTimer = null;
const FILE = join(DATA, 'tables.json');
function saveSoon() { saveTimer ??= setTimeout(() => { saveTimer = null; saveNow(); }, 2000); }
let saving = Promise.resolve();
function saveNow() {
  const list = [...rooms.values()].map(({ timer, ready, players, ...r }) => ({ ...r, ready: [...ready], players: players.map(({ sock, ...p }) => p) }));
  const body = JSON.stringify(list);
  return saving = saving.then(async () => {
    await mkdir(DATA, { recursive: true });
    await writeFile(FILE + '.tmp', body, { mode: 0o600 });
    await rename(FILE + '.tmp', FILE);
  }).catch(e => console.error('Sichern fehlgeschlagen:', e.message));
}
try {
  for (const r of JSON.parse(await readFile(FILE, 'utf8'))) rooms.set(r.code, { ...r, ready: new Set(r.ready), deadline: null, turnKey: null, players: r.players.map(p => ({ ...p, sock: null, since: Date.now() })) });
} catch (e) { if (e.code !== 'ENOENT') console.error('Gesicherte Tische nicht lesbar:', e.message); }
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, async () => { await saveNow(); process.exit(0); });

server.listen(PORT, () => console.log(`Scala 40 läuft auf Port ${server.address().port}, ${rooms.size} Tische geladen`));
