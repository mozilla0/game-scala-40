// Freche Sprüche. Gino, der Barista, kommentiert die Partie, die Computergegner geben ihren Senf dazu.
// Die Auswahl hängt nur vom Spielstand ab: Alle am Tisch lesen dasselbe, und nichts flackert beim Neuzeichnen.
import { isJoker } from './rules.js';

/** Zurufe, die man selbst in die Runde werfen kann. */
export const REACT = {
  bravo: 'Bravo, du Angeber!', mist: 'So ein Mist!', schnell: 'Schläfst du?', glueck: 'Mehr Glück als Verstand!',
  ciao: 'Ciao, bella!', heul: 'Heul doch!', mamma: 'Mamma mia!', schummel: 'Du schummelst doch!',
  meins: 'Das war MEINE Karte!', oma: 'Meine Nonna spielt besser!', balle: 'Hol dir schon mal eine Balle!', espresso: 'Weck mich, wenn du fertig bist.',
};

// {n} = wer gerade handelt, {m} = irgendjemand anderes am Tisch, {p} = Punkte
const GINO = {
  deal: ['Neue Karten, alte Fehler. Los geht’s.', 'Frisch gemischt. Ausreden bitte erst am Schluss.', 'Runde frei! {n} darf als Erstes danebengreifen.', 'Die Karten sind verteilt, das Talent leider nicht.', 'Handys weg! Ach nein, die braucht ihr ja.', '{n} beginnt. Tiefer kann das Niveau nur noch steigen.'],
  draw: ['{n} zieht und tut so, als wäre das die richtige Karte.', '{n} zieht. Dieses Pokerface kauft dir niemand ab.', 'Schon wieder nichts, {n}? Der Talon mag dich nicht.', '{n} zieht mit Gefühl. Mit Verstand wäre auch nett.', '{m} schaut zu und schwitzt. Schön.'],
  pickup: ['{n} wühlt im Abfall und findet das auch noch gut.', '{n} klaut von der Ablage. {m} hätte sie auch gewollt.', 'Des einen Müll, des anderen Glück. {n} strahlt.', '{n} nimmt, was andere nicht wollen. Wie auf dem Flohmarkt.', 'Danke fürs Servieren! {n} greift zu.'],
  pickupJoker: ['Wer wirft denn einen Joker weg?! {n} sagt grazie.', '{n} fischt einen Joker aus dem Müll. Ich brauche einen Grappa.'],
  discard: ['{n} wirft ab. War das Absicht?', 'Interessanter Abwurf, {n}. Mutig. Falsch, aber mutig.', '{n} trennt sich von einer Karte. {m} bedankt sich vielleicht gleich.', 'Mit so einem Abwurf hätte {n} bei mir Hausverbot.', '{n} wirft ab und hofft, dass niemand hinschaut.', 'Kann man machen, {n}. Muss man aber nicht.'],
  discardJoker: ['{n} wirft einen Joker weg! Ist alles in Ordnung zu Hause?', 'Ein Joker auf der Ablage. {n} spielt offenbar für die anderen.'],
  few: ['{n} hat fast nichts mehr auf der Hand. Jetzt wird es ungemütlich.', 'Achtung, {n} ist gleich fertig. {m}, tu doch etwas!', 'Noch {c} auf der Hand bei {n}. Ich würde langsam beten.'],
  open: ['{n} ist draussen! Wurde auch Zeit.', '40 Punkte! {n} kann ja doch zählen.', '{n} kommt raus und tut, als wäre das normal.', 'Na endlich, {n}. Der Kaffee ist schon kalt.'],
  opening: ['{p} Punkte. Das reicht noch nirgends hin, {n}.', '{n} legt {p} Punkte hin. Bis 40 fehlt noch etwas, Mathegenie.'],
  meld: ['{n} legt aus. Angeber.', 'Noch mehr Karten auf dem Tisch. {n} räumt auf.', '{n} legt {p} Punkte hin, als wäre es nichts.', 'Bella! Also die Karten, nicht {n}.'],
  lay: ['{n} hängt sich an fremde Arbeit an.', '{n} legt an. Schmarotzen ist auch eine Strategie.', 'Klein, aber gemein: {n} legt an.', '{n} parkiert eine Karte, wo es niemand erlaubt hat.'],
  swap: ['{n} klaut den Joker. Freundschaft beendet.', 'Joker weg! {n} kennt keine Verwandten.', 'Taschendiebstahl am helllichten Tag: {n} hat den Joker.'],
  undo: ['{n} krebst zurück. Wir haben es alle gesehen.', 'Doch nicht? {n} übt noch.', '{n} nimmt den Zug zurück. Die Würde bleibt liegen.', 'Rückwärtsgang bei {n}. Sehr elegant.'],
  slow: ['{n} denkt nach. Man riecht es bis an die Bar.', 'Noch da, {n}? Ich schliesse um Mitternacht.', '{n} braucht so lange, dass mir die Milch sauer wird.', 'Soll ich {n} einen Espresso bringen? Oder zwei?', 'In der Zeit hätte meine Nonna drei Partien gewonnen, {n}.'],
  idle: ['Gino poliert Gläser und wartet auf Dramen.'],
};
const RESULT = {
  close: ['{n} macht zu und grinst. Furchtbar.', '{n} ist alles los. Die anderen zahlen die Rechnung.', 'Schluss! {n} geht als Erstes an die Bar.', '{n} schliesst. Applaus ist freiwillig, Neid ist gratis.'],
  hand: ['Alles auf einmal! {n} hat euch vorgeführt.', '{n} schliesst in einem Zug. Das war kein Spiel, das war ein Überfall.'],
  empty: ['Der Talon ist leer, die Köpfe auch. Diese Runde zählt nicht.'],
  win: ['{n} gewinnt! Bitte jetzt eine Woche lang nicht mehr damit angeben.', '{n} gewinnt. Die anderen waren immerhin anwesend.', 'Sieg für {n}! Der nächste Kaffee geht auf die Verlierer.'],
};
const HAND = [
  [100, ['{p} Punkte?! Das ist keine Hand, das ist ein Altpapierlager.', '{p} Punkte. Hast du überhaupt mitgespielt?']],
  [60, ['Sammelst du Karten? {p} Punkte.', '{p} Punkte. Das tut schon beim Zuschauen weh.']],
  [30, ['{p} Punkte. Geht noch als Pech durch.', '{p} Punkte. Nicht schön, aber teuer.']],
  [10, ['{p} Punkte. Ein blaues Auge.', '{p} Punkte. Fast hättest du es gekonnt.']],
  [0, ['Nur {p}. Glück gehabt, Halunke.', '{p}. So verliert man mit Stil.']],
];
const BALLE = {
  1: ['{n} holt sich die erste Balle. Willkommen im Club!', '{n} ist zurück! Mit Balle, ohne Scham.'],
  2: ['Zweite Balle für {n}. Langsam wird es ein Hobby.', '{n} hat jetzt zwei Ballen. Kein Kommentar.'],
  3: ['{n} hat {b} Ballen. Mach doch eine Bowlingbahn auf!', 'Balle Nummer {b} für {n}. Der Grosshandel lässt grüssen.', '{n} mit {b} Ballen. Unkraut vergeht nicht.'],
};
const BOTS = {
  'Nonna Pina': { open: ['So macht man das, Bambini.'], pickup: ['Bei mir wird nichts weggeworfen!'], swap: ['Der gehört der Nonna.'], close: ['Und jetzt ab ins Bett!'], few: ['Setzt euch gerade hin.'], undo: ['Kindchen, erst denken!'], balle: ['Die Nonna stirbt nie!'] },
  Beppe: { open: ['Ha! Beppe ist da!'], pickup: ['Nehm ich. Zahl ich morgen.'], swap: ['War der noch frei?'], close: ['Runde aufs Haus! Auf eures.'], few: ['Riecht ihr das? Sieg!'], undo: ['Hihi, erwischt.'], balle: ['Schreib’s auf den Deckel!'] },
  Ornella: { open: ['Bitte nicht alle klatschen.'], pickup: ['Dein Müll, mein Schatz.'], swap: ['Steht mir besser.'], close: ['Zu einfach, Tesoro.'], few: ['Ich mach mir schon die Nägel.'], undo: ['Peinlich, Tesoro.'], balle: ['Rund steht mir.'] },
  Tino: { open: ['Äh, darf ich das? Super!'], pickup: ['Finderlohn!'], swap: ['Tschuldigung. Nicht.'], close: ['Hab ich gewonnen? Echt?'], few: ['Ups, fast fertig.'], undo: ['Passiert mir auch immer!'], balle: ['Juhu, ein Ball!'] },
  'Zio Aldo': { open: ['Früher ging das schneller.'], pickup: ['Zu meiner Zeit war das verboten.'], swap: ['Gib her, Jungspund.'], close: ['Und das ohne Brille!'], few: ['Gleich ist Siesta.'], undo: ['Diese Jugend!'], balle: ['Ich war schon öfter tot.'] },
};

const pick = (list, seed) => list[Math.abs(seed) % list.length];
const fill = (text, v) => text.replace(/\{(\w)\}/g, (_, k) => v[k] ?? '');

/** Was gerade Erwähnenswertes passiert ist. */
function event(g) {
  const l = g.last;
  if (!l) return null;
  const joker = l.card != null && isJoker(l.card);
  if (l.type === 'meld') return l.opened ? 'open' : !g.opened[l.seat] ? 'opening' : 'meld';
  if (l.type === 'pickup') return joker ? 'pickupJoker' : 'pickup';
  if (l.type === 'discard') return joker ? 'discardJoker' : g.counts[l.seat] > 0 && g.counts[l.seat] <= 2 ? 'few' : 'discard';
  return l.type;
}
// Alltägliches kommentiert Gino nur ab und zu, sonst nervt es.
const RARE = { draw: 5, discard: 3 };
const other = (g, names, seat) => {
  const rest = names.filter((_, i) => i !== seat && !g.out[i]);
  return rest.length ? pick(rest, g.tick) : 'Gino';
};

/** Ginos Kommentar zum letzten Zug oder null, wenn er nichts zu sagen hat. */
export function gino(g, names) {
  const e = event(g);
  if (!GINO[e] || g.tick % (RARE[e] || 1)) return null;
  const s = g.last.seat, c = g.counts[s];
  return fill(pick(GINO[e], Math.floor(g.tick / (RARE[e] || 1))), { n: names[s], m: other(g, names, s), p: g.last.points, c: c === 1 ? 'eine Karte' : `${c} Karten` });
}
export const ginoSlow = (g, names, k) => fill(pick(GINO.slow, g.tick + k), { n: names[g.cur] });
export const GINO_IDLE = GINO.idle[0];

/** Computergegner melden sich zu Wort: { seat, text } oder null. */
export function botSay(g, players) {
  let e = event(g), s = g.last?.seat;
  if (g.result && g.result.closer != null) { e = 'close'; s = g.result.closer; }
  e = { pickupJoker: 'pickup' }[e] || e;
  if (e === 'undo') s = players.findIndex((p, i) => p.bot && i !== g.last.seat && !g.out[i]); // Spott von nebenan
  const p = players[s], list = p?.bot && BOTS[p.name]?.[e];
  return list ? { seat: s, text: pick(list, g.tick) } : null;
}
export const botBalle = p => (p.bot && BOTS[p.name]?.balle[0]) || null;

/** Spruch über dem Ergebnis der Runde. */
export function resultLine(g, names) {
  const r = g.result, seed = g.handNo + (r.closer ?? 0);
  if (g.phase === 'gameEnd') return fill(pick(RESULT.win, seed), { n: names[g.winner] });
  if (r.left) return null;
  if (r.closer == null) return RESULT.empty[0];
  return fill(pick(r.closedHand ? RESULT.hand : RESULT.close, seed), { n: names[r.closer] });
}
export const handLine = (points, seed) => fill(pick(HAND.find(([min]) => points >= min)[1], seed), { p: points });
export const ballLine = (name, balls, seed) => fill(pick(BALLE[Math.min(3, Math.max(1, balls))], seed), { n: name, b: balls });
