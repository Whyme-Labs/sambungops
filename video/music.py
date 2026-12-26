# Original synthesized soundtrack + transition SFX for the demo video (no samples, no third-party audio).
# 112 BPM, A minor (Am - F - C - G). Writes public/music.wav (stereo, 48 kHz) and public/sfx-*.wav.
# Usage: python3 video/music.py [seconds]
import sys, wave, numpy as np
SR = 48000
BPM = 112
BEAT = 60 / BPM
DUR = float(sys.argv[1]) if len(sys.argv) > 1 else 190
N = int(DUR * SR)
rng = np.random.default_rng(7)
t_all = np.arange(N) / SR

def env(n, a=0.002, d=0.2, curve=4):
    t = np.arange(n) / SR
    att = np.clip(t / a, 0, 1)
    return att * np.exp(-curve * t / d)

def lowpass(x, cutoff):
    # one-pole low-pass (scipy), block-wise so the cutoff may vary over time
    from scipy.signal import lfilter
    c = np.broadcast_to(np.asarray(cutoff, float), x.shape)
    y = np.empty_like(x); zi = np.zeros(1)
    for i in range(0, len(x), 1024):
        a = np.exp(-2 * np.pi * c[i] / SR)
        y[i:i+1024], zi = lfilter([1 - a], [1, -a], x[i:i+1024], zi=zi)
    return y

def hp(x):  # crude high-pass
    return x - lowpass(x, 3000)

def kick():
    n = int(0.45 * SR); t = np.arange(n) / SR
    f = 45 + 110 * np.exp(-t * 28)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * env(n, 0.001, 0.32, 3) * 1.0 + rng.standard_normal(n) * env(n, 0.0005, 0.006, 4) * 0.15

def clap():
    n = int(0.25 * SR); x = rng.standard_normal(n)
    e = np.zeros(n)
    for o in (0, 0.009, 0.018):
        k = int(o * SR); e[k:] += env(n - k, 0.0005, 0.06 if o == 0.018 else 0.012, 4)
    return hp(x) * e * 0.55

def hat(open_=False):
    n = int((0.18 if open_ else 0.05) * SR)
    return hp(rng.standard_normal(n)) * env(n, 0.0005, 0.12 if open_ else 0.025, 4) * 0.22

def saw(f, n, detune=0.0):
    t = np.arange(n) / SR
    return 2 * ((t * f * (1 + detune)) % 1) - 1

NOTE = lambda m: 440 * 2 ** ((m - 69) / 12)
CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]  # Am F C G
ROOTS = [45, 41, 36, 43]

def place(buf, x, at, gain=1.0):
    i = int(at * SR)
    if i >= len(buf): return
    j = min(len(buf), i + len(x)); buf[i:j] += x[:j - i] * gain

drums = np.zeros(N); bass = np.zeros(N); pad = np.zeros(N); arp = np.zeros(N)
K, C, H, HO = kick(), clap(), hat(), hat(True)
bars = int(DUR / (4 * BEAT)) + 1
for bar in range(bars):
    t0 = bar * 4 * BEAT
    sec = bar // 8  # 8-bar sections
    full = sec % 3 != 0 or bar >= 8  # first 8 bars lighter, builds in
    ch = bar % 4
    for b in range(4):
        tb = t0 + b * BEAT
        place(drums, K, tb, 0.9 if full or b % 2 == 0 else 0)
        if b in (1, 3): place(drums, C, tb, 0.8 if full else 0.4)
        for s in (0.5,):
            place(drums, HO if b == 3 else H, tb + s * BEAT, 0.9)
        place(drums, H, tb, 0.5)
        if full: place(drums, H, tb + 0.25 * BEAT, 0.3); place(drums, H, tb + 0.75 * BEAT, 0.3)
    # bass: root on 8ths with octave bounce, sidechained by the kick
    for e in range(8):
        n = int(BEAT / 2 * SR * 0.9); f = NOTE(ROOTS[ch] + (12 if e % 4 == 3 else 0))
        x = np.sin(2 * np.pi * f * np.arange(n) / SR) + 0.3 * saw(f, n)
        place(bass, x * env(n, 0.003, 0.25, 2.5), t0 + e * BEAT / 2, 0.38)
    # pad: detuned saws per chord, whole bar
    n = int(4 * BEAT * SR); pc = np.zeros(n)
    for m in CHORDS[ch]:
        for d in (-0.006, 0, 0.007): pc += saw(NOTE(m + 12), n, d)
    a = np.minimum(np.arange(n) / (0.4 * SR), 1) * np.minimum((n - np.arange(n)) / (0.3 * SR), 1)
    place(pad, pc * a * 0.06, t0)
    # arpeggio pluck: 16ths through chord tones, two octaves up
    if full:
        notes = CHORDS[ch] + [CHORDS[ch][0] + 12]
        for s in range(16):
            n = int(BEAT / 4 * SR); f = NOTE(notes[s % 4] + 24)
            x = (saw(f, n) * 0.5 + np.sin(2 * np.pi * f * np.arange(n) / SR)) * env(n, 0.001, 0.09, 4)
            place(arp, x, t0 + s * BEAT / 4, 0.10 if s % 4 else 0.14)

pad = lowpass(pad, 1800 + 900 * np.sin(2 * np.pi * t_all / (16 * BEAT)))
arp = lowpass(arp, 4500)
# sidechain: duck bass + pad on each beat
phase = (t_all % BEAT) / BEAT
duck = 0.35 + 0.65 * np.clip(phase / 0.35, 0, 1)
mixL = drums + bass * duck + pad * duck * 1.1 + arp * 0.9
mixR = drums + bass * duck + pad * duck * 0.9 + np.roll(arp, int(0.011 * SR)) * 0.9
fade = np.minimum(t_all / 1.5, 1) * np.minimum((DUR - t_all) / 3, 1)
st = np.stack([mixL, mixR], 1) * fade[:, None]
st = np.tanh(st * 1.1) / np.tanh(1.1) * 0.8

def write(path, x):
    x = np.atleast_2d(x.T).T if x.ndim == 1 else x
    if x.ndim == 1: x = x[:, None]
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(pcm.shape[1]); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())

import os
out = os.path.join(os.path.dirname(__file__), 'public'); os.makedirs(out, exist_ok=True)
write(os.path.join(out, 'music.wav'), st)
# SFX
n = int(0.7 * SR); t = np.arange(n) / SR
whoosh = lowpass(rng.standard_normal(n), 300 + 6000 * np.sin(np.pi * t / 0.7) ** 2) * np.sin(np.pi * t / 0.7) ** 2 * 0.8
write(os.path.join(out, 'sfx-whoosh.wav'), np.stack([whoosh, np.roll(whoosh, 400)], 1))
n = int(0.12 * SR); t = np.arange(n) / SR
pop = np.sin(2 * np.pi * (900 - 500 * t / 0.12) * t) * env(n, 0.001, 0.05, 4) * 0.6
write(os.path.join(out, 'sfx-pop.wav'), np.stack([pop, pop], 1))
n = int(1.6 * SR); t = np.arange(n) / SR
riser = lowpass(rng.standard_normal(n), 200 + 7000 * (t / 1.6) ** 2) * (t / 1.6) ** 2 * 0.7 + np.sin(2 * np.pi * (200 + 600 * (t / 1.6) ** 2) * t) * (t / 1.6) * 0.15
write(os.path.join(out, 'sfx-riser.wav'), np.stack([riser, riser], 1))
n = int(0.5 * SR)
hit = (np.sin(2 * np.pi * 55 * np.arange(n) / SR) * env(n, 0.001, 0.4, 3) + hp(rng.standard_normal(n)) * env(n, 0.0005, 0.08, 4) * 0.4) * 0.9
write(os.path.join(out, 'sfx-hit.wav'), np.stack([hit, hit], 1))
print('wrote music.wav (%.0fs) + sfx' % DUR)
