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

const HEAD = '// Generated from shared/cosmetics-schema.ts by tools/build-schema.js. Don\'t edit by hand.\n';
function outputs() {
  const S = validate(readSchema());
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
