// Klänge und Barmusik. Browser erlauben Ton erst nach dem ersten Tippen, darum wird bis dann nichts geladen.
const KEY = 'scala40.klang', MUSIC = .15;
const APP = location.hostname === 'appassets.androidplatform.net' || location.protocol === 'scala40:';
const load = () => { try { return { sfx: true, music: true, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { sfx: true, music: true }; } };
export const sound = load();
let ctx, bed, bedGain, wanted = false;
const buffers = new Map();

const fetchBuffer = name => {
  if (!buffers.has(name)) buffers.set(name, fetch(`./klang/${name}.mp3`).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(name)))).then(b => ctx.decodeAudioData(b)).catch(() => { buffers.delete(name); return null; }));
  return buffers.get(name);
};
const NAMES = ['mischen', 'ziehen1', 'ziehen2', 'ziehen3', 'ablegen1', 'ablegen2', 'ablegen3', 'auslegen', 'zurueck', 'joker', 'balle', 'dran', 'runde', 'draussen', 'sieg', 'jubel'];

function unlock() {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC || (!sound.sfx && !sound.music)) return;
  if (!ctx) {
    // Auf dem iPhone: Stummschalter beachten und andere Musik weiterlaufen lassen
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* ältere Browser */ }
    ctx = new AC();
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  if (sound.sfx) NAMES.forEach(fetchBuffer);
  if (sound.music && !bed) {
    bed = new Audio();
    bed.loop = true;
    bedGain = ctx.createGain(); bedGain.gain.value = 0;
    ctx.createMediaElementSource(bed).connect(bedGain).connect(ctx.destination);
    // In den Apps gibt es keine Teilbereiche, dort muss die Musik ganz geladen sein
    const start = src => { bed.src = src; return bed.play(); };
    (APP ? fetch('./klang/barmusik.mp3').then(r => r.blob()).then(b => start(URL.createObjectURL(b))) : start('./klang/barmusik.mp3')).then(update, () => { /* beim nächsten Tippen nochmals */ });
  } else update();
}
for (const e of ['pointerup', 'keydown']) addEventListener(e, unlock, { capture: true, passive: true });

/** Musik läuft nur am Tisch und nur, solange die Seite sichtbar ist. */
function update() {
  if (!bed) return;
  const on = sound.music && wanted && !document.hidden;
  bedGain.gain.setTargetAtTime(on ? MUSIC : 0, ctx.currentTime, .6);
  if (on && bed.paused && bed.src) bed.play().catch(() => {});
  if (!on && !bed.paused) bed.pause();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) ctx?.resume().catch(() => {}); update(); });
export function atTable(yes) { if (wanted !== yes) { wanted = yes; update(); } }

export function toggle(kind) {
  sound[kind] = !sound[kind];
  try { localStorage.setItem(KEY, JSON.stringify(sound)); } catch { /* privater Modus */ }
  unlock(); update();
  if (kind === 'sfx' && sound.sfx) play('dran');
}

async function play(name, { gain = .6, delay = 0, rate = 1 } = {}) {
  if (!sound.sfx || !ctx || (document.hidden && name !== 'dran')) return;
  const at = ctx.currentTime + delay, buffer = await fetchBuffer(name);
  if (!buffer || ctx.currentTime > at + .5) return; // zu spät geladen: lieber still
  const s = ctx.createBufferSource(), v = ctx.createGain();
  s.buffer = buffer; s.playbackRate.value = rate; v.gain.value = gain;
  s.connect(v).connect(ctx.destination); s.start(Math.max(at, ctx.currentTime));
}
const any = (name, opts) => play(name + (1 + Math.floor(Math.random() * 3)), { rate: .94 + Math.random() * .12, ...opts });
/** Barmusik kurz zurücknehmen, damit ein Jingle Platz hat. */
function duck(seconds) {
  if (!bed || bed.paused || !sound.sfx) return;
  bedGain.gain.setTargetAtTime(MUSIC * .1, ctx.currentTime, .12);
  bedGain.gain.setTargetAtTime(MUSIC, ctx.currentTime + seconds, .8);
}

/** Klang zum letzten Zug. */
export function moveSound(g, { newHand, ball, myTurn }) {
  if (newHand) {
    play('mischen', { gain: .5 });
    for (let i = 0; i < 6; i++) any('ziehen', { gain: .25, delay: .1 + i * .1 });
  } else if (ball) play('balle', { gain: .9 });
  else switch (g.last?.type) {
    case 'draw': any('ziehen'); break;
    case 'pickup': any('ziehen', { gain: .75 }); break;
    case 'discard': any('ablegen', { gain: .8, delay: .22 }); break;
    case 'meld': play('auslegen', { gain: .6 }); any('ablegen', { gain: .7, delay: .32 }); break;
    case 'lay': any('ablegen', { gain: .8, delay: .22 }); break;
    case 'swap': play('joker', { gain: .8, delay: .2 }); break;
    case 'undo': play('zurueck', { gain: .55 }); break;
  }
  if (myTurn) play('dran', { gain: .35, delay: newHand ? 1.1 : .45 });
}
/** Klang zum Ende einer Runde oder Partie. */
export function resultSound(g, you) {
  if (g.phase === 'gameEnd') {
    duck(6); play('sieg', { gain: .5 });
    play('jubel', { gain: g.winner === you ? .5 : .2, delay: .3 });
  } else if (g.result.over.includes(you)) { duck(4); play('draussen', { gain: .5 }); }
  else if (g.result.closer != null) { duck(3); play('runde', { gain: .45 }); }
}
