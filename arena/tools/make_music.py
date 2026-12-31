"""The first page's music: an original loop, made entirely by this script (no samples, no outside material).
F minor, 100 beats a minute, 24 bars (57.6 s): eight bars of air and pulse, eight with the beat, eight full.
Everything is placed on a circle, so the end runs into the beginning without a seam. The file carries half a
second of the loop's end before it and of its start after it; src/music.js loops inside those.
usage: python3 tools/make_music.py src/audio/arena-loop.mp3"""
import sys, subprocess
import numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt
SR = 44100; BEAT = 26460; BAR = BEAT * 4; BARS = 24; N = BAR * BARS
rng = np.random.default_rng(858)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def put(bus, at, x, pan=0.0, g=1.0):
    i = (int(at) + np.arange(len(x))) % N
    a = (pan + 1) * np.pi / 4
    np.add.at(bus[0], i, x * g * np.cos(a)); np.add.at(bus[1], i, x * g * np.sin(a))
def filt(x, lo=None, hi=None, order=2):
    kind, f = ('band', [lo, hi]) if lo and hi else ('low', hi) if hi else ('high', lo)
    return sosfilt(butter(order, f, kind, fs=SR, output='sos'), x)
def ring(x, **k):  # a filter run round the circle
    return np.stack([filt(np.tile(c, 2), **k)[N:] for c in x])
def env(n, a, d):
    t = np.arange(n) / SR
    return np.minimum(1, t / a) * np.exp(-np.maximum(0, t - a) / d)
new = lambda: np.zeros((2, N))
def saw(f, n, phase=0.0, tilt=1.0):  # built from harmonics: no aliasing
    t = np.arange(n) / SR; out = np.zeros(n)
    for h in range(1, int(min(60, 9000 / f)) + 1): out += np.sin(2 * np.pi * (f * h * t + phase * h)) / h ** tilt
    return out * 0.6
# two bars a chord: Fm9, Dbmaj9, Ab(add9), Eb6
CH = [([53, 60, 63, 67, 68], 29), ([49, 56, 60, 63, 65], 25), ([56, 60, 63, 67, 70], 32), ([51, 58, 60, 63, 67], 27)]
ramp = lambda b, a, z: float(np.clip((b - a) / (z - a), 0, 1))
pad, bass, arp, bell, drum, air = (new() for _ in range(6))
for c in range(BARS // 2):
    notes, root = CH[c % 4]; at = c * 2 * BAR; n = 2 * BAR + SR
    e = np.minimum(1, np.arange(n) / (0.9 * SR)) * np.minimum(1, (n - np.arange(n)) / (1.0 * SR))
    e = np.sin(e * np.pi / 2) ** 2
    for k, m in enumerate(notes):
        for d in (-0.07, 0.0, 0.08):
            put(pad, at, saw(hz(m + d), n, rng.random(), 1.25) * e, pan=(k - 2) * 0.32 + d * 4, g=0.075)
    # the bass walks in eighths under the beat, a long note before it
    if c < 4:
        x = (np.sin(2 * np.pi * hz(root + 12) * np.arange(n) / SR) + 0.35 * saw(hz(root + 12), n, 0, 1.6)) * e
        put(bass, at, x, g=0.085)
    else:
        for s in range(16):
            m = root + 12 + (12 if s % 8 == 7 else 0); L = int(BEAT * 0.62)
            put(bass, at + s * BEAT // 2, filt(saw(hz(m), L, 0, 1.1) + 0.9 * np.sin(2 * np.pi * hz(m) * np.arange(L) / SR), hi=620) * env(L, 0.004, 0.16), g=0.25 if s % 2 else 0.17)
    # plucked sixteenths, opening up as the loop goes
    seq = [0, 2, 4, 3, 1, 4, 2, 3]
    for s in range(32):
        b = c * 2 + s / 16
        lift = 0.35 + 0.65 * ramp(b, 2, 18)
        if b < 2 or b > 23.0 and s % 2: continue
        if s % 4 == 1 and b < 8: continue
        m = notes[seq[s % 8]] + 12 + (12 if (s % 16) in (6, 14) and b > 8 else 0); L = int(SR * 0.42)
        x = filt(saw(hz(m), L, rng.random(), 1.0), hi=1200 + 5600 * lift) * env(L, 0.003, 0.10 + 0.05 * lift)
        put(arp, at + s * BEAT // 4, x, pan=0.55 * np.sin(s * 1.9), g=0.27 * (0.55 + 0.45 * lift) * (1.0 if s % 4 == 0 else 0.7))
# a slow high motif in the last third: the lift
for bar, beat, m, ln in [(16, 0, 80, 3), (16, 3, 79, 1), (17, 0, 75, 4), (18, 0, 77, 3), (18, 3, 75, 1), (19, 0, 72, 4), (20, 0, 75, 3), (20, 3, 77, 1), (21, 0, 79, 4), (22, 0, 82, 2), (22, 2, 79, 2), (23, 0, 75, 4)]:
    n = int(ln * BEAT + SR * 0.8); t = np.arange(n) / SR
    x = (np.sin(2 * np.pi * hz(m) * t + 1.4 * np.exp(-t * 3) * np.sin(2 * np.pi * hz(m) * 2 * t)) + 0.35 * np.sin(2 * np.pi * hz(m - 12) * t)) * env(n, 0.03, 1.0)
    put(bell, bar * BAR + beat * BEAT, x, pan=0.12, g=0.15)
# drums
def kick():
    t = np.arange(int(SR * 0.42)) / SR
    return np.sin(2 * np.pi * (46 * t + 95 * (1 - np.exp(-t * 34)) / 34)) * np.exp(-t * 8.5) + 0.25 * np.exp(-t * 260) * np.sin(2 * np.pi * 1900 * t)
def clap():
    n = int(SR * 0.34); t = np.arange(n) / SR; z = rng.standard_normal(n)
    e = sum(np.exp(-np.maximum(0, t - o) * 150) * (t >= o) for o in (0, 0.011, 0.023)) * 0.5 + np.exp(-t * 17) * 0.6
    return filt(z, lo=900, hi=5200) * e
def hat(d):
    n = int(SR * 0.12); return filt(rng.standard_normal(n), lo=7600) * np.exp(-np.arange(n) / SR / d)
K = kick(); beats = []
for b in range(BARS):
    for q in range(4):
        at = b * BAR + q * BEAT
        if b >= 6 and not (b == 15 and q == 3) and not (b == 23 and q >= 2): put(drum, at, K, g=0.55 * (0.55 if b < 8 else 1)); beats.append(at)
        if b >= 8 and q in (1, 3) and b != 23: put(drum, at, clap(), g=0.42)
        if b >= 10 and b != 23:
            put(drum, at + BEAT // 2, hat(0.034), pan=0.25, g=0.34)
            for s in (1, 3): put(drum, at + s * BEAT // 4, hat(0.014), pan=-0.25, g=0.16)
# breath: noise that rises into bars 8, 16 and the start, and a low boom where each part lands
for land in (8, 16, 24):
    n = BAR * 2; t = np.linspace(0, 1, n); z = rng.standard_normal(n)
    x = filt(z, lo=500, hi=3000) * (1 - t) * t ** 2 * 2.6 + filt(z, lo=3000, hi=9000) * t ** 3
    put(air, land * BAR - n, x * np.minimum(1, (n - np.arange(n)) / 2000), g=0.085)
    n = int(SR * 3); t = np.arange(n) / SR
    put(air, land * BAR, (np.sin(2 * np.pi * (40 * t + 30 * (1 - np.exp(-t * 6)) / 6)) * np.exp(-t * 1.7) + filt(rng.standard_normal(n), hi=900) * np.exp(-t * 2.4) * 0.3), g=0.34)
# the pad breathes open and shut, and everything held ducks under the kick
lfo = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(N) / N * 3)
pad = ring(pad, hi=520) * (1 - lfo) + ring(pad, hi=3800) * lfo
pad *= 0.85 + 0.15 * np.sin(2 * np.pi * np.arange(N) / BAR * 2)
duck = np.ones(N); d = 1 - 0.55 * np.exp(-np.arange(int(BEAT * 0.95)) / (0.13 * SR)) * np.minimum(1, np.arange(int(BEAT * 0.95)) / 90)
for at in beats: i = (at + np.arange(len(d))) % N; duck[i] = np.minimum(duck[i], d)
# echoes and a big room, both round the circle
def echo(x, step, fb, times):
    out = np.zeros_like(x)
    for k in range(1, times + 1): out += np.roll(x if k % 2 else x[::-1], step * k, axis=1) * fb ** k
    return out
arp = arp + ring(echo(arp, BEAT * 3 // 4, 0.46, 6), lo=350, hi=3800)
bell = bell + ring(echo(bell, BEAT * 3 // 4, 0.42, 5), lo=400, hi=3500)
n = int(SR * 3.6); t = np.arange(n) / SR
ir = np.zeros((2, N)); ir[:, :n] = np.stack([filt(rng.standard_normal(n), lo=220, hi=5200) for _ in range(2)]) * np.exp(-t * 1.75) * np.minimum(1, t / 0.012)
ir /= np.sqrt((ir ** 2).sum(1, keepdims=True))
room = lambda x: np.stack([np.fft.irfft(np.fft.rfft(x[c]) * np.fft.rfft(ir[c]), N) for c in range(2)])
wet = room(pad * 0.5 + arp * 0.55 + bell * 0.9 + air * 0.6 + drum * 0.10)
mix = (pad * 1.0 + bass) * duck + arp * (0.35 + 0.65 * duck) + bell + drum + air + wet * 0.42 * (0.45 + 0.55 * duck)
mix = ring(mix, lo=32)
# it builds: quiet air, then the beat, then everything
bar = np.arange(N) / BAR
mix *= np.interp(bar, [0, 0.4, 2, 6, 8, 8.02, 15.9, 16, 23, 24], [1.0, 0.72, 0.62, 0.74, 0.80, 0.90, 0.92, 1.0, 1.0, 1.0])
mix = np.tanh(mix / np.quantile(np.abs(mix), 0.9995) * 0.85); mix *= 0.80 / np.abs(mix).max()
edge = SR // 2
out = np.concatenate([mix[:, -edge:], mix, mix[:, :edge]], axis=1).T.astype('<f4')
if len(sys.argv) > 2: np.save(sys.argv[2], mix)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '128k', '-map_metadata', '-1', sys.argv[1]], input=out.tobytes(), check=True)
