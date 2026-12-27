// Gezeichnete Figuren: Bube, Dame, König, Joker sowie die Porträts von Gino und den Computergegnern.
// Alles liegt als SVG-Symbol einmal in der Seite und wird über <use> eingesetzt. «currentColor» ist die Kartenfarbe.
const SKIN = '#f3c9a2', SHADE = '#dfa67c', HAIR = '#4a2c20', INK = '#2b1a15', GOLD = '#f2b92e', CREAM = '#fff6e3', RED = '#c4162a';
const eyes = (x, y, d = 8, r = 2.2) => `<circle cx="${x - d}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${x + d}" cy="${y}" r="${r}" fill="${INK}"/>`;
const nose = (x, y) => `<path d="M${x} ${y}l-3 9h5" fill="none" stroke="${SHADE}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`;

const COURT = {
  king: `
    <path d="M10 146C12 112 34 100 62 98c26 0 40 10 44 24v24Z" fill="currentColor"/>
    <path d="M34 103c8 16 18 24 30 26 12-2 22-10 28-24l-10-7H46Z" fill="${CREAM}"/><path d="M48 111l3 5M58 118l2 6M72 117l-2 6M81 109l-3 5" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
    <circle cx="64" cy="134" r="6" fill="${GOLD}"/>
    <path d="M40 66h48v20c0 20-12 32-24 32S40 106 40 86Z" fill="${HAIR}"/>
    <path d="M45 58h38v24c0 10-8 17-19 17s-19-7-19-17Z" fill="${SKIN}"/>
    ${eyes(64, 73)}${nose(64, 74)}
    <path d="M44 86c8-5 14-4 20 1 6-5 12-6 20-1-2 14-10 23-20 23S46 100 44 86Z" fill="${HAIR}"/><path d="M58 93q6 4 12 0" stroke="${CREAM}" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    <path d="M39 62 34 30l15 13L64 22l15 21 15-13-5 32Z" fill="${GOLD}"/><path d="M39 62l-1.500-9h53L89 62Z" fill="#d38f12"/>
    <circle cx="34" cy="29" r="4" fill="${GOLD}"/><circle cx="64" cy="21" r="4.500" fill="${GOLD}"/><circle cx="94" cy="29" r="4" fill="${GOLD}"/><circle cx="64" cy="50" r="4.500" fill="currentColor"/>`,
  queen: `
    <path d="M64 34c26 0 34 20 32 44 0 16 4 22 8 30-14 10-66 10-80 0 6-8 8-14 8-30-2-24 6-44 32-44Z" fill="#8a3b1c"/>
    <path d="M12 146c2-30 22-40 52-42 28 2 40 14 42 30v12Z" fill="currentColor"/>
    <path d="M44 107c4 14 10 22 20 24 10-2 16-10 20-24l-12-7H56Z" fill="${SKIN}"/>
    <path d="M44 107c4 14 10 22 20 24 10-2 16-10 20-24" fill="none" stroke="${GOLD}" stroke-width="4"/><circle cx="64" cy="131" r="5" fill="${GOLD}"/>
    <path d="M46 60c0-14 8-20 18-20s18 6 18 20v16c0 14-8 23-18 23s-18-9-18-23Z" fill="${SKIN}"/>
    <path d="M46 66c2-14 10-20 22-23 8 4 13 12 14 23 4-20-4-30-18-30S42 46 46 66Z" fill="#8a3b1c"/>
    ${eyes(64, 71, 8)}<path d="M52 65q4-4 8-1M68 64q4-3 8 1" stroke="${INK}" stroke-width="2" fill="none" stroke-linecap="round"/>${nose(64, 72)}
    <path d="M57 88q3.500-4 7-1 3.500-3 7 1-7 7-14 0Z" fill="${RED}"/><circle cx="50" cy="83" r="3.500" fill="#e88d74" opacity=".7"/><circle cx="78" cy="83" r="3.500" fill="#e88d74" opacity=".7"/>
    <path d="M42 44l2-18 11 9 9-15 9 15 11-9 2 18q-22-9-44 0Z" fill="${GOLD}"/><circle cx="64" cy="19" r="4" fill="${RED}"/>
    <circle cx="44" cy="91" r="4" fill="${GOLD}"/><circle cx="84" cy="91" r="4" fill="${GOLD}"/>`,
  jack: `
    <path d="M14 146c0-28 22-40 50-42 28 2 40 12 42 28v14Z" fill="currentColor"/>
    <path d="M30 146l10-36M98 146l-9-36" stroke="${GOLD}" stroke-width="5"/>
    <path d="M42 54c-6 22-6 36-1 46h46c5-10 5-24-1-46Z" fill="#b8722c"/>
    <path d="M38 106q7-9 13-3 6-8 13-1 7-7 13 1 6-6 13 3-6 13-13 6-6 9-13 2-7 7-13-2-7 7-13-6Z" fill="${CREAM}" stroke="${INK}" stroke-opacity=".25" stroke-width="1.500"/>
    <path d="M47 56h34v22c0 12-7 21-17 21s-17-9-17-21Z" fill="${SKIN}"/>
    <path d="M46 68V54h36v14c-4-6-8-9-9-12-8 6-18 7-27 12Z" fill="#b8722c"/>
    ${eyes(64, 75, 8)}${nose(64, 76)}<path d="M58 90q7 5 12-1" stroke="${RED}" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M36 56c-2-20 12-28 30-28 20 0 30 10 26 26-16-6-38-6-56 2Z" fill="currentColor"/><path d="M36 57c18-8 40-8 56-2l1-7c-18-6-40-6-57 1Z" fill="${GOLD}"/>
    <path d="M82 40c-2-18 6-28 20-30 0 16-6 26-20 30Z" fill="${CREAM}" stroke="${INK}" stroke-opacity=".3" stroke-width="1.500"/><path d="M83 39q6-14 15-25" stroke="${INK}" stroke-opacity=".35" stroke-width="1.500" fill="none"/>`,
  joker: `
    <path d="M14 146c0-26 20-36 46-38 28 2 40 14 44 38Z" fill="#17614e"/><path d="M60 108c-26 2-46 12-46 38h46Z" fill="${RED}"/>
    <path d="M30 116l12-10 9 12 9-14 10 14 9-12 12 10-10 12-10-6-11 12-11-12-10 6Z" fill="${GOLD}"/>
    <path d="M42 62h36v20c0 14-8 24-18 24S42 96 42 82Z" fill="${SKIN}"/>
    ${eyes(60, 78, 9, 2.6)}<circle cx="60" cy="86" r="5" fill="${RED}"/><path d="M47 91q13 14 26 0-13 5-26 0Z" fill="#fff" stroke="${INK}" stroke-width="1.800" stroke-linejoin="round"/>
    <path d="M40 68C36 48 24 44 12 58c2-28 22-36 44-20l4 26Z" fill="${RED}"/><path d="M80 68c4-20 16-24 28-10-2-28-22-36-44-20l-4 26Z" fill="#17614e"/>
    <path d="M44 62c-2-22 6-38 16-46 10 8 18 24 16 46Z" fill="#fff6e3"/><path d="M39 70c14-7 28-7 42 0l1-9c-14-7-30-7-44 0Z" fill="${INK}"/>
    <circle cx="12" cy="60" r="6" fill="${GOLD}" stroke="${INK}" stroke-width="1.500"/><circle cx="108" cy="60" r="6" fill="${GOLD}" stroke="${INK}" stroke-width="1.500"/><circle cx="60" cy="14" r="6" fill="${GOLD}" stroke="${INK}" stroke-width="1.500"/>`,
};

// Porträts, 64 × 64, werden rund zugeschnitten
const head = (y = 33, skin = SKIN) => `<path d="M27 42h10v10H27Z" fill="${SHADE}"/><ellipse cx="32" cy="${y}" rx="12.500" ry="14" fill="${skin}"/>`;
const body = c => `<path d="M8 66c1-12 11-17 24-17s23 5 24 17Z" fill="${c}"/>`;
const smile = (y = 40) => `<path d="M27 ${y}q5 4 10 0" stroke="${INK}" stroke-width="1.800" fill="none" stroke-linecap="round"/>`;
const glasses = '<g fill="#fff" fill-opacity=".45" stroke="#2b1a15" stroke-width="1.600"><circle cx="26.500" cy="32" r="5"/><circle cx="37.500" cy="32" r="5"/></g>';
const FACES = {
  gino: ['#e9a23b', `${body('#fff')}<path d="M22 66l3-15h14l3 15Z" fill="${RED}"/><path d="M26 49l6 4 6-4v8l-6-3-6 3Z" fill="${INK}"/>${head()}<path d="M19 31c-1-14 6-19 14-19 10 0 14 8 12 19-2-6-4-9-8-10-6 2-14 1-18 10Z" fill="${INK}"/>${eyes(32, 32, 5, 1.5)}<path d="M22 40c3-5 7-5 10-2 3-3 7-3 10 2-4 2-7 1-10-1-3 2-6 3-10 1Z" fill="${INK}"/>`],
  'Nonna Pina': ['#9cc6b0', `${body('#6b3a7a')}<circle cx="32" cy="11" r="7" fill="#d9d6d2"/><ellipse cx="32" cy="29" rx="16" ry="16" fill="#d9d6d2"/>${head(34)}<path d="M20 29c4-8 20-8 24 0-1-12-23-12-24 0Z" fill="#d9d6d2"/>${eyes(32, 33, 5.500, 1.400)}${glasses}${smile(41)}<path d="M22 53q10 7 20 0" stroke="#fff" stroke-width="3" stroke-dasharray=".1 4" stroke-linecap="round" fill="none"/>`],
  Beppe: ['#e26d4a', `${body('#2f6f8f')}${head()}<path d="M18 27c0-10 6-14 14-14s14 4 14 14l-2 2H20Z" fill="${HAIR}"/><path d="M20 34c0 14 6 16 12 16s12-2 12-16c-2 4-5 5-12 5s-10-1-12-5Z" fill="${HAIR}"/>${eyes(32, 31, 5, 1.500)}<ellipse cx="32" cy="36" rx="3.500" ry="3" fill="#e58c6c"/><path d="M28 43q4 3 8 0" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/>`],
  Ornella: ['#f3c64b', `<path d="M14 54c0-10 2-14 2-24 0-12 7-19 16-19s16 7 16 19c0 10 2 14 2 24Z" fill="#7a1f2b"/>${body(INK)}${head(32)}<path d="M19 32c0-14 6-18 14-18 8 1 12 7 12 18-6-3-12-6-14-13-2 7-6 10-12 13Z" fill="#7a1f2b"/><path d="M19 29h11l-1 6q-4 4-8 0ZM34 29h11l-2 6q-4 4-8 0ZM29 30h6" fill="${INK}" stroke="${INK}" stroke-width="1.500"/><path d="M27.500 40q2.500-2.500 4.500-1 2-1.500 4.500 1-4.500 4-9 0Z" fill="${RED}"/><circle cx="19.500" cy="40" r="2.300" fill="${GOLD}"/><circle cx="44.500" cy="40" r="2.300" fill="${GOLD}"/>`],
  Tino: ['#7fb2d6', `${body('#e0532f')}<circle cx="18.500" cy="33" r="4" fill="${SKIN}"/><circle cx="45.500" cy="33" r="4" fill="${SKIN}"/>${head()}<path d="M19 27c0-12 6-15 13-15s13 3 13 15Z" fill="#17614e"/><path d="M30 27h22c0-4-6-5-10-5Z" fill="#0f4336"/><path d="M20 27v5M22 27v4" stroke="#b8722c" stroke-width="3"/>${eyes(32, 33, 5, 1.900)}<path d="M26 39q6 8 12 0Z" fill="#fff" stroke="${INK}" stroke-width="1.500" stroke-linejoin="round"/>`],
  'Zio Aldo': ['#b9a3cf', `${body('#7a5a3a')}${head()}<path d="M17 25c2-10 26-13 31-2l5 3c-10 4-26 4-37 1Z" fill="#555049"/><path d="M19 28v9M45 28v9" stroke="#c9c5be" stroke-width="4"/>${eyes(32, 33, 5, 1.400)}<path d="M23 29l7 1M41 29l-7 1" stroke="#c9c5be" stroke-width="3" stroke-linecap="round"/><path d="M21 41c4-6 8-5 11-2 3-3 7-4 11 2-4 3-8 2-11 0-3 2-7 3-11 0Z" fill="#c9c5be"/>`],
};
FACES.Computer = FACES.Tino;

const NS = 'http://www.w3.org/2000/svg', slug = n => 'g-' + n.replace(/\W/g, '').toLowerCase();
const sprite = document.createElementNS(NS, 'svg');
sprite.setAttribute('class', 'sprite'); sprite.setAttribute('aria-hidden', 'true');
sprite.innerHTML = Object.entries(COURT).map(([k, d]) => `<symbol id="f-${k}" viewBox="0 0 116 142">${d}</symbol>`).join('')
  + Object.entries(FACES).map(([n, [bg, d]]) => `<symbol id="${slug(n)}" viewBox="0 0 64 64"><rect width="64" height="64" fill="${bg}"/>${d}</symbol>`).join('');
document.body.prepend(sprite);

function use(id, cls) {
  const s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use');
  s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#' + id); s.append(u);
  return s;
}
const FIGURE = { 11: 'jack', 12: 'queen', 13: 'king' };
export const figure = r => (FIGURE[r] ? use('f-' + FIGURE[r], 'fig') : null);
export const jester = () => use('f-joker', 'fig');

const DISC = ['#c4162a', '#2f6f8f', '#d9822b', '#6b3a7a', '#17806a'];
/** Rundes Porträt: gezeichnet für Gino und Computer, sonst der Anfangsbuchstabe. */
export function avatar(name, { drawn = false, seat = 0 } = {}) {
  const el = document.createElement('span');
  el.className = 'face'; el.setAttribute('aria-hidden', 'true');
  if (drawn) el.append(use(slug(FACES[name] ? name : 'Computer'), ''));
  else { el.textContent = [...name][0]?.toUpperCase() ?? '?'; el.style.background = DISC[seat % DISC.length]; }
  return el;
}
