#!/usr/bin/env python3
"""
Makes the emote sounds from scratch (no samples, so they are ours to give away: CC0).

    python3 tools/build-emote-sounds.py

Writes, for each emote in the schema:
  cosmetics-mod/src/main/resources/assets/voidscar/sounds/emote/<id>.ogg   (mono, for 3D sound in game)
  docs/sounds/<id>.ogg and docs/sounds/<id>.mp3                            (the website's previewer)
  src/renderer/assets/sounds/<id>.ogg                                      (the launcher's wardrobe)
and cosmetics-mod/src/main/resources/assets/voidscar/sounds.json.

Every sound is timed to its emote's keyframes (the moment a hand lands, a rift opens, feet touch down),
so the times below are fractions of the clip's length, read from shared/emotes/*.animation.json via the
built schema. To use other recordings (Mixkit, freesound CC0…), drop a mono .ogg over the generated
one with the same name; nothing else needs to change.
Needs numpy, scipy and ffmpeg (libvorbis, libmp3lame).
"""
import json, os, subprocess, sys, tempfile
import numpy as np
from scipy import signal

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR = 44100
RNG = np.random.default_rng(1578463620)
SCHEMA = json.load(open(os.path.join(ROOT, 'src/main/schema.json')))
EMOTES = {e['id']: e for e in SCHEMA['emotes']}


# ------------------------------------------------------------------ building blocks
def silence(sec): return np.zeros(int(SR * sec))
def tvec(sec): return np.arange(int(SR * sec)) / SR
def noise(sec): return RNG.standard_normal(int(SR * sec))

def band(x, lo, hi, order=2):
    sos = signal.butter(order, [lo, hi], btype='bandpass', fs=SR, output='sos'); return signal.sosfilt(sos, x)
def low(x, f, order=2):
    sos = signal.butter(order, f, btype='lowpass', fs=SR, output='sos'); return signal.sosfilt(sos, x)
def high(x, f, order=2):
    sos = signal.butter(order, f, btype='highpass', fs=SR, output='sos'); return signal.sosfilt(sos, x)

def env(sec, a, d, curve=4.0):
    """attack a seconds, then an exponential-ish fall over d seconds"""
    t = tvec(sec)
    e = np.where(t < a, t / max(a, 1e-4), np.exp(-curve * (t - a) / max(d, 1e-4)))
    return e

def sweep_noise(sec, f0, f1, q=1.6, steps=48):
    """noise through a band that glides from f0 to f1: a whoosh"""
    n = noise(sec); out = np.zeros_like(n); seg = len(n) // steps
    win = np.hanning(seg * 2)
    for i in range(steps):
        f = f0 * (f1 / f0) ** (i / (steps - 1))
        lo, hi = f / q, min(f * q, SR / 2 - 100)
        a = max(0, i * seg - seg // 2); b = min(len(n), a + seg * 2)
        chunk = band(n[a:b], lo, hi)
        out[a:b] += chunk * win[: b - a]
    return out

def tone(sec, f, kind='sine', f_end=None, vib=0.0, vib_rate=5.0):
    t = tvec(sec)
    fr = f if f_end is None else f * (f_end / f) ** (t / sec)
    fr = fr * (1 + vib * np.sin(2 * np.pi * vib_rate * t))
    ph = 2 * np.pi * np.cumsum(fr) / SR
    if kind == 'sine': return np.sin(ph)
    if kind == 'tri': return 2 / np.pi * np.arcsin(np.sin(ph))
    if kind == 'saw':  # band-limited-ish saw from 12 harmonics
        return sum(np.sin(ph * k) / k for k in range(1, 13)) * 0.6
    raise ValueError(kind)

def bell(sec, f, decay=1.2, partials=((1, 1), (2.76, 0.45), (5.4, 0.25), (8.93, 0.12))):
    t = tvec(sec); out = np.zeros_like(t)
    for ratio, amp in partials:
        out += amp * np.sin(2 * np.pi * f * ratio * t) * np.exp(-t * (3 + ratio) / decay)
    return out * np.minimum(1, t / 0.002)

def thud(sec, f0=90, f1=42, decay=0.18):
    t = tvec(sec)
    body = tone(sec, f0, f_end=f1) * np.exp(-t / decay)
    click = low(noise(sec), 900) * np.exp(-t / 0.012) * 0.6
    return body + click

def place(buf, x, at):
    i = int(at * SR); j = min(len(buf), i + len(x))
    if j > i: buf[i:j] += x[: j - i]
    return buf

def reverb(x, sec=0.9, mix=0.22, damp=3500):
    """a small, dark room: decaying filtered noise as the impulse"""
    ir = low(noise(sec), damp) * np.exp(-tvec(sec) * 6.5)
    ir /= np.sqrt(np.sum(ir ** 2))
    wet = signal.fftconvolve(x, ir)[: len(x)]
    return x * (1 - mix) + wet * mix * 1.6

def finish(x, peak=0.89, fade_in=0.004, fade_out=0.04, loop=False):
    x = x - np.mean(x)
    if not loop:
        n = int(SR * fade_in); x[:n] *= np.linspace(0, 1, n)
        n = int(SR * fade_out); x[-n:] *= np.linspace(1, 0, n)
    m = np.max(np.abs(x)) or 1
    return x / m * peak

def at(eid, u):
    """seconds into the clip at fraction u"""
    return EMOTES[eid]['clip']['length'] * u


# ------------------------------------------------------------------ the eight sounds
def void_rift_summon():
    L = at('void-rift-summon', 1); x = silence(L)
    # hands rise (0 → 0.45): a long rising whoosh over a low swell
    rise = sweep_noise(at('void-rift-summon', 0.45), 180, 2600, q=1.8) * np.linspace(0.1, 1, int(SR * at('void-rift-summon', 0.45))) ** 1.6
    place(x, rise * 0.55, 0)
    swell = tone(at('void-rift-summon', 0.5), 38, f_end=62) * np.linspace(0, 1, int(SR * at('void-rift-summon', 0.5))) ** 2
    place(x, swell * 0.5, 0)
    # the tear (0.45 → 0.6): a dry crack, a deep boom and a cold shimmer that hangs
    tear = at('void-rift-summon', 0.47)
    crack = high(noise(0.25), 1800) * env(0.25, 0.001, 0.05, 5)
    place(x, crack * 0.8, tear)
    place(x, thud(1.6, 70, 30, 0.5) * 1.1, tear)
    for f, d, a in ((196, 1.6, 0.35), (293.7, 1.4, 0.28), (466.2, 1.2, 0.22), (622.3, 1.0, 0.15)):
        place(x, bell(1.8, f, d) * a, tear + 0.03)
    hum = (tone(1.5, 55) * 0.5 + tone(1.5, 82.5) * 0.25) * env(1.5, 0.05, 1.2, 3)
    place(x, hum * 0.6, tear)
    return finish(reverb(x, 1.4, 0.3))

def shadow_meditation():
    # a 4-second loop: a slow breath over a quiet fifth; every partial fits a whole number of cycles
    L = at('shadow-meditation', 1); t = tvec(L)
    def cyc(f): return round(f * L) / L
    pad = (np.sin(2 * np.pi * cyc(110) * t) * 0.5 + np.sin(2 * np.pi * cyc(165) * t) * 0.32
           + np.sin(2 * np.pi * cyc(220.5) * t) * 0.18 + np.sin(2 * np.pi * cyc(330) * t) * 0.08)
    swell = 0.75 + 0.25 * np.sin(2 * np.pi * t / L - np.pi / 2)  # breathes once a loop
    # the breath swells in and out within the loop, silent at both ends, so the seam can't be heard
    breath = band(noise(L + 1), 500, 2200)[int(SR * 0.5): int(SR * 0.5) + len(t)]
    breath *= (np.sin(np.pi * t / L) ** 2) * 0.25
    x = pad * swell * 0.5 + breath
    # a soft high chime as you settle, a quarter of the way in, small enough to loop under
    x = place(x, bell(1.6, 880, 1.5, ((1, 1), (2.0, 0.3), (3.01, 0.12))) * 0.12, L * 0.25)
    return finish(x, peak=0.6, loop=True)

def crimson_salute():
    L = at('crimson-salute', 1); x = silence(L)
    snap = at('crimson-salute', 0.17)
    place(x, sweep_noise(0.3, 400, 3200, q=1.5) * np.linspace(0.2, 1, int(SR * 0.3)) * 0.35, snap - 0.28)
    crack = band(noise(0.12), 1500, 6500) * env(0.12, 0.0008, 0.03, 6)
    place(x, crack * 1.0, snap)
    place(x, thud(0.3, 160, 90, 0.05) * 0.35, snap)
    # sparks: short bright pings that fall away
    for i in range(9):
        f = RNG.uniform(2400, 5200); d = RNG.uniform(0.12, 0.3)
        place(x, bell(0.5, f, d, ((1, 1), (2.4, 0.3))) * RNG.uniform(0.08, 0.18), snap + 0.02 + i * RNG.uniform(0.02, 0.05))
    return finish(reverb(x, 0.8, 0.25))

def backflip():
    L = at('backflip', 1) + 0.35; x = silence(L)
    place(x, band(noise(0.16), 900, 4000) * env(0.16, 0.01, 0.1) * 0.25, at('backflip', 0.06))  # crouch
    place(x, thud(0.25, 120, 70, 0.04) * 0.4, at('backflip', 0.22))                                # push off
    w = sweep_noise(at('backflip', 0.6), 300, 1500, q=1.4)
    w *= np.sin(np.linspace(0, np.pi, len(w))) ** 1.5
    place(x, w * 0.7, at('backflip', 0.24))
    land = at('backflip', 0.87)
    place(x, thud(0.5, 95, 40, 0.11) * 1.0, land)
    place(x, band(noise(0.2), 300, 2500) * env(0.2, 0.002, 0.08) * 0.45, land)
    return finish(reverb(x, 0.7, 0.18))

def wave():
    L = at('wave', 1); x = silence(L)
    place(x, bell(1.6, 1318.5, 1.1, ((1, 1), (2.0, 0.25), (3.0, 0.08))) * 0.26, at('wave', 0.15))
    place(x, bell(1.4, 1975.5, 0.9, ((1, 1), (2.0, 0.2))) * 0.17, at('wave', 0.15) + 0.09)
    for u in (0.27, 0.51, 0.75):  # each flick of the hand: a soft swish
        s = sweep_noise(0.26, 700, 2400, q=1.5) * np.sin(np.linspace(0, np.pi, int(SR * 0.26))) ** 2
        place(x, s * 0.5, at('wave', u) - 0.13)
    return finish(reverb(x, 0.9, 0.22))

def breakdance():
    # one bar at 100 bpm, which is the clip's 2.4 seconds: kick, snare, hats, and a little scratch
    L = at('breakdance', 1); x = silence(L); beat = L / 4
    def kick(): return thud(0.45, 150, 45, 0.12) * 1.0
    def snare():
        n = band(noise(0.25), 1200, 7000) * env(0.25, 0.001, 0.09, 4)
        return n * 0.55 + tone(0.25, 190, f_end=160) * env(0.25, 0.001, 0.06) * 0.35
    def hat(open_=False):
        d = 0.12 if open_ else 0.035
        return high(noise(0.2), 7000) * env(0.2, 0.0005, d, 5) * 0.22
    for b in (0, 2, 2.5): place(x, kick(), b * beat)
    for b in (1, 3): place(x, snare(), b * beat)
    for i in range(8): place(x, hat(i == 7) * 1.8, i * beat / 2)
    sc = band(noise(0.18), 700, 3000) * np.abs(np.sin(np.linspace(0, 3 * np.pi, int(SR * 0.18)))) * 0.25
    place(x, sc, 3.5 * beat)  # everything ends before the bar does, so it loops cleanly
    return finish(x, peak=0.85, loop=True)

def sit():
    L = 1.2; x = silence(L)
    place(x, band(noise(0.35), 700, 3500) * env(0.35, 0.08, 0.2) * 0.3, 0.0)  # cloth
    place(x, thud(0.4, 85, 50, 0.08) * 0.75, at('sit', 0.1))                    # down
    place(x, band(noise(0.25), 400, 2000) * env(0.25, 0.02, 0.15) * 0.15, at('sit', 0.1) + 0.12)
    return finish(reverb(x, 0.6, 0.18))

def facepalm():
    L = at('facepalm', 1); x = silence(L)
    hit = at('facepalm', 0.2)
    slap = band(noise(0.15), 700, 5000) * env(0.15, 0.0005, 0.035, 5)
    place(x, slap * 1.0, hit)
    place(x, tone(0.12, 260, f_end=180) * env(0.12, 0.001, 0.04) * 0.4, hit)
    # a small sad trombone: two notes down, muted
    for i, (f0, f1, d) in enumerate(((311.1, 293.7, 0.32), (261.6, 233.1, 0.6))):
        n = tone(d, f0, 'saw', f_end=f1, vib=0.012 if i else 0.0, vib_rate=6) * env(d, 0.03, d * 0.9, 1.6)
        place(x, low(n, 1400) * 0.22, hit + 0.28 + i * 0.36)
    return finish(reverb(x, 0.8, 0.2))

def applause():
    L = at('applause', 1); x = silence(L)
    t0, t1, beats = 0.12, 0.86, 8
    for i in range(beats):
        u = t0 + (t1 - t0) * (i + 0.5) / beats
        clap = band(noise(0.09), 900, 6000) * env(0.09, 0.0008, 0.025, 6)
        body = band(noise(0.09), 400, 1200) * env(0.09, 0.001, 0.04, 5) * 0.5
        place(x, (clap + body) * RNG.uniform(0.8, 1.0), at('applause', u) - 0.01)
    return finish(reverb(x, 0.9, 0.3))

def shrug():
    L = at('shrug', 1); x = silence(L)
    place(x, band(noise(0.3), 800, 3500) * env(0.3, 0.06, 0.2) * 0.25, at('shrug', 0.05))  # cloth
    # a small "hm?" that goes up, then down
    hm = tone(0.55, 196, 'tri', f_end=233, vib=0.01) * env(0.55, 0.05, 0.45, 2)
    hm2 = tone(0.45, 233, 'tri', f_end=185) * env(0.45, 0.03, 0.4, 2.5)
    place(x, low(hm, 1600) * 0.45, at('shrug', 0.2)); place(x, low(hm2, 1600) * 0.35, at('shrug', 0.2) + 0.42)
    return finish(reverb(x, 0.7, 0.2))

def courtly_bow():
    L = at('courtly-bow', 1); x = silence(L)
    s = sweep_noise(0.6, 300, 1800, q=1.4) * np.sin(np.linspace(0, np.pi, int(SR * 0.6))) ** 2
    place(x, s * 0.35, at('courtly-bow', 0.16))
    for i, f in enumerate((392.0, 493.9, 587.3, 784.0)):  # a little harp run up to the bow
        place(x, bell(1.8, f, 1.3, ((1, 1), (2.0, 0.35), (3.0, 0.12))) * 0.3, at('courtly-bow', 0.22) + i * 0.09)
    return finish(reverb(x, 1.2, 0.3))

def victory_cheer():
    L = at('victory-cheer', 1); x = silence(L)
    # a short fanfare: C, E, G, then the high C held
    for i, (f, d) in enumerate(((261.6, 0.14), (329.6, 0.14), (392.0, 0.14), (523.3, 0.7))):
        n = sum(tone(d, f * m, 'saw') * a for m, a in ((1, 1), (2, 0.3))) * env(d, 0.01, d * 0.85, 1.4)
        place(x, low(n, 2400) * 0.28, at('victory-cheer', 0.18) + i * 0.13)
    for u in (0.32, 0.62):
        for j in range(7):
            f = RNG.uniform(2200, 5200)
            place(x, bell(0.4, f, 0.25, ((1, 1), (2.3, 0.3))) * RNG.uniform(0.06, 0.12), at('victory-cheer', u) + j * 0.03)
    return finish(reverb(x, 1.0, 0.25))

def dab():
    L = at('dab', 1); x = silence(L)
    w = sweep_noise(0.26, 500, 3400, q=1.5) * np.linspace(0.2, 1, int(SR * 0.26))
    place(x, w * 0.5, at('dab', 0.2) - 0.26)
    place(x, band(noise(0.1), 1500, 7000) * env(0.1, 0.0006, 0.025, 6) * 0.9, at('dab', 0.2))
    place(x, thud(0.3, 130, 70, 0.05) * 0.5, at('dab', 0.2))
    return finish(reverb(x, 0.6, 0.2))

def point():
    L = at('point', 1); x = silence(L)
    w = sweep_noise(0.2, 600, 2800, q=1.5) * np.linspace(0.3, 1, int(SR * 0.2))
    place(x, w * 0.4, at('point', 0.18) - 0.2)
    place(x, bell(1.2, 1046.5, 0.9, ((1, 1), (2.0, 0.25), (3.0, 0.1))) * 0.4, at('point', 0.18))
    return finish(reverb(x, 0.8, 0.22))

def ponder():
    L = 2.2; x = silence(L)
    hm = tone(1.4, 146.8, 'tri', vib=0.008, vib_rate=4.5) * env(1.4, 0.2, 1.2, 1.8)
    place(x, low(hm, 900) * 0.5, 0.15)
    place(x, bell(1.6, 659.3, 1.3, ((1, 1), (2.0, 0.3))) * 0.18, 0.9)
    return finish(reverb(x, 1.0, 0.3))

def jumping_jacks():
    # one second, looping: a landing at the start and halfway, arms swishing in between
    L = at('jumping-jacks', 1); x = silence(L)
    for u in (0.0, 0.5):
        place(x, thud(0.22, 110, 60, 0.04) * 0.6, u + 0.005)
        place(x, band(noise(0.08), 500, 2500) * env(0.08, 0.001, 0.03) * 0.25, u + 0.005)
    for u in (0.22, 0.72):
        sw = sweep_noise(0.18, 700, 2200, q=1.4) * np.sin(np.linspace(0, np.pi, int(SR * 0.18))) ** 2
        place(x, sw * 0.2, u - 0.09)
    return finish(x, peak=0.8, loop=True)

MAKERS = {
    'void-rift-summon': void_rift_summon, 'shadow-meditation': shadow_meditation, 'crimson-salute': crimson_salute,
    'backflip': backflip, 'wave': wave, 'breakdance': breakdance, 'sit': sit, 'facepalm': facepalm,
    'applause': applause, 'shrug': shrug, 'courtly-bow': courtly_bow, 'victory-cheer': victory_cheer,
    'dab': dab, 'point': point, 'ponder': ponder, 'jumping-jacks': jumping_jacks,
}


def encode(x, path, codec):
    with tempfile.NamedTemporaryFile(suffix='.f32', delete=False) as f:
        f.write(x.astype(np.float32).tobytes()); raw = f.name
    args = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', raw]
    args += ['-c:a', 'libvorbis', '-q:a', '5'] if codec == 'ogg' else ['-c:a', 'libmp3lame', '-b:a', '128k']
    args += ['-map_metadata', '-1', path]
    subprocess.run(args, check=True); os.unlink(raw)


def main():
    missing = set(EMOTES) - set(MAKERS)
    if missing: sys.exit(f'no sound for: {", ".join(sorted(missing))}')
    game = os.path.join(ROOT, 'cosmetics-mod/src/main/resources/assets/voidscar')
    web = os.path.join(ROOT, 'docs/sounds')
    app = os.path.join(ROOT, 'src/renderer/assets/sounds')  # the launcher's wardrobe previews them too
    os.makedirs(app, exist_ok=True)
    os.makedirs(os.path.join(game, 'sounds/emote'), exist_ok=True); os.makedirs(web, exist_ok=True)
    sounds, peaks = {}, {}
    for eid, make in MAKERS.items():
        x = make()
        # the website draws each sound's waveform from these (96 bars, 0..1)
        bars = np.array_split(np.abs(x), 96)
        p = np.array([b.max() for b in bars]); peaks[eid] = [round(float(v), 3) for v in p / (p.max() or 1)]
        encode(x, os.path.join(game, 'sounds/emote', f'{eid}.ogg'), 'ogg')
        encode(x, os.path.join(web, f'{eid}.ogg'), 'ogg')
        encode(x, os.path.join(web, f'{eid}.mp3'), 'mp3')
        encode(x, os.path.join(app, f'{eid}.ogg'), 'ogg')
        sounds[f'emote.{eid}'] = {'subtitle': 'subtitles.voidscar.emote', 'sounds': [{'name': f'voidscar:emote/{eid}', 'attenuation_distance': 24}]}
        print(f'{eid:18} {len(x) / SR:4.2f}s')
    with open(os.path.join(web, 'peaks.json'), 'w') as f: json.dump(peaks, f, separators=(',', ':'))
    with open(os.path.join(game, 'sounds.json'), 'w') as f: json.dump(sounds, f, indent=2); f.write('\n')
    for d in (web, app):
      with open(os.path.join(d, 'LICENSE.txt'), 'w') as f:
        f.write('The emote sounds were made from scratch by tools/build-emote-sounds.py (no samples).\n'
                'They are dedicated to the public domain under CC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/\n')


if __name__ == '__main__':
    main()
