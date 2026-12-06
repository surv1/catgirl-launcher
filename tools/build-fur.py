#!/usr/bin/env python3
"""Bakes the fur texture ears and tails are drawn with (64 x 64, grey, tinted by their colours).

    python3 tools/build-fur.py

  left half  (u 0..0.5):  fur for the solid shells, darker at the root (v = 0) and lighter at the tip
                          (v = 1), with fine strands running along the length
  right half (u 0.5..1):  a tuft: soft strands fanning out from the root, everything else fully clear
                          (alpha is only ever 0 or 255, so the game's and the studio's cut-outs agree)

Written to the cosmetics mod (the game) and the launcher's studio, so both draw the same pixels.
Deterministic: the same picture every run.
"""
import os
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTS = [os.path.join(ROOT, 'cosmetics-mod/src/main/resources/assets/voidscar_cosmetics/textures/entity/fur.png'),
        os.path.join(ROOT, 'src/renderer/studio/fur.png'), os.path.join(ROOT, 'docs/fur.png')]
rng = np.random.default_rng(64)
N = 64
img = np.zeros((N, N, 4), np.float64)

# ---- shell fur: root-to-tip shading in locks of fur (3 texels wide; shells use about 2 texels a pixel)
x = 0
while x < 32:
    w = 2 + int(rng.integers(0, 3))
    lock = 0.86 + 0.14 * rng.random()
    for xx in range(x, min(32, x + w)):
        edge = 0.92 if xx == x else 1.0              # a soft parting between locks
        for y in range(N):
            v = y / (N - 1)
            base = 0.74 + 0.26 * v ** 0.8            # root darker, tip lighter
            g = np.clip(base * lock * edge + 0.015 * rng.standard_normal(), 0.6, 1.0)
            img[y, xx] = [g, g, g, 1]
    x += w

# ---- tuft: strands fanning from the root (bottom middle at v = 0) to ragged tips
cx = 47.5
for k in range(15):
    ang = (k / 21 - 0.5) * 1.1 + 0.08 * rng.standard_normal()      # spread of the fan
    length = 44 + 18 * rng.random()
    width = 2.2 + 1.4 * rng.random()
    shade = 0.8 + 0.2 * rng.random()
    for t in np.linspace(0, 1, 160):
        y = t * length
        x = cx + np.sin(ang) * y + 1.5 * np.sin(t * 6 + k)
        w = width * (1 - 0.85 * t)                                 # strands thin out to their tips
        for dx in np.arange(-w, w + 0.01, 0.5):
            xi, yi = int(round(x + dx)), int(round(y))
            if 32 <= xi < 64 and 0 <= yi < N:
                g = (0.7 + 0.3 * t) * shade
                img[yi, xi] = [g, g, g, 1]

img[..., 3] = np.where(img[..., 3] > 0.5, 1.0, 0.0)
out = Image.fromarray(np.round(np.clip(img, 0, 1) * 255).astype(np.uint8), 'RGBA')
for p in OUTS:
    os.makedirs(os.path.dirname(p), exist_ok=True)
    out.save(p)
print('wrote', len(OUTS), 'copies of fur.png')
