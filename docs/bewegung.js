// Karten fliegen lassen. Vor dem Neuzeichnen merken wir uns, wo alles lag, danach fliegt eine Kopie vom alten zum neuen Ort.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const $ = s => document.querySelector(s);
const box = el => { const b = el?.getBoundingClientRect(); return b?.width ? b : null; };

/** Lage von Stapeln, Mitspielenden, Handkarten und ausgelegten Karten. */
export function snapshot() {
  const cards = new Map(), melds = new Set();
  document.querySelectorAll('.hand [data-c]').forEach(el => cards.set(+el.dataset.c, box(el)));
  document.querySelectorAll('.table [data-c]').forEach(el => melds.add(+el.dataset.c));
  return { cards, melds, stock: box($('[data-pile=stock]')), discard: box($('[data-pile=discard]')) };
}

function fly(real, from, { delay = 0, ms = 380 } = {}) {
  const to = box(real);
  if (!to || !from) return;
  const ghost = real.cloneNode(true);
  for (const a of ['data-id', 'data-c', 'id']) ghost.removeAttribute(a);
  ghost.classList.remove('sel', 'fresh');
  ghost.classList.add('flying');
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, { left: to.left + 'px', top: to.top + 'px', visibility: '' });
  ghost.style.setProperty('--card-w', to.width + 'px');
  document.body.append(ghost);
  real.style.visibility = 'hidden';
  const dx = from.left + from.width / 2 - to.left - to.width / 2, dy = from.top + from.height / 2 - to.top - to.height / 2;
  const scale = Math.max(.35, Math.min(1.6, from.width / to.width)), tilt = Math.max(-14, Math.min(14, dx / 12));
  const done = () => { ghost.remove(); real.style.visibility = ''; };
  const a = ghost.animate([
    { transform: `translate(${dx}px, ${dy}px) scale(${scale}) rotate(${tilt}deg)` },
    { transform: `translate(${dx * .35}px, ${dy * .35 - 14}px) scale(1.08) rotate(${tilt / 3}deg)`, offset: .6 },
    { transform: 'none' },
  ], { duration: ms, delay, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'backwards' });
  a.onfinish = a.oncancel = done;
}

/** Eine verdeckte Karte fliegt zu jemandem am Tisch und verschwindet dort. */
function deliver(card, from, to) {
  if (!from || !to) return;
  card.classList.add('flying'); card.setAttribute('aria-hidden', 'true');
  Object.assign(card.style, { left: from.left + 'px', top: from.top + 'px' });
  card.style.setProperty('--card-w', from.width + 'px');
  document.body.append(card);
  const dx = to.left + to.width / 2 - from.left - from.width / 2, dy = to.top + to.height / 2 - from.top - from.height / 2;
  const a = card.animate([{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(.35)`, opacity: .6 }], { duration: 380, easing: 'ease-in' });
  a.onfinish = a.oncancel = () => card.remove();
}

/** Zeigt den letzten Zug. «old» stammt von snapshot() vor dem Neuzeichnen. */
export function animate(g, old, { you, newHand, dropped, back, face }) {
  if (calm.matches || document.hidden || !old.stock && !newHand) return;
  const l = g.last, mine = l?.seat === you, seat = box($(`[data-seat="${l?.seat}"] .face`));
  const hand = [...document.querySelectorAll('.hand [data-c]')];
  if (newHand) { const from = box($('[data-pile=stock]')); hand.forEach((el, i) => fly(el, from, { delay: i * 45, ms: 420 })); return; }
  if (!l) return;
  if (l.type === 'draw' || l.type === 'pickup') {
    const from = l.type === 'draw' ? old.stock : old.discard;
    if (mine) hand.filter(el => !old.cards.has(+el.dataset.c)).forEach(el => fly(el, from));
    else deliver(l.type === 'draw' ? back() : face(l.card), from, seat);
  } else if (l.type === 'discard') fly($('[data-pile=discard] .card'), mine ? dropped || old.cards.get(l.card) : seat);
  else if (['meld', 'lay', 'swap'].includes(l.type)) {
    [...document.querySelectorAll('.table [data-c]')].filter(el => !old.melds.has(+el.dataset.c))
      .forEach((el, i) => fly(el, mine ? old.cards.get(+el.dataset.c) : seat, { delay: i * 60 }));
  }
}

/** Konfetti für den Sieg. */
export function confetti(host) {
  if (calm.matches) return;
  const c = document.createElement('div'), colours = ['#c4162a', '#f7cf3d', '#17806a', '#fffdf8', '#d9822b'];
  c.className = 'confetti'; c.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 46; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + '%'; p.style.background = colours[i % 5];
    p.style.animationDelay = Math.random() * 1.2 + 's'; p.style.animationDuration = 2.2 + Math.random() * 1.6 + 's';
    c.append(p);
  }
  host.append(c); setTimeout(() => c.remove(), 5500);
}
