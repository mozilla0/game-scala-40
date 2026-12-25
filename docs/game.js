// Spielablauf von Scala 40. Einzige Stelle, die Züge ausführt; läuft auf dem Server oder beim Gastgeber.
import { OPEN_POINTS, meldOptions, layOptions, canSwap, handPoints, randomInt } from './rules.js';

export class RuleError extends Error {}
const need = (ok, msg) => { if (!ok) throw new RuleError(msg); };

export const DEFAULT_OPTS = { target: 101, closed: 'double', rientro: false, timer: 0, away: 'bot' };
export function cleanOpts(o = {}) {
  o = o && typeof o === 'object' ? o : {};
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  return {
    target: pick(o.target, [101, 201, 501], 101),
    closed: pick(o.closed, ['double', 'bonus'], 'double'),
    rientro: o.rientro === true,
    timer: pick(o.timer, [0, 60, 120], 0),
    away: pick(o.away, ['bot', 'wait'], 'bot'), // wenn jemand fehlt: Computer spielt oder alle warten
  };
}

export function shuffle(a, rnd = randomInt) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function newGame(count, opts, rnd) {
  const g = {
    opts: cleanOpts(opts), scores: Array(count).fill(0), out: Array(count).fill(false),
    starter: (rnd || randomInt)(count), handNo: 0, history: [], phase: 'handEnd', winner: null,
  };
  deal(g, rnd);
  return g;
}

const nextAlive = (g, i) => {
  do i = (i + 1) % g.out.length; while (g.out[i]);
  return i;
};

export function deal(g, rnd) {
  need(g.phase === 'handEnd', 'Die Runde läuft noch.');
  if (g.handNo > 0) g.starter = nextAlive(g, g.starter);
  g.handNo++;
  const deck = shuffle(Array.from({ length: 108 }, (_, i) => i), rnd);
  g.hands = g.out.map(out => (out ? [] : deck.splice(0, 13)));
  g.discard = [deck.pop()];
  g.stock = deck;
  g.melds = [];
  g.meldSeq = 0;
  g.opened = g.out.map(() => false);
  g.result = null;
  g.last = { type: 'deal', seat: g.starter };
  begin(g, g.starter);
}

function begin(g, seat) {
  g.cur = seat;
  g.phase = 'draw';
  g.turn = { from: null, card: null, pts: 0, openedNow: false };
  g.snap = null;
  g.noPickup = false;
}

// Talon leer: Ablage mischen, neuer Talon, oberste Karte eröffnet die neue Ablage.
function refill(g, rnd) {
  if (g.stock.length || g.discard.length < 2) return;
  g.stock = shuffle(g.discard, rnd);
  g.discard = [g.stock.pop()];
}

const save = g => JSON.stringify({ hand: g.hands[g.cur], melds: g.melds, discard: g.discard, opened: g.opened, phase: g.phase, turn: g.turn });

export function act(g, seat, a, rnd) {
  need(g.phase === 'draw' || g.phase === 'play', 'Die Runde ist zu Ende.');
  need(seat === g.cur, 'Du bist nicht am Zug.');
  const hand = g.hands[seat];

  if (a.type === 'draw') {
    need(g.phase === 'draw', 'Du hast schon gezogen.');
    if (a.from === 'discard') {
      need(g.opened[seat], `Von der Ablage nehmen darfst du erst nach deiner Eröffnung mit ${OPEN_POINTS} Punkten.`);
      need(g.discard.length, 'Die Ablage ist leer.');
      g.snap = save(g);
      const card = g.discard.pop();
      hand.push(card);
      g.phase = 'play';
      g.turn = { from: 'discard', card, pts: 0, openedNow: false };
      g.last = { type: 'pickup', seat, card };
    } else {
      refill(g, rnd);
      if (!g.stock.length) return finish(g, null); // keine Karten mehr: Runde ohne Wertung
      const card = g.stock.pop();
      hand.push(card);
      refill(g, rnd);
      g.phase = 'play';
      g.turn = { from: 'stock', card, pts: 0, openedNow: false };
      g.snap = save(g);
      g.last = { type: 'draw', seat };
    }
    return;
  }

  need(g.phase === 'play', 'Zieh zuerst eine Karte.');

  if (a.type === 'undo') {
    const s = JSON.parse(g.snap);
    g.hands[seat] = s.hand;
    for (const k of ['melds', 'discard', 'opened', 'phase', 'turn']) g[k] = s[k];
    g.last = { type: 'undo', seat };
    return;
  }

  if (a.type === 'discard') {
    need(hand.includes(a.card), 'Diese Karte hast du nicht.');
    need(g.opened[seat] || g.turn.pts === 0,
      `Deine Auslage zählt erst ${g.turn.pts} von ${OPEN_POINTS} Punkten. Leg mehr aus oder nimm den Zug zurück.`);
    need(!(g.turn.from === 'discard' && a.card === g.turn.card), 'Die eben aufgenommene Karte darfst du nicht gleich wieder abwerfen.');
    hand.splice(hand.indexOf(a.card), 1);
    g.discard.push(a.card);
    g.last = { type: 'discard', seat, card: a.card };
    if (!hand.length) return finish(g, seat);
    begin(g, nextAlive(g, seat));
    return;
  }

  // Ab hier: auslegen, anlegen, Joker tauschen
  if (a.type === 'meld' || a.type === 'lay') {
    const ids = a.cards;
    need(Array.isArray(ids) && ids.length && ids.length <= 13 && new Set(ids).size === ids.length && ids.every(id => hand.includes(id)), 'Diese Karten hast du nicht.');
    const keep = () => {
      need(ids.length < hand.length, 'Eine Karte musst du zum Abwerfen behalten.');
      const rest = hand.filter(id => !ids.includes(id));
      need(!(rest.length === 1 && g.turn.from === 'discard' && rest[0] === g.turn.card), 'Die aufgenommene Karte darf nicht als letzte übrig bleiben.');
      return rest;
    };
    const choose = opts => (opts.length > 1 && a.as ? opts.find(o => o.as.r === a.as.r && o.as.s === a.as.s) : opts[0]);

    if (a.type === 'meld') {
      const m = choose(meldOptions(ids));
      need(m, 'Das ist keine gültige Kombination.');
      const rest = keep();
      g.hands[seat] = rest;
      g.melds.push({ id: ++g.meldSeq, type: m.type, cards: m.cards, seat });
      if (!g.opened[seat]) {
        g.turn.pts += m.points;
        if (g.turn.pts >= OPEN_POINTS) { g.opened[seat] = true; g.turn.openedNow = true; }
      }
      g.last = { type: 'meld', seat, meld: g.meldSeq, points: m.points };
      return;
    }
    need(g.opened[seat], `Anlegen darfst du erst nach deiner Eröffnung mit ${OPEN_POINTS} Punkten.`);
    const meld = g.melds.find(m => m.id === a.meld);
    need(meld, 'Diese Kombination gibt es nicht mehr.');
    const m = choose(layOptions(meld, ids));
    need(m, 'Diese Karten passen hier nicht.');
    g.hands[seat] = keep();
    meld.cards = m.cards;
    g.last = { type: 'lay', seat, meld: meld.id };
    return;
  }

  if (a.type === 'swap') {
    need(g.opened[seat], `Joker tauschen darfst du erst nach deiner Eröffnung mit ${OPEN_POINTS} Punkten.`);
    const meld = g.melds.find(m => m.id === a.meld);
    need(meld && hand.includes(a.card) && canSwap(meld, a.card), 'Diese Karte ersetzt den Joker nicht.');
    const i = meld.cards.findIndex(c => c.joker);
    const { id, r, s } = meld.cards[i];
    meld.cards[i] = { id: a.card, r, s };
    hand.splice(hand.indexOf(a.card), 1, id);
    g.last = { type: 'swap', seat, meld: meld.id };
    return;
  }
  throw new RuleError('Unbekannter Zug.');
}

function finish(g, closer) {
  const closedHand = closer !== null && g.turn.openedNow; // chiuso in mano
  const points = g.hands.map((h, i) => (g.out[i] || closer === null || i === closer ? 0 : handPoints(h)));
  if (closedHand) {
    if (g.opts.closed === 'double') points.forEach((p, i) => { points[i] = p * 2; });
    else points[closer] = -25;
  }
  const alive = g.out.map((o, i) => (o ? -1 : i)).filter(i => i >= 0);
  alive.forEach(i => { g.scores[i] += points[i]; });
  const over = alive.filter(i => g.scores[i] >= g.opts.target);
  const under = alive.filter(i => g.scores[i] < g.opts.target);
  const back = [];
  if (g.opts.rientro && under.length > 1) {
    const top = Math.max(...under.map(i => g.scores[i]));
    over.forEach(i => { g.scores[i] = top; back.push(i); });
  } else over.forEach(i => { g.out[i] = true; });

  g.result = { closer, closedHand, points, over, back };
  g.history.push({ hand: g.handNo, closer, closedHand, points, back, totals: [...g.scores] });
  g.phase = 'handEnd';
  if (under.length === 1) { g.phase = 'gameEnd'; g.winner = under[0]; }
}

/** Jemand verlässt die Partie, ohne dass der Computer übernimmt: Karten zurück in den Talon. */
export function retire(g, seat, rnd) {
  if (g.out[seat] || g.phase === 'gameEnd') return;
  const running = g.phase !== 'handEnd', mine = running && g.cur === seat;
  if (mine && g.phase === 'play') act(g, seat, { type: 'undo' });
  g.out[seat] = true;
  if (running) {
    g.stock = shuffle([...g.stock, ...g.hands[seat]], rnd);
    g.hands[seat] = [];
  }
  const alive = g.out.flatMap((o, i) => (o ? [] : [i]));
  if (alive.length === 1) {
    if (running) g.result = { closer: null, closedHand: false, points: g.out.map(() => 0), over: [seat], back: [], left: true };
    g.phase = 'gameEnd'; g.winner = alive[0];
  } else if (mine) begin(g, nextAlive(g, seat));
}

/** Sicht eines Spielers: fremde Handkarten nur als Anzahl. */
export function view(g, seat) {
  const ended = g.phase === 'handEnd' || g.phase === 'gameEnd';
  return {
    opts: g.opts, handNo: g.handNo, phase: g.phase, cur: g.cur, winner: g.winner,
    scores: g.scores, out: g.out, opened: g.opened, counts: g.hands.map(h => h.length),
    hand: g.hands[seat] || [], stock: g.stock.length, discardCount: g.discard.length,
    top: g.discard.at(-1) ?? null, below: g.discard.at(-2) ?? null,
    melds: g.melds, last: g.last, result: g.result, history: g.history,
    turn: { from: g.turn.from, pts: g.turn.pts, card: seat === g.cur ? g.turn.card : null,
      canUndo: g.phase === 'play' && (g.turn.from === 'discard' || !g.last || !['draw', 'undo'].includes(g.last.type)) },
    reveal: ended ? g.hands : null,
  };
}
