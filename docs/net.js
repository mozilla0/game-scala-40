// Spielen ohne eigenen Server (z. B. GitHub Pages): Der Tisch läuft im Browser des Gastgebers.
// Öffentliche MQTT-Broker leiten die Nachrichten weiter; lesen können sie nichts, denn alles ist verschlüsselt:
//  - Raumschlüssel aus dem Tischcode, nur für das Anklopfen,
//  - danach ein eigener Schlüssel pro Mitspieler (ECDH), damit niemand die Karten der anderen mitliest.
import { createTables } from './tables.js';
import { Mqtt } from './mqtt.js';

export const BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
export const CODE_LENGTH = 10;
const BEAT = 4000, SILENT = 15_000;

const enc = new TextEncoder(), dec = new TextDecoder();
const random = n => crypto.getRandomValues(new Uint8Array(n));
const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
const unhex = s => Uint8Array.from(s.match(/../g) || [], x => parseInt(x, 16));
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const AES = { name: 'AES-GCM', length: 256 }, USE = ['encrypt', 'decrypt'], EC = { name: 'ECDH', namedCurve: 'P-256' };

async function roomSecrets(code) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('scala40/v1'), iterations: 200_000 }, base, 384));
  return { key: await crypto.subtle.importKey('raw', bits.slice(0, 32), AES, false, USE), topic: 'scala40/' + hex(bits.slice(32)) };
}
const newPair = () => crypto.subtle.generateKey(EC, false, ['deriveKey']);
const pubOf = async pair => hex(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
const shared = async (pair, pub) => crypto.subtle.deriveKey({ name: 'ECDH', public: await crypto.subtle.importKey('raw', unhex(pub), EC, false, []) }, pair.privateKey, AES, false, USE);

// Paket: Art (0 Raum, 1 Mitspieler), Absender-ID (8 Byte), IV (12), Inhalt. Richtung und Absender sind mitgesichert.
async function seal(key, kind, cid, dir, m) {
  const iv = random(12), head = join([kind], unhex(cid));
  return join(head, iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: join(head, enc.encode(dir)) }, key, enc.encode(JSON.stringify(m)))));
}
const cidOf = b => hex(b.slice(1, 9));
async function unseal(key, b, dir) {
  try { return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(9, 21), additionalData: join(b.slice(0, 9), enc.encode(dir)) }, key, b.slice(21)))); } catch { return null; }
}
/** Jede Nummer nur einmal annehmen: Beide Broker liefern jede Nachricht. */
function once() {
  const seen = new Set(); let max = 0;
  return n => {
    if (!Number.isInteger(n) || n <= max - 200 || seen.has(n)) return false;
    seen.add(n); max = Math.max(max, n);
    if (seen.size > 400) for (const x of seen) if (x <= max - 200) seen.delete(x);
    return true;
  };
}
/** Asynchrone Schritte strikt der Reihe nach. */
function queue() { let q = Promise.resolve(); return f => { q = q.then(f).catch(e => console.error(e)); return q; }; }

/** Tisch im eigenen Browser führen. */
export class Host {
  constructor({ onmessage, save, saved, brokers = BROKERS, tables: opts = {} }) {
    this.guests = new Map(); this.links = []; this.brokers = brokers; this.run = queue(); this.save = save;
    this.tables = createTables({ codeLength: CODE_LENGTH, ...opts, onChange: () => this.changed() });
    if (saved) this.tables.load(saved);
    this.me = { seat: null, send: m => { if (m.t === 'seat') this.listen(m.code); queueMicrotask(() => onmessage(m)); }, close() {} };
    this.timer = setInterval(() => {
      for (const [cid, g] of this.guests) if (Date.now() - g.seen > SILENT) { this.tables.close(g.sock); this.guests.delete(cid); }
    }, 2000);
  }
  get online() { return this.links.some(l => l.up); }
  changed() { this.saveTimer ??= setTimeout(() => this.flush(), 400); }
  flush() { clearTimeout(this.saveTimer); this.saveTimer = null; if (!this.ended) this.save(this.tables.dump()); }
  send(m) { this.tables.message(this.me, m); return true; }
  async listen(code) {
    if (this.code) return;
    this.code = code;
    this.pair = await newPair(); this.pub = await pubOf(this.pair);
    Object.assign(this, await roomSecrets(code));
    if (this.ended) return;
    this.links = this.brokers.map(u => new Mqtt(u, [this.topic + '/h'], (_, b) => this.run(() => this.receive(b)), () => this.onlink?.()));
  }
  async post(kind, key, cid, m) {
    const b = await seal(key, kind, cid, 'h', m);
    for (const l of this.links) l.publish(`${this.topic}/c/${cid}`, b);
  }
  async receive(b) {
    if (b.length < 38 || b.length > 6000 || this.ended) return;
    const cid = cidOf(b), g = this.guests.get(cid);
    if (b[0] === 0) {
      const m = await unseal(this.key, b, 'c');
      if (typeof m?.pub !== 'string') return;
      if (g && g.pub !== m.pub) return;
      if (!g) {
        if (this.guests.size >= 20) return;
        const guest = { pub: m.pub, id: hex(random(6)), key: await shared(this.pair, m.pub), fresh: once(), n: 0, seen: Date.now(), run: queue() };
        guest.sock = {
          seat: null,
          send: x => guest.run(() => { if (x.t === 'state') { guest.state = x; guest.stateN = guest.n + 1; } return this.post(1, guest.key, cid, { n: ++guest.n, m: x }); }),
          close: code => guest.sock.send({ t: 'closed', code }),
        };
        this.guests.set(cid, guest);
      }
      return this.post(0, this.key, cid, { pub: this.pub, id: this.guests.get(cid).id });
    }
    if (!g) return this.post(0, this.key, cid, { again: true }); // Gastgeber wurde neu geladen
    const p = await unseal(g.key, b, 'c');
    if (!p || !g.fresh(p.n)) return;
    g.seen = Date.now();
    if (p.m) { if (p.m.t !== 'create') this.tables.message(g.sock, p.m); return; }
    // Lebenszeichen; ging der letzte Stand verloren, nochmals schicken
    if (g.state && p.have < g.stateN && g.sock.seat) g.sock.send(g.state);
    else g.sock.send({ t: 'pong' });
  }
  wake() { this.links.forEach(l => l.wake()); }
  /** Tisch für alle schliessen. */
  async shut() {
    for (const g of this.guests.values()) g.sock.send({ t: 'gone' });
    await Promise.all([...this.guests.values()].map(g => g.run(() => {})));
    this.end(); this.save(null);
  }
  end() { this.ended = true; clearInterval(this.timer); clearTimeout(this.saveTimer); setTimeout(() => this.links.forEach(l => l.end()), 300); }
}

/** An einem Tisch mitspielen, der bei jemand anderem läuft. */
export class Guest {
  constructor({ code, onopen, onmessage, onclose, brokers = BROKERS }) {
    Object.assign(this, { code, onopen, onmessage, onclose, online: false, cid: hex(random(8)), links: [], run: queue(), out: queue(), n: 0, have: 0, fresh: once(), heard: Date.now() });
    this.start(brokers);
  }
  async start(brokers) {
    this.pair = await newPair(); this.pub = await pubOf(this.pair);
    Object.assign(this, await roomSecrets(this.code));
    if (this.ended) return;
    this.links = brokers.map(u => new Mqtt(u, [`${this.topic}/c/${this.cid}`], (_, b) => this.run(() => this.receive(b)), () => this.beat()));
    this.timer = setInterval(() => this.beat(), BEAT / 2);
  }
  async post(kind, key, m) {
    const b = await seal(key, kind, this.cid, 'c', m);
    for (const l of this.links) l.publish(this.topic + '/h', b);
  }
  beat() {
    if (this.ended) return;
    if (this.online && Date.now() - this.heard > SILENT) { this.online = false; this.secret = null; this.onclose(); }
    if (!this.secret) this.out(() => this.post(0, this.key, { pub: this.pub }));
    else if (Date.now() - (this.sent || 0) >= BEAT - 100) this.push({ have: this.have });
  }
  push(x) { this.sent = Date.now(); this.out(() => this.secret && this.post(1, this.secret, { n: ++this.n, ...x })); }
  send(m) { if (!this.online) return false; this.push({ m }); return true; }
  async receive(b) {
    if (this.ended || cidOf(b) !== this.cid) return;
    if (b[0] === 0) {
      const m = await unseal(this.key, b, 'h');
      if (m?.again) { if (this.online) { this.online = false; this.secret = null; this.onclose(); } this.beat(); return; }
      if (typeof m?.pub !== 'string' || (this.secret && this.hostPub === m.pub)) return;
      if (this.session !== m.id) { this.fresh = once(); this.have = 0; } // neue Sitzung, Zählung beginnt von vorn
      this.session = m.id; this.hostPub = m.pub; this.secret = await shared(this.pair, m.pub);
      this.heard = Date.now(); this.online = true;
      this.onopen();
      return;
    }
    const p = this.secret && await unseal(this.secret, b, 'h');
    if (!p || !this.fresh(p.n)) return;
    this.heard = Date.now();
    if (p.m.t === 'pong') return;
    if (p.m.t === 'state') { if (p.n < this.have) return; this.have = p.n; }
    this.onmessage(p.m);
  }
  wake() { this.links.forEach(l => l.wake()); this.beat(); }
  end() { this.ended = true; clearInterval(this.timer); setTimeout(() => this.links.forEach(l => l.end()), 300); }
}
