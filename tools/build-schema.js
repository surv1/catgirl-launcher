// Builds plain copies of shared/cosmetics-schema.ts for everything that reads it.
//   node tools/build-schema.js          write them
//   node tools/build-schema.js --check  fail if any copy is out of date (npm test runs this)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

function readSchema() {
  const ts = fs.readFileSync(path.join(root, 'shared/cosmetics-schema.ts'), 'utf8');
  const a = ts.indexOf('/* @data-start */'), b = ts.indexOf('/* @data-end */');
  if (a < 0 || b < a) throw new Error('shared/cosmetics-schema.ts: data markers missing');
  // eslint-disable-next-line no-new-func
  return new Function(`return (${ts.slice(a + 17, b)});`)();
}

function validate(S) {
  const bones = ['root', 'head', 'body', 'rightArm', 'leftArm', 'rightLeg', 'leftLeg'];
  const hex = (h, where) => { if (!/^#[0-9a-f]{6}$/.test(h)) throw new Error(`${where}: bad colour ${h}`); };
  const clip = (c, where) => {
    if (!c) return;
    for (const [bone, keys] of Object.entries(c.tracks)) {
      if (!bones.includes(bone)) throw new Error(`${where}: unknown bone ${bone}`);
      if (!keys.length || keys[0][0] !== 0 || keys[keys.length - 1][0] !== 1) throw new Error(`${where}.${bone}: keys must start at 0 and end at 1`);
      keys.forEach((k, i) => { if (i && k[0] <= keys[i - 1][0]) throw new Error(`${where}.${bone}: key times must increase`); });
    }
    for (const f of c.fx) if (!['burst', 'ring', 'rise', 'trail', 'smoke'].includes(f.kind)) throw new Error(`${where}: fx kind ${f.kind}`);
  };
  const ids = new Set();
  for (const it of S.items) {
    if (ids.has(it.id)) throw new Error(`duplicate item ${it.id}`); ids.add(it.id);
    hex(it.color, it.id); if (it.second) hex(it.second[2], it.id);
  }
  for (const w of S.walks) { hex(w.defaults.primary, w.id); hex(w.defaults.accent, w.id); clip(w.cycle, w.id); }
  for (const e of S.emotes) { hex(e.defaults.primary, e.id); hex(e.defaults.accent, e.id); clip(e.clip, e.id); }
  if (S.wheel.defaults.length !== S.wheel.slots) throw new Error('wheel defaults must fill every slot');
  for (const id of S.wheel.defaults) if (id && !S.emotes.some((e) => e.id === id)) throw new Error(`wheel: unknown emote ${id}`);
  return S;
}

// shared/accessories/*.json become the styles of the "headwear" and "back" items.
function addAccessories(S) {
  const dir = path.join(root, 'shared/accessories');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')) : [];
  const all = files.map((f) => ({ f, a: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) }))
    .sort((x, y) => (x.a.order ?? 99) - (y.a.order ?? 99) || x.a.name.localeCompare(y.a.name));
  const num3 = (v, where) => { if (!Array.isArray(v) || v.length !== 3 || !v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 32)) throw new Error(`${where}: needs [x, y, z] (pixels, within 32)`); return v; };
  for (const { f, a } of all) {
    const item = S.items.find((it) => it.id === a.slot);
    if (!item) throw new Error(`shared/accessories/${f}: slot must be headwear or back`);
    if (!/^[a-z0-9-]+$/.test(a.id || '') || !a.name || !a.about) throw new Error(`shared/accessories/${f}: needs id (a-z, 0-9, -), name and about`);
    if (!Array.isArray(a.cubes) || !a.cubes.length || a.cubes.length > 64) throw new Error(`shared/accessories/${f}: needs 1 to 64 cubes`);
    const cubes = a.cubes.map((c, i) => {
      const w = `shared/accessories/${f} cube ${i + 1}`;
      if (!['primary', 'second'].includes(c.color) && !/^#[0-9a-f]{6}$/.test(c.color || '')) throw new Error(`${w}: color is primary, second or #rrggbb`);
      const out = { from: num3(c.from, w), to: num3(c.to, w), color: c.color };
      if (c.shade !== undefined) { if (!(c.shade >= 0 && c.shade <= 2)) throw new Error(`${w}: shade 0..2`); out.shade = c.shade; }
      if (c.glow) out.glow = true;
      if (c.rotate) { if (!['x', 'y', 'z'].includes(c.rotate.axis)) throw new Error(`${w}: rotate.axis x, y or z`); out.rotate = { axis: c.rotate.axis, angle: Number(c.rotate.angle) || 0, origin: num3(c.rotate.origin, w) }; }
      return out;
    });
    const mesh = { cubes };
    if (a.sway) mesh.sway = { axis: a.sway.axis, degrees: Number(a.sway.degrees) || 0, speed: Number(a.sway.speed) || 0, origin: num3(a.sway.origin, `shared/accessories/${f} sway`) };
    item.styles.push({ id: a.id, name: a.name, about: a.about, ...(a.colors ? { colors: a.colors } : {}), mesh });
  }
  for (const id of ['headwear', 'back']) { const it = S.items.find((x) => x.id === id); if (it && !it.styles.length) throw new Error(`no accessories for ${id} in shared/accessories`); }
}

const HEAD = '// Generated from shared/cosmetics-schema.ts and shared/emotes/*.animation.json by tools/build-schema.js. Don\'t edit by hand.\n';
function outputs() {
  const S = readSchema();
  S.emotes = require('./emote-files.js').readAll();
  addAccessories(S);
  validate(S);
  const js = `${HEAD}export const SCHEMA = ${JSON.stringify(S, null, 1)};\nexport default SCHEMA;\n`;
  return {
    'src/renderer/studio/schema.js': js,
    'docs/schema.js': js,
    'cosmetics-worker/schema.js': js,
    'src/main/schema.json': JSON.stringify(S, null, 1),
    'cosmetics-mod/src/main/resources/assets/voidscar_cosmetics/schema.json': JSON.stringify(S),
  };
}

if (require.main === module) {
  const out = outputs();
  if (process.argv[2] === '--check') {
    const lf = (t) => t.replace(/\r\n/g, '\n'); // Windows checkouts may have CRLF line endings
    const stale = Object.entries(out).filter(([f, c]) => !fs.existsSync(path.join(root, f)) || lf(fs.readFileSync(path.join(root, f), 'utf8')) !== c).map(([f]) => f);
    if (stale.length) { console.error(`Out of date: ${stale.join(', ')}. Run node tools/build-schema.js`); process.exit(1); }
    console.log('cosmetics schema copies are up to date');
  } else {
    for (const [f, c] of Object.entries(out)) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), c); }
    console.log(`wrote ${Object.keys(out).length} schema copies`);
  }
}
module.exports = { readSchema, validate, outputs };
