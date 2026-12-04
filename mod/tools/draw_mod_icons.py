"""Draws the Voidscar menu's mod icons (one 64x64 PNG per mod) in a flat, outlined style with the
Voidscar palette. Each is drawn at 4x (256px) and scaled down for smooth edges.
Usage: python3 draw_mod_icons.py <out_dir> [preview.png]"""
import math
import os
import sys
from PIL import Image, ImageDraw, ImageFont

S = 256                      # drawing size
INK = (9, 8, 13, 255)
VIOLET, DEEP, LIGHT = (147, 51, 234, 255), (107, 33, 168, 255), (216, 180, 254, 255)
MAGENTA, FROST, GOLD = (192, 38, 211, 255), (226, 232, 240, 255), (251, 191, 36, 255)
TEAL, SKY, SCAR, GREY = (45, 212, 191, 255), (56, 189, 248, 255), (244, 63, 94, 255), (148, 163, 184, 255)
WHITE, DARK = (248, 250, 252, 255), (46, 36, 66, 255)
W = 12                       # outline width at drawing size


def canvas():
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img)


def ell(d, box, fill, outline=INK, w=W):
    d.ellipse(box, fill=fill, outline=outline, width=w)


def rect(d, box, fill, r=16, outline=INK, w=W):
    d.rounded_rectangle(box, r, fill=fill, outline=outline, width=w)


def poly(d, pts, fill, outline=INK, w=W):
    d.polygon(pts, fill=fill)
    if outline: d.line(pts + [pts[0]], fill=outline, width=w, joint='curve')


def line(d, pts, fill=INK, w=W):
    d.line(pts, fill=fill, width=w, joint='curve')


def star(d, cx, cy, r, fill, w=W):
    pts = []
    for i in range(8):
        a = math.pi / 4 * i - math.pi / 2
        rr = r if i % 2 == 0 else r * 0.38
        pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
    poly(d, pts, fill, w=w)


def text(d, xy, s, size, fill=INK):
    try:
        f = ImageFont.truetype('DejaVuSans-Bold.ttf', size)
    except OSError:
        f = ImageFont.load_default()
    d.text(xy, s, font=f, fill=fill, anchor='mm')


ICONS = {}


def icon(name):
    def deco(fn):
        ICONS[name] = fn
        return fn
    return deco


@icon('fps')
def _(d):
    d.pieslice((28, 40, 228, 240), 180, 360, fill=FROST, outline=INK, width=W)
    for i, c in enumerate((TEAL, GOLD, VIOLET)):
        d.arc((52, 64, 204, 216), 180 + i * 60, 240 + i * 60, fill=c, width=22)
    a = math.radians(-35)
    line(d, [(128, 140), (128 + math.cos(a) * 82, 140 + math.sin(a) * 82)], DEEP, 14)
    ell(d, (110, 122, 146, 158), DEEP)
    text(d, (128, 196), 'FPS', 52, FROST)


@icon('cps')
def _(d):
    rect(d, (70, 40, 186, 220), FROST, r=58)
    line(d, [(128, 46), (128, 118)])
    line(d, [(74, 118), (182, 118)])
    d.rounded_rectangle((76, 46, 122, 112), 30, fill=VIOLET)
    for a in (-150, -120, -90):
        r = math.radians(a)
        line(d, [(98 + math.cos(r) * 52, 40 + math.sin(r) * 40 + 30), (98 + math.cos(r) * 76, 40 + math.sin(r) * 58 + 30)], DEEP, 10)


@icon('keys')
def _(d):
    for (x, y, label, on) in ((96, 34, 'W', True), (34, 112, 'A', False), (96, 112, 'S', False), (158, 112, 'D', False)):
        rect(d, (x, y, x + 64, y + 64), VIOLET if on else FROST, r=14)
        text(d, (x + 32, y + 30), label, 40, INK)
    rect(d, (34, 190, 222, 222), MAGENTA, r=12)


@icon('coords')
def _(d):
    poly(d, [(128, 236), (60, 120), (196, 120)], VIOLET)
    ell(d, (52, 30, 204, 182), VIOLET)
    d.polygon([(128, 228), (70, 130), (186, 130)], fill=VIOLET)
    ell(d, (98, 76, 158, 136), FROST)


@icon('armour')
def _(d):
    pts = [(56, 44), (100, 44), (128, 70), (156, 44), (200, 44), (236, 92), (200, 116), (196, 220), (60, 220), (56, 116), (20, 92)]
    poly(d, pts, SKY)
    line(d, [(128, 70), (128, 210)], (90, 150, 210, 255), 10)
    star(d, 128, 140, 30, VIOLET, w=8)


@icon('ping')
def _(d):
    for i, h in enumerate((50, 90, 130, 170)):
        x = 40 + i * 46
        rect(d, (x, 220 - h, x + 34, 220), TEAL if i < 3 else FROST, r=8)


@icon('clock')
def _(d):
    ell(d, (28, 28, 228, 228), FROST)
    for i in range(12):
        a = math.radians(i * 30)
        line(d, [(128 + math.cos(a) * 84, 128 + math.sin(a) * 84), (128 + math.cos(a) * 94, 128 + math.sin(a) * 94)], DARK, 8)
    line(d, [(128, 128), (128, 66)], INK, 14)
    line(d, [(128, 128), (176, 150)], VIOLET, 14)
    ell(d, (116, 116, 140, 140), VIOLET)


@icon('nowplaying')
def _(d):
    poly(d, [(98, 60), (210, 32), (210, 70), (98, 98)], VIOLET)
    line(d, [(98, 60), (98, 186)], INK, 16)
    line(d, [(210, 32), (210, 158)], INK, 16)
    ell(d, (40, 160, 108, 216), VIOLET)
    ell(d, (152, 132, 220, 188), VIOLET)


@icon('effects')
def _(d):
    rect(d, (104, 26, 152, 70), FROST, r=8)
    ell(d, (48, 70, 208, 230), FROST)
    d.chord((60, 82, 196, 218), 10, 170, fill=VIOLET)
    ell(d, (48, 70, 208, 230), None)
    for (x, y, r) in ((100, 150, 10), (140, 172, 14), (124, 124, 7)):
        d.ellipse((x - r, y - r, x + r, y + r), fill=LIGHT)


@icon('direction')
def _(d):
    ell(d, (24, 24, 232, 232), FROST)
    poly(d, [(128, 40), (154, 128), (102, 128)], SCAR, w=8)
    poly(d, [(128, 216), (154, 128), (102, 128)], GREY, w=8)
    ell(d, (114, 114, 142, 142), INK)
    text(d, (128, 22 + 4), '', 10)


@icon('day')
def _(d):
    for i in range(8):
        a = math.radians(i * 45)
        line(d, [(128 + math.cos(a) * 82, 128 + math.sin(a) * 82), (128 + math.cos(a) * 112, 128 + math.sin(a) * 112)], GOLD, 18)
    ell(d, (58, 58, 198, 198), GOLD)
    text(d, (128, 132), '7', 72)


@icon('server')
def _(d):
    for i in range(3):
        y = 36 + i * 64
        rect(d, (40, y, 216, y + 52), MAGENTA if i != 1 else VIOLET, r=10)
        ell(d, (60, y + 16, 80, y + 36), TEAL, w=6)
        line(d, [(108, y + 26), (196, y + 26)], DARK, 8)


@icon('speed')
def _(d):
    for i, y in enumerate((80, 128, 176)):
        line(d, [(24 + i * 10, y), (110 + i * 10, y)], SKY, 16)
    poly(d, [(120, 40), (232, 128), (120, 216), (140, 128)], VIOLET)


@icon('items')
def _(d):
    rect(d, (36, 64, 220, 222), (196, 140, 96, 255), r=22)
    rect(d, (78, 30, 178, 80), (176, 120, 80, 255), r=20)
    rect(d, (60, 120, 196, 170), (160, 104, 66, 255), r=10)
    ell(d, (110, 128, 146, 162), GOLD, w=6)
    text(d, (190, 200), '3', 56, WHITE)


@icon('reach')
def _(d):
    line(d, [(40, 210), (150, 100)], INK, 30)
    line(d, [(40, 210), (150, 100)], SKY, 14)
    poly(d, [(150, 70), (200, 56), (186, 106)], SKY, w=8)
    line(d, [(36, 236), (220, 236)], VIOLET, 10)
    for x in (36, 220):
        line(d, [(x, 222), (x, 248)], VIOLET, 10)


@icon('combo')
def _(d):
    poly(d, [(128, 20), (172, 92), (214, 70), (196, 170), (128, 234), (60, 170), (42, 70), (84, 92)], VIOLET)
    poly(d, [(128, 92), (156, 140), (128, 196), (100, 140)], GOLD, w=8)
    text(d, (128, 150), '', 10)


@icon('memory')
def _(d):
    rect(d, (24, 76, 232, 168), TEAL, r=10)
    for i in range(4):
        rect(d, (44 + i * 46, 96, 78 + i * 46, 136), DARK, r=6, w=6)
    for i in range(9):
        line(d, [(40 + i * 22, 168), (40 + i * 22, 196)], GOLD, 10)


@icon('stopwatch')
def _(d):
    rect(d, (108, 18, 148, 46), VIOLET, r=6)
    ell(d, (34, 44, 222, 232), FROST)
    d.pieslice((60, 70, 196, 206), -90, 40, fill=LIGHT)
    line(d, [(128, 138), (128, 82)], INK, 14)
    line(d, [(128, 138), (166, 166)], VIOLET, 12)


@icon('packs')
def _(d):
    rect(d, (76, 30, 220, 174), MAGENTA, r=14)
    rect(d, (54, 56, 198, 200), SKY, r=14)
    rect(d, (32, 82, 176, 226), FROST, r=14)
    poly(d, [(50, 210), (96, 150), (124, 186), (146, 162), (162, 210)], TEAL, w=8)
    ell(d, (124, 100, 154, 130), GOLD, w=6)


@icon('saturation')
def _(d):
    ell(d, (34, 34, 170, 170), (196, 120, 80, 255))
    line(d, [(140, 140), (204, 204)], FROST, 26)
    ell(d, (192, 186, 230, 224), FROST)
    ell(d, (196, 210, 236, 248), FROST)
    star(d, 190, 70, 44, GOLD)


@icon('crosshair')
def _(d):
    ell(d, (48, 48, 208, 208), None, VIOLET, 14)
    for (a, b) in (((128, 20), (128, 92)), ((128, 164), (128, 236)), ((20, 128), (92, 128)), ((164, 128), (236, 128))):
        line(d, [a, b], INK, 22)
        line(d, [a, b], VIOLET, 10)
    ell(d, (116, 116, 140, 140), VIOLET)


@icon('scoreboard')
def _(d):
    rect(d, (40, 26, 216, 230), DARK, r=12)
    line(d, [(64, 64), (192, 64)], VIOLET, 14)
    for i, w in enumerate((100, 80, 110)):
        y = 108 + i * 38
        line(d, [(64, y), (64 + w, y)], FROST, 12)
        line(d, [(184, y), (196, y)], SCAR, 12)


@icon('bossbar')
def _(d):
    ell(d, (60, 30, 196, 160), FROST)
    poly(d, [(64, 70), (34, 20), (96, 46)], FROST, w=8)
    poly(d, [(192, 70), (222, 20), (160, 46)], FROST, w=8)
    ell(d, (88, 78, 120, 110), INK)
    ell(d, (136, 78, 168, 110), INK)
    rect(d, (24, 186, 232, 222), DARK, r=8)
    d.rounded_rectangle((32, 194, 160, 214), 6, fill=VIOLET)


@icon('fullbright')
def _(d):
    ell(d, (58, 24, 198, 164), GOLD)
    rect(d, (92, 154, 164, 214), GREY, r=8)
    line(d, [(96, 176), (160, 176)], DARK, 8)
    line(d, [(96, 196), (160, 196)], DARK, 8)
    for a in (-150, -120, -60, -30):
        r = math.radians(a)
        line(d, [(128 + math.cos(r) * 92, 94 + math.sin(r) * 92), (128 + math.cos(r) * 116, 94 + math.sin(r) * 116)], GOLD, 12)


@icon('time')
def _(d):
    ell(d, (28, 28, 228, 228), SKY)
    d.pieslice((28, 28, 228, 228), 90, 270, fill=DARK)
    ell(d, (28, 28, 228, 228), None)
    ell(d, (148, 84, 204, 140), GOLD, w=8)
    ell(d, (56, 96, 104, 144), FROST, w=8)
    d.ellipse((74, 92, 118, 136), fill=DARK)


@icon('weather')
def _(d):
    for i in range(8):
        a = math.radians(i * 45)
        line(d, [(150 + math.cos(a) * 54, 90 + math.sin(a) * 54), (150 + math.cos(a) * 76, 90 + math.sin(a) * 76)], GOLD, 12)
    ell(d, (106, 46, 194, 134), GOLD)
    d.rounded_rectangle((30, 120, 200, 210), 44, fill=FROST, outline=INK, width=W)
    ell(d, (60, 92, 140, 172), FROST)
    d.rectangle((44, 150, 186, 196), fill=FROST)


@icon('nohurtcam')
def _(d):
    rect(d, (28, 74, 228, 214), MAGENTA, r=20)
    rect(d, (88, 44, 168, 80), MAGENTA, r=10)
    ell(d, (84, 98, 172, 186), FROST)
    poly(d, [(128, 172), (102, 144), (110, 122), (128, 132), (146, 122), (154, 144)], VIOLET, w=6)


@icon('particles')
def _(d):
    star(d, 100, 110, 76, VIOLET)
    star(d, 190, 62, 40, GOLD)
    star(d, 186, 186, 34, MAGENTA)
    star(d, 56, 210, 24, SKY)


@icon('snaplook')
def _(d):
    d.ellipse((24, 70, 232, 186), fill=FROST, outline=INK, width=W)
    ell(d, (88, 78, 168, 178), VIOLET)
    ell(d, (114, 106, 142, 150), INK)
    d.arc((40, 20, 216, 236), 200, 340, fill=DEEP, width=14)
    poly(d, [(196, 52), (232, 64), (204, 92)], DEEP, w=6)


@icon('sneak')
def _(d):
    poly(d, [(60, 96), (130, 96), (140, 150), (220, 176), (220, 214), (52, 214)], (150, 100, 70, 255))
    rect(d, (52, 196, 222, 222), FROST, r=8)
    for i in range(3):
        line(d, [(40 + i * 18, 40 + i * 6), (64 + i * 18, 60 + i * 6)], MAGENTA, 10)


@icon('sprint')
def _(d):
    poly(d, [(70, 80), (140, 80), (148, 140), (226, 166), (226, 206), (62, 206)], VIOLET)
    rect(d, (60, 190, 228, 218), FROST, r=8)
    for y in (100, 136, 172):
        line(d, [(18, y), (54, y)], SKY, 12)


@icon('zoom')
def _(d):
    line(d, [(150, 150), (224, 224)], INK, 40)
    line(d, [(150, 150), (220, 220)], VIOLET, 24)
    ell(d, (28, 28, 172, 172), SKY)
    d.arc((52, 52, 148, 148), 200, 260, fill=WHITE, width=12)


# ---- batch 2
@icon('freelook')
def _(d):
    d.arc((28, 28, 228, 228), 30, 330, fill=VIOLET, width=18)
    poly(d, [(206, 50), (236, 92), (190, 94)], VIOLET, w=6)
    d.ellipse((70, 96, 186, 160), fill=FROST, outline=INK, width=W)
    ell(d, (110, 104, 146, 152), INK)


@icon('minimap')
def _(d):
    rect(d, (30, 30, 226, 226), (96, 170, 96, 255), r=18)
    d.polygon([(40, 150), (100, 120), (150, 170), (216, 140), (216, 216), (40, 216)], fill=SKY)
    d.rectangle((60, 54, 100, 94), fill=(150, 110, 70, 255))
    rect(d, (30, 30, 226, 226), None, r=18)
    poly(d, [(128, 92), (152, 156), (128, 142), (104, 156)], VIOLET, w=8)


@icon('waypoints')
def _(d):
    line(d, [(72, 30), (72, 230)], INK, 18)
    poly(d, [(80, 36), (210, 64), (80, 120)], VIOLET)
    ell(d, (40, 210, 104, 240), MAGENTA, w=8)


@icon('outline')
def _(d):
    poly(d, [(128, 30), (220, 76), (128, 122), (36, 76)], None, VIOLET, 14)
    line(d, [(36, 76), (36, 178), (128, 226), (220, 178), (220, 76)], VIOLET, 14)
    line(d, [(128, 122), (128, 226)], VIOLET, 14)


@icon('hitcolor')
def _(d):
    poly(d, [(128, 220), (40, 128), (44, 74), (88, 46), (128, 80), (168, 46), (212, 74), (216, 128)], SCAR)
    line(d, [(30, 226), (226, 30)], INK, 26)
    line(d, [(36, 220), (220, 36)], FROST, 12)


# ---- built-in add-ons
@icon('shulker')
def _(d):
    rect(d, (36, 104, 220, 222), MAGENTA, r=14)
    poly(d, [(30, 70), (226, 52), (232, 104), (36, 116)], (170, 120, 230, 255))
    rect(d, (106, 140, 150, 176), FROST, r=8, w=8)
    for x, y, c in ((70, 26, VIOLET), (128, 14, GOLD), (184, 22, TEAL)):
        rect(d, (x - 16, y, x + 16, y + 32), c, r=6, w=8)


@icon('mousetweaks')
def _(d):
    rect(d, (78, 50, 178, 222), FROST, r=50)
    line(d, [(128, 56), (128, 110)])
    line(d, [(82, 110), (174, 110)])
    rect(d, (116, 70, 140, 102), VIOLET, r=10, w=8)
    poly(d, [(36, 70), (60, 40), (60, 100)], SKY, w=8)
    poly(d, [(220, 70), (196, 40), (196, 100)], SKY, w=8)


@icon('dynamicfps')
def _(d):
    rect(d, (28, 64, 228, 196), DARK, r=14)
    d.rectangle((96, 196, 160, 220), fill=INK)
    rect(d, (70, 214, 186, 232), GREY, r=6, w=8)
    ell(d, (88, 92, 156, 160), GOLD, w=8)
    ell(d, (110, 84, 170, 144), DARK, outline=None, w=0)
    text(d, (190, 46), 'z', 52, MAGENTA)
    text(d, (218, 18), 'z', 36, MAGENTA)



def gradient_disc(img, box, top, bottom):
    """A disc filled with a top-to-bottom gradient (outline drawn separately)."""
    x0, y0, x1, y1 = box
    grad = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grad)
    for y in range(y0, y1 + 1):
        k = (y - y0) / max(1, y1 - y0)
        c = tuple(round(top[i] + (bottom[i] - top[i]) * k) for i in range(3)) + (255,)
        gd.line([(x0, y), (x1, y)], fill=c)
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).ellipse(box, fill=255)
    img.paste(grad, (0, 0), mask)


def petal(d, cx, cy, size, angle, fill):
    a = math.radians(angle)
    pts = []
    for i in range(24):
        t = math.pi * 2 * i / 24
        # a teardrop: round at one end, pointed at the other
        r = size * (0.55 + 0.45 * math.cos(t))
        x, y = math.cos(t) * r, math.sin(t) * r * 0.62
        pts.append((cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a)))
    poly(d, pts, fill, w=10)


@icon('sky')
def _(d):
    img = d._image
    gradient_disc(img, (28, 28, 228, 228), (120, 96, 220), (255, 196, 222))
    d.ellipse((28, 28, 228, 228), outline=INK, width=W)
    ell(d, (64, 58, 128, 122), GOLD, w=8)
    d.ellipse((84, 50, 144, 110), fill=(130, 104, 222, 255))
    star(d, 168, 82, 26, FROST, w=7)
    star(d, 190, 144, 15, FROST, w=5)
    star(d, 104, 170, 11, FROST, w=4)


@icon('ambience')
def _(d):
    petal(d, 92, 86, 96, 35, VIOLET)
    petal(d, 182, 140, 80, -30, LIGHT)
    petal(d, 88, 196, 70, 75, DEEP)
    star(d, 200, 44, 24, GOLD, w=7)


@icon('mist')
def _(d):
    d.pieslice((20, 120, 236, 330), 180, 360, fill=MAGENTA, outline=INK, width=W)
    for (x0, x1, y, c) in ((34, 170, 70, FROST), (86, 222, 116, LIGHT), (44, 196, 162, FROST)):
        d.rounded_rectangle((x0, y, x1, y + 30), 15, fill=c, outline=INK, width=10)


@icon('softfocus')
def _(d):
    for (box, c) in (((150, 24, 226, 100), (255, 208, 230, 200)), ((176, 150, 236, 210), (200, 155, 255, 200))):
        d.ellipse(box, fill=c)
    ell(d, (30, 44, 200, 214), MAGENTA)
    ell(d, (64, 78, 166, 180), DARK, w=10)
    d.ellipse((86, 98, 120, 132), fill=FROST)
    d.arc((44, 58, 186, 200), 200, 250, fill=FROST, width=10)


@icon('landing')
def _(d):
    d.ellipse((24, 150, 232, 230), fill=(255, 208, 230, 255), outline=INK, width=W)
    d.ellipse((70, 168, 186, 212), fill=(255, 126, 182, 255), outline=INK, width=8)
    poly(d, [(110, 24), (146, 24), (146, 96), (176, 96), (128, 150), (80, 96), (110, 96)], GOLD, w=10)


@icon('afterglow')
def _(d):
    heart = [(96, 218), (34, 156), (34, 112), (58, 88), (96, 98), (134, 88), (158, 112), (158, 156)]
    poly(d, heart, VIOLET)
    star(d, 186, 72, 30, GOLD, w=8)
    star(d, 214, 150, 16, LIGHT, w=6)
    star(d, 140, 34, 14, MAGENTA, w=5)
    for (x, y, r) in ((178, 118, 7), (160, 178, 6), (208, 30, 6)):
        d.ellipse((x - r, y - r, x + r, y + r), fill=FROST)


def main(out, preview=None):
    os.makedirs(out, exist_ok=True)
    tiles = []
    for name, fn in ICONS.items():
        img, d = canvas()
        fn(d)
        small = img.resize((64, 64), Image.LANCZOS)
        small.save(os.path.join(out, name + '.png'), optimize=True)
        with open(os.path.join(out, name + '.png.mcmeta'), 'w') as f:
            f.write('{"texture": {"blur": true}}\n')
        tiles.append((name, small))
    if preview:
        cols = 8
        rows = (len(tiles) + cols - 1) // cols
        sheet = Image.new('RGBA', (cols * 80, rows * 80), (44, 22, 56, 255))
        for i, (name, t) in enumerate(tiles):
            sheet.alpha_composite(t, ((i % cols) * 80 + 8, (i // cols) * 80 + 8))
        sheet.save(preview)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
