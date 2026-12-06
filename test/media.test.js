// The media rule (MEDIA.json): every picture in the repo says where it came from, and none is AI-made.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const media = JSON.parse(fs.readFileSync(path.join(root, 'MEDIA.json'), 'utf8'));
const kinds = new Set(Object.keys(media.kinds));
const glob = (p) => new RegExp(`^${p.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]+')}$`);
const rules = media.files.map((f) => ({ ...f, re: glob(f.path) }));

for (const f of media.files) {
  assert(kinds.has(f.kind), `${f.path}: unknown kind "${f.kind}"`);
  assert(f.source && f.source.length > 4, `${f.path}: say where it came from`);
  assert(!/\bai\b|ai-(made|generated)|midjourney|dall-?e|stable diffusion|firefly|upscal/i.test(f.source), `${f.path}: AI-made pictures aren't allowed`);
}

let files;
try { files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n'); } catch { files = []; }
const pictures = files.filter((f) => /\.(png|jpe?g|webp|gif|avif|bmp|tiff?)$/i.test(f) && !f.startsWith('node_modules/'));
const unlisted = pictures.filter((f) => !rules.some((r) => r.re.test(f)));
assert.deepStrictEqual(unlisted, [], `Pictures missing from MEDIA.json (say where each came from): ${unlisted.join(', ')}`);
// in-game screenshot folders hold screenshots only
for (const f of pictures.filter((x) => x.startsWith('docs/shots/'))) assert.strictEqual(rules.find((r) => r.re.test(f)).kind, 'screenshot', f);

console.log(`ok - media rule: ${pictures.length} pictures, each with its source, none AI-made`);
