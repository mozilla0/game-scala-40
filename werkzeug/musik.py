"""Rechnet Barmusik und Jingles aus einzelnen Instrumentenaufnahmen (alle CC0).

Aufruf:  python3 werkzeug/musik.py QUELLEN docs/klang
QUELLEN enthält die Ordner ac (Akkordeon), zi (Zither), gt (Gitarre), ba (Kontrabass gezupft), ta (Tamburin).
Woher sie stammen, steht im README. Braucht numpy und ffmpeg.
"""
import glob, os, re, subprocess, sys
import numpy as np

SR = 44100
NAME = {'c': 0, 'c#': 1, 'db': 1, 'd': 2, 'd#': 3, 'eb': 3, 'e': 4, 'f': 5, 'f#': 6, 'gb': 6, 'g': 7, 'g#': 8, 'ab': 8, 'a': 9, 'a#': 10, 'bb': 10, 'b': 11}
# Abweichung der Dateinamen von der klingenden Tonhöhe, gemessen in Halbtönen
OFFSET = {'ac': -11.84, 'zi': -.22, 'gt': -11.93, 'ba': 12.03}
rng = np.random.default_rng(40)

# ---------- Noten (ABC, Melodien gemeinfrei) ----------
SANTA = dict(unit=1, bar=6, up=7, tune='''
G2 G3 c | c B B4 | F2 F3 A | A G G4 | E2 A2 G2 | G ^F =F4 | F2 E2 D2 | A2 G4 |
G2 G3 c | c B B4 | F2 F3 A | A G G4 | E2 A2 G2 | G ^F =F4 | F2 E2 D2 | A2 G4 |
e2 d2 c2 | B A d4 | d2 c2 A2 | ^F G c4 | e c c G G E | F d d4 | d2 A3 B | d2 c4 |
e2 d2 c2 | B A d4 | d2 c2 A2 | ^F G c4 | e c c G G E | F d d4 | d2 e3 d | d2 c4 |''',
  chords='C G7 F C A7 Dm G7 C ' * 2 + 'C Dm F C C Dm G7 C ' * 2)
TARANTELLA = dict(unit=1, bar=6, up=2, flat='BE', tune='''
z3 g2 g | d2 d g2 g | d3 c2 d | e2 e e f e | d3 d2 e | d2 c c2 d | c2 B B2 c | B2 A B2 A | G2 z g2 g | d2 d g2 g | d3 c2 d | e2 e e f e | d3 d2 e | d2 c c2 d |
c2 B B2 c | B2 A B2 A | G2 z d2 e | f2 f g2 f | e2 d c2 d | e2 e f2 e | d2 c B2 d | f2 f g2 f | e2 d c2 d | e f e d2 c | B2 z d2 e | f2 f g2 f |
e2 d c2 d | e2 e f2 e | d2 c B2 d | f2 f g2 f | e2 d c2 d | e f e d2 c | B3 z3 |''',
  chords='Gm Gm Gm Cm Gm D7 Gm D7 Gm Gm Gm Cm Gm D7 Gm D7 Gm Bb F7 F7 Bb G7 Cm F7 Bb Bb F7 F7 Bb G7 Cm F7 Bb')
_a = 'c6- | c2 c B2 B | G2 G A2 A | E3 E3- | E2 E D2 C | C6- | C z E D2 C | C6- | C z z z2 '
FUNICULI = dict(unit=1, bar=6, up=7, tune='z5 G | ' + _a + 'G | ' + _a + '''E |
E6- | E2 E ^F2 F | E2 E ^F2 F | E3 E3- | E2 B, B,2 B, | B,6- | B, z B, B,2 B, | B,6- | B, z z z2 G |
G6- | G2 G A2 A | G2 G A2 A | G3 G3- | G2 D D2 D | D6- | D z D D2 D | D6- | D z z z3 |
B3 A z z | B3 A z z | c2 B A2 c | B3- B z z | B3 A z z | B3 A z z | c2 B A2 c | G z E E2 E |
E2 E E2 E | E2 E E2 E | E2 E E2 E | c6 | d2 c A2 c | G z E E2 F | G2 F E2 D | C3 z3 |''',
  chords='C ' + 'C C C C C/G7 C C/G7 C C ' * 2 + 'Em Em/B7 Em/B7 Em Em/B7 Em B7 Em Em G G/D7 G/D7 G G/D7 G D7 G G G7 G7 G7 G7 G7 G7 G7 C E7 Am E7 Am F C G7 C')


def parse(p):
    """Liefert [(Beginn, Dauer, Tonhöhe)] in Achteln (oder der Einheit des Stücks)."""
    out, t, tie = [], 0, False
    for bar in [b for b in p['tune'].replace('\n', ' ').split('|') if b.strip()]:
        acc, start = {}, t
        for m in re.finditer(r"([_^=]?)([A-Ga-gz])([,']*)(\d*)(-?)", bar):
            sign, l, octave, n, hold = m.groups()
            d = int(n or 1)
            if l != 'z':
                key = l + octave
                if sign: acc[key] = {'^': 1, '_': -1, '=': 0}[sign]
                shift = acc.get(key, -1 if l.upper() in p.get('flat', '') else 0)
                h = 60 + NAME[l.lower()] + (12 if l.islower() else 0) - 12 * octave.count(',') + 12 * octave.count("'") + shift + p['up']
                if tie and out and out[-1][2] == h: out[-1][1] += d
                else: out.append([t, d, h])
            tie = hold == '-'
            t += d
        assert t - start == p['bar'], (bar, t - start)
    assert t // p['bar'] == len(p['chords'].split()), (t // p['bar'], len(p['chords'].split()))
    return out, t


def chord(name, up):
    r = re.match(r'([A-G])(b|#)?(m)?(7)?', name)
    root = (NAME[(r[1] + (r[2] or '')).lower()] + up) % 12
    return root, [0, 3 if r[3] else 4, 7] + ([10] if r[4] else [])


# ---------- Instrumente ----------
def read(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()


class Instrument:
    def __init__(self, src, kind, pattern='*'):
        self.kind, self.notes, self.turn = kind, {}, 0
        for path in sorted(glob.glob(f'{src}/{kind}/{pattern}')):
            m = re.search(r'(?i)[_ ]([a-g][b#]?)(\d)[_.]', os.path.basename(path).replace('%23', '#'))
            if not m: continue
            x = read(path)
            if np.abs(x).max() < .002: continue
            first = np.argmax(np.abs(x) > np.abs(x).max() * .06)
            x = x[max(0, first - 60):]
            rms = np.sqrt(np.mean(x[:SR // 2] ** 2))
            h = NAME[m[1].lower()] + 12 * (int(m[2]) + 1) + OFFSET[kind]
            h += detune(x, h)
            self.notes.setdefault(round(h, 2), []).append(x / rms * .1)

    def play(self, pitch, dur):
        base = min(self.notes, key=lambda h: abs(h - pitch))
        self.turn += 1
        x = self.notes[base][self.turn % len(self.notes[base])]
        step = 2 ** ((pitch - base) / 12)
        need = int((dur + .3) * SR * step) + 10
        if self.kind == 'ac' and need > len(x) - int(.15 * SR): x = sustain(x, need)
        n = min(int((dur + .3) * SR), int((len(x) - 2) / step))
        return np.interp(np.arange(n) * step, np.arange(len(x)), x)


def detune(x, h):
    """Misst, um wie viele Halbtöne eine Aufnahme neben der erwarteten Höhe h liegt."""
    y = x[3000:3000 + SR // 2]
    if len(y) < SR // 4: return 0
    size = 1 << 18
    F, f, best = np.abs(np.fft.rfft(y * np.hanning(len(y)), size)), np.fft.rfftfreq(size, 1 / SR), (0, 0)
    for k in (1, 2, 3):
        f0 = k * 440 * 2 ** ((h - 69) / 12)
        near = (f > f0 * 2 ** (-.7 / 12)) & (f < f0 * 2 ** (.7 / 12))
        i = np.argmax(F[near])
        best = max(best, (F[near][i], 12 * np.log2(f[near][i] / f0)))
    return best[1] if abs(best[1]) < .65 else 0


def sustain(x, need):
    """Verlängert einen gehaltenen Ton, indem sein Mittelteil überblendet wiederholt wird."""
    a, b, f = int(.35 * SR), len(x) - int(.3 * SR), int(.12 * SR)
    loop, out = x[a:b], x[:b].copy()
    ramp = np.sin(np.linspace(0, np.pi / 2, f))
    while len(out) < need:
        out[-f:] = out[-f:] * ramp[::-1] + loop[:f] * ramp
        out = np.concatenate([out, loop[f:]])
    return out


def shape(x, dur, attack=.004, release=.08):
    n, k = len(x), int(dur * SR)
    e = np.ones(n)
    a = int(attack * SR); e[:a] = np.linspace(0, 1, a)[:n]
    if k < n:
        r = min(int(release * SR), n - k)
        e[k:k + r] = np.linspace(1, 0, r) ** 1.5; e[k + r:] = 0
    return x * e


class Mix:
    def __init__(self, seconds): self.buf = np.zeros((int(seconds * SR), 2))

    def add(self, x, t, gain, pan=0.):
        i = int(max(0, t) * SR); n = min(len(x), len(self.buf) - i)
        if n <= 0: return
        self.buf[i:i + n, 0] += x[:n] * gain * np.cos((pan + 1) * np.pi / 4)
        self.buf[i:i + n, 1] += x[:n] * gain * np.sin((pan + 1) * np.pi / 4)


class Band:
    def __init__(self, src):
        self.ac, self.zi = Instrument(src, 'ac'), Instrument(src, 'zi')
        self.gt, self.ba = Instrument(src, 'gt'), Instrument(src, 'ba')
        self.shake = [read(p) for p in sorted(glob.glob(f'{src}/ta/*Shake*'))]
        self.hit = [read(p) for p in sorted(glob.glob(f'{src}/ta/*Hit_v1*'))]
        for l in (self.shake, self.hit): l[:] = [x[np.argmax(np.abs(x) > np.abs(x).max() * .1):] / np.abs(x).max() for x in l]

    def mandolin(self, m, t, d, h, g):
        """Lange Töne als Tremolo, kurze einfach gezupft."""
        if d < .42: m.add(shape(self.zi.play(h, d + .25), d + .12), t, g, -.3); return
        n = max(3, round(d / .085))
        for k in range(n):
            swell = .62 + .3 * np.sin(np.pi * min(1, (k + 1) / n * 1.15))
            m.add(shape(self.zi.play(h, .3), .16 if k < n - 1 else .3), t + k * d / n + rng.normal(0, .004), g * (1 if k == 0 else swell * .8), -.3)

    def accordion(self, m, t, d, h, g, pan=.25): m.add(shape(self.ac.play(h, d), d * .96, .018, .07), t, g, pan)

    def strum(self, m, t, d, notes, g):
        for k, h in enumerate(notes): m.add(shape(self.gt.play(h, d), d, .002, .06), t + k * .011, g * rng.uniform(.85, 1.05), .1)

    def bass(self, m, t, d, h, g): m.add(shape(self.ba.play(h, d), d, .002, .08), t, g, 0)

    def tambourine(self, m, t, g, hit=False):
        x = self.hit if hit else self.shake
        m.add(x[rng.integers(len(x))][:int(.35 * SR)] * np.linspace(1, 0, int(.35 * SR))[:len(x[0][:int(.35 * SR)])] if len(x[0]) >= int(.35 * SR) else x[0], t, g, .35)


def voicing(root, steps):
    """Drei bis vier Töne in Gitarrenlage, C3 bis H4."""
    tones = sorted({(root + s) % 12 for s in steps})
    return sorted(48 + t + (12 if 48 + t < 52 else 0) for t in tones)


def piece(band, m, p, t0, eighth, lead, groove):
    """Spielt ein Stück ab t0. lead(Takt) nennt die Stimmen der Melodie: m Mandoline, a Akkordeon, t Akkordeon mit Terz."""
    notes, total = parse(p)
    names, bars = p['chords'].split(), total // p['bar']
    jit = lambda: rng.normal(0, .006)
    for t, d, h in notes:
        v, at, dur = lead(t // p['bar']), t0 + t * eighth + jit(), d * eighth
        accent = 1.12 if t % p['bar'] == 0 else rng.uniform(.9, 1.02)
        if 'm' in v: band.mandolin(m, at, dur, h, .8 * accent)
        if 'a' in v: band.accordion(m, at, dur, h, (.6 if 'm' in v else 1.) * accent)
        if 't' in v:  # zweite Stimme: nächster Akkordton mindestens eine kleine Terz tiefer
            root, steps = chord(names[t // p['bar']].split('/')[0], p['up'])
            low = next(x for x in range(h - 3, h - 13, -1) if (x - root) % 12 in steps)
            band.accordion(m, at, dur, low, .5 * accent, .4)
    for b in range(bars):
        halves = names[b].split('/')
        for k in range(2):
            root, steps = chord(halves[min(k, len(halves) - 1)], p['up'])
            low = 28 + (root - 28) % 12
            fifth = low + 7 if low + 7 < 43 else low - 5
            chd = voicing(root, steps)
            at = t0 + b * p['bar'] * eighth
            if groove == 'waltz':  # Takt aus 6 Sechzehnteln: Bass auf 1, Gitarre auf 2 und 3
                if k: band.strum(m, at + 2 * eighth + jit(), 1.7 * eighth, chd, .30); band.strum(m, at + 4 * eighth + jit(), 1.7 * eighth, chd, .26)
                else: band.bass(m, at + jit(), 4.5 * eighth, low if b % 2 == 0 or len(halves) > 1 else fifth, .95)
            else:  # Sechsachtel: Bass auf 1 und 4, Gitarre dazwischen
                at += k * 3 * eighth
                band.bass(m, at + jit(), 2.2 * eighth, low if k == 0 or len(halves) > 1 else fifth, .85)
                band.strum(m, at + 2 * eighth + jit(), .9 * eighth, chd, .32)
                band.tambourine(m, at + jit(), .22, k == 1); band.tambourine(m, at + 2 * eighth + jit(), .13)
        if 'a' not in lead(b) and 't' not in lead(b):  # leiser Teppich unter der Mandoline
            root, steps = chord(names[b].split('/')[0], p['up'])
            for s in steps[:3]: band.accordion(m, t0 + b * p['bar'] * eighth, p['bar'] * eighth * .97, 55 + (root + s - 55) % 12, .13, .45)
    return t0 + total * eighth


def finish(buf, peak, loop=0):
    """Kleiner Raum, sanfte Höhen, Pegel. Mit loop wird der Ausklang an den Anfang gelegt."""
    n = int(1.1 * SR); decay = np.exp(-np.linspace(0, 6.5, n))
    size = 1 << int(np.ceil(np.log2(len(buf) + n)))
    out = np.zeros((len(buf) + n, 2))
    f = np.fft.rfftfreq(size, 1 / SR)
    tone = 1 / np.sqrt(1 + (f / 9000) ** 4) * (1 - 1 / (1 + (f / 45) ** 4))
    for c in range(2):
        ir = rng.normal(0, 1, n) * decay; ir[:int(.012 * SR)] = 0; ir /= np.sqrt(np.sum(ir ** 2))
        dry = np.fft.rfft(buf[:, c], size)
        wet = dry * np.fft.rfft(ir, size) / np.sqrt(1 + (f / 3500) ** 2)
        out[:, c] = np.fft.irfft((dry + .2 * wet) * tone, size)[:len(out)]
    if loop:
        k = int(loop * SR); tail = out[k:]; out = out[:k]; out[:len(tail)] += tail
    out = np.tanh(out / np.percentile(np.abs(out), 99.9) * .9)
    return out / np.abs(out).max() * peak


def write(path, x, rate):
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', '-map_metadata', '-1', '-b:a', rate, path], input=pcm, check=True)
    print(os.path.basename(path), f'{len(x) / SR:.1f} s', f'{os.path.getsize(path) / 1024:.0f} KB')


def music(band):
    m = Mix(200)
    t = piece(band, m, SANTA, .1, .222, lambda b: 'm' if b < 8 else 'at' if b < 16 else 'm' if b < 24 else 'mat', 'waltz')
    t = piece(band, m, TARANTELLA, t + .5, .163, lambda b: 'm' if b < 8 else 'a' if b < 16 else 'at' if b < 24 else 'mat', 'jig')
    t = piece(band, m, FUNICULI, t + .2, .182, lambda b: 'a' if b < 10 else 'm' if b < 19 else 'at' if b < 28 else 'm' if b < 37 else 'mat', 'jig')
    t += .8
    return finish(m.buf[:int((t + 1) * SR)], .8, loop=t)


def jingle(band, tune, chords, eighth, tail=1.):
    p = dict(unit=1, bar=6, up=7, tune=tune, chords=chords)
    m = Mix(12); t = piece(band, m, p, .02, eighth, lambda b: 'mat', 'jig')
    return finish(m.buf[:int((t + tail) * SR)], .8)


if __name__ == '__main__':
    src, dst = sys.argv[1:3]
    band = Band(src)
    write(f'{dst}/barmusik.mp3', music(band), '96k')
    write(f'{dst}/sieg.mp3', jingle(band, 'd2 c A2 c | G z E E2 F | G2 F E2 D | C3 c3 |', 'F C G7 C', .15), '96k')
    write(f'{dst}/runde.mp3', jingle(band, 'G2 F E2 D | C3 z3 |', 'G7 C', .15, .6), '96k')
    write(f'{dst}/draussen.mp3', jingle(band, 'E2 _E D2 _D | C3 z3 |', 'Am/Fm Cm', .24, .6), '96k')
