// Kartenlogik von Scala 40 – wird vom Server UND vom Browser verwendet.
// Karten-IDs: 0–103 = zwei Mal 52 Karten, 104–107 = Joker.
export const OPEN_POINTS = 40;
export const OUT_POINTS = 151; // ab hier ist man draussen
export const MAX_JOKERS = 2; // pro Kombination
export const RANK = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
export const SUIT_NAMES = ['Pik', 'Herz', 'Karo', 'Kreuz'];

/** Unverzerrte Zufallszahl von 0 bis n-1 (Browser und Node). */
export function randomInt(n) {
  const max = Math.floor(2 ** 32 / n) * n, b = new Uint32Array(1);
  do crypto.getRandomValues(b); while (b[0] >= max);
  return b[0] % n;
}

export const isJoker = id => id >= 104;
export const rankOf = id => (id % 52) % 13 + 1;
export const suitOf = id => Math.floor((id % 52) / 13);
export const rankLabel = r => RANK[r] || String(r);

/** Wert einer Karte auf der Hand am Ende der Runde. */
export function handValue(id) {
  if (isJoker(id)) return 25;
  const r = rankOf(id);
  return r === 1 ? 11 : Math.min(r, 10);
}
/** Ein Ass als einzige Karte auf der Hand zählt 1 statt 11. */
export const handPoints = ids =>
  ids.length === 1 && !isJoker(ids[0]) && rankOf(ids[0]) === 1 ? 1 : ids.reduce((n, id) => n + handValue(id), 0);

const natural = id => ({ id, r: rankOf(id), s: suitOf(id) });

/** Prüft fertig aufgelöste Karten ({id,r,s,joker?}) und baut daraus eine Kombination. */
export function build(cards) {
  const n = cards.length;
  if (n < 3 || cards.filter(c => c.joker).length > MAX_JOKERS) return null;

  if (cards.every(c => c.r === cards[0].r)) {
    if (n > 4 || new Set(cards.map(c => c.s)).size !== n) return null;
    const v = cards[0].r === 1 ? 11 : Math.min(cards[0].r, 10);
    return { type: 'set', cards: [...cards].sort((a, b) => a.s - b.s), points: v * n };
  }
  if (n > 13 || !cards.every(c => c.s === cards[0].s)) return null;
  for (const high of [false, true]) {
    const pos = c => (c.r === 1 && high ? 14 : c.r);
    const sorted = [...cards].sort((a, b) => pos(a) - pos(b));
    if (sorted.every((c, i) => i === 0 || pos(c) === pos(sorted[i - 1]) + 1)) {
      const points = sorted.reduce((t, c) => t + (pos(c) === 14 ? 11 : Math.min(pos(c), 10)), 0);
      return { type: 'run', cards: sorted, points };
    }
  }
  return null;
}

/** Alle gültigen Deutungen: ohne Joker höchstens eine, mit Joker evtl. mehrere. «as» sagt, wofür die neuen Joker stehen. */
function options(fixed, ids, type) {
  const jokers = ids.filter(isJoker);
  const base = [...fixed, ...ids.filter(id => !isJoker(id)).map(natural)];
  if (jokers.length > MAX_JOKERS || !base.length) return [];
  const ok = m => m && (!type || m.type === type);
  if (!jokers.length) {
    const m = build(base);
    return ok(m) ? [m] : [];
  }
  const out = [];
  const { r: r0, s: s0 } = base[0];
  // Joker sind austauschbar, darum jede Auswahl von Plätzen nur einmal prüfen.
  const fill = (spots, from, as) => {
    if (as.length === jokers.length) {
      const m = build([...base, ...as.map((x, i) => ({ id: jokers[i], ...x, joker: true }))]);
      if (ok(m)) out.push({ ...m, as });
      return;
    }
    for (let i = from; i < spots.length; i++) fill(spots, i + 1, [...as, spots[i]]);
  };
  if (base.every(c => c.r === r0)) fill([0, 1, 2, 3].map(s => ({ r: r0, s })), 0, []);
  if (base.every(c => c.s === s0)) fill(Array.from({ length: 13 }, (_, i) => ({ r: i + 1, s: s0 })), 0, []);
  return out.sort((a, b) => b.points - a.points);
}
export const meldOptions = ids => options([], ids);
export const layOptions = (meld, ids) => (ids.length ? options(meld.cards, ids, meld.type) : []);

/** Kann diese Handkarte den Joker in der Kombination ablösen? */
export const canSwap = (meld, id) =>
  !isJoker(id) && meld.cards.some(c => c.joker && c.r === rankOf(id) && c.s === suitOf(id));

/** Beste Aufteilung einer Hand in Kombinationen (maximale Punkte). */
export function bestMelds(ids) {
  const n = ids.length, memo = new Map();
  const joker = ids.map(isJoker), rank = ids.map(id => (isJoker(id) ? 0 : rankOf(id))), suit = ids.map(id => (isJoker(id) ? -1 : suitOf(id)));
  const cands = new Map(); // Bitmaske -> Punkte
  const add = idx => {
    let mask = 0;
    for (const i of idx) mask |= 1 << i;
    if (cands.has(mask)) return;
    const o = meldOptions(idx.map(i => ids[i]))[0];
    if (o) cands.set(mask, o);
  };
  const jokers = joker.flatMap((j, i) => (j ? [i] : []));
  // Sätze
  for (let r = 1; r <= 13; r++) {
    const by = [0, 1, 2, 3].map(s => ids.flatMap((_, i) => (rank[i] === r && suit[i] === s ? [i] : [])));
    const rec = (s, cur) => {
      if (s === 4) {
        if (cur.length >= 3) add(cur);
        if (cur.length >= 2 && cur.length < 4) for (const j of jokers) add([...cur, j]);
        if (cur.length === 1 || cur.length === 2) jokers.forEach((j, i) => jokers.slice(i + 1).forEach(k => add([...cur, j, k])));
        return;
      }
      rec(s + 1, cur);
      for (const i of by[s]) rec(s + 1, [...cur, i]);
    };
    rec(0, []);
  }
  // Sequenzen
  for (let s = 0; s < 4; s++) {
    const at = p => ids.flatMap((_, i) => (suit[i] === s && rank[i] === (p === 14 ? 1 : p) ? [i] : []));
    for (let from = 1; from <= 12; from++) {
      const rec = (p, cur, used) => {
        if (cur.length >= 3) add(cur);
        if (p > 14 || cur.length >= 13) return;
        for (const i of at(p)) if (!cur.includes(i)) rec(p + 1, [...cur, i], used);
        if (used.length < MAX_JOKERS) for (const k of jokers) if (!used.length || k > used[0]) rec(p + 1, [...cur, k], [...used, k]);
      };
      rec(from, [], []);
    }
  }
  const byCard = ids.map((_, i) => [...cands].filter(([m]) => m & (1 << i)));
  const solve = mask => {
    if (!mask) return { points: 0, melds: [] };
    if (memo.has(mask)) return memo.get(mask);
    const i = 31 - Math.clz32(mask & -mask);
    let best = solve(mask & ~(1 << i));
    for (const [m, o] of byCard[i]) {
      if ((m & mask) !== m) continue;
      const rest = solve(mask & ~m);
      if (rest.points + o.points > best.points) best = { points: rest.points + o.points, melds: [o, ...rest.melds] };
    }
    memo.set(mask, best);
    return best;
  };
  return solve(n ? (1 << n) - 1 : 0);
}
