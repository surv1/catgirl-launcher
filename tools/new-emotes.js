// Writes the second batch of starter emotes to shared/emotes/ (run once; after that the files are
// the source and can be edited by hand or in Blockbench). Original work, CC0 like the rest.
//   node tools/new-emotes.js
// Keyframes here are [u (0..1 of the clip), xRot, yRot, zRot, x, y, z] in degrees and model pixels,
// Minecraft Java model axes (see tools/emote-files.js).
const fs = require('fs');
const path = require('path');
const E = require('./emote-files.js');

const D = Math.PI / 180;
// Bending forward at the hips by a degrees: the body turns round its top (the neck), so to keep the
// hips still the body (and the head and arms riding on it) also moves down and forward.
function hinge(a) {
  const c = Math.cos(a * D), s = Math.sin(a * D);
  const body = [0, 12 - 12 * c, -12 * s];
  const shoulder = [0, body[1] + 2 * c - 2, body[2] + 2 * s];
  return { body, head: body, shoulder };
}
const r2 = (n) => Math.round(n * 100) / 100;
const pos = (p) => p.map(r2);

const emotes = [];

// ---- Applause: hands meet in front of the chest, eight claps
{
  const out = [-62, -20, 0], close = [-62, -31, 0];
  const R = (k) => [k[0], k[1], k[2]], L = (k) => [k[0], -k[1], -k[2]];
  const keys = [[0, 0, 0, 3]], lkeys = [[0, 0, 0, -3]];
  const beats = 8, t0 = 0.12, t1 = 0.86;
  keys.push([t0, ...R(out)]); lkeys.push([t0, ...L(out)]);
  for (let i = 0; i < beats; i++) {
    const a = t0 + ((t1 - t0) * (i + 0.5)) / beats, b = t0 + ((t1 - t0) * (i + 1)) / beats;
    keys.push([r2(a), ...R(close)], [r2(b), ...R(out)]);
    lkeys.push([r2(a), ...L(close)], [r2(b), ...L(out)]);
  }
  keys.push([1, 0, 0, 3]); lkeys.push([1, 0, 0, -3]);
  emotes.push({
    id: 'applause', name: 'Applause', about: 'Clap for someone who earned it', icon: '✧', order: 9,
    defaults: { primary: '#facc15', accent: '#fde68a', bloom: 25 }, blend: 0.18, cancelOnMove: false, sound: { volume: 0.75, repeat: false },
    clip: { length: 2.4, loop: false, pivot: 24, look: 0.7, tracks: {
      rightArm: keys, leftArm: lkeys,
      head: [[0, 0], [0.12, -6], [0.5, -2], [0.86, -6], [1, 0]],
      body: [[0, 0], [0.12, 2], [0.86, 2], [1, 0]],
    }, fx: [{ at: 0.5, kind: 'burst', color: 'accent', count: 10, height: 18, spread: 3 }] },
  });
}

// ---- Shrug: shoulders up, palms out, head tilted
emotes.push({
  id: 'shrug', name: 'Shrug', about: 'No idea, honestly', icon: '¯', order: 10,
  defaults: { primary: '#94a3b8', accent: '#cbd5e1', bloom: 10 }, blend: 0.15, cancelOnMove: false, sound: { volume: 0.6, repeat: false },
  clip: { length: 1.6, loop: false, pivot: 24, look: 0.6, tracks: {
    rightArm: [[0, 0, 0, 3], [0.22, -28, 22, 30, 0, -1.5], [0.72, -28, 22, 30, 0, -1.5], [1, 0, 0, 3]],
    leftArm: [[0, 0, 0, -3], [0.22, -28, -22, -30, 0, -1.5], [0.72, -28, -22, -30, 0, -1.5], [1, 0, 0, -3]],
    head: [[0, 0], [0.22, -4, 0, 14], [0.72, -4, 0, 14], [1, 0]],
    body: [[0, 0], [0.22, -3], [0.72, -3], [1, 0]],
  }, fx: [] },
});

// ---- Courtly Bow: a hand to the waist, the other swept back, a deep bow from the hips
{
  const a = 38, h = hinge(a), z = [0, 0, 0];
  const hold = (u) => [u, a, 0, 0, ...pos(h.body)];
  emotes.push({
    id: 'courtly-bow', name: 'Courtly Bow', about: 'A sweeping bow from the waist', icon: '♛', order: 11,
    defaults: { primary: '#c4b5fd', accent: '#f5d0fe', bloom: 35 }, blend: 0.3, cancelOnMove: true, sound: { volume: 0.7, repeat: false },
    clip: { length: 2.6, loop: false, pivot: 24, look: 0, tracks: {
      body: [[0, 0], [0.18, 0], hold(0.4), hold(0.68), [0.9, 0], [1, 0]],
      head: [[0, 0], [0.18, 0], [0.4, a + 12, 0, 0, ...pos(h.head)], [0.68, a + 12, 0, 0, ...pos(h.head)], [0.9, 0], [1, 0]],
      rightArm: [[0, 0, 0, 3], [0.18, -55, -30, 4], [0.4, a - 70, -38, 2, ...pos(h.shoulder)], [0.68, a - 70, -38, 2, ...pos(h.shoulder)], [0.9, -10, 0, 3], [1, 0, 0, 3]],
      leftArm: [[0, 0, 0, -3], [0.18, 25, 0, -40], [0.4, a + 45, 0, -28, ...pos(h.shoulder)], [0.68, a + 45, 0, -28, ...pos(h.shoulder)], [0.9, 10, 0, -6], [1, 0, 0, -3]],
      rightLeg: [[0, 0], [0.18, 0, 0, 0], [0.4, -8], [0.68, -8], [1, 0]],
      leftLeg: [[0, 0], [0.18, 0], [0.4, 10], [0.68, 10], [1, 0]],
    }, fx: [{ at: 0.42, kind: 'ring', color: 'accent', count: 20, height: 0, spread: 14 }] },
  });
  void z;
}

// ---- Victory Cheer: both arms up in a V, two pumps and a hop
emotes.push({
  id: 'victory-cheer', name: 'Victory Cheer', about: 'Arms up, you won', icon: '★', order: 12,
  defaults: { primary: '#22d3ee', accent: '#facc15', bloom: 70 }, blend: 0.15, cancelOnMove: false, sound: { volume: 0.85, repeat: false },
  clip: { length: 2.0, loop: false, pivot: 24, look: 0.3, tracks: {
    root: [[0, 0], [0.18, 0, 0, 0, 0, 0.6], [0.32, 0, 0, 0, 0, -4.5], [0.46, 0, 0, 0, 0, 0], [0.56, 0, 0, 0, 0, 0.5], [1, 0]],
    rightArm: [[0, 0, 0, 3], [0.18, -150, 0, -22], [0.32, -172, 0, -28], [0.46, -150, 0, -20], [0.62, -172, 0, -28], [0.76, -150, 0, -20], [0.88, -150, 0, -20], [1, 0, 0, 3]],
    leftArm: [[0, 0, 0, -3], [0.18, -150, 0, 22], [0.32, -172, 0, 28], [0.46, -150, 0, 20], [0.62, -172, 0, 28], [0.76, -150, 0, 20], [0.88, -150, 0, 20], [1, 0, 0, -3]],
    head: [[0, 0], [0.18, -16], [0.88, -16], [1, 0]],
    rightLeg: [[0, 0], [0.18, -12], [0.32, 6], [0.46, 0], [1, 0]],
    leftLeg: [[0, 0], [0.18, -12], [0.32, 6], [0.46, 0], [1, 0]],
  }, fx: [
    { at: 0.32, kind: 'burst', color: 'accent', count: 22, height: 30, spread: 8 },
    { at: 0.62, kind: 'burst', color: 'primary', count: 18, height: 30, spread: 8 },
  ] },
});

// ---- Dab: face into the right elbow, left arm flung up and out
emotes.push({
  id: 'dab', name: 'Dab', about: 'Face in the elbow, arm to the sky', icon: '⟋', order: 13,
  defaults: { primary: '#f43f5e', accent: '#fb7185', bloom: 40 }, blend: 0.12, cancelOnMove: false, sound: { volume: 0.8, repeat: false },
  clip: { length: 1.5, loop: false, pivot: 24, look: 0, tracks: {
    rightArm: [[0, 0, 0, 3], [0.1, -95, 0, 8], [0.2, -122, -14, 6], [0.75, -122, -14, 6], [0.86, -95, 0, 8], [1, 0, 0, 3]],
    leftArm: [[0, 0, 0, -3], [0.2, -135, 0, 58], [0.75, -135, 0, 58], [1, 0, 0, -3]],
    head: [[0, 0], [0.2, 34, -30, 12], [0.75, 34, -30, 12], [1, 0]],
    body: [[0, 0], [0.2, 6, -10, 4], [0.75, 6, -10, 4], [1, 0]],
  }, fx: [{ at: 0.22, kind: 'burst', color: 'accent', count: 12, height: 26, spread: 6 }] },
});

// ---- Point: arm straight out at someone, the other hand on the hip, a little nod
emotes.push({
  id: 'point', name: 'Point', about: 'Hey, you!', icon: '➚', order: 14,
  defaults: { primary: '#fb923c', accent: '#fdba74', bloom: 30 }, blend: 0.15, cancelOnMove: false, sound: { volume: 0.75, repeat: false },
  clip: { length: 1.8, loop: false, pivot: 24, look: 0.2, tracks: {
    rightArm: [[0, 0, 0, 3], [0.18, -92, -6, 4], [0.32, -88, -6, 4], [0.46, -92, -6, 4], [0.8, -92, -6, 4], [1, 0, 0, 3]],
    leftArm: [[0, 0, 0, -3], [0.18, 18, -12, -34], [0.8, 18, -12, -34], [1, 0, 0, -3]],
    body: [[0, 0], [0.18, 0, -10, 0], [0.8, 0, -10, 0], [1, 0]],
    head: [[0, 0], [0.18, -4, -8, 0], [0.32, 6, -8, 0], [0.46, -4, -8, 0], [0.8, -4, -8, 0], [1, 0]],
  }, fx: [{ at: 0.2, kind: 'burst', color: 'accent', count: 8, height: 22, spread: 2 }] },
});

// ---- Ponder: hand to the chin, the other arm across the waist (loops until you move)
emotes.push({
  id: 'ponder', name: 'Ponder', about: 'Hand on chin, thinking it over', icon: '?', order: 15,
  defaults: { primary: '#818cf8', accent: '#c7d2fe', bloom: 25 }, blend: 0.35, cancelOnMove: true, sound: { volume: 0.45, repeat: false },
  clip: { length: 3.2, loop: true, pivot: 24, look: 0.3, tracks: {
    rightArm: [[0, -96, -18, 2], [0.5, -100, -18, 2], [1, -96, -18, 2]],
    leftArm: [[0, -38, 30, -6], [0.5, -36, 30, -6], [1, -38, 30, -6]],
    head: [[0, 18, -16, 10], [0.5, 20, -12, 6], [1, 18, -16, 10]],
    body: [[0, 5, -6, 0], [0.5, 5, -6, 1], [1, 5, -6, 0]],
  }, fx: [{ at: 0.1, kind: 'rise', color: 'accent', count: 4, height: 34, spread: 2 }] },
});

// ---- Jumping Jacks: arms up over the head and legs apart on each hop (loops until you move)
emotes.push({
  id: 'jumping-jacks', name: 'Jumping Jacks', about: 'Keep fit between rounds', icon: '✳', order: 16,
  defaults: { primary: '#34d399', accent: '#a7f3d0', bloom: 20 }, blend: 0.2, cancelOnMove: true, sound: { volume: 0.6, repeat: true },
  clip: { length: 1.0, loop: true, pivot: 24, look: 0.5, ease: 'smooth', tracks: {
    root: [[0, 0], [0.22, 0, 0, 0, 0, -2.5], [0.5, 0, 0, 0, 0, 0], [0.72, 0, 0, 0, 0, -2.5], [1, 0]],
    rightArm: [[0, 0, 0, 4], [0.5, 0, 0, 150, -1.2, -2], [1, 0, 0, 4]],
    leftArm: [[0, 0, 0, -4], [0.5, 0, 0, -150, 1.2, -2], [1, 0, 0, -4]],
    rightLeg: [[0, 0], [0.5, 0, 0, 16], [1, 0]],
    leftLeg: [[0, 0], [0.5, 0, 0, -16], [1, 0]],
  }, fx: [] },
});

if (require.main === module) {
  for (const e of emotes) fs.writeFileSync(path.join(E.DIR, `${e.id}.animation.json`), E.stringify(E.toFile(e)));
  console.log(`wrote ${emotes.length} emotes to ${path.relative(process.cwd(), E.DIR)}`);
}
module.exports = { emotes };
