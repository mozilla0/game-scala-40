// Computergegner. Schlägt Züge in Reihenfolge vor; der erste regelkonforme wird gespielt.
import { OPEN_POINTS, bestMelds, layOptions, canSwap, isJoker, rankOf, suitOf, handValue } from './rules.js';
import { act, RuleError } from './game.js';

/** Nutzen einer Karte für künftige Kombinationen. */
function useful(id, hand) {
  if (isJoker(id)) return 100;
  let u = 0;
  for (const o of hand) {
    if (o === id || isJoker(o)) continue;
    const dr = Math.abs(rankOf(o) - rankOf(id)), ds = suitOf(o) === suitOf(id);
    const d = ds && (rankOf(o) === 1 || rankOf(id) === 1) ? Math.min(dr, 13 - dr) : dr;
    if (ds && d === 1) u += 4;
    else if (ds && d === 2) u += 2;
    else if (!ds && d === 0) u += 4;
  }
  return u;
}

function discards(hand, table = []) {
  const inMeld = new Set(bestMelds(hand).melds.flatMap(m => m.cards.map(c => c.id)));
  const score = id => useful(id, hand) * 3 + (inMeld.has(id) ? 60 : 0) - handValue(id) / 2 + (table.some(m => layOptions(m, [id]).length) ? 8 : 0);
  return [...hand].sort((a, b) => score(a) - score(b)).map(card => ({ type: 'discard', card }));
}

const wanted = (g, hand, top) =>
  isJoker(top) || g.melds.some(m => canSwap(m, top) || layOptions(m, [top]).length) ||
  bestMelds([...hand, top]).melds.some(m => m.cards.some(c => c.id === top));

/** Vor dem Rauskommen lohnt sich die Ablage, wenn sie eine Kombination wertvoller macht oder ein Joker ist. */
const opens = (hand, top) => isJoker(top) || bestMelds([...hand, top]).points > bestMelds(hand).points;

export function proposals(g, seat) {
  const hand = g.hands[seat], open = g.opened[seat];
  if (g.phase === 'draw') {
    const top = g.discard.at(-1);
    const list = [{ type: 'draw', from: 'stock' }];
    if (top !== undefined && (open ? wanted(g, hand, top) : opens(hand, top))) list.unshift({ type: 'draw', from: 'discard' });
    return list;
  }
  const out = [];
  const plan = bestMelds(hand);
  const asMeld = m => ({ type: 'meld', cards: m.cards.map(c => c.id), as: m.as });
  if (open) {
    out.push(...plan.melds.map(asMeld));
    for (const m of g.melds) for (const id of hand) if (canSwap(m, id)) out.push({ type: 'swap', meld: m.id, card: id });
    for (const id of hand) {
      if (isJoker(id) && hand.length > 3) continue;
      for (const m of g.melds) {
        const o = layOptions(m, [id])[0];
        if (o) out.push({ type: 'lay', meld: m.id, cards: [id], as: o.as });
      }
    }
  } else if (g.turn.pts + plan.points >= OPEN_POINTS) out.push(...plan.melds.map(asMeld));
  return [...out, ...discards(hand, g.melds)];
}

export function botStep(g, seat) {
  for (const a of proposals(g, seat)) {
    try { act(g, seat, a); return a; } catch (e) { if (!(e instanceof RuleError)) throw e; }
  }
  // Sollte nicht vorkommen; Zug zurücknehmen und schlicht zu Ende spielen.
  simpleTurn(g, seat);
  return { type: 'auto' };
}

/** Schlichter Zug für abwesende Spieler: ziehen und die unnützeste Karte abwerfen. */
export function simpleTurn(g, seat) {
  if (g.phase === 'play') act(g, seat, { type: 'undo' });
  if (g.phase === 'draw') act(g, seat, { type: 'draw', from: 'stock' });
  if (g.phase === 'play') act(g, seat, discards(g.hands[seat])[0]);
}
