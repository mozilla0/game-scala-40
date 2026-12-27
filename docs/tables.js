// Tische verwalten: beitreten, Züge annehmen, Computer und Abwesende spielen lassen.
// Läuft auf dem Server (src/server.js) oder im Browser des Gastgebers (net.js).
// Ein «sock» ist irgendeine Verbindung mit send(objekt) und close(code, grund).
import { newGame, deal, act, retire, takeBall, pass, upgrade, view, cleanOpts, RuleError } from './game.js';
import { botStep, simpleTurn } from './bot.js';
import { randomInt } from './rules.js';
import { REACT } from './sprueche.js';

const NEXT_MS = 60_000, MAX_ROOMS = 500, MAX_PLAYERS = 5;
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const BOT_NAMES = ['Nonna Pina', 'Beppe', 'Ornella', 'Tino', 'Zio Aldo'];
const REACTIONS = Object.keys(REACT);
const newId = () => Array.from({ length: 32 }, () => ABC[randomInt(ABC.length)]).join('');
const cleanName = n => String(n ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 16);

export function createTables({ codeLength = 5, botMs = 1100, offlineMs = 45_000, onChange = () => {} } = {}) {
  const rooms = new Map();

  function makeCode() {
    let code;
    do code = Array.from({ length: codeLength }, () => ABC[randomInt(ABC.length)]).join(''); while (rooms.has(code));
    return code;
  }
  const humans = r => r.players.filter(p => !p.bot && !p.gone);
  const online = p => !!p.sock;
  const send = (sock, m) => sock?.send(m);
  const fail = msg => { throw new RuleError(msg); };

  function broadcast(r) {
    r.touched = Date.now();
    const players = r.players.map(p => ({ pid: p.pid, name: p.name, bot: p.bot, online: p.bot || online(p), gone: !!p.gone && !p.bot, ready: r.ready.has(p.pid) }));
    r.players.forEach((p, seat) => {
      if (p.sock) send(p.sock, { t: 'state', code: r.code, you: seat, host: r.host, opts: r.opts, players, deadline: r.deadline ? Math.max(0, r.deadline - Date.now()) : null, game: r.game && view(r.game, seat) });
    });
    onChange();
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
      // Ist nur noch eine Person drin, hängt die Partie an denen, die über ihre Balle entscheiden müssen.
      const undecided = g.out.flatMap((o, i) => (o && !g.passed[i] ? [r.players[i]] : []));
      if (g.out.filter(o => !o).length === 1 && undecided.length) {
        if (undecided.some(online) || g.opts.away === 'wait') return;
        return run(NEXT_MS, () => nextHand(r));
      }
      const wait = humans(r).filter((p) => online(p) && (undecided.includes(p) || !g.out[r.players.indexOf(p)]) && !r.ready.has(p.pid));
      if (humans(r).some(p => r.ready.has(p.pid)) && !wait.length) return run(0, () => nextHand(r));
      // Sind nur noch Computer im Spiel, geht es für die Zuschauenden rasch weiter.
      return run(wait.length ? NEXT_MS : 8000, () => nextHand(r));
    }
    const p = r.players[g.cur];
    const turn = `${g.handNo}/${g.cur}`;
    if (r.turnKey !== turn) { r.turnKey = turn; r.turnStart = Date.now(); }
    if (p.bot) return run(botMs, () => botStep(g, g.cur));
    const ends = [];
    if (g.opts.timer) ends.push(r.turnStart + g.opts.timer * 1000);
    if (!online(p) && g.opts.away === 'bot') ends.push(Math.max(r.turnStart, p.since || 0) + offlineMs);
    if (!ends.length) return;
    r.deadline = Math.min(...ends);
    run(r.deadline - Date.now(), () => simpleTurn(g, g.cur));
  }
  /** Computer nehmen ihre Balle sofort. Wer gegangen ist, kommt nicht zurück. */
  function botBalls(r) {
    const g = r.game;
    r.players.forEach((p, i) => {
      if (!p.bot || g?.phase !== 'handEnd' || !g.out[i] || g.passed[i]) return;
      p.gone ? pass(g, i) : takeBall(g, i);
    });
  }
  const update = r => { botBalls(r); schedule(r); broadcast(r); };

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
    else { clearTimeout(r.timer); rooms.delete(r.code); onChange(); }
  }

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
      const p = r?.players.find(p => !p.bot && p.token === m.token);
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
    balle(r, p) {
      if (!r.game) fail('Die Partie hat noch nicht begonnen.');
      takeBall(r.game, r.players.indexOf(p)); r.ready.add(p.pid);
    },
    pass(r, p) { if (r.game?.phase === 'handEnd') pass(r.game, r.players.indexOf(p)); },
    ready(r, p) { if (r.game?.phase === 'handEnd') r.ready.add(p.pid); },
    again(r, p) { hostOnly(r, p); if (r.game?.phase === 'gameEnd') { r.game = null; r.ready.clear(); r.players = r.players.filter(q => !q.gone); } },
    leave(r, p) {
      const sock = p.sock;
      p.sock = null; sock.seat = null;
      // Mitten in der Partie übernimmt der Computer den Platz, oder der Platz scheidet aus.
      if (r.game) {
        Object.assign(p, { bot: r.game.opts.away === 'bot', gone: true, token: newId() });
        if (!p.bot) retire(r.game, r.players.indexOf(p));
      }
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

  return {
    rooms,
    message(sock, m) {
      if (!m || typeof m !== 'object') return;
      try {
        const h = own(handlers, m.t);
        if (h) return void h(sock, m);
        const s = own(seated, m.t);
        if (!s) return;
        if (!sock.seat) return send(sock, { t: 'gone' });
        const { r, p } = sock.seat;
        if (!s(r, p, m) && rooms.has(r.code)) update(r);
      } catch (e) {
        if (!(e instanceof RuleError)) console.error(e);
        send(sock, { t: 'err', m: e instanceof RuleError ? e.message : 'Das hat nicht geklappt. Versuch es nochmals.' });
      }
    },
    close: detach,
    /** Löscht Tische ohne Verbindung, die länger als ttl ms ruhen. */
    sweep(ttl) {
      for (const r of rooms.values()) if (!humans(r).some(online) && Date.now() - r.touched > ttl) { clearTimeout(r.timer); rooms.delete(r.code); }
    },
    dump: () => [...rooms.values()].map(({ timer, ready, players, ...r }) => ({ ...r, ready: [...ready], players: players.map(({ sock, ...p }) => p) })),
    load(list) {
      for (const r of list) rooms.set(r.code, { ...r, opts: cleanOpts(r.opts), game: r.game && upgrade(r.game), ready: new Set(r.ready), deadline: null, turnKey: null, players: r.players.map(p => ({ ...p, sock: null, since: Date.now() })) });
    },
  };
}
