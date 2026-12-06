// Emotes live in shared/emotes/<id>.animation.json: the Bedrock / Blockbench animation layout
// (bones, rotation and position keyframes in seconds), plus a "voidscar" block with everything that
// isn't an animation (name, wheel colours, particles, sound, how it blends).
//
// Conventions (so an animation made elsewhere comes out the right way round):
//   bones     root, head, body, rightArm, leftArm, rightLeg, leftLeg (Minecraft's player model)
//   rotation  degrees, Minecraft Java model axes: x+ swings an arm or leg backwards, x- forwards;
//             z+ lifts the right arm out sideways (the left arm uses z-). A file exported from
//             Blockbench's Bedrock format can set "voidscar": { "axes": "bedrock" }, which flips x and y.
//   position  model pixels, y down (so -2 is two pixels up)
//   time      seconds from 0 to animation_length; keys may be [x, y, z] or { "post": [x, y, z] }
//   ease      "smooth" (ease in and out between keys, the default), "linear" or "spline"
//
// Used by tools/build-schema.js (reading) and to write the files from the schema (writing).
const fs = require('fs');
const path = require('path');

const BONES = ['root', 'head', 'body', 'rightArm', 'leftArm', 'rightLeg', 'leftLeg'];
const DIR = path.join(__dirname, '..', 'shared', 'emotes');
const r4 = (n) => Math.round(n * 1e4) / 1e4;
const r6 = (n) => Math.round(n * 1e6) / 1e6;

/** One emote as the schema has it → the file's JSON. */
function toFile(e) {
  const L = e.clip.length, bones = {};
  for (const [bone, keys] of Object.entries(e.clip.tracks)) {
    const rot = {}, pos = {};
    let anyPos = false;
    for (const k of keys) {
      const t = r6(k[0] * L).toFixed(4).replace(/0+$/, '').replace(/\.$/, '.0');
      const v = [1, 2, 3, 4, 5, 6].map((i) => k[i] || 0);
      rot[t] = v.slice(0, 3);
      pos[t] = v.slice(3);
      if (v[3] || v[4] || v[5]) anyPos = true;
    }
    bones[bone] = anyPos ? { rotation: rot, position: pos } : { rotation: rot };
  }
  const { clip, ...meta } = e;
  return {
    format_version: '1.8.0',
    animations: { [`animation.voidscar.${e.id}`]: { loop: !!clip.loop, animation_length: L, bones } },
    voidscar: { ...meta, pivot: clip.pivot, look: clip.look, ...(clip.ease ? { ease: clip.ease } : {}), fx: clip.fx },
  };
}

const vec = (v, where) => {
  const a = Array.isArray(v) ? v : v && Array.isArray(v.post) ? v.post : null;
  if (!a || a.length !== 3 || !a.every((n) => typeof n === 'number' && Number.isFinite(n))) throw new Error(`${where}: a keyframe must be [x, y, z] numbers`);
  return a;
};

/** A file's JSON → the emote as the schema has it. */
function fromFile(json, file = 'emote') {
  const v = json.voidscar;
  if (!v || !v.id) throw new Error(`${file}: needs a "voidscar" block with an id`);
  const anims = Object.values(json.animations || {});
  if (anims.length !== 1) throw new Error(`${file}: needs exactly one animation`);
  const a = anims[0], L = Number(a.animation_length);
  if (!(L > 0)) throw new Error(`${file}: animation_length must be more than 0`);
  const flip = v.axes === 'bedrock' ? [-1, -1, 1] : [1, 1, 1];
  const tracks = {};
  for (const [bone, ch] of Object.entries(a.bones || {})) {
    if (!BONES.includes(bone)) throw new Error(`${file}: unknown bone "${bone}" (use ${BONES.join(', ')})`);
    const rot = ch.rotation || {}, pos = ch.position || {};
    const times = [...new Set([...Object.keys(rot), ...Object.keys(pos)].map(Number))].sort((x, y) => x - y);
    if (!times.length) continue;
    if (times[0] !== 0 || Math.abs(times[times.length - 1] - L) > 1e-6) throw new Error(`${file}: ${bone} must have keys at 0 and at ${L}`);
    // a channel without a key at some time takes the straight-line value between its neighbours
    const at = (chan, t, where) => {
      const ks = Object.keys(chan).map(Number).sort((x, y) => x - y);
      if (!ks.length) return [0, 0, 0];
      const key = (k) => vec(chan[Object.keys(chan).find((s) => Number(s) === k)], `${where} at ${k}s`);
      if (t <= ks[0]) return key(ks[0]);
      for (let i = 1; i < ks.length; i++) if (t <= ks[i]) {
        const p = key(ks[i - 1]), q = key(ks[i]), f = (t - ks[i - 1]) / (ks[i] - ks[i - 1]);
        return p.map((x, j) => x + (q[j] - x) * f);
      }
      return key(ks[ks.length - 1]);
    };
    tracks[bone] = times.map((t) => {
      const r = at(rot, t, `${file} ${bone} rotation`).map((x, j) => x * flip[j]), p = at(pos, t, `${file} ${bone} position`);
      const k = [r4(t / L), ...r.map(r4), ...p.map(r4)];
      while (k.length > 2 && k[k.length - 1] === 0) k.pop(); // [u, rx] when nothing else moves
      return k;
    });
  }
  const { axes, order, pivot, look, ease, fx, ...meta } = v;
  return { ...meta, clip: { length: L, loop: !!a.loop, pivot: pivot ?? 24, look: look ?? 0, ...(ease ? { ease } : {}), tracks, fx: fx || [] } };
}

/** Every emote in shared/emotes, in wheel order then by "order" then by name. */
function readAll(dir = DIR) {
  if (!fs.existsSync(dir)) return [];
  const orderOf = {};
  return fs.readdirSync(dir).filter((f) => f.endsWith('.animation.json'))
    .map((f) => { const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); orderOf[j.voidscar?.id] = j.voidscar?.order; return fromFile(j, f); })
    .map((e) => e)
    .sort((a, b) => (orderOf[a.id] ?? 99) - (orderOf[b.id] ?? 99) || a.name.localeCompare(b.name));
}

/** JSON with each keyframe and each short list on one line, as people write these by hand. */
function stringify(json) {
  return JSON.stringify(json, null, 2).replace(/\[\s*(-?[\d.e+-]+),\s*(-?[\d.e+-]+),\s*(-?[\d.e+-]+)\s*\]/g, '[$1, $2, $3]') + '\n';
}

module.exports = { BONES, DIR, toFile, fromFile, readAll, stringify };
