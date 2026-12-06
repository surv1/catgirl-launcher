/* Voidscar Launcher – the cosmetics studio: a real 3D player with your skin and cosmetics.
   Everything is built in Minecraft model pixels (1/16 of a block): y points down, -x is the player's
   right and -z is the front, exactly like the in-game mod (CosmeticsLayer.java), so the shapes and
   animations here use the same numbers as the game. The root is turned over to Three's y-up world. */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js';
import { SCHEMA } from './schema.js';

/* ======================================================================= colours */
const hex = (s) => (typeof s === 'number' ? s : parseInt(String(s || '#888888').slice(1), 16));
function shade(c, f) {
  const ch = [(c >> 16) & 255, (c >> 8) & 255, c & 255].map((v) => Math.max(0, Math.min(255, Math.round(f >= 1 ? v + (255 - v) * (f - 1) : v * f))));
  return (ch[0] << 16) | (ch[1] << 8) | ch[2];
}
/** A glowing colour at a glow strength 0..1: 0.7 is the colour itself. Same as the mod. */
const glowc = (c, g) => (g >= 0.7 ? shade(c, 1 + (g - 0.7) * 0.9) : shade(c, 0.3 + g));
const SCAR = 0xf43f5e;

/* ======================================================================= pose maths (a copy of PoseStack.Pose) */
const mmul = (a, b) => a.map((r) => [0, 1, 2].map((j) => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]));
const rx = (a) => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const ry = (a) => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
const rz = (a) => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
class Pose {
  constructor(m = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], o = [0, 0, 0]) { this.m = m; this.o = o; }
  copy() { return new Pose(this.m.map((r) => [...r]), [...this.o]); }
  apply([x, y, z]) { const m = this.m; return [this.o[0] + m[0][0] * x + m[0][1] * y + m[0][2] * z, this.o[1] + m[1][0] * x + m[1][1] * y + m[1][2] * z, this.o[2] + m[2][0] * x + m[2][1] * y + m[2][2] * z]; }
  translate(x, y, z) { this.o = this.apply([x, y, z]); return this; }
  rotate(r) { this.m = mmul(this.m, r); return this; }
  scale(k) { this.m = this.m.map((r) => r.map((v) => v * k)); return this; }
}

/* ======================================================================= keyframed animation
   Walk styles and emotes come from shared/cosmetics-schema.ts. A key is [t, rotX, rotY, rotZ, posX,
   posY, posZ] in degrees and model pixels. Between keys a clip either eases in and out of each key
   ('smooth', the default), moves steadily ('linear') or follows a curve through the keys ('spline',
   for walk cycles: no stop at every key). The in-game mod (Anim.java) samples the same data the
   same way. */
export const WALKS = Object.fromEntries(SCHEMA.walks.map((w) => [w.id, w]));
export const EMOTES = Object.fromEntries(SCHEMA.emotes.map((e) => [e.id, e]));
const SCHEMA_ITEMS = Object.fromEntries(SCHEMA.items.map((it) => [it.id, it]));
const D2R = Math.PI / 180;
const smooth = (u) => u * u * (3 - 2 * u);
const val = (k, j) => k[j] || 0;
export function sampleTrack(keys, u, ease = 'smooth', loop = false) {
  if (ease === true) ease = 'linear'; // (older callers passed "linear" as a flag)
  const n = keys.length;
  if (u <= keys[0][0] && !(ease === 'spline' && loop)) return [1, 2, 3, 4, 5, 6].map((j) => val(keys[0], j));
  for (let i = 1; i < n; i++) {
    const b = keys[i];
    if (u <= b[0]) {
      const a = keys[i - 1], h = b[0] - a[0], f = h > 0 ? (u - a[0]) / h : 0;
      if (ease === 'spline') return hermite(keys, i - 1, f, loop);
      const k = ease === 'linear' ? f : smooth(f);
      return [1, 2, 3, 4, 5, 6].map((j) => val(a, j) + (val(b, j) - val(a, j)) * k);
    }
  }
  return [1, 2, 3, 4, 5, 6].map((j) => val(keys[n - 1], j));
}
/**
 * A curve through the keys (time-aware Catmull-Rom / cubic Hermite) on the segment from key i to
 * key i + 1. Looping clips wrap round: the first and last keys are the same pose at t = 0 and 1.
 */
function hermite(keys, i, f, loop) {
  const n = keys.length, a = keys[i], b = keys[i + 1];
  // the neighbours either side, with their times moved by a whole cycle when wrapping
  let p0 = keys[i - 1], t0 = p0 ? p0[0] : 0, p3 = keys[i + 2], t3 = p3 ? p3[0] : 0;
  if (!p0) { if (loop && n > 2) { p0 = keys[n - 2]; t0 = p0[0] - 1; } else { p0 = a; t0 = a[0] - (b[0] - a[0]); } }
  if (!p3) { if (loop && n > 2) { p3 = keys[1]; t3 = p3[0] + 1; } else { p3 = b; t3 = b[0] + (b[0] - a[0]); } }
  const h = b[0] - a[0], f2 = f * f, f3 = f2 * f;
  const h00 = 2 * f3 - 3 * f2 + 1, h10 = f3 - 2 * f2 + f, h01 = -2 * f3 + 3 * f2, h11 = f3 - f2;
  return [1, 2, 3, 4, 5, 6].map((j) => {
    const m0 = (val(b, j) - val(p0, j)) / (b[0] - t0) * h, m1 = (val(p3, j) - val(a, j)) / (t3 - a[0]) * h;
    return h00 * val(a, j) + h10 * m0 + h01 * val(b, j) + h11 * m1;
  });
}
/** { bone: [rx, ry, rz (radians), px, py, pz (pixels)] } for every bone the clip moves. */
export function sampleClip(clip, u) {
  const out = {};
  for (const [bone, keys] of Object.entries(clip.tracks)) {
    const v = sampleTrack(keys, u, clip.ease || 'smooth', !!clip.loop);
    out[bone] = [v[0] * D2R, v[1] * D2R, v[2] * D2R, v[3], v[4], v[5]];
  }
  return out;
}
const mixPose = (a, b, w) => a.map((v, i) => v + (b[i] - v) * w);

/* Keeps an emote's arms out of the head and chest: the same steps as the game's Clearance.java.
   Shoulders and hips move out a little; an arm still passing through the chest or head (sleeves and
   hat included) turns sideways to the nearest clear angle; a shoulder top still digging in slides out
   (at most 1.2px). Poses here are absolute: [xRot, yRot, zRot, x, y, z] in Minecraft model space. */
const Clear = (() => {
  const TOL = 0.3, STEP = (3 * Math.PI) / 180, LEVELS = [3, 6, 9.5];
  const BODY_OUTER = [-4.25, 0, -2.25, 4.25, 12, 2.25], HEAD_OUTER = [-4.5, -8.5, -4.5, 4.5, 0.5, 4.5];
  const BODY_INNER = [-4, 0, -2, 4, 12, 2], HEAD_INNER = [-4, -8, -4, 4, 0, 4];
  const matrix = (x, y, z) => {
    const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
    return [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx, sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx, -sy, cy * sx, cy * cx];
  };
  const inside = (b, r, box, wx, wy, wz) => {
    const dx = wx - b[3], dy = wy - b[4], dz = wz - b[5];
    const lx = r[0] * dx + r[3] * dy + r[6] * dz, ly = r[1] * dx + r[4] * dy + r[7] * dz, lz = r[2] * dx + r[5] * dy + r[8] * dz;
    return Math.max(0, Math.min(lx - box[0], box[3] - lx, ly - box[1], box[4] - ly, lz - box[2], box[5] - lz));
  };
  function apply(P, k) {
    if (k <= 0.001) return;
    P.rightArm[3] -= 0.4 * k; P.leftArm[3] += 0.4 * k; P.rightLeg[3] -= 0.2 * k; P.leftLeg[3] += 0.2 * k;
    const mb = matrix(P.body[0], P.body[1], P.body[2]), mh = matrix(P.head[0], P.head[1], P.head[2]);
    const depth = (m, a, x, y, z, outer) => {
      const wx = m[0] * x + m[1] * y + m[2] * z + a[3], wy = m[3] * x + m[4] * y + m[5] * z + a[4], wz = m[6] * x + m[7] * y + m[8] * z + a[5];
      return Math.max(inside(P.body, mb, outer ? BODY_OUTER : BODY_INNER, wx, wy, wz), inside(P.head, mh, outer ? HEAD_OUTER : HEAD_INNER, wx, wy, wz));
    };
    for (const arm of ['rightArm', 'leftArm']) {
      const a = P[arm], cx = arm === 'rightArm' ? -1 : 1;
      const armDepth = (dz) => {
        const m = matrix(a[0], a[1], a[2] + dz); let worst = 0;
        for (const y of LEVELS) for (let c = 0; c < 5; c++) {
          const x = c === 4 ? cx : cx + ((c & 1) === 0 ? -2.2 : 2.2), z = c === 4 ? 0 : (c & 2) === 0 ? -2.2 : 2.2;
          worst = Math.max(worst, depth(m, a, x, y, z, true));
        }
        return worst;
      };
      // the smallest sideways turn, either way, that clears
      let turn = 0;
      const p0 = armDepth(0);
      if (p0 > TOL) {
        let best = 0, bestDepth = p0, found = false;
        for (let i = 1; i <= 20 && !found; i++) for (const sign of [1, -1]) {
          const dz = sign * i * STEP, d = armDepth(dz);
          if (d <= TOL) {
            let lo = (i - 1) * STEP, hi = i * STEP;
            for (let n = 0; n < 4; n++) { const mid = (lo + hi) * 0.5; if (armDepth(sign * mid) > TOL) lo = mid; else hi = mid; }
            turn = sign * hi; found = true; break;
          }
          if (d < bestDepth - 0.01) { best = dz; bestDepth = d; }
        }
        if (!found) turn = best;
      }
      a[2] += turn * k;
      // then the top of the shoulder
      const capDepth = () => {
        const m = matrix(a[0], a[1], a[2]); let worst = 0;
        for (let c = 0; c < 4; c++) worst = Math.max(worst, depth(m, a, cx + ((c & 1) === 0 ? -2 : 2), -2, (c & 2) === 0 ? -2 : 2, false));
        return worst;
      };
      const x0 = a[3], sign = arm === 'rightArm' ? -1 : 1; let shift = 0;
      while (shift < 1.2 && capDepth() > 0.02) { shift += 0.1; a[3] = x0 + sign * shift; }
      a[3] = x0 + sign * shift * k;
    }
  }
  return { apply };
})();
const REST = { head: [0, 0, 0], body: [0, 0, 0], rightArm: [-5, 2, 0], leftArm: [5, 2, 0], rightLeg: [-1.9, 12, 0], leftLeg: [1.9, 12, 0] };

/* ======================================================================= voxel builder
   Collects shaded triangles (solid), glowing triangles, and soft glow "halos" for one bone. */
class Vox {
  constructor() { this.p = new Pose(); this.bend = null; this.solid = []; this.glow = []; this.halos = []; this.pic = []; this.fur = []; }
  /** A fur quad (fur.png): a→(u0,v0) b→(u1,v0) c→(u1,v1) d→(u0,v1); lit like the game's texQuad (normal from b-a × d-a, facing away from inside). */
  furQuad(color, a, b, c, d, u0, v0, u1, v1, inside) {
    const W = [a, b, c, d].map((q) => this.P(q)), I = this.P(inside);
    const ux = W[1][0] - W[0][0], uy = W[1][1] - W[0][1], uz = W[1][2] - W[0][2], vx = W[3][0] - W[0][0], vy = W[3][1] - W[0][1], vz = W[3][2] - W[0][2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const len = Math.hypot(...n);
    if (len < 1e-7) return;
    n = n.map((v) => v / len);
    const m = [(W[0][0] + W[2][0]) / 2 - I[0], (W[0][1] + W[2][1]) / 2 - I[1], (W[0][2] + W[2][2]) / 2 - I[2]];
    if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0) n = n.map((v) => -v);
    const uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    this.fur.push({ color, W: [W[0], W[1], W[2]], n, uv: [uv[0], uv[1], uv[2]] }, { color, W: [W[0], W[2], W[3]], n, uv: [uv[0], uv[2], uv[3]] });
  }
  P(q) { return this.p.apply(this.bend ? this.bend(q) : q); }
  // a triangle: local points (for the grain), world points, colour, which list
  tri(list, color, L, W, inside) {
    const [a, b, c] = W;
    let n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
    const len = Math.hypot(...n);
    if (len < 1e-7) return;
    n = n.map((v) => v / len);
    const mid = [(a[0] + b[0] + c[0]) / 3 - inside[0], (a[1] + b[1] + c[1]) / 3 - inside[1], (a[2] + b[2] + c[2]) / 3 - inside[2]];
    if (mid[0] * n[0] + mid[1] * n[1] + mid[2] * n[2] < 0) n = n.map((v) => -v);
    // grain: the local face's two widest axes, 1 grain pixel = half a model pixel
    const [la, lb, lc] = L;
    let ln = [(lb[1] - la[1]) * (lc[2] - la[2]) - (lb[2] - la[2]) * (lc[1] - la[1]), (lb[2] - la[2]) * (lc[0] - la[0]) - (lb[0] - la[0]) * (lc[2] - la[2]), (lb[0] - la[0]) * (lc[1] - la[1]) - (lb[1] - la[1]) * (lc[0] - la[0])].map(Math.abs);
    const [i1, i2] = ln[0] >= ln[1] && ln[0] >= ln[2] ? [2, 1] : ln[1] >= ln[2] ? [0, 2] : [0, 1];
    list.push({ color, W, n, uv: L.map((q) => [q[i1] / 8, q[i2] / 8]) });
  }
  quadL(color, Lq, glow, insideL) {
    const W = Lq.map((q) => this.P(q)), inside = this.P(insideL), list = glow ? this.glow : this.solid;
    this.tri(list, color, [Lq[0], Lq[1], Lq[2]], [W[0], W[1], W[2]], inside);
    this.tri(list, color, [Lq[0], Lq[2], Lq[3]], [W[0], W[2], W[3]], inside);
  }
  box(color, x0, y0, z0, x1, y1, z1, glow = false) {
    const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const v = (x, y, z) => [x, y, z];
    const [a, b, cc, d, e, f, g, h] = [v(x0, y0, z0), v(x1, y0, z0), v(x1, y1, z0), v(x0, y1, z0), v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1)];
    for (const q of [[a, b, cc, d], [e, h, g, f], [a, e, f, b], [d, cc, g, h], [a, d, h, e], [b, f, g, cc]]) this.quadL(color, q, glow, c);
    if (glow) this.halo(color, c, Math.max(x1 - x0, y1 - y0, z1 - z0));
  }
  boxY(color, x0, y0, z0, x1, y1, z1, n, glow) { for (let i = 0; i < n; i++) this.box(color, x0, y0 + ((y1 - y0) * i) / n, z0, x1, y0 + ((y1 - y0) * (i + 1)) / n, z1, glow); }
  /** A flat convex shape (x/y) pushed out between z0 and z1, with its sides. */
  slab(color, poly, z0, z1, glow = false) {
    const n = poly.length, cz = (z0 + z1) / 2;
    let cx = 0, cy = 0;
    for (const [x, y] of poly) { cx += x / n; cy += y / n; }
    const inside = [cx, cy, cz], list = glow ? this.glow : this.solid;
    const F = poly.map(([x, y]) => [x, y, z0]), K = poly.map(([x, y]) => [x, y, z1]);
    const WF = F.map((q) => this.P(q)), WK = K.map((q) => this.P(q)), Wi = this.P(inside);
    for (let i = 1; i + 1 < n; i++) {
      this.tri(list, color, [F[0], F[i], F[i + 1]], [WF[0], WF[i], WF[i + 1]], Wi);
      this.tri(list, color, [K[0], K[i + 1], K[i]], [WK[0], WK[i + 1], WK[i]], Wi);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.tri(list, color, [F[i], K[i], K[j]], [WF[i], WK[i], WK[j]], Wi);
      this.tri(list, color, [F[i], K[j], F[j]], [WF[i], WK[j], WF[j]], Wi);
    }
    if (glow) {
      let r = 0; for (const [x, y] of poly) r = Math.max(r, Math.hypot(x - cx, y - cy));
      this.halo(color, inside, r * 1.6);
    }
  }
  halo(color, local, size) { this.halos.push({ color, at: this.P(local), size }); }
}

/* ======================================================================= the cosmetics (same numbers as the mod) */
function ring(V, color, r, n, w, glow) {
  for (let i = 0; i < n; i++) {
    const saved = V.p.copy();
    V.p.rotate(ry((i / n) * Math.PI * 2)).translate(0, 0, r);
    V.box(color, -w, -0.3, -0.3, w, 0.3, 0.3, glow);
    V.p = saved;
  }
}

// Voxel accessories (shared/accessories/*.json): cubes on the bone, each primary, second or a fixed
// colour, some glowing, some turned; the game draws the same list (CosmeticsLayer.accessory).
const ROT = { x: rx, y: ry, z: rz };
function accessory(V, it, mesh, t) {
  if (!mesh) return;
  const g = it.glow / 100, base = V.p.copy();
  if (mesh.sway?.degrees) {
    const o = mesh.sway.origin, a = (mesh.sway.degrees * Math.PI / 180) * Math.sin(t * mesh.sway.speed);
    V.p.translate(o[0], o[1], o[2]).rotate(ROT[mesh.sway.axis](a)).translate(-o[0], -o[1], -o[2]);
  }
  const swayed = V.p.copy();
  for (const c of mesh.cubes) {
    let col = c.color === 'primary' ? hex(it.color) : c.color === 'second' ? hex(it.second) : hex(c.color);
    if (c.shade !== undefined) col = shade(col, c.shade);
    if (c.glow) col = glowc(col, g);
    V.p = swayed.copy();
    if (c.rotate) { const o = c.rotate.origin; V.p.translate(o[0], o[1], o[2]).rotate(ROT[c.rotate.axis](c.rotate.angle * Math.PI / 180)).translate(-o[0], -o[1], -o[2]); }
    V.box(col, c.from[0], c.from[1], c.from[2], c.to[0], c.to[1], c.to[2], !!c.glow);
  }
  V.p = base;
}
const meshOf = (id, style) => SCHEMA_ITEMS[id]?.styles.find((s) => s.id === style)?.mesh;
const furOf = (id, style) => SCHEMA_ITEMS[id]?.styles.find((s) => s.id === style)?.fur;

/* ---- Ears and tails: fur (fur.png, tinted), voxel shells, cut-out tufts and spring physics.
   CosmeticsLayer.java (furBox, tuft, ears, tail) and Motion.java (the chain) do exactly the same. */
const FUR_SEGS = 7;
const mixc = (a, b, t) => {
  t = Math.max(0, Math.min(1, t));
  const ch = (s) => Math.round(((a >> s) & 255) + ((((b >> s) & 255) - ((a >> s) & 255)) * t));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
/** A fur box. axis 'y': root at y1 (the base) to tip at y0 (up); axis 'z': root at z0 to tip at z1 (back). v0..v1 down the fur. */
function furBox(V, color, x0, y0, z0, x1, y1, z1, axis, v0, v1) {
  const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  // about 2 texels a pixel across each face, each face from its own place in the fur (no seams that line up)
  const U = (k, w) => { const span = Math.min(0.5, Math.max(0.03, (w * 2) / 64)); const u0 = Math.min(0.5 - span, (k * 7 % 23) / 64); return [u0, u0 + span]; };
  const wx = x1 - x0, wy = y1 - y0, wz = z1 - z0;
  if (axis === 'y') { // sides run along y: a/b at the root (y1), c/d at the tip (y0)
    let [a, b] = U(0, wx); V.furQuad(color, [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], a, v0, b, v1, c);
    [a, b] = U(1, wx); V.furQuad(color, [x1, y1, z1], [x0, y1, z1], [x0, y0, z1], [x1, y0, z1], a, v0, b, v1, c);
    [a, b] = U(2, wz); V.furQuad(color, [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [x0, y0, z1], a, v0, b, v1, c);
    [a, b] = U(3, wz); V.furQuad(color, [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [x1, y0, z0], a, v0, b, v1, c);
    [a, b] = U(4, wx); V.furQuad(color, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], a, v1, b, v1, c);
    V.furQuad(color, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], a, v0, b, v0, c);
  } else {            // sides run along z: a/b at the root (z0), c/d at the tip (z1)
    let [a, b] = U(0, wx); V.furQuad(color, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], a, v0, b, v1, c);
    [a, b] = U(1, wx); V.furQuad(color, [x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], a, v0, b, v1, c);
    [a, b] = U(2, wy); V.furQuad(color, [x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], a, v0, b, v1, c);
    [a, b] = U(3, wy); V.furQuad(color, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], a, v0, b, v1, c);
    [a, b] = U(4, wx); V.furQuad(color, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], a, v1, b, v1, c);
    V.furQuad(color, [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], a, v0, b, v0, c);
  }
}
/** Two crossed tuft planes along the local axis ('y' up from 0 to -len, 'z' back from 0 to len), width w. */
function tuft(V, color, axis, len, w) {
  const h = w / 2;
  if (axis === 'y') {
    V.furQuad(color, [-h, 0, 0], [h, 0, 0], [h, -len, 0], [-h, -len, 0], 0.5, 0, 1, 1, [0, 0, -1]);
    V.furQuad(color, [0, 0, -h], [0, 0, h], [0, -len, h], [0, -len, -h], 0.5, 0, 1, 1, [-1, 0, 0]);
  } else {
    V.furQuad(color, [-h, 0, 0], [h, 0, 0], [h, 0, len], [-h, 0, len], 0.5, 0, 1, 1, [0, 1, 0]);
    V.furQuad(color, [0, -h, 0], [0, h, 0], [0, h, len], [0, -h, len], 0.5, 0, 1, 1, [-1, 0, 0]);
  }
}

/** The spring chain behind every tail: seven joints that lag, lift, bank and bounce (see Motion.java). */
class TailChain {
  constructor() { this.pitch = new Float64Array(FUR_SEGS); this.yaw = new Float64Array(FUR_SEGS); this.vp = new Float64Array(FUR_SEGS); this.vy = new Float64Array(FUR_SEGS); }
  /** speed: walk amount × drag (0..1.8); turn: -1.3..1.3; vert: blocks/s (+ up); t: ticks; dt: seconds. */
  step(speed, turn, vert, crouch, t, dt) {
    dt = Math.min(0.1, dt);
    const steps = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / steps;
    const v = Math.max(-1, Math.min(1, vert / 8));
    for (let n = 0; n < steps; n++) {
      let prevErrP = 0, prevErrY = 0;
      for (let i = 0; i < FUR_SEGS; i++) {
        const f = (i + 1) / FUR_SEGS;
        let tp = Math.sin(t * 0.05 - i * 0.4) * 0.03 + (i === 0 ? 0.5 * speed - 0.4 * v + (crouch ? -0.25 : 0) : -0.06 * speed) + (i < 2 ? 0.25 * Math.max(0, -v) : 0);
        let ty = Math.sin(t * 0.08 - i * 0.55) * (0.05 + 0.04 * f) - turn * 0.6 * f;
        tp += 0.5 * prevErrP; ty += 0.5 * prevErrY;   // each joint carries some of its parent's lag: the whip
        const k = 140 - 90 * f, d = 2 * Math.sqrt(k) * 0.55;
        this.vp[i] += (k * (tp - this.pitch[i]) - d * this.vp[i]) * h;
        this.vy[i] += (k * (ty - this.yaw[i]) - d * this.vy[i]) * h;
        this.pitch[i] = Math.max(-1.2, Math.min(1.2, this.pitch[i] + this.vp[i] * h));
        this.yaw[i] = Math.max(-1.2, Math.min(1.2, this.yaw[i] + this.vy[i] * h));
        prevErrP = this.pitch[i] - tp; prevErrY = this.yaw[i] - ty;
      }
    }
  }
}

function furEars(V, it, f, t, speed, crouch, seed) {
  const fur = hex(it.color), inner = hex(it.inner), dark = shade(fur, 0.35);
  const tuftCol = f.tuft[2] === 'dark' ? dark : f.tuft[2] === 'inner' ? inner : shade(fur, 1.12);
  let total = 0; for (const L of f.layers) total += L[1];
  for (const s of [-1, 1]) {
    // a flick every 3.7 s (left) or 5.3 s (right): never in step
    const P = s < 0 ? 3.7 : 5.3, x = ((t / 20 + (seed % 97) * 0.37) % P + P) % P;
    const flick = 0.35 * Math.exp(-x * 12) * Math.sin(x * 38);
    const back = 0.42 * Math.min(1, speed), droop = crouch ? 0.35 : 0;
    const saved = V.p.copy();
    V.p.translate(s * f.x, f.y, f.z).rotate(rz(s * ((f.tilt * Math.PI) / 180 + droop + flick * 0.3))).rotate(rx(-(back + flick)));
    let y = 0, d0 = f.layers[0][2];
    f.layers.forEach(([w, hgt, d], i) => {
      furBox(V, fur, -w / 2, y - hgt, -d / 2, w / 2, y, d / 2, 'y', i / f.layers.length, (i + 1) / f.layers.length);
      y -= hgt;
    });
    // the inner ear, set into the front of the shell
    const [iw, ih, iy] = f.inner;
    furBox(V, shade(inner, 0.9), -iw / 2, -iy - ih, -d0 / 2 - 0.06, iw / 2, -iy, -d0 / 2 + 0.3, 'y', 0.1, 0.8);
    // the tuft at the tip
    V.p.translate(0, -total + 0.2, 0);
    tuft(V, tuftCol, 'y', f.tuft[0], f.tuft[1]);
    V.p = saved;
    // cheek fluff
    if (f.cheek > 0) {
      const sc = V.p.copy();
      V.p.translate(s * 4.4, -1.4, -1.0).rotate(rz(s * 2.0)).rotate(ry(s * 0.35));
      tuft(V, shade(mixc(fur, inner, 0.5), 1.05), 'y', f.cheek, f.cheek * 0.9);
      V.p = sc;
    }
  }
}

function furTail(V, it, f, chain) {
  const fur = hex(it.color), tip = hex(it.tip), sc = f.scale ?? 1;
  for (let n = 0; n < f.count; n++) {
    const fan = f.count > 1 ? ((n / (f.count - 1)) - 0.5) * f.spread : 0;
    const saved = V.p.copy();
    // fanned around the spine (a kitsune's tails spread like a hand of cards), then lifted or dropped
    V.p.translate(0, 10.6, 2.0).rotate(rz((fan * Math.PI) / 180)).rotate(rx((f.lift * Math.PI) / 180));
    for (let i = 0; i < FUR_SEGS; i++) {
      const L = f.lengths[i] * sc, w = f.widths[i] * sc, h = w / 2;
      const col = mixc(fur, tip, (i - f.tip + 1) / (FUR_SEGS - f.tip));
      V.p.rotate(rx(((i ? f.curl : 0) * Math.PI) / 180 + chain.pitch[i] * (n % 2 ? 0.92 : 1))).rotate(ry(chain.yaw[i] * (1 + 0.08 * (n % 3))));
      furBox(V, col, -h, -h, 0, h, h, L, 'z', i / FUR_SEGS, (i + 1) / FUR_SEGS);
      if (f.fluff > 0) tuft(V, col, 'z', L * 1.15, w * f.fluff);
      V.p.translate(0, 0, L * 0.94);
    }
    tuft(V, tip, 'z', 2.4 * sc, f.widths[FUR_SEGS - 1] * sc * Math.max(1.3, f.fluff * 1.2));
    V.p = saved;
  }
}

function horns(V, it, t) {
  const ram = it.style === 'ram', n = ram ? 9 : 7, g = it.glow / 100;
  const color = hex(it.color), lit = shade(glowc(hex(it.tip), g), 1 + 0.2 * Math.sin(t * 0.11));
  for (const s of [-1, 1]) {
    const saved = V.p.copy();
    V.p.translate(s * 2.6, -7.8, -1.6);
    if (ram) V.p.rotate(ry(s * 1.25)).rotate(rx(0.75)); else V.p.rotate(ry(s * 0.35)).rotate(rx(0.6));
    for (let i = 0; i < n; i++) {
      const w = (ram ? 1.7 - 0.15 * i : 1.5 - 0.17 * i) / 2;
      if (i >= n - 2) V.box(lit, -w, -w, -0.1, w, w, 1.15, true);
      else V.box(i % 2 === 0 ? color : shade(color, 1.12), -w, -w, -0.1, w, w, 1.15);
      V.p.translate(0, 0, 1.05);
      if (ram) V.p.rotate(rx(-0.42)).rotate(ry(-s * 0.12)); else V.p.rotate(rx(-0.1));
    }
    V.p = saved;
  }
}

function crown(V, it, t) {
  const g = it.glow / 100, c = glowc(hex(it.color), g);
  const saved = V.p.copy();
  if (it.style === 'halo') {
    V.p.translate(0, -11 + Math.sin(t * 0.1) * 0.3, 0).rotate(rx(0.3)).rotate(ry(t * 0.02));
    ring(V, c, 3.4, 16, 0.75, true);
  } else {
    V.p.translate(0, -10.2 + Math.sin(t * 0.1) * 0.35, 0).rotate(ry(t * 0.015));
    ring(V, shade(c, 0.85), 4.0, 24, 0.6, true);
    for (let i = 0; i < 8; i++) {
      const sp = V.p.copy();
      V.p.rotate(ry((i * Math.PI * 2) / 8)).translate(0, 0, 4.0);
      const h = i % 2 === 0 ? 3.2 : 2.0;
      V.slab(i % 2 === 0 ? c : shade(c, 0.85), [[-0.8, 0], [0.8, 0], [0, -h]], -0.25, 0.25, true);
      if (i === 0) V.box(glowc(SCAR, g), -0.45, -1.3, -0.4, 0.45, -0.4, 0.4, true);
      V.p = sp;
    }
  }
  V.p = saved;
}

// Visor: a dark band round the eyes with one glowing slit (rift), or an angled amethyst lens (shard).
function visor(V, it, t) {
  const g = it.glow / 100, band = hex(it.color), lens = shade(glowc(hex(it.lens), g), 1 + 0.15 * Math.sin(t * 0.13));
  if (it.style === 'shard') {
    V.slab(lens, [[-4.3, -5.9], [4.3, -6.2], [3.7, -3.3], [-3.9, -3.1]], -4.85, -4.45, true);
    V.box(band, -4.5, -6.5, -4.7, 4.5, -5.9, -4.3);
    for (const s of [-1, 1]) V.box(band, s > 0 ? 4.1 : -4.6, -6.3, -4.5, s > 0 ? 4.6 : -4.1, -5.7, 0.5);
  } else {
    V.box(band, -4.45, -5.4, -4.65, 4.45, -3.3, -4.15);
    for (const s of [-1, 1]) V.box(band, s > 0 ? 4.15 : -4.65, -5.4, -4.65, s > 0 ? 4.65 : -4.15, -3.3, 1.5);
    V.box(lens, -3.5, -4.6, -4.85, 3.5, -4.0, -4.6, true);
  }
}

const WING = {
  seraphArm: [[0, -0.6], [7.2, -5.8], [7.6, -4.6], [0, 0.8]],
  feathers: [3.5, 4.5, 5.5, 6.2, 6.5, 6.0],
  fallenBone: [[0, -0.4], [7.5, -6.4], [8.0, -5.6], [0, 0.6]],
  claw: [[7.3, -6.0], [8.3, -6.2], [8.4, -8.0]],
  wrist: [7.7, -5.9],
  fingers: [[9.6, 1.6], [6.5, 3.5], [3.5, 4.5]],
};
function featherPoly(k) {
  const t = k / 5, a = [0.6 + 6.6 * t, 0.3 - 5.3 * t], L = WING.feathers[k], d = [0.287, 0.958];
  return [[a[0] - 0.75, a[1]], [a[0] + 0.75, a[1]], [a[0] + 0.75 + d[0] * L * 0.85, a[1] + d[1] * L * 0.85], [a[0] + d[0] * L, a[1] + d[1] * L], [a[0] - 0.75 + d[0] * L * 0.85, a[1] + d[1] * L * 0.85]];
}
function bone([ax, ay], [bx, by], w0, w1) {
  const l = Math.hypot(bx - ax, by - ay), px = -(by - ay) / l, py = (bx - ax) / l;
  return [[ax + px * w0, ay + py * w0], [bx + px * w1, by + py * w1], [bx - px * w1, by - py * w1], [ax - px * w0, ay - py * w0]];
}
function wings(V, it, t, walk) {
  const fallen = it.style === 'fallen', color = hex(it.color), g = it.glow / 100, vein = glowc(SCAR, g);
  const flap = (fallen ? Math.sin(t * 0.09) * 0.12 : Math.sin(t * 0.12) * 0.15) * (1 + walk * 0.6);
  for (const s of [-1, 1]) {
    const saved = V.p.copy();
    V.p.translate(s * 1.5, 2.5, 2.1).rotate(ry(-s * (0.4 + flap))).scale(1.5);
    const m = (poly) => poly.map(([u, v]) => [s * u, v]);
    if (fallen) {
      const mem = shade(color, 0.7);
      for (const f of [[[0, 0.6], WING.wrist, WING.fingers[2]], [WING.wrist, WING.fingers[1], WING.fingers[2]], [WING.wrist, WING.fingers[0], WING.fingers[1]]]) V.slab(mem, m(f), -0.1, 0.1);
      for (const f of WING.fingers) {
        V.slab(color, m(bone(WING.wrist, f, 0.3, 0.15)), -0.2, 0.2);
        V.slab(vein, m(bone(WING.wrist, f, 0.07, 0.04)), -0.22, 0.22, true);
      }
      V.slab(color, m(WING.fallenBone), -0.25, 0.25);
      V.slab(vein, m(WING.claw), -0.2, 0.2, true);
    } else {
      for (let k = 5; k >= 0; k--) V.slab(k % 2 ? shade(color, 0.86) : color, m(featherPoly(k)), -0.2 + k * 0.03, 0.2 + k * 0.03);
      V.slab(color, m(WING.seraphArm), -0.3, 0.3);
      V.slab(glowc(shade(color, 1.5), g), m(bone(WING.seraphArm[0], WING.seraphArm[1], 0.12, 0.08)), -0.32, 0.32, true);
    }
    V.p = saved;
  }
}

const EMBLEMS = {
  rift: ['....X....', '...XX....', '...X.....', '..XX.....', '...XX....', '....X....', '...XX....', '...X.....', '..XX.....', '...X.....', '...XX....', '....X....'],
  sigil: ['....X....', '...XXX...', '..XX.XX..', '.XX.X.XX.', 'XX..X..XX', '.XX.X.XX.', '..XX.XX..', '...XXX...', '....X....'],
  scar: ['........X', '.......X.', '......XX.', '.....X...', '....XX...', '...X.....', '..XX.....', '.X.......', 'X........'],
};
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
function cloak(V, it, t, walk, picture) {
  const color = hex(it.color), trim = hex(it.trim), g = it.glow / 100;
  const saved = V.p.copy();
  V.p.translate(0, 0, 2.1).rotate(rx(((6 + Math.sin(t * 0.05) * 3 + walk * 26) * Math.PI) / 180));
  V.bend = makeBend(0.22 + walk * 0.35, t * (1 + walk));
  V.boxY(color, -5, 0, 0, 5, 16, 1, 16);
  if (picture) {
    for (let i = 0; i < 16; i++) {
      const ya = i, yb = i + 1;
      V.pic.push({ v0: i / 16, v1: (i + 1) / 16, W: [[5, ya, 1.02], [-5, ya, 1.02], [-5, yb, 1.02], [5, yb, 1.02]].map((q) => V.P(q)) });
    }
  } else {
    V.boxY(shade(color, 0.72), -4.8, 0.2, -0.08, 4.8, 15.8, 0, 16);
    V.boxY(trim, -5, 0, 1, -4.2, 16, 1.1, 16);
    V.boxY(trim, 4.2, 0, 1, 5, 16, 1.1, 16);
    V.box(trim, -5, 15.2, 1, 5, 16, 1.1);
    const rows = EMBLEMS[it.style];
    if (rows) {
      const cell = Math.min(0.75, 7.6 / rows[0].length), top = it.style === 'rift' ? 2 : 4.5;
      const seam = glowc(trim, g * (1.05 + 0.2 * Math.sin(t * 0.1)));
      rows.forEach((row, r) => {
        for (let i = 0; i < row.length;) {
          if (row[i] !== 'X') { i++; continue; }
          let j = i; while (j < row.length && row[j] === 'X') j++;
          V.box(seam, (i - row.length / 2) * cell, top + r * cell, 1, (j - row.length / 2) * cell, top + (r + 1) * cell, 1.12, true);
          i = j;
        }
      });
    }
  }
  V.bend = null;
  V.p = saved;
}

function band(V, c, w, d, y0, y1) {
  V.box(c, -w, y0, -d, w, y1, -d + 0.6);
  V.box(c, -w, y0, d - 0.6, w, y1, d);
  V.box(c, -w, y0, -d, -w + 0.6, y1, d);
  V.box(c, w - 0.6, y0, -d, w, y1, d);
}
const tailLift = (t, walk, s) => 0.12 + walk * 1.05 + Math.sin(t * 0.08 + s) * 0.05 * (1 - walk) + Math.sin(t * 0.55 + s) * 0.11 * walk;
const SCARF_STYLE = { void: 0, tattered: 1, crimson: 2 };
function scarf(V, it, t, walk) {
  const style = SCARF_STYLE[it.style] ?? 0, color = hex(it.color), trim = hex(it.trim), g = it.glow / 100;
  const pulse = 0.85 + 0.15 * Math.sin(t * 0.1);
  const dark = shade(color, 0.72), lit = shade(color, 1.16), gc = glowc(trim, g * pulse);
  band(V, color, 4.7, 2.75, -0.6, 1.5);
  band(V, dark, 4.35, 2.45, -1.7, -0.5);
  V.box(lit, -4.75, -0.72, -2.82, 4.75, -0.5, -2.7);
  if (style === 0) {
    V.box(gc, -4.76, 1.15, -2.84, 4.76, 1.4, -2.72, true);
    V.box(gc, -4.76, 1.15, 2.72, 4.76, 1.4, 2.84, true);
  }
  if (style === 2) {
    for (let k = 0; k < 7; k++) {
      const f = k / 6, x = 3.4 - f * 6.8, y = 1.2 + f * 8.6;
      V.box(k % 2 === 0 ? color : dark, x - 0.9, y - 0.8, -2.62, x + 0.9, y + 0.8, -2.12);
      V.box(k % 2 === 0 ? color : dark, -x - 0.9, y - 0.8, 2.12, -x + 0.9, y + 0.8, 2.62);
      V.box(gc, x - 0.25, y - 0.25, -2.68, x + 0.25, y + 0.25, -2.6, true);
    }
  } else {
    for (const s of [-1, 1]) {
      const saved = V.p.copy();
      V.p.translate(s * 1.45, 1.2, -2.78).rotate(rz(s * 0.07)).rotate(rx(0.04 + walk * 0.12 + Math.sin(t * 0.07 + s) * 0.03));
      const n = s < 0 ? 4 : 3;
      for (let i = 0; i < n; i++) {
        let w = 0.95 - i * 0.08;
        if (style === 1 && i === n - 1) w *= 0.7;
        V.box(i === n - 1 && style === 0 ? trim : i % 2 === 0 ? color : dark, -w, 0, -0.2, w, 1.6, 0.2);
        if (style === 1 && i === 1) V.box(gc, -0.12, 0.2, -0.26, 0.12, 1.4, -0.18, true);
        V.p.translate(0, 1.5, 0);
      }
      V.p = saved;
    }
  }
  const n = style === 2 ? 8 : 7;
  for (const s of [-1, 1]) {
    const saved = V.p.copy();
    V.p.translate(s * 1.5, 1.0, 2.75).rotate(rz(-s * 0.06)).rotate(rx(tailLift(t, walk, s)));
    for (let i = 0; i < n; i++) {
      let w = 1.0 - i * 0.05, off = 0;
      const len = 1.5, tip = i === n - 1;
      if (style === 1 && i >= n - 3) { w *= i % 2 === 0 ? 0.62 : 0.8; off = (i % 2 === 0 ? 0.25 : -0.2) * s; }
      V.box(tip && style !== 1 ? trim : i % 2 === 0 ? color : dark, off - w, 0, -0.18, off + w, len, 0.18);
      if (style === 1 && (i === 2 || i === 4)) V.box(gc, off - 0.1, 0.2, 0.16, off + 0.1, 1.3, 0.24, true);
      if (tip && style === 2) V.box(gc, -w, len - 0.3, -0.24, w, len, 0.24, true);
      V.p.translate(0, len - 0.05, 0).rotate(rx(walk * -0.05 + 0.02 + Math.sin(t * 0.55 - i * 0.8 + s) * 0.07 * walk)).rotate(ry(Math.sin(t * 0.09 - i * 0.5 + s) * 0.04));
    }
    V.p = saved;
  }
}

/* ---- effects: the same voxel sparks as the game, plus extra soft light only the launcher can draw */
const RUNES = [
  ['..#..', '.###.', '#.#.#', '..#..', '..#..'],
  ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
  ['###..', '#..#.', '###..', '#.#..', '#..#.'],
  ['.###.', '#...#', '#.#.#', '#...#', '.###.'],
];
function hash(i, k) {
  let h = Math.imul(i, 73856093) ^ Math.imul(k, 19349663);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h & 0xffff) / 65535;
}
function aura(V, dust, it, t) {
  const g = it.glow / 100, pulse = 1 + 0.2 * Math.sin(t * 0.12);
  const c = glowc(hex(it.color), g * pulse), a = glowc(hex(it.accent), g * pulse);
  const base = V.p.copy();
  if (it.style === 'rift') {
    V.p = base.copy().translate(0, 23.6, 0).rotate(ry(t * 0.03));
    ring(V, c, 8, 28, 0.9, true);
    for (let i = 0; i < 6; i++) {
      const k = ((t * 0.02) + i / 6) % 1, h = 6 * (1 - k);
      const saved = V.p.copy();
      V.p.rotate(ry((i * Math.PI) / 3)).translate(0, 0, 8);
      V.box(i % 2 === 0 ? a : c, -0.18, -h - k * 8, -0.18, 0.18, -k * 8, 0.18, true);
      V.p = saved;
    }
    for (let i = 0; i < 10; i++) {
      const k = ((t * 0.008) + i / 10) % 1, ang = i * 2.4 + t * 0.01, r = 6.5 - k * 2, size = 0.9 * (1 - k * 0.7);
      V.p = base.copy().translate(Math.cos(ang) * r, 23 - k * 22, Math.sin(ang) * r);
      V.box(0x0b0812, -size, -size, -size, size, size, size);
      dust.dark.push({ at: V.P([0, 0, 0]), size: size * 9, alpha: 0.55 * Math.sin(Math.PI * k) });
    }
    for (let i = 0; i < 40; i++) { // a slow dark smoke rising off the ring
      const k = ((t * 0.006) + hash(i, 7)) % 1, ang = hash(i, 8) * 6.283 + t * 0.004, r = 8 - k * 3;
      dust.dark.push({ at: base.apply([Math.cos(ang) * r, 23.5 - k * 16, Math.sin(ang) * r]), size: 4 + k * 8, alpha: 0.35 * Math.sin(Math.PI * k) });
    }
  } else if (it.style === 'sparks') {
    for (let i = 0; i < 22; i++) {
      const k = ((t * 0.035) + hash(i, 1)) % 1, ang = hash(i, 2) * 6.283, up = 0.3 + hash(i, 3) * 0.7, speed = 9 + hash(i, 4) * 7;
      const ease = 1 - (1 - k) * (1 - k), size = 0.42 * (1 - k) + 0.08;
      V.p = base.copy().translate(Math.cos(ang) * speed * ease, 7 - up * 10 * ease + 14 * k * k, Math.sin(ang) * speed * ease);
      V.box(i % 4 === 0 ? shade(a, 1.4) : a, -size, -size, -size, size, size, size, true);
      // a short trail behind each spark
      for (let j = 1; j <= 4; j++) {
        const kk = Math.max(0, k - j * 0.025), e2 = 1 - (1 - kk) * (1 - kk);
        dust.glow.push({ color: a, at: base.apply([Math.cos(ang) * speed * e2, 7 - up * 10 * e2 + 14 * kk * kk, Math.sin(ang) * speed * e2]), size: (1.6 - j * 0.3) * (1 - k), alpha: 0.5 - j * 0.1 });
      }
    }
  } else if (it.style === 'runes') {
    for (let i = 0; i < 4; i++) {
      const ang = t * 0.045 + (i * Math.PI) / 2;
      V.p = base.copy().translate(Math.cos(ang) * 9.5, 10 + Math.sin(t * 0.08 + i * 1.7) * 1.4, Math.sin(ang) * 9.5).rotate(ry(-ang + Math.PI / 2));
      const col = i % 2 === 0 ? c : a, cell = 0.55;
      RUNES[i].forEach((row, r) => { for (let q = 0; q < 5; q++) if (row[q] === '#') { const x0 = (q - 2.5) * cell, y0 = (r - 2.5) * cell; V.box(col, x0, y0, -0.12, x0 + cell, y0 + cell, 0.12, true); } });
      dust.glow.push({ color: col, at: V.P([0, 0, 0]), size: 9, alpha: 0.35 });
    }
    for (let i = 0; i < 30; i++) { // motes trailing the runes round the ring
      const ang = t * 0.045 + hash(i, 5) * 6.283, r = 9.5 + (hash(i, 6) - 0.5) * 2;
      dust.glow.push({ color: i % 2 ? c : a, at: base.apply([Math.cos(ang) * r, 10 + (hash(i, 9) - 0.5) * 5, Math.sin(ang) * r]), size: 0.9, alpha: 0.6 * (0.5 + 0.5 * Math.sin(t * 0.2 + i)) });
    }
  } else { // embers
    for (let i = 0; i < 18; i++) {
      const k = ((t * 0.012) + i / 18) % 1, ease = 1 - (1 - k) * (1 - k);
      const ang = i * 2.39 + ease * 5, r = 7 - ease * 2.5, size = 0.55 * (1 - k) + 0.12;
      V.p = base.copy().translate(Math.cos(ang) * r, 24 - ease * 34, Math.sin(ang) * r);
      V.box(i % 3 === 0 ? a : c, -size, -size, -size, size, size, size, true);
    }
    for (let i = 0; i < 46; i++) { // fine ash drifting up with them
      const k = ((t * 0.009) + hash(i, 3)) % 1, ease = 1 - (1 - k) * (1 - k), ang = hash(i, 4) * 6.283 + ease * 3, r = 4 + hash(i, 5) * 6;
      dust.glow.push({ color: i % 3 ? c : a, at: base.apply([Math.cos(ang) * r, 24 - ease * 30, Math.sin(ang) * r]), size: 0.7 + hash(i, 6) * 0.8, alpha: 0.8 * Math.sin(Math.PI * k) });
    }
  }
  V.p = base;
}

/* ======================================================================= the player (skin on a rig) */
function skinBox(T, u, v, w, h, d, X0, Y0, Z0, inflate) {
  const e = inflate, x0 = X0 - e, y0 = Y0 - e, z0 = Z0 - e, x1 = X0 + w + e, y1 = Y0 + h + e, z1 = Z0 + d + e;
  const pos = [], nor = [], uv = [], idx = [];
  const face = (a, b, c, dd, n, ru, rv, rw, rh) => {
    const k = pos.length / 3;
    for (const p of [a, b, c, dd]) pos.push(...p);
    for (let i = 0; i < 4; i++) nor.push(...n);
    const U = (x) => x / T.w, V = (y) => 1 - y / T.h;
    uv.push(U(ru), V(rv), U(ru + rw), V(rv), U(ru + rw), V(rv + rh), U(ru), V(rv + rh));
    idx.push(k, k + 2, k + 1, k, k + 3, k + 2); // counter-clockwise from outside once the root is turned over
  };
  face([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], u + d, v + d, w, h);           // front
  face([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [0, 0, 1], u + 2 * d + w, v + d, w, h);    // back
  face([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [-1, 0, 0], u, v + d, d, h);               // player's right
  face([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], u + d + w, v + d, d, h);        // player's left
  face([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], [0, -1, 0], u + d, v, w, d);               // top
  face([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], u + d + w, v, w, d);            // bottom
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const SPRITE_VS = `
  attribute float size; attribute float alpha; attribute vec3 tint;
  varying float vAlpha; varying vec3 vTint;
  uniform float scale;
  void main() {
    vAlpha = alpha; vTint = tint;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * scale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const SPRITE_FS = `
  varying float vAlpha; varying vec3 vTint;
  uniform float dark;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float core = exp(-d * d * 5.0), halo = exp(-d * d * 1.6) * 0.35;
    float a = (core + halo) * vAlpha * (1.0 - smoothstep(0.85, 1.0, d));
    if (dark > 0.5) gl_FragColor = vec4(vTint, a);
    else gl_FragColor = vec4(vTint * a, a);
  }`;
function spriteCloud(dark) {
  const geo = new THREE.BufferGeometry();
  const mat = new THREE.ShaderMaterial({
    vertexShader: SPRITE_VS, fragmentShader: SPRITE_FS, transparent: true, depthWrite: false,
    blending: dark ? THREE.NormalBlending : THREE.AdditiveBlending, uniforms: { scale: { value: 300 }, dark: { value: dark ? 1 : 0 } },
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}
function fillCloud(pts, list, defaultColor) {
  const n = list.length, pos = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n), tint = new Float32Array(n * 3);
  const col = new THREE.Color();
  list.forEach((s, i) => {
    pos.set(s.at, i * 3);
    size[i] = s.size; alpha[i] = Math.max(0, s.alpha ?? 1);
    col.setHex(s.color ?? defaultColor);
    tint[i * 3] = col.r; tint[i * 3 + 1] = col.g; tint[i * 3 + 2] = col.b;
  });
  const g = pts.geometry;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1));
  g.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
}

/* Minecraft's own entity lighting, so colours here are the colours in game: two fixed white lights
   from above (front and back), 40% ambient and 60% diffuse, worked out per vertex and multiplied
   straight into the sRGB colour, as the game's entity shader does. Textures and vertex colours stay
   in sRGB (no conversion), and the result is written out as it is. Top faces come out at full
   brightness, fronts and backs at 74%, sides at 50%, like a player in daylight. */
const MC_VERT = `
  varying vec2 vUv; varying vec3 vTint; varying float vLight;
  #ifdef USE_COLOR_ATTR
  attribute vec3 color;
  #endif
  void main() {
    vUv = uv;
    vec3 n = normalize(mat3(modelMatrix) * normal);
    vec3 l0 = normalize(vec3(0.2, 1.0, -0.7)), l1 = normalize(vec3(-0.2, 1.0, 0.7));
    vLight = min(1.0, 0.4 + 0.6 * (max(0.0, dot(n, l0)) + max(0.0, dot(n, l1))));
    #ifdef USE_COLOR_ATTR
    vTint = color;
    #else
    vTint = vec3(1.0);
    #endif
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const MC_FRAG = `
  uniform sampler2D map; uniform float alphaCut; uniform vec3 shade;
  varying vec2 vUv; varying vec3 vTint; varying float vLight;
  void main() {
    vec4 t = texture2D(map, vUv);
    if (t.a < alphaCut) discard;
    gl_FragColor = vec4(vTint * t.rgb * shade * vLight, 1.0);
  }`;
function mcMaterial({ map = null, vertexColors = false, side = THREE.FrontSide, alphaCut = 0.1 } = {}) {
  const m = new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, alphaCut: { value: alphaCut }, shade: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: MC_VERT, fragmentShader: MC_FRAG, side, defines: vertexColors ? { USE_COLOR_ATTR: '' } : {},
  });
  m.toneMapped = false;
  return m;
}
const rawTexture = (t) => { t.colorSpace = THREE.NoColorSpace; return t; };

function grainTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const x = c.getContext('2d'), img = x.createImageData(16, 16);
  for (let i = 0; i < 256; i++) {
    const h = hash(i, 77), v = 214 + Math.round(h * 41);
    img.data.set([v, v, v, 255], i * 4);
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; // raw sRGB, see mcMaterial
  return t;
}

function floorTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(0,0,0,0.75)'); g.addColorStop(0.35, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
function ringTexture() { // a faint grid disc that scrolls while you walk
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const x = c.getContext('2d');
  x.strokeStyle = 'rgba(168,85,247,0.55)'; x.lineWidth = 2;
  for (let i = 0; i <= 512; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(512, i); x.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ======================================================================= the studio */
// camera framings: the full body, the upper body, the back, close on the head, a side profile (for
// walking), wide (for effects) and a three-quarter full view for emotes
const FOCUS = {
  full: { target: 1.0, dist: 7.3, yaw: null },
  upper: { target: 1.55, dist: 5.0, yaw: 0.42 },
  back: { target: 1.1, dist: 6.2, yaw: Math.PI },
  head: { target: 1.8, dist: 4.4, yaw: 0.38 },
  side: { target: 1.02, dist: 6.8, yaw: 1.32 },
  wide: { target: 1.05, dist: 9.2, yaw: 0.5 },
  emote: { target: 1.12, dist: 8.2, yaw: 0.36 },
};

export class Studio {
  constructor(canvas, { still = false } = {}) {
    this.canvas = canvas;
    this.still = still;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: still });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
    this.items = {};
    this.walkTarget = 0; this.walk = 0;
    this.yaw = 0.45; this.yawVel = 0; this.yawGoal = null;
    this.focus = 'full'; this.cam = { target: FOCUS.full.target, dist: FOCUS.full.dist }; this.zoom = 1;
    this.t0 = performance.now();

    // light: the player and everything they wear are lit the way the game lights them (mcMaterial),
    // so the colours you pick here are the colours everyone sees in game; no coloured studio lights

    // floor: a soft round shadow and a faint grid that fades out
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: floorTexture(), transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.002; this.scene.add(shadow);
    this.gridTex = ringTexture();
    this.gridTex.repeat.set(4, 4);
    const gridMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { map: { value: this.gridTex }, offset: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform sampler2D map; uniform float offset; varying vec2 vUv; void main(){ float r = length(vUv - 0.5) * 2.0; vec4 c = texture2D(map, vUv * 4.0 + vec2(0.0, offset)); gl_FragColor = vec4(c.rgb, c.a * 0.35 * (1.0 - smoothstep(0.25, 1.0, r))); }',
    });
    const grid = new THREE.Mesh(new THREE.CircleGeometry(2.4, 64), gridMat);
    grid.rotation.x = -Math.PI / 2; grid.position.y = 0.001; this.scene.add(grid); this.gridMat = gridMat;

    // the rig: turntable (yaw) → root (model pixels, turned over) → bones
    this.turntable = new THREE.Group(); this.scene.add(this.turntable);
    this.root = new THREE.Group(); this.root.rotation.x = Math.PI; this.root.scale.setScalar(1 / 16); this.root.position.y = 1.5;
    this.turntable.add(this.root);
    // the whole body moves as one through `rig` (walk lean, backflips…), turning around a pivot
    this.rig = new THREE.Group(); this.rig.rotation.order = 'ZYX'; this.root.add(this.rig);
    this.rigIn = new THREE.Group(); this.rig.add(this.rigIn);
    const bone = (x, y, z) => { const b = new THREE.Group(); b.position.set(x, y, z); b.rest = [x, y, z]; b.rotation.order = 'ZYX'; this.rigIn.add(b); return b; };
    this.bones = { head: bone(0, 0, 0), body: bone(0, 0, 0), rightArm: bone(-5, 2, 0), leftArm: bone(5, 2, 0), rightLeg: bone(-1.9, 12, 0), leftLeg: bone(1.9, 12, 0) };
    this.walkStyle = 'default'; this.stride = 0; this.clock = 0; this.emote = null;
    this.drag = 0; this.dragVel = 0; this.lastRoot = null; this.parts = []; this.fxClock = { stride: 0 };

    // cosmetics: one dynamic mesh set per bone, rebuilt every frame from the shape code above
    this.grain = grainTexture();
    this.solidMat = mcMaterial({ vertexColors: true, map: this.grain, side: THREE.DoubleSide });
    this.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
    // ears and tails: the game's fur.png, sharp pixels, cut-out tufts
    const furTex = new THREE.TextureLoader().load(new URL('./fur.png', import.meta.url).href, () => { if (!this.running) this.render?.(); });
    furTex.magFilter = furTex.minFilter = THREE.NearestFilter; furTex.generateMipmaps = false; rawTexture(furTex);
    this.furMat = mcMaterial({ vertexColors: true, map: furTex, side: THREE.DoubleSide, alphaCut: 0.5 });
    this.tailChain = new TailChain(); this.lastRigY = null;
    this.layers = {};
    for (const b of ['head', 'body', 'root']) {
      const parent = b === 'root' ? this.root : this.bones[b];
      const solid = new THREE.Mesh(new THREE.BufferGeometry(), this.solidMat), glow = new THREE.Mesh(new THREE.BufferGeometry(), this.glowMat);
      const halos = spriteCloud(false); halos.renderOrder = 5;
      solid.frustumCulled = glow.frustumCulled = false;
      parent.add(solid, glow, halos);
      const fur = new THREE.Mesh(new THREE.BufferGeometry(), this.furMat);
      fur.frustumCulled = false; parent.add(fur);
      this.layers[b] = { solid, glow, halos, fur };
    }
    this.picMesh = new THREE.Mesh(new THREE.BufferGeometry(), mcMaterial({ side: THREE.DoubleSide }));
    this.picMesh.frustumCulled = false; this.picMesh.visible = false; this.bones.body.add(this.picMesh);
    this.dustGlow = spriteCloud(false); this.dustDark = spriteCloud(true);
    this.dustGlow.renderOrder = 6; this.dustDark.renderOrder = 4;
    this.root.add(this.dustDark, this.dustGlow);

    this.skinMeshes = [];
    this.setSkin(null, 'classic');
    this.resize();
    if (!still) this.bindInput();
  }

  /* ---------------- state */
  setItems(items) {
    this.items = items || {};
    if (this.items.walk?.style && WALKS[this.items.walk.style]) this.walkStyle = this.items.walk.style;
  }
  /** Moves the picture sideways by px (CSS pixels), e.g. to centre the player beside a drawer. */
  setViewShift(px) { this.viewShift = Math.round(px) || 0; this.resize(); }
  setAnim(mode) {
    this.walkTarget = mode === 'walk' ? 1 : 0;
    if (mode === 'walk' && this.emote && EMOTES[this.emote.id].cancelOnMove) this.stopEmote();
  }
  /** Preview a walk style (null = the one you wear). */
  setWalkStyle(id) { this.walkStyle = WALKS[id] ? id : this.items.walk?.style && WALKS[this.items.walk.style] ? this.items.walk.style : 'default'; }
  /** Plays an emote from the start. Looping ones run until stopEmote(). */
  playEmote(id) {
    const e = EMOTES[id];
    if (!e) return;
    if (e.cancelOnMove) this.walkTarget = 0;
    if (this.emote?.sounding) this.onSound?.(this.emote.id, null); // the one it replaces goes quiet
    this.emote = { id, start: this.clock, end: null, lastU: -1, round: -1, sounding: false };
    this.onEmote?.(id);
  }
  stopEmote() { if (this.emote && this.emote.end === null) this.emote.end = this.clock; }
  get emoteId() { return this.emote && this.emote.end === null ? this.emote.id : null; }
  setFocus(name) {
    this.focus = FOCUS[name] ? name : 'full';
    const f = FOCUS[this.focus];
    // turn to the focus's angle the short way round; front views turn you back round if you face away
    const nearest = (goal) => this.yaw + ((((goal - this.yaw) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.yawGoal = f.yaw !== null ? nearest(f.yaw) : Math.cos(this.yaw) < 0.2 ? nearest(0.45) : null;
    this.zoom = 1;
  }
  setCapePicture(img, frames = 1, delay = 100) {
    if (!img) { this.cape = null; this.picMesh.visible = false; return; }
    const tex = new THREE.Texture(img); tex.needsUpdate = true;
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.LinearFilter; rawTexture(tex);
    this.picMesh.material.uniforms.map.value = tex;
    this.cape = { frames, delay };
  }
  setSkin(img, variant = 'classic') {
    for (const m of this.skinMeshes) { m.parent.remove(m); m.geometry.dispose(); }
    this.skinMeshes = [];
    let tex, T;
    if (img) {
      tex = new THREE.Texture(img); tex.needsUpdate = true;
      T = { w: img.width, h: img.height };
    } else { // a plain dark mannequin until the skin arrives
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const x = c.getContext('2d'); x.fillStyle = '#2a2338'; x.fillRect(0, 0, 64, 64);
      tex = new THREE.CanvasTexture(c); T = { w: 64, h: 64 };
    }
    tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; rawTexture(tex);
    const base = mcMaterial({ map: tex, alphaCut: 0.5, side: THREE.FrontSide });
    const over = mcMaterial({ map: tex, alphaCut: 0.5, side: THREE.DoubleSide });
    const modern = T.h >= 64, aw = variant === 'slim' ? 3 : 4;
    const add = (b, g, m) => { const mesh = new THREE.Mesh(g, m); this.bones[b].add(mesh); this.skinMeshes.push(mesh); };
    add('head', skinBox(T, 0, 0, 8, 8, 8, -4, -8, -4, 0), base);
    add('head', skinBox(T, 32, 0, 8, 8, 8, -4, -8, -4, 0.5), over);
    add('body', skinBox(T, 16, 16, 8, 12, 4, -4, 0, -2, 0), base);
    add('rightArm', skinBox(T, 40, 16, aw, 12, 4, aw === 3 ? -2 : -3, -2, -2, 0), base);
    add('rightLeg', skinBox(T, 0, 16, 4, 12, 4, -2, 0, -2, 0), base);
    if (modern) {
      add('body', skinBox(T, 16, 32, 8, 12, 4, -4, 0, -2, 0.25), over);
      add('rightArm', skinBox(T, 40, 32, aw, 12, 4, aw === 3 ? -2 : -3, -2, -2, 0.25), over);
      add('leftArm', skinBox(T, 32, 48, aw, 12, 4, -1, -2, -2, 0), base);
      add('leftArm', skinBox(T, 48, 48, aw, 12, 4, -1, -2, -2, 0.25), over);
      add('rightLeg', skinBox(T, 0, 32, 4, 12, 4, -2, 0, -2, 0.25), over);
      add('leftLeg', skinBox(T, 16, 48, 4, 12, 4, -2, 0, -2, 0), base);
      add('leftLeg', skinBox(T, 0, 48, 4, 12, 4, -2, 0, -2, 0.25), over);
    } else { // old 64×32 skins: the left limbs copy the right ones
      add('leftArm', skinBox(T, 40, 16, aw, 12, 4, -1, -2, -2, 0), base);
      add('leftLeg', skinBox(T, 0, 16, 4, 12, 4, -2, 0, -2, 0), base);
    }
  }

  /* ---------------- input: drag to turn (with momentum), wheel to zoom */
  bindInput() {
    const c = this.canvas;
    let last = null;
    c.addEventListener('pointerdown', (e) => { last = e.clientX; this.yawGoal = null; c.setPointerCapture(e.pointerId); c.classList.add('grabbing'); });
    c.addEventListener('pointermove', (e) => {
      if (last === null) return;
      const dx = e.clientX - last; last = e.clientX;
      this.yaw += dx * 0.011; this.yawVel = dx * 0.011;
    });
    const up = () => { last = null; c.classList.remove('grabbing'); };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom = Math.max(0.55, Math.min(1.35, this.zoom * (e.deltaY > 0 ? 1.08 : 0.93))); }, { passive: false });
    c.addEventListener('dblclick', () => this.setFocus(this.focus));
    this.dragging = () => last !== null;
  }

  /* 'performance': 1× resolution and no soft glow halos; 'ultra': full resolution and glow */
  setQuality(q) {
    this.lite = q === 'performance';
    if (this.still) return;
    this.renderer.setPixelRatio(this.lite ? 1 : Math.min(2, window.devicePixelRatio || 1));
    this.resize();
  }

  resize() {
    const w = this.canvas.clientWidth || this.canvas.width, h = this.canvas.clientHeight || this.canvas.height;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // the player sits in the middle of the space left of the floating drawer, not under it
    if (this.viewShift) this.camera.setViewOffset(w, h, this.viewShift, 0, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    // sprite sizes are in model pixels: 1/16 of a block, seen through a 30° lens
    const px = (h / (2 * Math.tan((this.camera.fov * Math.PI) / 360))) / 16;
    for (const l of Object.values(this.layers)) l.halos.material.uniforms.scale.value = px;
    this.dustGlow.material.uniforms.scale.value = this.dustDark.material.uniforms.scale.value = px;
  }

  /* ---------------- one frame */
  step(dt) {
    // turning: momentum after a drag, or a smooth turn to a focus angle
    // camera moves ease out (frame-rate independent), so tab changes glide rather than snap
    if (this.yawGoal !== null) { this.yaw += (this.yawGoal - this.yaw) * (1 - Math.exp(-dt * 4.2)); if (Math.abs(this.yawGoal - this.yaw) < 0.001) this.yawGoal = null; }
    else if (!this.dragging?.()) { this.yaw += this.yawVel; this.yawVel *= Math.pow(0.0025, dt); }
    const f = FOCUS[this.focus], k = 1 - Math.exp(-dt * 3.6);
    this.cam.target += (f.target - this.cam.target) * k;
    this.cam.dist += (f.dist * this.zoom - this.cam.dist) * k;
    this.walk += (this.walkTarget - this.walk) * Math.min(1, dt * 4);
    this.clock += dt;
    this.stride += dt * 1.315 * Math.max(this.walk, 0.0001); // Minecraft: 0.62 × 0.6662 / 2π strides a tick at full speed
  }

  pose(t, dt = 1 / 60) {
    const B = this.bones, w = this.walk;
    const p = t * 0.62, swing = Math.cos(p * 0.6662);
    const idleArm = Math.cos(t * 0.09) * 0.05 + 0.05, idleX = Math.sin(t * 0.067) * 0.05;
    // Minecraft's own pose: [rotX, rotY, rotZ, posX, posY, posZ] for every bone
    const P = {
      root: [0, 0, 0, 0, -Math.abs(Math.sin(p * 0.6662)) * 0.56 * w, 0],
      head: [Math.sin(t * 0.021) * 0.05 * (1 - w), Math.sin(t * 0.013) * 0.16 * (1 - w), 0, 0, 0, 0],
      body: [0, 0, 0, 0, 0, 0],
      rightArm: [swing * 1.0 * w + idleX * (1 - w), 0, idleArm, 0, 0, 0],
      leftArm: [-swing * 1.0 * w - idleX * (1 - w), 0, -idleArm, 0, 0, 0],
      rightLeg: [-swing * 1.1 * w, 0, 0, 0, 0, 0],
      leftLeg: [swing * 1.1 * w, 0, 0, 0, 0, 0],
    };
    let pivot = 24;
    // the walk style replaces the limbs' swing, as much as you're walking
    const style = WALKS[this.walkStyle];
    if (style?.cycle && w > 0.001) {
      const c = sampleClip(style.cycle, ((this.stride % 1) + 1) % 1);
      for (const [b, v] of Object.entries(c)) P[b] = b === 'root' ? v.map((x) => x * w) : mixPose(P[b], v, w);
    }
    // an emote takes over the bones it moves, blending in and out
    const em = this.emote;
    if (em) {
      const def = EMOTES[em.id], clip = def.clip, el = this.clock - em.start;
      let u = el / clip.length;
      if (!clip.loop && u >= 1) { this.emote = null; this.onEmote?.(null); }
      else {
        if (clip.loop) u %= 1;
        let k = Math.min(1, el / def.blend);
        if (em.end !== null) k = Math.min(k, Math.max(0, 1 - (this.clock - em.end) / def.blend));
        const c = sampleClip(clip, u);
        for (const [b, v] of Object.entries(c)) P[b] = mixPose(P[b], v, k);
        if (k > 0.5) pivot = clip.pivot;
        // its sound, as in game: once, or every time a repeating loop comes round; a loop goes quiet when stopped
        // (onSound(id, sound) plays it, onSound(id, null) stops it)
        if (def.sound && em.end === null) {
          const round = clip.loop && def.sound.repeat ? Math.floor(el / clip.length) : 0;
          if (round !== em.round) { em.round = round; em.sounding = true; this.onSound?.(em.id, def.sound); }
        } else if (em.sounding && clip.loop) { em.sounding = false; this.onSound?.(em.id, null); }
        // standing still, the limbs the emote leaves alone stop swinging; then keep the arms clear
        const still = k * Math.max(0, 1 - w * 4);
        if (still > 0) for (const b of ['rightArm', 'leftArm', 'rightLeg', 'leftLeg']) {
          if (c[b]) continue;
          P[b] = P[b].slice(); P[b][0] -= P[b][0] * still; P[b][1] -= P[b][1] * still;
          if (b.endsWith('Leg')) P[b][2] -= P[b][2] * still;
        }
        const A = {};
        for (const b of Object.keys(REST)) { const v = P[b]; A[b] = [v[0], v[1], v[2], REST[b][0] + v[3], REST[b][1] + v[4], REST[b][2] + v[5]]; }
        Clear.apply(A, k);
        for (const b of Object.keys(REST)) { const v = A[b]; P[b] = [v[0], v[1], v[2], v[3] - REST[b][0], v[4] - REST[b][1], v[5] - REST[b][2]]; }
        this.emoteFx(def, u, em);
        em.lastU = u;
        if (em.end !== null && k <= 0) { this.emote = null; this.onEmote?.(null); }
      }
    }
    for (const [b, bone] of Object.entries(B)) {
      const v = P[b];
      bone.rotation.set(v[0], v[1], v[2]);
      bone.position.set(bone.rest[0] + v[3], bone.rest[1] + v[4], bone.rest[2] + v[5]);
    }
    const r = P.root;
    this.rig.rotation.set(r[0], r[1], r[2]);
    this.rig.position.set(r[3], pivot + r[4], r[5]);
    this.rigIn.position.set(0, -pivot, 0);
    this.root.position.y = 1.5;
    this.gridMat.uniforms.offset.value = (this.stride * 0.42) % 1;

    // drag for scarves, wings and capes: a spring pulled by how fast the body moves
    const now = [r[0], r[4]];
    const motion = this.lastRoot && dt > 0 ? Math.min(2, Math.abs(now[0] - this.lastRoot[0]) / dt * 0.16 + Math.abs(now[1] - this.lastRoot[1]) / dt * 0.05) : 0;
    this.lastRoot = now;
    const target = w * (style?.drag ?? 1) + motion;
    this.dragVel += ((target - this.drag) * 70 - this.dragVel * 11) * dt;
    this.drag = Math.max(0, Math.min(1.8, this.drag + this.dragVel * dt));
    if (!dt) this.drag = target;

    // walk trails
    if (style?.cycle && w > 0.5) {
      for (const f of style.cycle.fx) {
        const n = Math.floor(this.stride / f.every), key = `${style.id}:${f.kind}:${f.every}`;
        if (this.fxClock[key] !== undefined && n !== this.fxClock[key]) this.spawn(f, this.items.walk, true);
        this.fxClock[key] = n;
      }
    }
    this.stepParts(dt);
  }

  emoteFx(def, u, em) {
    for (const f of def.clip.fx) {
      const prev = em.lastU;
      const crossed = u >= prev ? prev < f.at && u >= f.at : f.at > prev || f.at <= u; // (looped round)
      if (crossed) this.spawn(f, this.items.emotes ? { ...this.items.emotes, _def: def.defaults } : { color: def.defaults.primary, accent: def.defaults.accent, glow: def.defaults.bloom });
    }
  }

  /** Particles in root space (model pixels, y down, feet at 24). */
  spawn(f, colors, moving = false) {
    const c = colors || {};
    const pick = f.color === 'dark' ? 0x07050c : hex(f.color === 'accent' ? c.accent : c.color);
    const glow = (c.glow ?? 70) / 100, y0 = 24 - f.height, rnd = Math.random;
    for (let i = 0; i < f.count; i++) {
      const a = rnd() * Math.PI * 2, part = { color: pick, dark: f.color === 'dark', age: 0, glow };
      if (f.kind === 'ring') {
        const ang = (i / f.count) * Math.PI * 2;
        Object.assign(part, { at: [0, y0, 0], v: [Math.cos(ang) * f.spread * 1.4, -1, Math.sin(ang) * f.spread * 1.4], life: 0.9, size: 1.4 });
      } else if (f.kind === 'burst') {
        const e = rnd() * Math.PI - Math.PI / 2, sp = f.spread * (0.8 + rnd() * 1.4);
        Object.assign(part, { at: [0, y0, -2], v: [Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp - 4, Math.sin(a) * Math.cos(e) * sp], life: 0.6 + rnd() * 0.5, size: 1.1 });
      } else if (f.kind === 'rise') {
        const rr = rnd() * f.spread;
        Object.assign(part, { at: [Math.cos(a) * rr, y0, Math.sin(a) * rr], v: [0, -(8 + rnd() * 14), 0], life: 1.4 + rnd() * 1.2, size: 0.9 + rnd() * 0.6 });
      } else if (f.kind === 'smoke') {
        const rr = rnd() * f.spread;
        Object.assign(part, { at: [Math.cos(a) * rr, y0, Math.sin(a) * rr + 2], v: [0, -(2 + rnd() * 3), moving ? 22 * this.walk : 0], life: 0.9 + rnd() * 0.6, size: 3 + rnd() * 2.5, grow: 3 });
      } else { // trail: left on the floor, sliding away with the ground
        Object.assign(part, { at: [(rnd() - 0.5) * f.spread + (this.stride % 1 < 0.5 ? -1.9 : 1.9), 23.6, 1], v: [0, 0, moving ? 22 * this.walk : 0], life: 1.3, size: 1.2 + rnd() * 0.5 });
      }
      this.parts.push(part);
    }
    if (this.parts.length > 600) this.parts.splice(0, this.parts.length - 600);
  }
  stepParts(dt) {
    this.parts = this.parts.filter((q) => (q.age += dt) < q.life);
    for (const q of this.parts) { q.at = [q.at[0] + q.v[0] * dt, q.at[1] + q.v[1] * dt, q.at[2] + q.v[2] * dt]; q.v = q.v.map((x) => x * (1 - dt * 1.2)); }
  }

  build(t) {
    const it = this.items, w = this.drag;
    const V = { head: new Vox(), body: new Vox(), root: new Vox() }, dust = { glow: [], dark: [] };
    if (it.visor?.on) visor(V.head, it.visor, t);
    if (it.horns?.on) horns(V.head, it.horns, t);
    if (it.crown?.on) crown(V.head, it.crown, t);
    if (it.headwear?.on) accessory(V.head, it.headwear, meshOf('headwear', it.headwear.style), t);
    if (it.back?.on) accessory(V.body, it.back, meshOf('back', it.back.style), t);
    if (it.cloak?.on) cloak(V.body, it.cloak, t, w, !!(it.cloak.custom && this.cape));
    if (it.scarf?.on) scarf(V.body, it.scarf, t, w);
    if (it.wings?.on) wings(V.body, it.wings, t, w);
    if (it.aura?.on) aura(V.root, dust, it.aura, t);
    // ears and tails, with the same spring physics as the game
    const dt = this.frameDt || 0;
    if (it.tail?.on || it.ears?.on) {
      const rigY = this.rig.position.y, vert = this.lastRigY === null || !dt ? 0 : -(rigY - this.lastRigY) / dt / 16;
      this.lastRigY = rigY;
      const turn = dt ? Math.max(-1.3, Math.min(1.3, -(this.yawVel / dt) / 3.5)) : 0;
      if (it.tail?.on && !dt) { this.tailChain = new TailChain(); for (let i = 0; i < 60; i++) this.tailChain.step(w, 0, 0, false, t, 1 / 30); } // a still: the tail at rest
      else if (it.tail?.on) this.tailChain.step(w, this.dragging?.() ? turn : turn * 0.6, vert, false, t, dt);
      const ears = furOf('ears', it.ears?.style), tail = furOf('tail', it.tail?.style);
      if (it.ears?.on && ears) furEars(V.head, it.ears, ears, t, this.walk, false, 0);
      if (it.tail?.on && tail) furTail(V.body, it.tail, tail, this.tailChain);
    }
    for (const [b, v] of Object.entries(V)) {
      const L = this.layers[b];
      this.upload(L.solid.geometry, v.solid, true);
      this.upload(L.glow.geometry, v.glow);
      this.upload(L.fur.geometry, v.fur, true);
      fillCloud(L.halos, this.lite ? [] : v.halos.map((h) => ({ color: h.color, at: h.at, size: 2 + h.size * 3.2, alpha: 0.32 })), 0xffffff);
    }
    for (const q of this.parts) {
      const life = 1 - q.age / q.life, sz = q.size * (1 + (q.grow || 0) * (q.age / q.life)) * (0.8 + q.glow * 0.6);
      if (q.dark) dust.dark.push({ at: q.at, size: sz * 1.6, alpha: 0.5 * life });
      else dust.glow.push({ color: q.color, at: q.at, size: sz, alpha: Math.min(1, (0.35 + q.glow * 0.8) * life) });
    }
    fillCloud(this.dustGlow, dust.glow, 0xffffff);
    fillCloud(this.dustDark, dust.dark, 0x07050c);
    // your own cloak picture
    const pic = V.body.pic;
    this.picMesh.visible = pic.length > 0;
    if (pic.length) {
      const frame = Math.floor(performance.now() / this.cape.delay) % this.cape.frames, fr = this.cape.frames;
      const pos = [], uv = [], idx = [];
      pic.forEach((q, i) => {
        pos.push(...q.W[0], ...q.W[1], ...q.W[2], ...q.W[3]);
        const v0 = 1 - (frame + q.v0) / fr, v1 = 1 - (frame + q.v1) / fr;
        uv.push(0, v0, 1, v0, 1, v1, 0, v1);
        idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
      });
      const g = this.picMesh.geometry;
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
    }
  }

  /** raw: keep colours in sRGB, for mcMaterial (glow parts go through three's colour management). */
  upload(g, tris, raw = false) {
    const n = tris.length, pos = new Float32Array(n * 9), nor = new Float32Array(n * 9), col = new Float32Array(n * 9), uv = new Float32Array(n * 6);
    const c = new THREE.Color();
    tris.forEach((t, i) => {
      if (raw) c.setRGB(((t.color >> 16) & 255) / 255, ((t.color >> 8) & 255) / 255, (t.color & 255) / 255, THREE.LinearSRGBColorSpace);
      else c.setHex(t.color);
      for (let k = 0; k < 3; k++) {
        pos.set(t.W[k], i * 9 + k * 3); nor.set(t.n, i * 9 + k * 3);
        col[i * 9 + k * 3] = c.r; col[i * 9 + k * 3 + 1] = c.g; col[i * 9 + k * 3 + 2] = c.b;
        uv.set(t.uv[k], i * 6 + k * 2);
      }
    });
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }

  render(t = (performance.now() - this.t0) / 50, dt = 1 / 60) {
    this.step(dt);
    this.turntable.rotation.y = this.yaw;
    this.frameDt = dt;
    this.pose(t, dt);
    this.build(t);
    const ty = this.cam.target, d = this.cam.dist;
    this.camera.position.set(0, ty + d * 0.12, d);
    this.camera.lookAt(0, ty, 0);
    // the rim sits behind the player as seen from the camera

    this.renderer.render(this.scene, this.camera);
  }

  start() {
    if (this.raf) return;
    let last = performance.now();
    const loop = (now) => {
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (this.canvas.clientWidth && (this.canvas.width !== Math.round(this.canvas.clientWidth * this.renderer.getPixelRatio()))) this.resize();
      this.render(undefined, dt);
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }

  /** A still picture (for the item cards): these items, framed on one part, at a fixed moment. */
  snapshot(items, focus, t = 40, anim = null) {
    const f = typeof focus === 'string' ? { ...FOCUS[focus], yaw: FOCUS[focus].yaw ?? 0.5 } : focus;
    this.setItems(items);
    FOCUS.snap = { target: f.target, dist: f.dist, yaw: null };
    this.focus = 'snap'; this.zoom = 1; this.cam = { target: f.target, dist: f.dist };
    this.yaw = f.yaw; this.yawGoal = null; this.yawVel = 0;
    this.walk = anim?.walk ? 1 : 0; this.walkTarget = this.walk; this.stride = anim?.stride ?? 0;
    this.walkStyle = anim?.walk || 'default';
    this.parts = []; this.lastRoot = null; this.drag = this.walk;
    this.emote = anim?.emote ? { id: anim.emote, start: 0, end: null, lastU: anim.u ?? 0.5 } : null;
    this.clock = anim?.emote ? EMOTES[anim.emote].clip.length * (anim.u ?? 0.5) : 0;
    this.render(t, 0);
    this.emote = null; this.clock = 0; this.walk = this.walkTarget = 0;
    return this.canvas.toDataURL('image/png');
  }
}

// how each kind of card is framed: what's worth seeing of it
export const THUMB_FOCUS = {
  horns: { target: 1.9, dist: 2.5, yaw: 0.65 },
  visor: { target: 1.78, dist: 2.2, yaw: 0.3 },
  crown: { target: 2.0, dist: 2.5, yaw: 0.35 },
  scarf: { target: 1.45, dist: 3.0, yaw: 2.35 },
  cloak: { target: 1.05, dist: 4.9, yaw: Math.PI - 0.35 },
  wings: { target: 1.25, dist: 5.4, yaw: Math.PI - 0.3 },
  aura: { target: 0.95, dist: 5.6, yaw: 0.4 },
  headwear: { target: 1.95, dist: 2.7, yaw: 0.55 },
  back: { target: 1.2, dist: 4.2, yaw: Math.PI - 0.7 },
  ears: { target: 1.95, dist: 2.9, yaw: 0.5 },
  tail: { target: 0.85, dist: 4.4, yaw: Math.PI - 1.0 },
};
