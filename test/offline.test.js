// Cracked / offline-mode servers: players are known by name and an "OfflinePlayer:<name>" UUID, and
// the cosmetics service follows both to the real player (cosmetics-worker/identity.js + worker.js).
const assert = require('assert');
const crypto = require('crypto');

class FakeKV {
  constructor() { this.m = new Map(); }
  async get(k, type) { const v = this.m.get(k); if (v === undefined) return null; return type === 'json' ? JSON.parse(v) : v; }
  async put(k, v) { this.m.set(k, typeof v === 'string' ? v : JSON.stringify(v)); }
  async delete(k) { this.m.delete(k); }
}

(async () => {
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  const id = await import('../cosmetics-worker/identity.js');
  const worker = await import('../cosmetics-worker/worker.js');
  let passed = 0;
  const ok = (n) => { passed++; console.log(`ok - ${n}`); };

  // Java: UUID.nameUUIDFromBytes(("OfflinePlayer:" + name).getBytes(UTF_8))
  const java = (n) => { const h = crypto.createHash('md5').update(`OfflinePlayer:${n}`).digest(); h[6] = (h[6] & 0x0f) | 0x30; h[8] = (h[8] & 0x3f) | 0x80; return h.toString('hex'); };
  for (const n of ['Jerrix', 'fulpe', 'Notch', 'A_b_9', 'x'.repeat(16)]) assert.strictEqual(id.offlineUuid(n), java(n), n);
  assert.strictEqual(id.offlineUuid('Notch'), 'b50ad385829d3141a2167e7d7539ba7f', 'the well-known offline UUID of Notch');
  assert.notStrictEqual(id.offlineUuid('jerrix'), id.offlineUuid('Jerrix'), 'case matters, as in Java');
  assert.ok(id.isOfflineUuid(id.offlineUuid('Jerrix')));
  assert.ok(!id.isOfflineUuid('60845b18e6194d1082a7f95218ab8f24'), 'a real (v4) UUID');
  ok('offline-mode UUIDs match Minecraft exactly');

  // names come from Mojang, never from the client; aliases follow name changes
  const REAL = '60845b18e6194d1082a7f95218ab8f24', OTHER = '0123456789abcdef0123456789abcdef';
  let mojangName = 'Jerrix', hits = 0;
  globalThis.fetch = async (u) => {
    u = String(u);
    if (u.endsWith(`/session/minecraft/profile/${REAL}`)) { hits++; return new Response(JSON.stringify({ id: REAL, name: mojangName })); }
    return new Response(null, { status: 404 });
  };
  const env = { COSMETICS: new FakeKV(), NONCE_SECRET: 'n' };
  assert.strictEqual(await id.nameOf(env, REAL), 'Jerrix');
  assert.strictEqual(await env.COSMETICS.get('n:jerrix'), REAL);
  assert.strictEqual(await env.COSMETICS.get(`a:${id.offlineUuid('Jerrix')}`), REAL);
  await id.nameOf(env, REAL);
  assert.strictEqual(hits, 1, 'kept for a while');
  // renamed on minecraft.net: the old name and its offline UUID stop pointing at them
  mojangName = 'Jerrix3';
  const nm = JSON.parse(await env.COSMETICS.get(`nm:${REAL}`)); nm.at = 0; await env.COSMETICS.put(`nm:${REAL}`, JSON.stringify(nm));
  assert.strictEqual(await id.nameOf(env, REAL), 'Jerrix3');
  assert.strictEqual(await env.COSMETICS.get('n:jerrix'), null);
  assert.strictEqual(await env.COSMETICS.get(`a:${id.offlineUuid('Jerrix')}`), null);
  assert.strictEqual(await id.realUuid(env, { name: 'JERRIX3' }), REAL, 'names in any case');
  assert.strictEqual(await id.realUuid(env, { uuid: id.offlineUuid('Jerrix3') }), REAL);
  assert.strictEqual(await id.realUuid(env, { uuid: OTHER }), OTHER, 'a real UUID is itself');
  assert.strictEqual(await id.realUuid(env, { name: 'Somebody' }), null);
  assert.strictEqual(await id.realUuid(env, { name: 'bad name!' }), null);
  ok('names and offline UUIDs point at the real player, and move when the name changes');

  // the public lookup the mod uses: by offline UUID, and by name
  await env.COSMETICS.put(`c:${REAL}`, JSON.stringify({ scarf: { on: true } }));
  await env.COSMETICS.put(`c:${OTHER}`, JSON.stringify({ horns: { on: true } }));
  const get = async (q) => (await worker.default.fetch(new Request(`https://api.example/v1/cosmetics?${q}`), env, { waitUntil: () => {} })).json();
  const off = id.offlineUuid('Jerrix3');
  let r = await get(`uuids=${off},${OTHER}`);
  assert.deepStrictEqual(r[off], { scarf: { on: true } }, 'answered under the UUID the server uses');
  assert.deepStrictEqual(r[OTHER], { horns: { on: true } });
  assert.strictEqual(r.names, undefined, 'no names part unless names were asked about');
  r = await get('names=jerrix3,Nobody_Here');
  assert.deepStrictEqual(r.names, { jerrix3: REAL });
  assert.deepStrictEqual(r[REAL], { scarf: { on: true } });
  r = await get(`uuids=${id.offlineUuid('Nobody_Here')}`);
  assert.deepStrictEqual(r, {});
  ok('looks are found by offline-mode UUID and by name');

  console.log(`\n${passed} tests passed`);
})().catch((e) => { console.error(e); process.exit(1); });
