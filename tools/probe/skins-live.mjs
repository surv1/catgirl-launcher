// Dev probe: the launcher's real skin code (src/main/skins.js) and the worker's skin lookup, against
// the live Mojang, NameMC, MineSkin and texture servers.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'probe-'));
require('../../src/main/paths').init(tmp);
const skins = require('../../src/main/skins');
const say = (m) => console.log(`::notice title=probe::${m}`);
const tryIt = async (label, fn) => { try { say(`${label}: ${await fn()}`); } catch (e) { say(`${label}: FAILED ${e.message}`); } };
const size = (d) => (d ? `${Math.round(d.length * 0.75)} bytes` : 'default skin');

await tryIt('account Jerrix by UUID', async () => { const t = Date.now(); const s = await skins.accountSkin('60845b18-e619-4d10-82a7-f95218ab8f24'); const t2 = Date.now(); await skins.accountSkin('60845b18e6194d1082a7f95218ab8f24'); return `${s.variant} ${size(s.dataUrl)} first ${t2 - t} ms, cached ${Date.now() - t2} ms`; });
await tryIt('lookup Jerrix', async () => { const s = await skins.lookup('Jerrix'); return `${s.name} ${s.variant} ${size(s.dataUrl)}`; });
await tryIt('lookup namemc profile', async () => { const s = await skins.lookup('https://namemc.com/profile/Dream.1'); return `${s.name} ${s.variant}`; });
await tryIt('lookup namemc skin', async () => { const s = await skins.lookup('https://namemc.com/skin/5d5eb6d84b57ea29'); return `${s.name} ${size(s.dataUrl)}`; });
await tryIt('lookup uuid', async () => (await skins.lookup('069a79f4-44e9-4726-a5be-fca90e38aaf5')).name);
await tryIt('lookup nobody', async () => (await skins.lookup('zz_nobody_here_zz')).name);
await tryIt('browse newest', async () => { const b = await skins.browse({}); return `${b.items.length} items, next ${!!b.next}`; });
await tryIt('browse knight p2', async () => { const a = await skins.browse({ q: 'knight' }); const b = await skins.browse({ q: 'knight', after: a.next }); return `${a.items.length}+${b.items.length}, overlap ${a.items.filter((x) => b.items.some((y) => y.id === x.id)).length}, names ${b.items.map((x) => x.name).slice(0, 5).join('|')}`; });
await tryIt('texture', async () => { const b = await skins.browse({ q: 'hoodie' }); return size(await skins.texture(b.items[0].hash)); });
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
const w = await import('../../cosmetics-worker/worker.js');
for (const q of ['Jerrix', 'https://namemc.com/profile/Dream.1', 'namemc.com/skin/5d5eb6d84b57ea29', 'zz_nobody_here_zz']) {
  await tryIt(`worker ${q}`, async () => { const r = await w.skinFor(w.parseSkinQuery(q)); return r ? `${r.model} ${r.png.byteLength} bytes` : 'not found'; });
}
