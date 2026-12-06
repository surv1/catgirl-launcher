#!/usr/bin/env python3
"""Bakes the Right Shift menu's shapes into small textures, drawn smooth at every GUI scale.

    python3 tools/build-ui.py

Each texture has 4 texels per GUI pixel and linear filtering (.mcmeta blur), and is drawn
nine-slice by Draw.nine(): corners at their real size, edges stretched along their length. Corners
and circles are anti-aliased (drawn 4x larger again and scaled down), so the card's corners, the
switch knob and the chips have smooth edges instead of the GUI's usual pixel steps.

Writes mod/src/main/resources/assets/voidscar/textures/gui/ui/*.png (+ .mcmeta):
  card     the glass card: rgba(11, 10, 18, 0.82), 1px hairline edge, 1px top highlight, radius 10
  shadow   a soft shadow under the card (12px spread)
  round    a white rounded rectangle, radius 6 (tinted when drawn: row hovers, chips, buttons)
  ring     the 1px outline of the same shape
  track    a white capsule, 22 x 12 (the switch)
  knob     a white circle, 8 x 8, with a faint shadow below (the switch's knob)
  hud      the HUD pieces' glass, 16px tall, radius 4 (three slices)
"""
import os
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'mod/src/main/resources/assets/voidscar/textures/gui/ui')
T = 4          # texels per GUI pixel
SS = 4         # supersampling on top of that


def canvas(w_gui, h_gui):
    n = T * SS
    ys, xs = np.mgrid[0:h_gui * n, 0:w_gui * n].astype(np.float64)
    return (xs + 0.5) / n, (ys + 0.5) / n  # coordinates in GUI pixels


def rrect_sdf(x, y, w, h, r):
    """signed distance (GUI px) to a rounded rectangle 0..w, 0..h; negative inside"""
    qx = np.abs(x - w / 2) - (w / 2 - r)
    qy = np.abs(y - h / 2) - (h / 2 - r)
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


def cover(d):
    """how much of a pixel is inside, from a signed distance (already supersampled, so a hard edge)"""
    return (d <= 0).astype(np.float64)


def save(name, rgba):
    """rgba: float array (H*SS, W*SS, 4), straight alpha 0..1 -> downsampled premultiply-correct"""
    h, w = rgba.shape[0] // SS, rgba.shape[1] // SS
    a = rgba[..., 3:4]
    pm = np.concatenate([rgba[..., :3] * a, a], axis=-1)
    pm = pm.reshape(h, SS, w, SS, 4).mean(axis=(1, 3))
    a = pm[..., 3:4]
    rgb = np.where(a > 1e-6, pm[..., :3] / np.maximum(a, 1e-6), 1.0)
    img = np.concatenate([rgb, a], axis=-1)
    Image.fromarray(np.clip(np.round(img * 255), 0, 255).astype(np.uint8), 'RGBA').save(os.path.join(OUT, f'{name}.png'))
    with open(os.path.join(OUT, f'{name}.png.mcmeta'), 'w') as f:
        f.write('{"texture": {"blur": true, "clamp": true}}\n')


def solid(shape, rgb, alpha):
    out = np.zeros(shape + (4,))
    out[..., 0], out[..., 1], out[..., 2] = rgb
    out[..., 3] = alpha
    return out


def over(top, bottom):
    a = top[..., 3:4] + bottom[..., 3:4] * (1 - top[..., 3:4])
    rgb = (top[..., :3] * top[..., 3:4] + bottom[..., :3] * bottom[..., 3:4] * (1 - top[..., 3:4])) / np.maximum(a, 1e-9)
    return np.concatenate([rgb, a], axis=-1)


def card():
    # 24 x 24 GUI: 10px corners + 4px middle, drawn nine-slice
    W = H = 24; R = 10
    x, y = canvas(W, H)
    d = rrect_sdf(x, y, W, H, R)
    inside = cover(d)
    face = solid(x.shape, (11 / 255, 10 / 255, 18 / 255), 0.82 * inside)
    # hairline: the outermost GUI pixel
    edge = ((d <= 0) & (d > -1)).astype(np.float64)
    hair = solid(x.shape, (1, 1, 1), 0.075 * edge)
    # specular: one GUI pixel, one pixel in from the top, fading out round the corners
    top = ((y >= 1) & (y < 2) & (d <= -0.5)).astype(np.float64)
    fade = np.clip((x - 2) / (R - 2), 0, 1) * np.clip((W - 2 - x) / (R - 2), 0, 1)
    spec = solid(x.shape, (1, 1, 1), 0.16 * top * np.maximum(fade, 0))
    save('card', over(spec, over(hair, face)))


def shadow():
    # 48 x 48 GUI: a 24px rounded box blurred 12px, drawn under the card with 12px of spread
    W = H = 48; S = 12; R = 10
    x, y = canvas(W, H)
    d = rrect_sdf(x - S, y - S, W - 2 * S, H - 2 * S, R)
    a = np.clip(1 - (d + 2) / S, 0, 1) ** 2.2 * 0.55
    save('shadow', solid(x.shape, (0, 0, 0), a))


def rounds():
    W = H = 16; R = 6
    x, y = canvas(W, H)
    d = rrect_sdf(x, y, W, H, R)
    save('round', solid(x.shape, (1, 1, 1), cover(d)))
    save('ring', solid(x.shape, (1, 1, 1), ((d <= 0) & (d > -1)).astype(np.float64)))


def switch():
    x, y = canvas(22, 12)
    save('track', solid(x.shape, (1, 1, 1), cover(rrect_sdf(x, y, 22, 12, 6))))
    # knob: 10 x 10 texture with the 8px circle in the middle and a soft shadow 0.5px below
    x, y = canvas(10, 10)
    r = np.hypot(x - 5, y - 5)
    circle = cover(r - 4)
    sh = np.clip(1 - (np.hypot(x - 5, y - 5.6) - 3.6) / 1.4, 0, 1) * 0.35
    save('knob', over(solid(x.shape, (1, 1, 1), circle), solid(x.shape, (0, 0, 0), sh)))


def hud():
    # the HUD pieces' background: 16 GUI px tall, drawn as three slices (4px caps, the middle
    # stretched), so a whole piece is 3 quads instead of 9
    W, H, R = 12, 16, 4
    x, y = canvas(W, H)
    d = rrect_sdf(x, y, W, H, R)
    face = solid(x.shape, (12 / 255, 10 / 255, 22 / 255), 0.72 * cover(d))
    hair = solid(x.shape, (1, 1, 1), 0.07 * ((d <= 0) & (d > -1)).astype(np.float64))
    top = ((y >= 1) & (y < 2) & (d <= -0.5)).astype(np.float64)
    spec = solid(x.shape, (1, 1, 1), 0.12 * top)
    glass = over(spec, over(hair, face))
    # plus a 4px white block on the right (tinted for the accent line), so a piece stays one texture
    white = solid((glass.shape[0], 4 * T * SS), (1, 1, 1), 1.0)
    save('hud', np.concatenate([glass, white], axis=1))


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    card(); shadow(); rounds(); switch(); hud()
    print('wrote', sorted(f for f in os.listdir(OUT) if f.endswith('.png')))
