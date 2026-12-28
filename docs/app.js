import { OPEN_POINTS, meldOptions, layOptions, canSwap, isJoker, rankOf, suitOf, rankLabel, SUIT_NAMES } from './rules.js';
import { REACT, GINO_IDLE, gino, ginoSlow, botSay, botBalle, resultLine, handLine, ballLine } from './sprueche.js';
import { figure, jester, avatar } from './bilder.js';
import { snapshot, animate, confetti } from './bewegung.js';
import { sound, toggle as toggleSound, atTable, moveSound, resultSound } from './klang.js';

const $ = s => document.querySelector(s);
const app = $('#app'), dlg = $('#dlg'), toastEl = $('#toast');

// ---------- kleine Helfer ----------
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(k => k != null && k !== false));
  return el;
}
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('scala40.' + k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem('scala40.' + k) : localStorage.setItem('scala40.' + k, JSON.stringify(v)); } catch { /* privater Modus */ } },
};
let toastTimer;
function toast(m) {
  toastEl.textContent = m; toastEl.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('on'), 3200);
}

// ---------- Karten zeichnen ----------
const PATHS = [
  'M50 4C40 26 8 42 8 66c0 22 27 28 37 12-1 9-5 15-12 20h34c-7-5-11-11-12-20 10 16 37 10 37-12C92 42 60 26 50 4Z',
  'M50 94C28 72 6 54 6 32 6 6 39 2 50 26 61 2 94 6 94 32c0 22-22 40-44 62Z',
  'M50 3 88 50 50 97 12 50Z',
  'M50 4c-23 0-28 24-13 38C18 34 4 45 6 60c3 21 31 23 39 8-1 13-5 22-13 30h36c-8-8-12-17-13-30 8 15 36 13 39-8 2-15-12-26-31-18C78 28 73 4 50 4Z',
];
function icon(d, cls) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 100 100'); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', d); s.append(p);
  return s;
}
const nameOf = (r, s) => `${SUIT_NAMES[s]} ${rankLabel(r)}`;
/** Karte als Element; c = ID oder {id,r,s,joker} aus einer Kombination. */
function cardEl(c, tag = 'span', props = {}) {
  const id = typeof c === 'number' ? c : c.id, j = isJoker(id);
  const r = c.r ?? (j ? null : rankOf(id)), s = c.s ?? (j ? null : suitOf(id));
  const cls = ['card', j ? 'joker' : r > 10 && 'court', (s === 1 || s === 2) && 'red', props.class].filter(Boolean).join(' ');
  const label = j ? (r ? `Joker als ${nameOf(r, s)}` : 'Joker') : nameOf(r, s);
  return h(tag, { 'data-c': id, ...props, class: cls, 'aria-label': label, role: tag === 'span' ? 'img' : null },
    r ? [h('i', {}, rankLabel(r)), icon(PATHS[s], 's1')] : h('i', { class: 'jolly' }, 'Jolly'),
    j ? jester() : figure(r) || icon(PATHS[s], 's2'));
}
const backEl = () => h('span', { class: 'card back' });

// ---------- Verbindung ----------
// Mit eigenem Server über WebSocket. Auf GitHub Pages läuft der Tisch im Browser des Gastgebers (net.js).
const BROKERS = globalThis.SCALA40_BROKERS;
// In den Apps für Android und iPhone liegen die Dateien im Gerät, Einladungen zeigen dort auf die Website.
const APP = location.hostname === 'appassets.androidplatform.net' || location.protocol === 'scala40:';
const SITE = APP ? 'https://mozilla0.github.io/game-scala-40/docs/' : location.origin + location.pathname;
const DIRECT = !!BROKERS || APP || location.hostname.endsWith('.github.io');
const CODE_LEN = DIRECT ? 10 : 5;
const cleanCode = c => String(c || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LEN);
const showCode = c => (c.length > 5 ? `${c.slice(0, 5)} ${c.slice(5)}` : c);
const inviteCode = () => cleanCode(new URLSearchParams(location.hash.slice(1)).get('t'));
const setUrl = code => history.replaceState(null, '', location.pathname + (code ? '#t=' + code : ''));

let ws, st = null, retry = 0, retryTimer, seat = store.get('seat'), connected = false, stopped = false;
if (seat && inviteCode() && inviteCode() !== seat.code) { seat = null; store.set('seat', null); }
let host = null, guest = null, late = false;
const hosting = () => !!host;

const onopen = () => { connected = true; retry = 0; late = false; if (seat) send({ t: 'resume', ...seat }); else render(); };
function connect() {
  if (DIRECT) return connectDirect();
  clearTimeout(retryTimer);
  if (ws && ws.readyState < 2) return;
  const me = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  me.onopen = onopen;
  me.onmessage = e => { if (me === ws) receive(JSON.parse(e.data)); };
  me.onclose = e => {
    if (me !== ws) return;
    connected = false;
    if (e.code === 4001) { stopped = true; render(); return; }
    render();
    retryTimer = setTimeout(connect, Math.min(8000, 400 * 2 ** retry++));
  };
}

let net; // wird nur bei Bedarf geladen
const loadNet = async () => (net ??= await import('./net.js'));
async function connectDirect() {
  await loadNet();
  if (!seat) { render(); return; }
  const saved = store.get('table');
  if (saved?.some(r => r.code === seat.code)) startHost(saved);
  else joinHost(seat.code);
}
async function startHost(saved) {
  // Derselbe Tisch darf nur in einem Fenster laufen.
  if (navigator.locks && !await new Promise(done => navigator.locks.request('scala40-tisch', { ifAvailable: true }, l => { done(!!l); return l && new Promise(free => { startHost.free = free; }); }))) { stopped = true; render(); return false; }
  host = new net.Host({ saved, brokers: BROKERS, onmessage: receive, save: d => store.set('table', d?.length ? d : null), tables: globalThis.SCALA40_TABLES });
  host.onlink = render;
  if (saved) host.listen(saved[0].code);
  onopen();
  return true;
}
function stopHost() { host = null; startHost.free?.(); startHost.free = null; store.set('table', null); }
let waiting = null; // Beitritt, der auf die Antwort des Gastgebers wartet
function joinHost(code, msg) {
  guest?.end(); connected = false; waiting = msg || null;
  const me = guest = new net.Guest({
    code, brokers: BROKERS,
    onopen: () => { if (me !== guest) return; if (waiting) { const m = waiting; waiting = null; connected = true; send(m); } else onopen(); },
    onmessage: m => { if (me !== guest) return; if (m.t === 'closed') { stopped = m.code === 4001; me.end(); guest = null; connected = false; render(); } else receive(m); },
    onclose: () => { if (me === guest) { connected = false; render(); } },
  });
  setTimeout(() => {
    if (me !== guest || connected) return;
    if (waiting) { waiting = null; me.end(); guest = null; render(); toast('Der Tisch antwortet nicht. Prüf den Code und ob das Spiel beim Gastgeber offen ist.'); }
    else { late = true; render(); }
  }, 12_000);
}
async function sendDirect(m) {
  await loadNet();
  if (m.t === 'create') { if (host || await startHost()) host.send(m); return; }
  if (m.t === 'join' && !(guest?.online && guest.code === m.code)) { joinHost(m.code, m); render(); return; }
  if (host) {
    if (m.t !== 'leave') return void host.send(m);
    await host.shut(); stopHost(); receive({ t: 'gone' });
    return;
  }
  if (!guest?.send(m)) toast('Der Gastgeber ist gerade nicht erreichbar.');
}
function send(m) {
  if (DIRECT) return void sendDirect(m);
  if (ws?.readyState === 1) ws.send(JSON.stringify(m));
  else toast('Keine Verbindung. Ich verbinde neu …');
}
function giveUp() { guest?.end(); guest = null; late = false; receive({ t: 'gone' }); }
const play = a => send({ t: 'act', a });
addEventListener('pagehide', () => host?.flush());
addEventListener('hashchange', () => { if (inviteCode() && inviteCode() !== seat?.code) location.reload(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || stopped) return;
  if (DIRECT) { host?.wake(); guest?.wake(); }
  else if (!ws || ws.readyState > 1) { retry = 0; connect(); }
  keepAwake();
});
let wake;
async function keepAwake() {
  if (!(st?.game || host) || !navigator.wakeLock || (wake && !wake.released)) return;
  try { wake = await navigator.wakeLock.request('screen'); } catch { /* z. B. Energiesparmodus */ }
}

// Gino kommentiert, Computergegner reden dazwischen. Beides entsteht aus dem Spielstand.
let quip = '', slow = 0;
const names = () => st.players.map(p => p.name);
function speak(pid, text) {
  says[pid] = text;
  setTimeout(() => { if (says[pid] === text) { delete says[pid]; render(); } }, 3000);
}
function banter(g, old) {
  if (!old) { quip = quip || gino(g, names()) || GINO_IDLE; return; }
  if (old.tick === g.tick) return;
  slow = 0;
  const back = g.balls.flatMap((b, i) => (b > old.balls[i] ? [i] : []));
  if (back.length) {
    quip = back.map(i => ballLine(st.players[i].name, g.balls[i], g.tick)).join(' ');
    back.forEach(i => { const t = botBalle(st.players[i]); if (t) speak(st.players[i].pid, t); });
    return;
  }
  quip = gino(g, names()) || quip;
  const s = botSay(g, st.players);
  if (s) speak(st.players[s.seat].pid, s.text);
}

let says = {}, order = [], sel = new Set(), fresh = null, shownResult = null, dragging = false, dropped = null;
function receive(m) {
  if (m.t === 'seat') { seat = { code: m.code, token: m.token }; store.set('seat', seat); setUrl(m.code); }
  else if (m.t === 'gone') { seat = null; st = null; store.set('seat', null); if (dlg.open) dlg.close(); home.code = ''; setUrl(''); if (guest) { guest.end(); guest = null; } render(); }
  else if (m.t === 'err') { toast(m.m); render(); }
  else if (m.t === 'react') {
    if (REACT[m.e]) speak(m.pid, REACT[m.e]);
    render();
  } else if (m.t === 'state') {
    const old = st; st = m; st.at = Date.now();
    const g = m.game, before = snapshot(), step = g && old?.game && old.game.tick !== g.tick, newHand = g && old && old.game?.handNo !== g.handNo;
    if (g) {
      const wasMine = old?.game && old.game.cur === old.you && ['draw', 'play'].includes(old.game.phase);
      const mine = g.cur === m.you && ['draw', 'play'].includes(g.phase);
      if (mine && !wasMine) navigator.vibrate?.(60);
      const known = order.filter(id => g.hand.includes(id)), added = g.hand.filter(id => !known.includes(id));
      if (!old?.game || old.game.handNo !== g.handNo || added.length > 4) { order = sorted(g.hand, sortMode); fresh = null; sel.clear(); }
      else { order = [...known, ...added]; if (added.length === 1) fresh = added[0]; }
      if (!mine) fresh = null;
      sel = new Set([...sel].filter(id => g.hand.includes(id)));
      banter(g, old?.game);
      keepAwake();
    } else { quip = ''; shownResult = null; order = []; sel.clear(); if (host) keepAwake(); }
    const drawn = render();
    if (step && g.last?.meld) document.querySelector(`[data-meld="${g.last.meld}"]`)?.scrollIntoView({ block: 'nearest' });
    if (drawn && (step || newHand)) animate(g, before, { you: st.you, newHand, dropped, back: backEl, face: cardEl });
    if (step || newHand) {
      const ball = !newHand && g.balls.some((b, i) => b > old.game.balls[i]), live = x => x.cur === m.you && ['draw', 'play'].includes(x.phase);
      moveSound(g, { newHand, ball, myTurn: live(g) && (newHand || !live(old.game)) });
    }
    dropped = null;
    if (g?.result && shownResult !== g.handNo + g.phase) { shownResult = g.handNo + g.phase; setTimeout(() => { showResult(); if (old?.game) resultSound(g, st?.you); if (g.phase === 'gameEnd' && dlg.open) confetti(dlg); }, 900); }
    else if (g?.result && dlg.open && dlg.dataset.kind === 'result') showResult();
    else if (dlg.open && ((dlg.dataset.kind === 'result' && !g?.result) || (dlg.dataset.kind === 'pick' && !(g && myTurn())))) dlg.close();
  }
}

// ---------- Ansichten ----------
const home = { name: store.get('name') || '', code: inviteCode() };
function render() {
  if (dragging) return false;
  const scroll = $('.table')?.scrollTop, focus = document.activeElement?.id;
  let view;
  if (stopped) view = h('div', { class: 'front' }, logo(), h('p', {}, 'Dieser Tisch ist in einem anderen Fenster offen. Schliess es, bevor du hier weiterspielst.'), h('button', { class: 'btn main', onclick: () => location.reload() }, 'Hier weiterspielen'));
  else if (!st) view = seat || waiting ? h('div', { class: 'front' }, logo(),
    h('p', {}, late ? 'Der Tisch antwortet noch nicht. Bitte den Gastgeber, das Spiel zu öffnen. Ich versuche es weiter.' : 'Verbinde mit dem Tisch …'),
    seat && h('button', { class: 'link', onclick: giveUp }, 'Diesen Tisch vergessen')) : homeView();
  else view = st.game ? gameView() : lobbyView();
  app.replaceChildren(view);
  atTable(!!st && !stopped);
  if (scroll) { const t = $('.table'); if (t) t.scrollTop = scroll; }
  if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
  return true;
}
/** Zwei Schalter: Klänge und Musik. */
const soundRow = () => h('div', { class: 'sound' }, [['sfx', 'Klänge'], ['music', 'Musik']].map(([k, t]) => {
  const label = () => `${t} ${sound[k] ? 'an' : 'aus'}`;
  return h('button', { type: 'button', 'aria-pressed': String(sound[k]), onclick: e => { toggleSound(k); e.currentTarget.textContent = label(); e.currentTarget.setAttribute('aria-pressed', String(sound[k])); } }, label());
}));
const logo = () => h('div', { class: 'sign' }, h('h1', { class: 'logo' }, 'Scala', h('b', {}, '40')),
  h('div', { class: 'fan', 'aria-hidden': 'true' }, [10, 24, 37, 104].map(id => cardEl(id))));

function homeView() {
  const go = msg => {
    if (!home.name.trim()) { toast('Gib zuerst deinen Namen ein.'); $('#name').focus(); return; }
    store.set('name', home.name.trim()); send({ ...msg, name: home.name });
  };
  const invited = !!inviteCode() && home.code === inviteCode();
  const join = () => (cleanCode(home.code).length === CODE_LEN ? go({ t: 'join', code: cleanCode(home.code) }) : toast(`Der Tischcode hat ${CODE_LEN} Buchstaben.`));
  const open = h('button', { class: invited ? 'btn' : 'btn main', onclick: () => go({ t: 'create', opts: store.get('regeln') || {} }) }, 'Neuen Tisch eröffnen');
  const joinRow = h('form', { class: 'join', onsubmit: e => { e.preventDefault(); join(); } },
    h('label', { class: 'field' }, 'Tischcode', h('input', { id: 'code', value: showCode(home.code), maxlength: CODE_LEN + 1, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', oninput: e => { home.code = cleanCode(e.target.value); } })),
    h('button', { class: invited ? 'btn main' : 'btn' }, 'Mitspielen'));
  return h('div', { class: 'front' }, logo(),
    h('p', {}, 'Zwei bis fünf Leute, jeder am eigenen Handy. Eröffne einen Tisch und schick den anderen den Link.'),
    h('div', { class: 'stack' },
      h('label', { class: 'field' }, 'Dein Name', h('input', { id: 'name', value: home.name, maxlength: 16, autocomplete: 'nickname', oninput: e => { home.name = e.target.value; } })),
      invited ? [joinRow, open] : [open, joinRow]),
    soundRow(),
    installer && h('button', { class: 'btn', onclick: async () => { const i = installer; installer = null; await i.prompt(); render(); } }, 'Als App installieren'),
    h('button', { class: 'link', onclick: showRules }, 'Spielregeln lesen'));
}

const OPTS = {
  balle: ['Wer draussen ist', [[true, 'darf mit einer Balle wieder rein'], [false, 'bleibt draussen']]],
  away: ['Wenn jemand mitten in der Partie fehlt', [['bot', 'Der Computer spielt für ihn'], ['wait', 'Wir warten, ohne Computer']]],
  timer: ['Zeit pro Zug', [[0, 'unbegrenzt'], [60, '60 Sekunden'], [120, '2 Minuten']]],
};
function lobbyView() {
  const boss = st.players[st.you].pid === st.host, link = `${SITE}#t=${st.code}`;
  const share = async () => {
    const data = { title: 'Scala 40', text: `Spiel mit mir Scala 40. Tischcode: ${showCode(st.code)}`, url: link };
    if (globalThis.ScalaApp) return globalThis.ScalaApp.teilen(`${data.text}\n${link}`);
    try { if (navigator.share) return await navigator.share(data); await navigator.clipboard.writeText(link); toast('Link kopiert.'); }
    catch (e) { if (e.name !== 'AbortError') toast(link); }
  };
  return h('div', { class: 'front' },
    h('div', {}, h('p', {}, 'Tischcode'), h('div', { class: 'code' + (st.code.length > 5 ? ' long' : '') }, showCode(st.code))),
    hosting() && h('p', {}, 'Der Tisch läuft auf deinem Gerät. Lass diese Seite während der ganzen Partie offen und im Vordergrund.'),
    h('button', { class: 'btn', onclick: share }, 'Einladung teilen'),
    h('ul', { class: 'seats' }, st.players.map((p, i) => h('li', {}, face(p, i), p.name,
      h('small', {}, [i === st.you && 'du', p.bot && 'Computer', p.pid === st.host && 'eröffnet die Partie', !p.online && 'nicht verbunden'].filter(Boolean).join(', ')),
      boss && i !== st.you && h('button', { class: 'link', onclick: () => send({ t: 'kick', pid: p.pid }), 'aria-label': `${p.name} entfernen` }, 'Entfernen')))),
    boss && h('div', { class: 'row' },
      h('button', { class: 'btn', disabled: st.players.length >= 5, onclick: () => send({ t: 'addbot' }) }, 'Computer dazusetzen'),
      h('button', { class: 'btn main', disabled: st.players.length < 2 || st.players.some(p => !p.online), onclick: () => send({ t: 'start' }) }, 'Karten geben')),
    !boss && h('p', {}, `${st.players.find(p => p.pid === st.host)?.name} startet, sobald alle da sind.`),
    h('div', { class: 'settings' }, Object.entries(OPTS).map(([k, [label, list]]) => {
      if (!boss) return h('p', {}, `${label}: `, h('b', {}, list.find(([v]) => v === st.opts[k])[1]));
      const s = h('select', { id: 'o-' + k, onchange: e => { const opts = { ...st.opts, [k]: list[e.target.selectedIndex][0] }; store.set('regeln', opts); send({ t: 'opts', opts }); } }, list.map(([, text]) => h('option', {}, text)));
      s.selectedIndex = list.findIndex(([v]) => v === st.opts[k]);
      return h('label', { class: 'field' }, label, s);
    })),
    soundRow(),
    h('div', {}, h('button', { class: 'link', onclick: showRules }, 'Spielregeln lesen'), h('button', { class: 'link', onclick: () => send({ t: 'leave' }) }, hosting() ? 'Tisch schliessen' : 'Tisch verlassen')));
}

// ---------- Spieltisch ----------
let sortMode = store.get('sort') || 'suit';
function sorted(ids, mode) {
  const k = id => (isJoker(id) ? 9999 : mode === 'suit' ? suitOf(id) * 100 + rankOf(id) : rankOf(id) * 100 + suitOf(id));
  return [...ids].sort((a, b) => k(a) - k(b));
}
const face = (p, i) => avatar(p.name, { drawn: p.bot, seat: i });
const who = i => (i === st.you ? 'Du' : st.players[i].name);
const myTurn = () => st.game.cur === st.you && ['draw', 'play'].includes(st.game.phase);

function lastText(g) {
  const l = g.last; if (!l) return '';
  const du = l.seat === st.you, n = who(l.seat);
  const crd = l.card == null ? '' : isJoker(l.card) ? 'einen Joker' : nameOf(rankOf(l.card), suitOf(l.card));
  switch (l.type) {
    case 'deal': return `Runde ${g.handNo}: ${n} ${du ? 'beginnst' : 'beginnt'}.`;
    case 'draw': return `${n} ${du ? 'ziehst' : 'zieht'} vom Talon.`;
    case 'pickup': return `${n} ${du ? 'nimmst' : 'nimmt'} ${crd} von der Ablage.`;
    case 'discard': return `${n} ${du ? 'wirfst' : 'wirft'} ${crd} ab.`;
    case 'meld': return `${n} ${du ? 'legst' : 'legt'} ${l.points} Punkte aus.`;
    case 'lay': return `${n} ${du ? 'legst' : 'legt'} an.`;
    case 'swap': return `${n} ${du ? 'holst dir' : 'holt sich'} den Joker.`;
    case 'undo': return `${n} ${du ? 'nimmst' : 'nimmt'} den Zug zurück.`;
  }
  return '';
}
function statusText(g) {
  if (!connected) return DIRECT ? 'Der Gastgeber ist nicht erreichbar. Ich versuche es weiter …' : 'Verbindung unterbrochen. Ich verbinde neu …';
  if (host && !host.online && st.players.some((p, i) => i !== st.you && !p.bot)) return 'Keine Verbindung ins Internet. Ich verbinde neu …';
  if (g.phase === 'handEnd' || g.phase === 'gameEnd') return 'Die Runde ist zu Ende.';
  if (g.cur !== st.you) return st.players[g.cur].online ? `${st.players[g.cur].name} ist am Zug` : `${st.players[g.cur].name} ist am Zug, aber nicht verbunden`;
  if (g.phase === 'draw') return g.top == null ? 'Zieh eine Karte vom Talon' : 'Zieh vom Talon oder nimm die Ablage';
  if (!g.opened[st.you] && g.turn.pts) return `Eröffnung: ${g.turn.pts} von ${OPEN_POINTS} Punkten`;
  return 'Leg aus oder wirf eine Karte ab';
}

/** Gesammelte Ballen als kleine Kugeln, ab vier als Zahl. */
const balls = n => n > 0 && h('span', { class: 'balls', role: 'img', 'aria-label': n === 1 ? '1 Balle' : `${n} Ballen` }, Array.from({ length: n > 3 ? 1 : n }, () => h('i')), n > 3 && `×${n}`);

function gameView() {
  const g = st.game, n = st.players.length, mine = myTurn(), playing = mine && g.phase === 'play';
  const ids = order.filter(id => sel.has(id));
  const opts = playing && ids.length ? meldOptions(ids) : [];
  const rivals = Array.from({ length: n - 1 }, (_, k) => (st.you + 1 + k) % n);
  const say = i => says[st.players[i].pid] && h('div', { class: 'say' }, says[st.players[i].pid]);
  const fits = m => playing && g.opened[st.you] && ids.length && ((ids.length === 1 && canSwap(m, ids[0])) || layOptions(m, ids).length > 0);
  const live = ['draw', 'play'].includes(g.phase);
  return h('div', { class: 'game' },
    h('header', { class: 'top' },
      h('div', { class: 'rivals' }, rivals.map(i => {
        const p = st.players[i];
        return h('div', { 'data-seat': i, class: ['rival', live && g.cur === i && 'cur', !p.online && 'off', g.out[i] && 'out'].filter(Boolean).join(' ') },
          face(p, i), h('div', {}, h('strong', {}, p.name),
          h('span', {}, p.gone ? 'gegangen' : g.out[i] ? 'draussen' : !p.online ? 'offline' : `${g.counts[i]} Karten`),
          h('span', {}, `${g.scores[i]} Punkte`), balls(g.balls[i])), say(i));
      })),
      h('button', { class: 'menu', 'aria-label': 'Menü', onclick: showMenu }, '☰')),
    h('section', { class: 'middle', 'data-drop': 'middle' },
      h('button', { class: 'pile' + (mine && g.phase === 'draw' ? ' go' : ''), 'data-pile': 'stock', 'aria-label': 'Talon', onclick: () => tapDraw('stock') }, backEl()),
      h('button', { class: 'pile' + (g.top == null ? ' empty' : '') + (mine && g.phase === 'draw' && g.top != null ? ' go' : ''), 'data-drop': 'discard', 'data-pile': 'discard', 'aria-label': 'Ablage', onclick: () => (g.phase === 'draw' ? tapDraw('discard') : discardSel()) }, g.top != null && cardEl(g.top)),
      h('div', { class: 'status', 'aria-live': 'polite' }, statusText(g), h('small', {}, lastText(g)), h('small', { id: 'clock' }))),
    h('p', { class: 'gino', 'data-drop': 'middle' }, avatar('gino', { drawn: true }), h('span', { class: 'bubble' }, h('b', {}, 'Gino: '), h('span', { id: 'quip' }, quip))),
    h('section', { class: 'table', 'data-drop': 'table', 'aria-label': 'Ausgelegte Kombinationen' },
      g.melds.length ? g.melds.map(m => h('button', { class: 'meld' + (fits(m) ? ' fit' : '') + (g.last?.meld === m.id ? ' new' : ''), 'data-drop': 'meld', 'data-meld': m.id, onclick: () => layOn(m, ids) }, m.cards.map(c => cardEl(c))))
        : h('p', { class: 'hint' }, g.out[st.you] ? 'Du bist draussen und schaust zu. Klugscheissen ist erlaubt.' : `Noch liegt nichts aus. Zum Rauskommen brauchst du ${OPEN_POINTS} Punkte in einem Zug.`)),
    h('footer', { class: 'me' + (mine ? ' cur' : '') }, say(st.you),
      h('div', { class: 'meline', 'data-seat': st.you }, face(st.players[st.you], st.you), h('b', {}, st.players[st.you].name, h('small', {}, `${g.scores[st.you]} Punkte`)), balls(g.balls[st.you]),
        ...[['suit', 'Nach Farbe'], ['rank', 'Nach Wert']].map(([m, t]) => h('button', { onclick: () => { sortMode = m; store.set('sort', m); order = sorted(order, m); render(); } }, t))),
      h('div', { class: 'hand', 'data-drop': 'hand' }, order.map(id => cardEl(id, 'button', { class: [sel.has(id) && 'sel', fresh === id && 'fresh'].filter(Boolean).join(' '), 'data-id': id, 'aria-pressed': String(sel.has(id)), onpointerdown: e => grab(e, id), onclick: e => { if (e.detail === 0) toggle(id); } }))),
      h('div', { class: 'acts' },
        h('button', { class: 'btn', disabled: !(mine && g.turn.canUndo), onclick: () => play({ type: 'undo' }) }, 'Zurück'),
        h('button', { class: 'btn' + (opts.length ? ' main' : ''), disabled: !opts.length, onclick: () => meldSel(ids) }, opts.length ? `Auslegen (${opts[0].points})` : 'Auslegen'),
        h('button', { class: 'btn' + (playing && ids.length === 1 ? ' main' : ''), disabled: !(playing && ids.length === 1), onclick: discardSel }, 'Abwerfen'))));
}

setInterval(() => {
  const el = $('#clock'); if (!el) return;
  // Wer trödelt, bekommt von Gino etwas zu hören.
  const g = st.game, late = Math.floor((Date.now() - st.at) / 25_000);
  if (connected && ['draw', 'play'].includes(g.phase) && st.players[g.cur].online && late > slow && late < 5) { slow = late; quip = ginoSlow(g, names(), late); $('#quip').textContent = quip; }
  const left = st?.deadline == null ? null : Math.ceil((st.deadline - (Date.now() - st.at)) / 1000);
  const t = left == null ? '' : `Noch ${Math.max(0, left)} s`;
  if (el.textContent !== t) el.textContent = t;
}, 500);

function toggle(id) { sel.has(id) ? sel.delete(id) : sel.add(id); render(); }
function tapDraw(from) {
  if (!myTurn()) return toast(`${st.players[st.game.cur].name} ist am Zug.`);
  if (st.game.phase !== 'draw') return toast('Du hast schon gezogen. Gierig?');
  play({ type: 'draw', from });
}
function discardSel() {
  if (!myTurn()) return;
  if (sel.size !== 1) return toast('Wähl genau eine Karte zum Abwerfen.');
  discard([...sel][0]);
}
function discard(card) {
  const go = () => { sel.clear(); play({ type: 'discard', card }); };
  if (!isJoker(card)) return go();
  open('ask', h('h2', {}, 'Joker abwerfen?'), h('p', {}, 'Im Ernst? Der Nächste schnappt ihn sich und lacht dich aus.'),
    h('div', { class: 'stack' }, h('button', { class: 'btn main', onclick: () => { dlg.close(); go(); } }, 'Ja, ich bin grosszügig'), h('button', { class: 'btn', onclick: () => dlg.close() }, 'Natürlich nicht')));
}
/** Lässt wählen, wofür der Joker steht, wenn mehrere Deutungen möglich sind. */
function choose(opts, done) {
  if (opts.length < 2) return done(opts[0]);
  open('pick', h('h2', {}, opts[0].as.length > 1 ? 'Wofür stehen die Joker?' : 'Wofür steht der Joker?'), h('div', { class: 'pick' }, opts.map(o =>
    h('button', { 'aria-label': `Joker als ${o.as.map(x => nameOf(x.r, x.s)).join(' und ')}`, onclick: () => { dlg.close(); done(o); } }, h('span', { class: 'meld' }, o.cards.map(c => cardEl(c))), `${o.points} Punkte`))));
}
function meldSel(ids) {
  const opts = meldOptions(ids);
  if (!opts.length) return toast('Netter Versuch, aber das ist keine gültige Kombination.');
  choose(opts, o => { sel.clear(); play({ type: 'meld', cards: ids, as: o.as }); });
}
function layOn(m, ids) {
  if (!myTurn() || !ids.length) return;
  if (st.game.phase === 'draw') return toast('Zieh zuerst eine Karte.');
  if (!st.game.opened[st.you]) return toast(`Anlegen darfst du erst nach deiner Eröffnung mit ${OPEN_POINTS} Punkten.`);
  if (ids.length === 1 && canSwap(m, ids[0])) { sel.clear(); return play({ type: 'swap', meld: m.id, card: ids[0] }); }
  const opts = layOptions(m, ids);
  if (!opts.length) return toast('Passt nicht. Auch nicht mit Gewalt.');
  choose(opts, o => { sel.clear(); play({ type: 'lay', meld: m.id, cards: ids, as: o.as }); });
}

// Tippen wählt aus, Ziehen ordnet um, legt an oder wirft ab.
function grab(e, id) {
  if (e.button) return;
  dropped = null;
  const x0 = e.clientX, y0 = e.clientY, pid = e.pointerId, src = e.currentTarget;
  let ghost = null;
  const move = ev => {
    if (ev.pointerId !== pid) return;
    if (!ghost) {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 9) return;
      dragging = true; ghost = cardEl(id, 'span', { class: 'ghost' }); document.body.append(ghost); src.classList.add('drag');
      if (myTurn() && st.game.phase === 'play') document.body.classList.add('dropping');
    }
    ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px';
  };
  const end = ev => {
    if (ev.pointerId !== pid) return;
    removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    if (!ghost) { if (ev.type === 'pointerup') toggle(id); return; }
    ghost.remove(); dragging = false; document.body.classList.remove('dropping');
    if (ev.type === 'pointerup' && st?.game) { dropped = new DOMRect(ev.clientX - 28, ev.clientY - 56, 56, 80); drop(id, ev.clientX, ev.clientY); }
    render();
  };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
}
function drop(id, x, y) {
  const el = document.elementFromPoint(x, y)?.closest('[data-drop]');
  if (!el || !order.includes(id)) return;
  const kind = el.dataset.drop, playing = myTurn() && st.game.phase === 'play';
  if (kind === 'hand') {
    const cards = [...el.children].filter(c => Number(c.dataset.id) !== id);
    let at = cards.length;
    for (const [i, c] of cards.entries()) {
      const b = c.getBoundingClientRect();
      if (y < b.bottom + 3 && x < b.left + b.width / 2) { at = i; break; }
      if (y < b.top) { at = i; break; }
    }
    order = order.filter(o => o !== id); order.splice(at, 0, id);
    return;
  }
  if (!playing) return toast(myTurn() ? 'Zieh zuerst eine Karte, du Schlaumeier.' : 'Pfoten weg, du bist nicht am Zug.');
  const group = sel.has(id) ? order.filter(o => sel.has(o)) : [id];
  if (kind === 'discard') discard(id);
  else if (kind === 'meld') layOn(st.game.melds.find(m => m.id === Number(el.dataset.meld)), group);
  else if (group.length > 2) meldSel(group);
  else if (group.length === 2) toast('Zwei Karten? Zum Auslegen brauchst du drei, zum Abwerfen eine.');
  // Knapp neben eine passende Kombination gezielt: lieber nachfragen als abwerfen.
  else if (kind === 'table' && st.game.opened[st.you] && st.game.melds.some(m => canSwap(m, id) || layOptions(m, [id]).length)) toast('Knapp daneben. Zieh die Karte direkt auf die Kombination oder zum Abwerfen auf die Ablage.');
  else discard(id);
}

// ---------- Dialoge ----------
function open(kind, ...kids) { dlg.dataset.kind = kind; dlg.replaceChildren(...kids.flat().filter(Boolean)); if (!dlg.open) dlg.showModal(); }
dlg.addEventListener('click', e => { if (e.target === dlg && dlg.dataset.kind !== 'result') dlg.close(); });
const closeBtn = () => h('div', { class: 'stack' }, h('button', { class: 'btn', onclick: () => dlg.close() }, 'Schliessen'));

function scoreTable(g) {
  return h('div', { class: 'scroll' }, h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, 'Runde'), st.players.map(p => h('th', {}, p.name)))),
    h('tbody', {}, g.history.map(r => h('tr', {}, h('td', {}, r.hand), r.points.map((p, i) => h('td', {}, r.closer === i ? (p ? `Schluss ${String(p).replace('-', '−')}` : 'Schluss') : p + (r.back.includes(i) ? ' B' : '')))))),
    h('tfoot', {}, h('tr', {}, h('td', {}, 'Total'), g.scores.map(s => h('td', {}, String(s).replace('-', '−')))),
      g.balls.some(Boolean) && h('tr', {}, h('td', {}, 'Ballen'), g.balls.map(b => h('td', {}, b))))));
}
function showResult() {
  const g = st?.game; if (!g?.result) return;
  const r = g.result, end = g.phase === 'gameEnd', boss = st.players[st.you].pid === st.host, ready = st.players[st.you].ready;
  const title = end ? (g.winner === st.you ? 'Du gewinnst!' : `${who(g.winner)} gewinnt!`)
    : r.closer == null ? 'Keine Karten mehr' : r.closer === st.you ? 'Du machst Schluss!' : `${who(r.closer)} macht Schluss`;
  const list = l => l.map(i => who(i)).join(', ');
  const me = st.you, out = g.out[me], canBack = !end && out && g.opts.balle;
  const nth = g.balls[me] + 1;
  // Wer die Partie mit seiner Entscheidung aufhält
  const pending = !end && g.opts.balle ? st.players.flatMap((p, i) => (g.out[i] && !g.passed[i] && i !== me ? [i] : [])) : [];
  const fallen = r.over.filter(i => !r.back.includes(i)), line = resultLine(g, names());
  const star = end ? g.winner : r.closer;
  open('result', star != null && h('div', { class: 'hero' }, face(st.players[star], star)), h('h2', {}, title), line && h('p', { class: 'spruch' }, line),
    canBack && h('div', { class: 'balle' }, h('i', { class: 'ball' }),
      h('p', {}, h('b', {}, g.passed[me] ? 'Doch noch Lust?' : `${g.scores[me]} Punkte. Du bist draussen!`), ` Mit ${nth === 1 ? 'einer Balle' : `Balle Nummer ${nth}`} bist du wieder drin und machst mit ${g.ballScore} Punkten weiter.`),
      h('button', { class: 'btn main', onclick: () => send({ t: 'balle' }) }, 'Her mit der Balle!'),
      !g.passed[me] && h('button', { class: 'btn', onclick: () => send({ t: 'pass' }) }, 'Ich gebe auf')),
    r.left && h('p', {}, `${list(r.over)} ${r.over.includes(me) ? 'hast' : 'hat'} den Tisch verlassen. Diese Runde zählt nicht.`),
    end && g.opts.balle && !r.left && h('p', {}, g.out.some((o, i) => !o && !g.balls[i]) ? 'Alle anderen haben aufgegeben.' : 'Niemand ohne Balle ist mehr dabei. Es gewinnt, wer am wenigsten Ballen hat, bei Gleichstand wer weniger Punkte hat.'),
    r.closer == null && !r.left && h('p', {}, 'Der Talon ist leer. Diese Runde zählt nicht.'),
    r.back.length > 0 && r.back.map(i => h('p', {}, ballLine(st.players[i].name, g.balls[i], g.handNo))),
    !r.left && fallen.length > 0 && h('p', {}, `Draussen: ${list(fallen)}.`),
    r.closer != null && st.players.map((p, i) => i !== r.closer && g.reveal[i].length > 0 && [h('h3', {}, `${p.name}: ${r.points[i]} Punkte`), h('p', {}, handLine(r.points[i], g.handNo + i)), h('div', { class: 'left' }, sorted(g.reveal[i], 'suit').map(c => cardEl(c)))]).flat(),
    h('h3', {}, 'Punktestand'), scoreTable(g),
    h('div', { class: 'stack' },
      !end && pending.length > 0 && h('p', {}, `${list(pending)} ${pending.length > 1 ? 'überlegen' : 'überlegt'} noch: Balle nehmen oder aufgeben?`),
      !end && !g.out[st.you] && h('button', { class: 'btn main', disabled: ready, onclick: () => send({ t: 'ready' }) }, ready ? 'Warte auf die anderen …' : 'Nächste Runde'),
      !end && out && (!canBack || g.passed[me]) && h('p', {}, 'Du schaust ab jetzt zu.'),
      end && boss && h('button', { class: 'btn main', onclick: () => send({ t: 'again' }) }, 'Noch eine Partie'),
      end && !boss && h('p', {}, `${st.players.find(p => p.pid === st.host)?.name} kann eine neue Partie eröffnen.`),
      (end || g.out[st.you]) && !(hosting() && !end) && h('button', { class: 'btn', onclick: () => send({ t: 'leave' }) }, hosting() ? 'Tisch schliessen' : 'Tisch verlassen')));
}
dlg.addEventListener('cancel', e => { if (dlg.dataset.kind === 'result') e.preventDefault(); });

function showMenu() {
  const g = st.game;
  open('menu', h('h2', {}, `Tisch ${showCode(st.code)}`), soundRow(), h('p', {}, 'Etwas Freundliches in die Runde rufen:'),
    h('div', { class: 'chips' }, Object.entries(REACT).map(([e, t]) => h('button', { class: 'btn', onclick: () => { dlg.close(); send({ t: 'react', e }); } }, t))),
    g.history.length > 0 && [h('h3', {}, 'Punktestand'), scoreTable(g)],
    h('div', { class: 'stack' },
      g.result && h('button', { class: 'btn main', onclick: showResult }, 'Ergebnis der Runde'),
      h('button', { class: 'btn', onclick: showRules }, 'Spielregeln'),
      h('button', { class: 'btn', onclick: () => open('ask', h('h2', {}, 'Tisch verlassen?'), h('p', {}, hosting() ? 'Der Tisch läuft auf deinem Gerät. Die Partie endet damit für alle.' : g.opts.away === 'bot' ? 'Der Computer spielt deine Karten weiter. Du kannst nicht mehr einsteigen.' : 'Du scheidest aus und kannst nicht mehr einsteigen.'), h('div', { class: 'stack' }, h('button', { class: 'btn main', onclick: () => { dlg.close(); send({ t: 'leave' }); } }, 'Tisch verlassen'), h('button', { class: 'btn', onclick: () => dlg.close() }, 'Weiterspielen'))) }, 'Tisch verlassen'),
      h('button', { class: 'btn', onclick: () => dlg.close() }, 'Schliessen')));
}
function showRules() {
  const ul = (...l) => h('ul', {}, l.map(t => h('li', {}, t)));
  open('rules', h('h2', {}, 'So geht Scala 40'),
    h('p', {}, 'Gespielt wird mit zwei Kartensätzen und vier Jokern. Alle erhalten 13 Karten. Wer zuerst alle Karten los ist, macht Schluss.'),
    h('h3', {}, 'Dein Zug'), ul('Zieh eine Karte, leg aus, was du willst, und wirf eine Karte ab.', 'Statt vom Talon darfst du immer auch die oberste Karte der Ablage nehmen und sie gleich ausspielen, auch bevor du rausgekommen bist.', 'Eine von der Ablage genommene Karte darfst du im gleichen Zug nicht wieder abwerfen.'),
    h('h3', {}, 'Kombinationen'), ul('Tris oder Quartett: drei oder vier gleiche Werte in verschiedenen Farben.', 'Scala: mindestens drei Karten einer Farbe in Folge. Das Ass steht vor der Zwei oder nach dem König.'),
    h('h3', {}, 'Rauskommen'), ul('Deine erste Auslage muss in einem Zug mindestens 40 Punkte zählen, auch verteilt auf mehrere Kombinationen.', 'Figuren zählen 10. Das Ass zählt vor der Zwei 1, sonst 11.', 'Erst danach darfst du an Kombinationen auf dem Tisch anlegen.'),
    h('h3', {}, 'Joker'), ul('Ein Joker ersetzt jede Karte, höchstens zwei pro Kombination, niemals drei.', 'Hast du eröffnet und hältst die Karte, für die ein Joker steht, tauschst du sie gegen ihn.'),
    h('h3', {}, 'Schluss und Punkte'), ul('Zum Schluss brauchst du immer eine Karte zum Abwerfen.', 'Die anderen zählen ihre Handkarten: Joker 25, Ass 11, Figuren 10, sonst der Kartenwert.', 'Ist ein Ass die einzige Karte auf der Hand, zählt es nur 1.'),
    h('h3', {}, 'Draussen und Balle'), ul('Ab 151 Punkten bist du draussen.', 'Mit einer Balle kommst du nach der Runde wieder rein. Du machst mit der höchsten Punktzahl der anderen weiter, die noch dabei sind und keine Balle haben.', 'Das geht immer wieder, kostet aber jedes Mal eine Balle mehr.', 'Ist niemand ohne Balle mehr dabei, ist das Spiel zu Ende. Es gewinnt, wer am wenigsten Ballen hat, bei Gleichstand wer weniger Punkte hat.', 'Geben alle anderen auf, gewinnt, wer übrig bleibt.'),
    h('h3', {}, 'Bedienung'), ul('Karten antippen und «Auslegen» oder «Abwerfen» drücken.', 'Zum Anlegen Karte antippen, dann die gelb markierte Kombination.', 'Du kannst Karten auch ziehen: auf eine Kombination, zum Abwerfen in die Spielmitte oder an einen anderen Platz in der Hand.'),
    closeBtn());
}

/** Browser behalten alte Dateien bis zu zehn Minuten. Gibt es neuere, die Seite damit neu laden. */
async function freshen() {
  const files = ['./', ...['app', 'rules', 'game', 'bot', 'tables', 'net', 'mqtt', 'sprueche', 'bilder', 'bewegung', 'klang'].map(f => `./${f}.js`), './style.css'];
  const text = async (f, cache) => { const r = await fetch(f, { cache }); if (!r.ok) throw new Error(f); return r.text(); };
  try {
    const changed = await Promise.all(files.map(async f => { const old = await text(f, 'force-cache'); return old !== await text(f, 'no-cache'); }));
    if (changed.includes(true)) location.reload();
  } catch { /* offline: mit der vorhandenen Fassung weiterspielen */ }
}

let installer = null; // Chrome bietet die Installation über dieses Ereignis an
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; if (!st) render(); });
addEventListener('appinstalled', () => { installer = null; if (!st) render(); });

/** Zurück-Taste in der Android-App: Dialog schliessen oder Menü öffnen. false heisst: App verlassen. */
globalThis.scalaBack = () => {
  if (dlg.open) { if (dlg.dataset.kind !== 'result') dlg.close(); return true; }
  if (!st?.game) return false;
  showMenu(); return true;
};

render(); connect();
if (!APP) {
  freshen();
  navigator.serviceWorker?.register('./sw.js').catch(() => { /* ohne Offline-Modus weiterspielen */ });
}
