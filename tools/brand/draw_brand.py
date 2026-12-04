"""Draws the Voidscar mark: a violet-to-magenta void shard on deep void, torn by a crimson scar.
Writes every size the apps use. Usage: python3 tools/brand/draw_brand.py  (from the repo root)"""
import math
from PIL import Image, ImageDraw, ImageFilter, ImageChops

BASE = (9, 8, 13)
VIOLET, MAGENTA, SCAR = (147, 51, 234), (192, 38, 211), (244, 63, 94)
EDGE = (168, 85, 247)
S = 1024  # drawing size


def gradient(size, a, b):
    """A diagonal gradient from a (top left) to b (bottom right)."""
    g = Image.new('RGB', (size, size))
    px = g.load()
    for y in range(size):
        for x in range(size):
            k = (x + y) / (2 * (size - 1))
            px[x, y] = tuple(round(a[i] + (b[i] - a[i]) * k) for i in range(3))
    return g


def mask(draw_fn, blur=0):
    m = Image.new('L', (S, S), 0)
    draw_fn(ImageDraw.Draw(m))
    return m.filter(ImageFilter.GaussianBlur(blur)) if blur else m


def mark(tile=True):
    """The full-size mark. tile=True draws the dark rounded tile behind it (app icons)."""
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    if tile:
        bg = Image.new('RGBA', (S, S), BASE + (255,))
        # a faint violet glow rising from the bottom of the tile
        glow = Image.new('L', (S, S), 0)
        ImageDraw.Draw(glow).ellipse((S * 0.1, S * 0.45, S * 0.9, S * 1.25), fill=90)
        glow = glow.filter(ImageFilter.GaussianBlur(S * 0.12))
        bg = Image.composite(Image.new('RGBA', (S, S), VIOLET + (255,)), bg, glow)
        tm = mask(lambda d: d.rounded_rectangle((0, 0, S - 1, S - 1), radius=int(S * 0.22), fill=255))
        img.paste(bg, (0, 0), tm)
        rim = mask(lambda d: d.rounded_rectangle((6, 6, S - 7, S - 7), radius=int(S * 0.215), outline=255, width=5))
        img = Image.composite(Image.new('RGBA', (S, S), EDGE + (70,)), img, rim)

    c = S / 2
    shard = [(c, S * 0.13), (S * 0.75, c * 0.98), (c, S * 0.87), (S * 0.25, c * 1.02)]
    # outer glow of the shard
    halo = mask(lambda d: d.polygon(shard, fill=255), blur=S * 0.05)
    img = Image.composite(Image.new('RGBA', (S, S), MAGENTA + (255,)), img, halo.point(lambda v: v * 0.55))
    body = mask(lambda d: d.polygon(shard, fill=255))
    img.paste(gradient(S, VIOLET, MAGENTA).convert('RGBA'), (0, 0), body)
    # a lit facet on the upper left
    facet = [(c, S * 0.13), (c, c), (S * 0.25, c * 1.02)]
    fm = mask(lambda d: d.polygon(facet, fill=255))
    img = Image.composite(Image.new('RGBA', (S, S), (255, 255, 255, 255)), img, fm.point(lambda v: v * 0.16))
    # the core: a dark void eye in the middle
    core = [(c, S * 0.36), (S * 0.585, c), (c, S * 0.64), (S * 0.415, c)]
    img.paste(Image.new('RGBA', (S, S), BASE + (255,)), (0, 0), mask(lambda d: d.polygon(core, fill=255)))
    inner = [(c, S * 0.43), (S * 0.535, c), (c, S * 0.57), (S * 0.465, c)]
    img.paste(Image.new('RGBA', (S, S), (233, 213, 255, 255)), (0, 0), mask(lambda d: d.polygon(inner, fill=255)))

    # the scar: a tapered crimson slash across the shard (thick in the middle, sharp at both ends),
    # with a slight jag where it tears, and a white-hot core
    def slash(width):
        path = [(0.30, 0.74), (0.45, 0.555), (0.49, 0.565), (0.70, 0.27)]
        lens = [0]
        for a, b in zip(path, path[1:]):
            lens.append(lens[-1] + math.dist(a, b))
        left, right = [], []
        n = 40
        for k in range(n + 1):
            d = lens[-1] * k / n
            seg = max(i for i in range(len(path) - 1) if lens[i] <= d) if d < lens[-1] else len(path) - 2
            a, b = path[seg], path[seg + 1]
            f = (d - lens[seg]) / (lens[seg + 1] - lens[seg])
            x, y = a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f
            dx, dy = (b[0] - a[0]), (b[1] - a[1])
            l = math.hypot(dx, dy)
            nx, ny = -dy / l, dx / l
            w = width * math.sin(math.pi * k / n) ** 0.7
            left.append(((x + nx * w) * S, (y + ny * w) * S))
            right.append(((x - nx * w) * S, (y - ny * w) * S))
        return left + right[::-1]
    sg = mask(lambda d: d.polygon(slash(0.05), fill=255), blur=S * 0.03)
    img = Image.composite(Image.new('RGBA', (S, S), SCAR + (255,)), img, sg.point(lambda v: v * 0.85))
    img = Image.composite(Image.new('RGBA', (S, S), SCAR + (255,)), img, mask(lambda d: d.polygon(slash(0.026), fill=255)))
    img = Image.composite(Image.new('RGBA', (S, S), (255, 228, 236, 255)), img, mask(lambda d: d.polygon(slash(0.009), fill=255)))
    return img


def save(img, path, size):
    img.resize((size, size), Image.LANCZOS).save(path)
    print('wrote', path, size)


if __name__ == '__main__':
    tile = mark(True)
    bare = mark(False)
    save(tile, 'build/icon.png', 512)
    save(tile, 'src/renderer/assets/icon.png', 256)
    save(bare, 'src/renderer/assets/logo.png', 256)
    save(tile, 'mod/src/main/resources/assets/voidscar/icon.png', 128)
    save(bare, 'docs/logo.png', 256)
    save(tile, 'docs/favicon.png', 64)
