import test from 'node:test';
import assert from 'node:assert/strict';
import { meldOptions, layOptions, bestMelds, canSwap, handPoints } from '../docs/rules.js';
import { newGame, act, view, deal, retire } from '../docs/game.js';
import { botStep, simpleTurn } from '../docs/bot.js';

const S = { P: 0, H: 1, K: 2, X: 3 }; // Pik, Herz, Karo, Kreuz
const c = (r, s, deck = 0) => deck * 52 + S[s] * 13 + r - 1;
const J = 104;

test('Kombinationen und Punkte', () => {
  const pts = ids => meldOptions(ids)[0]?.points;
  assert.equal(pts([c(1, 'P'), c(2, 'P'), c(3, 'P')]), 6);
  assert.equal(pts([c(12, 'P'), c(13, 'P'), c(1, 'P')]), 31);
  assert.equal(pts([c(13, 'P'), c(1, 'P'), c(2, 'P')]), undefined);
  assert.equal(pts([c(1, 'P'), c(1, 'H'), c(1, 'K')]), 33);
  assert.equal(pts([c(5, 'P'), c(5, 'P', 1), c(5, 'K')]), undefined);
  assert.equal(pts([c(5, 'P'), c(6, 'H'), c(7, 'P')]), undefined);
  assert.equal(pts([c(5, 'P'), J, J + 1]), undefined);
});
test('Joker hat wählbare Bedeutung', () => {
  assert.deepEqual(meldOptions([c(5, 'P'), c(6, 'P'), J]).map(o => o.as.r), [7, 4]);
  assert.deepEqual(meldOptions([c(5, 'P'), c(5, 'H'), J]).map(o => o.as.s), [2, 3]);
  const m = meldOptions([c(5, 'P'), J, c(7, 'P')])[0];
  assert.ok(canSwap(m, c(6, 'P', 1)));
  assert.equal(layOptions(m, [c(8, 'P'), c(4, 'P')]).length, 1);
  assert.equal(layOptions(m, [J + 1]).length, 0);
});
test('Beste Aufteilung', () => {
  const r = bestMelds([c(5, 'P'), c(5, 'H'), c(5, 'K'), c(6, 'K'), c(7, 'K'), c(12, 'X')]);
  assert.equal(r.points, 18);
  const t = Date.now();
  bestMelds([1, 2, 3, 4, 5, 6, 7, 53, 54, 55, 56, 104, 105, 106]);
  assert.ok(Date.now() - t < 1500, `zu langsam: ${Date.now() - t} ms`);
});

function setup(hand, opts) {
  const g = newGame(2, opts);
  g.cur = 0; g.hands = [hand, [c(13, 'X'), J + 3]]; g.discard = [c(9, 'X')]; g.stock = [c(2, 'H', 1), c(3, 'X', 1)];
  return g;
}
test('Eröffnung braucht 40 Punkte, Rücknahme stellt alles her', () => {
  const g = setup([c(5, 'P'), c(5, 'H'), c(5, 'K'), c(10, 'P'), c(10, 'H'), c(10, 'K'), c(4, 'X')]);
  assert.throws(() => act(g, 0, { type: 'draw', from: 'discard' }), /Eröffnung/);
  assert.throws(() => act(g, 1, { type: 'draw' }), /nicht am Zug/);
  act(g, 0, { type: 'draw', from: 'stock' });
  act(g, 0, { type: 'meld', cards: [c(5, 'P'), c(5, 'H'), c(5, 'K')] });
  assert.throws(() => act(g, 0, { type: 'discard', card: c(4, 'X') }), /15 von 40/);
  act(g, 0, { type: 'undo' });
  assert.equal(g.hands[0].length, 8); assert.equal(g.melds.length, 0);
  act(g, 0, { type: 'meld', cards: [c(5, 'P'), c(5, 'H'), c(5, 'K')] });
  act(g, 0, { type: 'meld', cards: [c(10, 'P'), c(10, 'H'), c(10, 'K')] });
  assert.ok(g.opened[0]);
  act(g, 0, { type: 'discard', card: c(4, 'X') });
  assert.equal(g.cur, 1);
});
test('Schluss aus der Hand verdoppelt bzw. gibt Bonus', () => {
  for (const [closed, exp] of [['double', [0, 70]], ['bonus', [-25, 35]]]) {
    const g = setup([c(12, 'P'), c(12, 'H'), c(12, 'K'), c(12, 'X'), c(9, 'P')], { closed });
    g.stock = [c(1, 'H'), c(13, 'H')];
    g.hands[0].push(c(9, 'H'), c(9, 'K'));
    act(g, 0, { type: 'draw' });
    act(g, 0, { type: 'meld', cards: [c(12, 'P'), c(12, 'H'), c(12, 'K'), c(12, 'X')] });
    act(g, 0, { type: 'meld', cards: [c(9, 'P'), c(9, 'H'), c(9, 'K')] });
    act(g, 0, { type: 'discard', card: c(13, 'H') });
    assert.deepEqual(g.scores, exp);
    assert.equal(g.phase, 'handEnd');
  }
});
test('Rientro setzt auf den höchsten Stand unter dem Maximum', () => {
  const g = newGame(3, { rientro: true });
  g.scores = [10, 40, 90]; g.opened = [true, true, true]; g.cur = 0;
  g.hands = [[c(2, 'P')], [c(3, 'P')], [c(13, 'P'), c(12, 'P')]];
  act(g, 0, { type: 'draw' });
  g.hands[0] = [c(2, 'P')];
  act(g, 0, { type: 'discard', card: c(2, 'P') });
  assert.deepEqual(g.scores, [10, 43, 43]);
  assert.equal(g.phase, 'handEnd');
});
test('Fremde Karten bleiben geheim', () => {
  const g = newGame(3, {});
  const v = JSON.parse(JSON.stringify(view(g, 1)));
  assert.equal(v.reveal, null); assert.deepEqual(v.hand, g.hands[1]);
  assert.ok(!('hands' in v) && typeof v.stock === 'number');
});
test('Ass allein auf der Hand zählt 1', () => {
  assert.equal(handPoints([c(1, 'P')]), 1);
  assert.equal(handPoints([c(1, 'P'), c(2, 'P')]), 13);
  assert.equal(handPoints([c(1, 'P'), c(1, 'H')]), 22);
  assert.equal(handPoints([J]), 25);
});
test('Ganze Partien mit Computergegnern: 108 Karten bleiben erhalten', () => {
  let hands = 0, voids = 0, melded = 0;
  for (let n = 0; n < 24; n++) {
    const g = newGame(2 + n % 4, { target: 101, rientro: n % 5 === 0 });
    let steps = 0;
    while (g.phase !== 'gameEnd') {
      assert.ok(++steps < 60000, 'Partie endet nicht');
      if (g.phase === 'handEnd') { hands++; if (g.result.closer === null) voids++; deal(g); continue; }
      if (n % 6 === 1 && g.cur === 0) simpleTurn(g, 0); else botStep(g, g.cur);
      const all = [...g.stock, ...g.discard, ...g.hands.flat(), ...g.melds.flatMap(m => m.cards.map(x => x.id))];
      assert.equal(all.length, 108); assert.equal(new Set(all).size, 108);
      melded = Math.max(melded, g.melds.length);
    }
    assert.equal(g.out.filter(o => !o).length, 1);
  }
  console.log({ hands, voids, melded });
  assert.ok(handPoints([J]) === 25 && melded > 3);
});
test('Wer geht, scheidet ohne Computer aus', () => {
  const g = newGame(3, { away: 'wait' });
  g.cur = 1; act(g, 1, { type: 'draw' });
  retire(g, 1);
  assert.equal(g.cur, 2); assert.equal(g.phase, 'draw');
  const all = [...g.stock, ...g.discard, ...g.hands.flat()];
  assert.equal(new Set(all).size, 108); assert.equal(all.length, 108);
  retire(g, 0);
  assert.equal(g.phase, 'gameEnd'); assert.equal(g.winner, 2);
});
