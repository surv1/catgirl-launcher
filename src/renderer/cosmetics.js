/* Voidscar Launcher – Cosmetics page with a live front/back/side preview.
   The shapes and animations match the in-game mod (CosmeticsLayer.java). */

const COS_ITEMS = [
  { id: 'horns', name: 'Void Horns', icon: '◆', colors: [['color', 'Horn'], ['tip', 'Glow']], styles: [['swept', 'Swept'], ['ram', 'Ram']] },
  { id: 'cloak', name: 'Rift Cloak', icon: '▼', colors: [['color', 'Cloth'], ['trim', 'Rift']], styles: [['rift', 'Rift seam'], ['sigil', 'Sigil'], ['scar', 'Scar'], ['plain', 'Plain'], ['scarf', 'Scarf']] },
  { id: 'crown', name: 'Floating Crown', icon: '♛', colors: [['color', 'Colour']], styles: [['crown', 'Crown'], ['halo', 'Halo']] },
  { id: 'wings', name: 'Abyssal Wings', icon: '⟁', colors: [['color', 'Colour']], styles: [['seraph', 'Seraph'], ['fallen', 'Fallen']] },
  { id: 'aura', name: 'Void Aura', icon: '✦', hint: 'Glows round you, even in the dark.', colors: [['color', 'Glow'], ['accent', 'Accent']], styles: [['orbit', 'Orbit'], ['embers', 'Embers'], ['rift', 'Rift']] },
];
const COS_DEFAULTS = {
  horns: { on: false, color: '#1a1524', style: 'swept', tip: '#c026d3' },
  cloak: { on: false, color: '#12101a', style: 'rift', trim: '#9333ea' },
  crown: { on: false, color: '#c4b5fd', style: 'crown' },
  wings: { on: false, color: '#2e2442', style: 'seraph' },
  aura: { on: false, color: '#9333ea', style: 'orbit', accent: '#f43f5e' },
};
const VOID_PRESETS = ['#9333ea', '#c026d3', '#f43f5e', '#a855f7', '#c4b5fd', '#f8fafc', '#12101a', '#1a1524'];
const PRESETS = {
  horns: ['#1a1524', '#09080d', '#2e2442', '#f8fafc', '#7f1d1d', '#4c1d95'],
  'horns.tip': ['#c026d3', '#9333ea', '#f43f5e', '#38bdf8', '#f8fafc', '#fbbf24'],
  cloak: ['#12101a', '#09080d', '#2e2442', '#4c1d95', '#7f1d1d', '#f8fafc'],
  'cloak.trim': ['#9333ea', '#c026d3', '#f43f5e', '#38bdf8', '#f8fafc', '#fbbf24'],
  crown: ['#c4b5fd', '#f8fafc', '#fbbf24', '#f43f5e', '#9333ea', '#38bdf8'],
  wings: ['#2e2442', '#09080d', '#f8fafc', '#c4b5fd', '#4c1d95', '#7f1d1d'],
};
const SCAR = '#f43f5e';

const cos = { view2: 'back', items: structuredClone(COS_DEFAULTS), skin: null, variant: 'classic', loaded: false, dirty: false, anim: 0, saving: false };

/* ---------- shared shape maths (model pixels, y points down, -x is the player's right, -z the front) ---------- */
const mmul = (a, b) => a.map((r) => [0, 1, 2].map((j) => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]));
const rx = (a) => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const ry = (a) => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(f >= 1 ? v + (255 - v) * (f - 1) : v * f));
  return '#' + c.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
}

/* ---------- drawing: a front view and a side view (the player's right side) ---------- */
const S = 14;                      // canvas pixels per skin pixel
const GRID = [30, 40];             // canvas size in skin pixels
const NECK = 15;                   // y of the neck on the grid
const VIEW = {
  front: { cx: 15, at: ([x, y]) => [15 + x, NECK + y] },
  side: { cx: 19, at: ([, y, z]) => [19 - z, NECK + y] },
  back: { cx: 15, at: ([x, y]) => [15 - x, NECK + y] },
};

// [sx, sy, w, h, dx, dy, mirror] with dx/dy in grid pixels from the view's centre line / the neck
function skinParts(img, variant, view) {
  const modern = img.height >= 64;
  const aw = variant === 'slim' ? 3 : 4;
  if (view === 'side') {
    return [
      [0, 20, 4, 12, -2, 12], [16, 20, 4, 12, -2, 0],
      ...(modern ? [[0, 36, 4, 12, -2, 12], [16, 36, 4, 12, -2, 0]] : []),
      [40, 20, 4, 12, -2, 0], ...(modern ? [[40, 36, 4, 12, -2, 0]] : []),
      [0, 8, 8, 8, -4, -8], [32, 8, 8, 8, -4, -8],
    ];
  }
  if (view === 'back') {
    const rBack = 48 + aw, lBack = 40 + aw; // x of the back of each arm on the skin (rows 20 and 52)
    return [
      [12, 20, 4, 12, 0, 12], modern ? [28, 52, 4, 12, -4, 12] : [12, 20, 4, 12, -4, 12, 1],
      [32, 20, 8, 12, -4, 0],
      [rBack, 20, aw, 12, 4, 0], modern ? [lBack, 52, aw, 12, -4 - aw, 0] : [rBack, 20, aw, 12, -4 - aw, 0, 1],
      [24, 8, 8, 8, -4, -8],
      ...(modern ? [[12, 36, 4, 12, 0, 12], [12, 52, 4, 12, -4, 12], [32, 36, 8, 12, -4, 0], [rBack, 36, aw, 12, 4, 0], [lBack + 16, 52, aw, 12, -4 - aw, 0]] : []),
      [56, 8, 8, 8, -4, -8],
    ];
  }
  return [
    [4, 20, 4, 12, -4, 12], modern ? [20, 52, 4, 12, 0, 12] : [4, 20, 4, 12, 0, 12, 1],
    [20, 20, 8, 12, -4, 0],
    [44, 20, aw, 12, -4 - aw, 0], modern ? [36, 52, aw, 12, 4, 0] : [44, 20, aw, 12, 4, 0, 1],
    [8, 8, 8, 8, -4, -8],
    ...(modern ? [[4, 36, 4, 12, -4, 12], [4, 52, 4, 12, 0, 12], [20, 36, 8, 12, -4, 0], [44, 36, aw, 12, -4 - aw, 0], [52, 52, aw, 12, 4, 0]] : []),
    [40, 8, 8, 8, -4, -8],
  ];
}

function drawSkin(ctx, img, variant, view) {
  const cx = VIEW[view].cx;
  if (!img) {
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    const boxes = view === 'side' ? [[-4, -8, 8, 8], [-2, 0, 4, 24]] : [[-4, -8, 8, 8], [-8, 0, 16, 12], [-4, 12, 8, 12]];
    for (const [x, y, w, h] of boxes) ctx.fillRect((cx + x) * S, (NECK + y) * S, w * S, h * S);
    return;
  }
  ctx.imageSmoothingEnabled = false;
  for (const [sx, sy, w, h, dx, dy, mirror] of skinParts(img, variant, view)) {
    const x = (cx + dx) * S, y = (NECK + dy) * S;
    if (!mirror) { ctx.drawImage(img, sx, sy, w, h, x, y, w * S, h * S); continue; }
    ctx.save(); ctx.translate(x + w * S, y); ctx.scale(-1, 1); ctx.drawImage(img, sx, sy, w, h, 0, 0, w * S, h * S); ctx.restore();
  }
}

function poly(ctx, view, pts3, fill) {
  ctx.beginPath();
  pts3.forEach((p, i) => { const [x, y] = VIEW[view].at(p); i ? ctx.lineTo(x * S, y * S) : ctx.moveTo(x * S, y * S); });
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}
const at3 = (pts2, z) => pts2.map(([x, y]) => [x, y, z]);

/* ---------- 3D shapes ---------- */
// A tiny copy of Minecraft's PoseStack.Pose: every call works in the current local space,
// exactly like the mod, so the preview and the game share the same numbers.
class Pose {
  constructor(m = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], o = [0, 0, 0]) { this.m = m; this.o = o; }
  copy() { return new Pose(this.m.map((r) => [...r]), [...this.o]); }
  apply([x, y, z]) { const m = this.m; return [this.o[0] + m[0][0] * x + m[0][1] * y + m[0][2] * z, this.o[1] + m[1][0] * x + m[1][1] * y + m[1][2] * z, this.o[2] + m[2][0] * x + m[2][1] * y + m[2][2] * z]; }
  translate(x, y, z) { this.o = this.apply([x, y, z]); return this; }
  rotate(r) { this.m = mmul(this.m, r); return this; }
  rotateAround(r, x, y, z) { return this.translate(x, y, z).rotate(r).translate(-x, -y, -z); }
  scale(k) { this.m = this.m.map((r) => r.map((v) => v * k)); return this; }
}
const rz = (a) => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];

// Collects coloured faces in model space.
class Faces {
  constructor() { this.list = []; this.p = new Pose(); this.bend = null; }
  face(color, pts, glow = false) { this.list.push({ color, layer: this.layer || 0, pts: pts.map((q) => this.p.apply(this.bend ? this.bend(q) : q)), glow }); }
  boxY(color, x0, y0, z0, x1, y1, z1, n) { for (let i = 0; i < n; i++) this.box(color, x0, y0 + ((y1 - y0) * i) / n, z0, x1, y0 + ((y1 - y0) * (i + 1)) / n, z1); }
  box(color, x0, y0, z0, x1, y1, z1, glow) {
    const c = (x, y, z) => [x, y, z];
    const [a, b, cc, d, e, f, g, h] = [c(x0, y0, z0), c(x1, y0, z0), c(x1, y1, z0), c(x0, y1, z0), c(x0, y0, z1), c(x1, y0, z1), c(x1, y1, z1), c(x0, y1, z1)];
    for (const q of [[a, b, cc, d], [e, f, g, h], [a, b, f, e], [d, cc, g, h], [a, d, h, e], [b, cc, g, f]]) this.face(color, q, glow);
  }
  slab(color, poly, z0, z1, glow) { // a flat shape (x/y) with a little thickness
    this.face(color, poly.map(([x, y]) => [x, y, z0]), glow);
    this.face(color, poly.map(([x, y]) => [x, y, z1]), glow);
  }
}

/* ---------- the cosmetics, as 3D faces (same numbers as CosmeticsLayer.java) ---------- */
const WING = {
  seraphArm: [[0, -0.6], [7.2, -5.8], [7.6, -4.6], [0, 0.8]],
  feathers: [3.5, 4.5, 5.5, 6.2, 6.5, 6.0],
  fallenBone: [[0, -0.4], [7.5, -6.4], [8.0, -5.6], [0, 0.6]],
  claw: [[7.3, -6.0], [8.3, -6.2], [8.4, -8.0]],
  wrist: [7.7, -5.9],
  fingers: [[9.6, 1.6], [6.5, 3.5], [3.5, 4.5]],
};
function featherPoly(k) {
  const t = k / 5, a = [0.6 + 6.6 * t, 0.3 - 5.3 * t], L = WING.feathers[k];
  const d = [0.287, 0.958]; // (0.3, 1) normalised: feathers hang down and a little out
  return [[a[0] - 0.75, a[1]], [a[0] + 0.75, a[1]], [a[0] + 0.75 + d[0] * L * 0.85, a[1] + d[1] * L * 0.85], [a[0] + d[0] * L, a[1] + d[1] * L], [a[0] - 0.75 + d[0] * L * 0.85, a[1] + d[1] * L * 0.85]];
}
function boneQuad([ax, ay], [bx, by], w0, w1) {
  const l = Math.hypot(bx - ax, by - ay), px = -(by - ay) / l, py = (bx - ax) / l;
  return [[ax + px * w0, ay + py * w0], [bx + px * w1, by + py * w1], [bx - px * w1, by - py * w1], [ax - px * w0, ay - py * w0]];
}
const flap = (t, style) => (style === 'fallen' ? Math.sin(t * 0.09) * 0.12 : Math.sin(t * 0.12) * 0.15);

// Abyssal Wings: Seraph = layered feathers with a bright edge, Fallen = torn membrane with crimson veins.
function wingFaces(F, it, t) {
  for (const s of [-1, 1]) {
    const saved = F.p.copy();
    F.p.translate(s * 1.5, 2.5, 2.1).rotate(ry(-s * (0.4 + flap(t, it.style)))).scale(1.5);
    const m = (poly) => poly.map(([u, v]) => [s * u, v]);
    if (it.style === 'fallen') {
      const mem = shade(it.color, 0.7);
      for (const f of [[[0, 0.6], WING.wrist, WING.fingers[2]], [WING.wrist, WING.fingers[1], WING.fingers[2]], [WING.wrist, WING.fingers[0], WING.fingers[1]]]) F.slab(mem, m(f), -0.1, 0.1);
      for (const f of WING.fingers) {
        F.slab(it.color, m(boneQuad(WING.wrist, f, 0.3, 0.15)), -0.2, 0.2);
        F.slab(SCAR, m(boneQuad(WING.wrist, f, 0.07, 0.04)), -0.22, 0.22, true);
      }
      F.slab(it.color, m(WING.fallenBone), -0.25, 0.25);
      F.slab(SCAR, m(WING.claw), -0.2, 0.2, true);
    } else {
      for (let k = 5; k >= 0; k--) F.slab(k % 2 ? shade(it.color, 0.86) : it.color, m(featherPoly(k)), -0.2 + k * 0.03, 0.2 + k * 0.03);
      F.slab(it.color, m(WING.seraphArm), -0.3, 0.3);
      F.slab(shade(it.color, 1.5), m(boneQuad(WING.seraphArm[0], WING.seraphArm[1], 0.12, 0.08)), -0.32, 0.32, true);
    }
    F.p = saved;
  }
}

function ring(F, color, r, n, w, glow) {
  for (let i = 0; i < n; i++) {
    const saved = F.p.copy();
    F.p.rotate(ry((i / n) * Math.PI * 2)).translate(0, 0, r);
    F.box(color, -w, -0.3, -0.3, w, 0.3, 0.3, glow);
    F.p = saved;
  }
}

// Floating Crown (spikes and a crimson gem) or Halo (a slowly turning ring).
function crownFaces(F, it, t) {
  const saved = F.p.copy();
  if (it.style === 'halo') {
    F.p.translate(0, -11 + Math.sin(t * 0.1) * 0.3, 0).rotate(rx(0.3)).rotate(ry(t * 0.02));
    ring(F, it.color, 3.4, 16, 0.75, true);
  } else {
    F.p.translate(0, -10.2 + Math.sin(t * 0.1) * 0.35, 0).rotate(ry(t * 0.015));
    ring(F, shade(it.color, 0.85), 4.0, 24, 0.6, true);
    for (let i = 0; i < 8; i++) {
      const sp = F.p.copy();
      F.p.rotate(ry((i * Math.PI * 2) / 8)).translate(0, 0, 4.0);
      const h = i % 2 === 0 ? 3.2 : 2.0;
      F.slab(i % 2 === 0 ? it.color : shade(it.color, 0.85), [[-0.8, 0], [0.8, 0], [0, -h]], -0.25, 0.25, true);
      if (i === 0) F.box(SCAR, -0.45, -1.3, -0.4, 0.45, -0.4, 0.4, true);
      F.p = sp;
    }
  }
  F.p = saved;
}

// Void Horns: swept back over the head, or a ram's curl out to the sides, with glowing tips.
function hornFaces(F, it, t) {
  const ram = it.style === 'ram', n = ram ? 9 : 7;
  const lit = shade(it.tip, 1 + 0.2 * Math.sin(t * 0.11));
  for (const s of [-1, 1]) {
    const saved = F.p.copy();
    F.p.translate(s * 2.6, -7.8, -1.6);
    if (ram) F.p.rotate(ry(s * 1.25)).rotate(rx(0.75)); else F.p.rotate(ry(s * 0.35)).rotate(rx(0.6));
    for (let i = 0; i < n; i++) {
      const w = (ram ? 1.7 - 0.15 * i : 1.5 - 0.17 * i) / 2;
      if (i >= n - 2) F.box(lit, -w, -w, -0.1, w, w, 1.15, true);
      else F.box(i % 2 === 0 ? it.color : shade(it.color, 1.12), -w, -w, -0.1, w, w, 1.15);
      F.p.translate(0, 0, 1.05);
      if (ram) F.p.rotate(rx(-0.42)).rotate(ry(-s * 0.12)); else F.p.rotate(rx(-0.1));
    }
    F.p = saved;
  }
}

// Void Aura round the whole body (y 0 is the neck, 24 the feet). All of it glows.
function auraFaces(F, it, t) {
  const pulse = 1 + 0.2 * Math.sin(t * 0.12);
  const c = shade(it.color, pulse), a = shade(it.accent, pulse);
  const base = F.p.copy();
  if (it.style === 'embers') {
    for (let i = 0; i < 16; i++) {
      const k = ((t * 0.012) + i / 16) % 1, ang = i * 2.39 + k * 5, r = 7 - k * 2.5, size = 0.55 * (1 - k) + 0.12;
      F.p = base.copy().translate(Math.cos(ang) * r, 24 - k * 34, Math.sin(ang) * r);
      F.box(i % 3 === 0 ? a : c, -size, -size, -size, size, size, size, true);
    }
  } else if (it.style === 'rift') {
    F.p = base.copy().translate(0, 23.6, 0).rotate(ry(t * 0.03));
    ring(F, c, 8, 28, 0.9, true);
    for (let i = 0; i < 6; i++) {
      const k = ((t * 0.02) + i / 6) % 1, h = 6 * (1 - k);
      const saved = F.p.copy();
      F.p.rotate(ry((i * Math.PI) / 3)).translate(0, 0, 8);
      F.box(i % 2 === 0 ? a : c, -0.18, -h - k * 8, -0.18, 0.18, -k * 8, 0.18, true);
      F.p = saved;
    }
  } else { // orbit: three crystal shards circling your waist
    for (let i = 0; i < 3; i++) {
      const ang = t * 0.06 + i * ((Math.PI * 2) / 3);
      F.p = base.copy().translate(Math.cos(ang) * 10, 11 + Math.sin(t * 0.09 + i * 2) * 1.5, Math.sin(ang) * 10).rotate(ry(t * 0.08 + i)).rotate(rz(0.6));
      const col = i === 0 ? a : c;
      F.slab(col, [[0, -1.9], [0.9, 0], [0, 1.9], [-0.9, 0]], -0.55, 0.55, true);
      F.slab(shade(col, 1.5), [[0, -0.9], [0.4, 0], [0, 0.9], [-0.4, 0]], -0.6, 0.6, true);
    }
  }
  F.p = base;
}

// Pixel-art marks for the back of the cloak (X = filled), shared with the mod. They glow.
const EMBLEMS = {
  rift: ['....X....', '...XX....', '...X.....', '..XX.....', '...XX....', '....X....', '...XX....', '...X.....', '..XX.....', '...X.....', '...XX....', '....X....'],
  sigil: ['....X....', '...XXX...', '..XX.XX..', '.XX.X.XX.', 'XX..X..XX', '.XX.X.XX.', '..XX.XX..', '...XXX...', '....X....'],
  scar: ['........X', '.......X.', '......XX.', '.....X...', '....XX...', '...X.....', '..XX.....', '.X.......', 'X........'],
};
function emblemBoxes(F, color, rows, cell, top, z) {
  rows.forEach((row, r) => {
    for (let i = 0; i < row.length;) {
      if (row[i] !== 'X') { i++; continue; }
      let j = i; while (j < row.length && row[j] === 'X') j++;
      const x0 = (i - row.length / 2) * cell, x1 = (j - row.length / 2) * cell;
      F.box(color, x0, top + r * cell, z, x1, top + (r + 1) * cell, z + 0.12, true);
      i = j;
    }
  });
}
// Cloth bend for the cloak: curls back more towards the bottom, with a soft ripple (same as the mod).
function makeBend(amount, t) {
  const STEP = 0.5, n = 34, th = [], cy = [0], cz = [0];
  for (let k = 0; k < n; k++) {
    const y = k * STEP, f = Math.min(1, y / 16);
    th[k] = amount * f * f + 0.06 * f * Math.sin(t * 0.15 - y * 0.45);
    if (k > 0) { const mid = (th[k] + th[k - 1]) / 2; cy[k] = cy[k - 1] + STEP * Math.cos(mid); cz[k] = cz[k - 1] + STEP * Math.sin(mid); }
  }
  return ([x, y, z]) => {
    const k = Math.max(0, Math.min(n - 1.001, y / STEP)), i = Math.floor(k), f = k - i;
    const a = th[i] + (th[i + 1] - th[i]) * f, by = cy[i] + (cy[i + 1] - cy[i]) * f, bz = cz[i] + (cz[i + 1] - cz[i]) * f;
    return [x, by - z * Math.sin(a), bz + z * Math.cos(a)];
  };
}

const CAPE_SLICES = 16;
const capeSwing = (t) => (6 + Math.sin(t * 0.05) * 3) * Math.PI / 180;

// Rift Scarf: wrapped round the neck, two ends trailing out behind and fluttering.
function scarfFaces(F, it, t) {
  const saved = F.p.copy(), o = 4.6, swingDeg = 6 + Math.sin(t * 0.05) * 3;
  F.box(it.color, -o, -0.2, -2.6, o, 1.6, -2.0);
  F.box(it.color, -o, -0.2, 2.0, o, 1.6, 2.6);
  F.box(it.color, -o, -0.2, -2.6, -o + 0.6, 1.6, 2.6);
  F.box(it.color, o - 0.6, -0.2, -2.6, o, 1.6, 2.6);
  F.box(it.trim, -o - 0.05, 1.1, -2.65, o + 0.05, 1.35, 2.65);
  for (const s of [-1, 1]) {
    const sp = F.p.copy();
    F.p.translate(s * 1.6, 0.8, 2.4).rotate(rx(((25 + swingDeg * 1.4) * Math.PI) / 180));
    for (let i = 0; i < 6; i++) {
      F.p.rotate(ry(Math.sin(t * 0.22 - i * 0.7 + s) * 0.18 * s));
      F.box(i === 5 ? it.trim : it.color, -0.9, 0, -0.2, 0.9, 1.6, 0.2);
      F.p.translate(0, 1.5, 0).rotate(rx(0.12));
    }
    F.p = sp;
  }
  F.p = saved;
}

// Rift Cloak: swings like the vanilla cape; your own picture on the back, or a glowing mark.
function cloakFaces(F, it, t) {
  if (it.style === 'scarf') { scarfFaces(F, it, t); return; }
  const saved = F.p.copy();
  F.p.translate(0, 0, 2.1).rotate(rx(capeSwing(t)));
  F.bend = makeBend(0.25, t);
  F.boxY(it.color, -5, 0, 0, 5, 16, 1, CAPE_SLICES);
  if (it.custom && cos.capeSheet) {
    const sheet = { img: cos.capeSheet, fw: CAPE_W, fh: CAPE_H, frames: it.custom.frames, delay: it.custom.delay };
    for (let i = 0; i < CAPE_SLICES; i++) {
      const ya = (16 * i) / CAPE_SLICES, yb = (16 * (i + 1)) / CAPE_SLICES;
      F.list.push({ pic: true, layer: 1, sheet, v0: i / CAPE_SLICES, v1: (i + 1) / CAPE_SLICES, color: it.color, pts: [[5, ya, 1.02], [-5, ya, 1.02], [-5, yb, 1.02], [5, yb, 1.02]].map((q) => F.p.apply(F.bend(q))) });
    }
  } else {
    F.layer = 2;
    F.boxY(it.trim, -5, 0, 1, -4.2, 16, 1.1, CAPE_SLICES);
    F.boxY(it.trim, 4.2, 0, 1, 5, 16, 1.1, CAPE_SLICES);
    F.box(it.trim, -5, 15.2, 1, 5, 16, 1.1);
    const rows = EMBLEMS[it.style];
    if (rows) emblemBoxes(F, shade(it.trim, 1.1 + 0.25 * Math.sin(t * 0.1)), rows, Math.min(0.75, 7.6 / rows[0].length), it.style === 'rift' ? 2 : 4.5, 1);
    F.layer = 0;
  }
  F.bend = null;
  F.p = saved;
}

function cosmeticFaces(t) {
  const F = new Faces(), it = cos.items;
  if (it.cloak.on) cloakFaces(F, it.cloak, t);
  if (it.wings.on) wingFaces(F, it.wings, t);
  if (it.crown.on) crownFaces(F, it.crown, t);
  if (it.horns.on) hornFaces(F, it.horns, t);
  if (it.aura.on) auraFaces(F, it.aura, t);
  return F.list;
}

// Paint faces back to front. "behind" picks the ones hidden behind the player's body.
function drawFaces(ctx, faces, view, behind) {
  const depth = (f) => f.pts.reduce((a, p) => a + (view === 'side' ? p[0] : view === 'back' ? -p[2] : p[2]), 0) / f.pts.length; // bigger = further away
  // Sort by each face's farthest corner so small details (trim, emblems) land on top of the big face they sit on.
  const far = (f) => Math.max(...f.pts.map((p) => (view === 'side' ? p[0] : view === 'back' ? -p[2] : p[2])));
  const list = faces.filter((f) => (depth(f) > (view === 'side' ? 0.5 : 1.5)) === behind).sort((a, b) => (far(b) - (b.layer || 0) * 4) - (far(a) - (a.layer || 0) * 4)); // things stuck on the cape go on top
  for (const f of list) {
    if (f.pic) { drawCapePicture(ctx, view, f); continue; }
    const [a, b, c] = f.pts;
    const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
    const len = Math.hypot(...n) || 1;
    const facing = Math.abs((view === 'side' ? n[0] : n[2]) / len);
    poly(ctx, view, f.pts, f.glow ? f.color : shade(f.color, 0.72 + 0.28 * facing));
  }
}

function drawCapePicture(ctx, view, f) {
  const sh0 = f.sheet;
  if (view !== 'back' || !sh0?.img) return;
  const [p0, p1, , p3] = f.pts.map((p) => VIEW[view].at(p).map((v) => v * S));
  const frame = Math.floor(performance.now() / sh0.delay) % sh0.frames;
  const sy = frame * sh0.fh + f.v0 * sh0.fh, sh = (f.v1 - f.v0) * sh0.fh;
  ctx.save();
  ctx.setTransform((p1[0] - p0[0]) / sh0.fw, (p1[1] - p0[1]) / sh0.fw, (p3[0] - p0[0]) / sh, (p3[1] - p0[1]) / sh, p0[0], p0[1]);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(sh0.img, 0, sy, sh0.fw, sh, 0, 0, sh0.fw, sh + 1); // a little overlap hides seams
  ctx.restore();
}

/* ---------- your own cloak picture or GIF ---------- */
const CAPE_W = 60, CAPE_H = 96, CAPE_MAX_FRAMES = 32, CAPE_MAX_PNG = 1536 * 1024;

// Decodes every frame of a picture or (animated) GIF/WebP/PNG. Returns [{ img, ms }], closing nothing.
async function decodeFrames(bytes, type, base64) {
  if (type === 'image/gif') {
    const g = decodeGif(bytes);
    return g.frames.map((f) => {
      const c = document.createElement('canvas');
      c.width = g.width; c.height = g.height;
      c.getContext('2d').putImageData(new ImageData(f.rgba, g.width, g.height), 0, 0);
      return { img: c, ms: f.ms };
    });
  }
  if ('ImageDecoder' in window && (await ImageDecoder.isTypeSupported(type))) {
    const dec = new ImageDecoder({ data: bytes, type });
    await dec.completed;
    const count = dec.tracks.selectedTrack?.frameCount || 1;
    const out = [];
    for (let i = 0; i < count; i++) {
      const { image } = await dec.decode({ frameIndex: i });
      out.push({ img: image, ms: (image.duration || 100000) / 1000 });
    }
    dec.close();
    return out;
  }
  const img = await loadImg(`data:${type};base64,${base64}`);
  return [{ img, ms: 100 }];
}

// Crops each frame to the cape's shape (like "cover") and stacks them into one PNG strip.
function buildStrip(frames, maxFrames) {
  const step = Math.max(1, frames.length / maxFrames);
  const picked = [];
  for (let i = 0; i < frames.length && picked.length < maxFrames; i += step) picked.push(Math.floor(i));
  const totalMs = frames.reduce((a, f) => a + f.ms, 0);
  const delay = Math.max(20, Math.min(2000, Math.round(totalMs / picked.length)));
  const cv = document.createElement('canvas');
  cv.width = CAPE_W; cv.height = CAPE_H * picked.length;
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  picked.forEach((idx, n) => {
    const im = frames[idx].img;
    const w = im.displayWidth || im.naturalWidth || im.width, h = im.displayHeight || im.naturalHeight || im.height;
    const scale = Math.max(CAPE_W / w, CAPE_H / h);
    const sw = CAPE_W / scale, sh = CAPE_H / scale;
    ctx.drawImage(im, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, n * CAPE_H, CAPE_W, CAPE_H);
  });
  return { dataUrl: cv.toDataURL('image/png'), frames: picked.length, delay };
}

async function pickCapePicture() {
  const file = await safe(() => window.voidscar.cosmetics.pickCapeFile());
  if (!file) return;
  $('#cosStatus').textContent = 'Making your cloak…';
  try {
    const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
    const frames = await decodeFrames(bytes, file.type, file.base64);
    let strip, max = CAPE_MAX_FRAMES;
    for (;;) {
      strip = buildStrip(frames, max);
      if ((strip.dataUrl.length * 3) / 4 <= CAPE_MAX_PNG || max <= 1) break;
      max = Math.max(1, Math.floor(max / 2)); // too big: use fewer frames
    }
    frames.forEach((f) => f.img.close?.());
    const meta = await window.voidscar.cosmetics.saveCapePicture({ png: strip.dataUrl.split(',')[1], frames: strip.frames, delay: strip.delay });
    cos.capeSheet = await loadImg(strip.dataUrl);
    cos.items.cloak.custom = meta;
    if (cos.items.cloak.style === 'scarf') setCos('cloak', 'style', 'rift');
    setCos('cloak', 'on', true);
    renderCosItems();
    if (cos.view2 !== 'back') $('#cosView2 [data-v="back"]').click();
    $('#cosStatus').textContent = 'Not saved yet';
    toast(meta.frames > 1 ? `Cloak GIF ready (${meta.frames} frames). Click Save to wear it.` : 'Cloak picture ready. Click Save to wear it.', 'ok');
  } catch (e) {
    $('#cosStatus').textContent = '';
    toast(`Couldn't use that picture: ${e.message}`, 'err');
  }
}

function drawPreview(t) {
  for (const view of ['front', cos.view2]) {
    const cv = $(view === 'front' ? '#cosFront' : '#cosSide');
    if (!cv) continue;
    if (cv.width !== GRID[0] * S) { cv.width = GRID[0] * S; cv.height = GRID[1] * S; }
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    const faces = cosmeticFaces(t);
    drawFaces(ctx, faces, view, true);
    drawSkin(ctx, cos.skin, cos.variant, view);
    drawFaces(ctx, faces, view, false);
  }
}

/* ---------- controls ---------- */
function presetsFor(item, key) { return PRESETS[`${item}.${key}`] || PRESETS[item] || VOID_PRESETS; }

function renderCosItems() {
  $('#cosItems').innerHTML = COS_ITEMS.map((d) => {
    const v = cos.items[d.id];
    return `<div class="cos-item ${v.on ? 'on' : ''}" data-item="${d.id}">
      <header><span class="cos-glyph">${d.icon}</span><b>${d.name}</b>
        <label class="switch" title="Wear ${esc(d.name)}"><input type="checkbox" data-on="${d.id}" ${v.on ? 'checked' : ''} /><i></i></label></header>
      ${d.hint ? `<small class="muted cos-hint">${d.hint}</small>` : ''}
      <div class="colors">${d.styles ? `<div class="seg cos-style">${d.styles.map(([k, l]) => `<button data-style="${d.id}" data-v="${k}" class="${v.style === k ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}${d.colors.map(([key, label]) => `
        <div class="cos-color"><span>${label}</span><input type="color" data-color="${d.id}.${key}" value="${esc(v[key])}" />
          <div class="presets-dots">${presetsFor(d.id, key).map((c) => `<button style="background:${c}" data-preset="${d.id}.${key}" data-c="${c}" title="${c}"></button>`).join('')}</div></div>`).join('')}
      </div>
        ${d.id === 'cloak' && v.style !== 'scarf' ? `<div class="cos-pic">
          <button class="ghost small" data-act="cape-pick">${v.custom ? 'Change picture' : 'Use my own picture or GIF…'}</button>
          ${v.custom ? `<button class="ghost small" data-act="cape-clear">Remove picture</button>` : ''}
          <small class="muted">${v.custom ? `Your picture is on the back${v.custom.frames > 1 ? ` (${v.custom.frames}-frame GIF)` : ''}. The colours above are for the edges.` : 'PNG, JPG, GIF or WebP. Everyone sees it, so keep it friendly.'}</small>
        </div>` : ''}</div>`;
  }).join('');
}

function animate() {
  cancelAnimationFrame(cos.anim);
  const step = () => {
    if (!$('#page-cosmetics').classList.contains('active')) return;
    drawPreview(performance.now() / 50);
    cos.anim = requestAnimationFrame(step);
  };
  step();
}

function setCos(item, key, value) {
  cos.items[item][key] = value;
  cos.dirty = true;
  $('#cosStatus').textContent = 'Not saved yet';
  if (key === 'on') $(`.cos-item[data-item="${item}"]`)?.classList.toggle('on', !!value);
  if (key !== 'on') { const inp = $(`[data-color="${item}.${key}"]`); if (inp && inp.value !== value) inp.value = value; }
}

$('#cosItems').addEventListener('change', (e) => { const on = e.target.closest('[data-on]'); if (on) setCos(on.dataset.on, 'on', on.checked); });
$('#cosItems').addEventListener('input', (e) => { const c = e.target.closest('[data-color]'); if (c) { const [i, k] = c.dataset.color.split('.'); setCos(i, k, c.value); } });
$('#cosSave').addEventListener('click', async () => {
  if (cos.saving) return;
  cos.saving = true;
  $('#cosSave').disabled = true;
  $('#cosStatus').textContent = 'Saving…';
  const r = await safe(() => window.voidscar.cosmetics.save(cos.items));
  cos.saving = false;
  $('#cosSave').disabled = false;
  if (!r) { $('#cosStatus').textContent = ''; return; }
  cos.dirty = false;
  if (r.synced) {
    $('#cosStatus').textContent = 'Saved ✓ Everyone can see them';
    toast('Saved. Everyone playing with Voidscar Client sees them on you in game.', 'ok');
  } else {
    $('#cosStatus').textContent = "Saved on this PC ✓ (you'll see them in game)";
    toast(`Saved. You'll see them in game. Others will see them once they can be shared online: ${r.error}`, 'err');
  }
});

$('#cosItems').addEventListener('click', (e) => {
  const p = e.target.closest('[data-preset]');
  if (p) { const [i, k] = p.dataset.preset.split('.'); setCos(i, k, p.dataset.c); }
  const act = e.target.closest('[data-act]');
  if (act?.dataset.act === 'cape-pick') pickCapePicture();
  if (act?.dataset.act === 'cape-clear') { delete cos.items.cloak.custom; cos.capeSheet = null; setCos('cloak', 'on', cos.items.cloak.on); renderCosItems(); }
  const st = e.target.closest('[data-style]');
  if (st) {
    const item = st.dataset.style;
    setCos(item, 'style', st.dataset.v);
    $$(`[data-style="${item}"]`).forEach((b) => b.classList.toggle('on', b === st));
    if (item === 'cloak') renderCosItems(); // the picture button only fits the cloak, not the scarf
  }
});

const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

async function renderCosmetics() {
  if (!cos.loaded) renderCosItems();
  animate();
  if (cos.dirty) return; // keep unsaved changes while you look around the launcher
  let data;
  try { data = await window.voidscar.cosmetics.get(); } catch (e) {
    $('#cosSignin').classList.remove('hidden');
    $('#cosWrap').classList.add('hidden');
    return;
  }
  $('#cosSignin').classList.add('hidden');
  $('#cosWrap').classList.remove('hidden');
  cos.items = structuredClone(COS_DEFAULTS);
  for (const k of Object.keys(COS_DEFAULTS)) Object.assign(cos.items[k], data.items?.[k] || {});
  cos.variant = data.skin?.variant || 'classic';
  cos.capeSheet = data.capePicture ? await loadImg(data.capePicture).catch(() => null) : null;
  cos.skin = data.skin ? await loadImg(data.skin.dataUrl).catch(() => null) : null;
  cos.loaded = true;
  renderCosItems();
  $('#cosStatus').textContent = data.synced ? 'Saved ✓' : COS_ITEMS.some((d) => data.items[d.id]?.on) ? "Saved on this PC (not shared online yet)" : '';
}

// Changed in the game's Voidscar menu: show it here too (unless you're in the middle of editing).
window.voidscar?.cosmetics?.onChanged?.(() => {
  if ($('#page-cosmetics').classList.contains('active') && !cos.dirty) renderCosmetics();
});

$$('#cosView2 button').forEach((b) => b.addEventListener('click', () => {
  cos.view2 = b.dataset.v;
  $$('#cosView2 button').forEach((x) => x.classList.toggle('on', x === b));
}));
