// Cosmetics: launcher saving + the real worker code, end to end, with Mojang and Cloudflare faked.
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cos-'));
require('../src/main/paths').init(tmp);
const cosmetics = require('../src/main/cosmetics');

(async () => {
  const worker = await import('../cosmetics-worker/worker.js');
  const SECRET = 'test-secret-that-is-long-enough';

  // ---- pure bits
  const n = cosmetics.normalize({ horns: { on: 1, color: '#ABCDEF', tip: 'red', glow: 140 }, aura: { on: true, color: 'nope', style: 'sparks', glow: 25 }, hat: { on: true } });
  assert.deepStrictEqual(n, {
    horns: { on: true, color: '#abcdef', style: 'swept', tip: '#c026d3', glow: 100 },
    cloak: { on: false, color: '#12101a', style: 'rift', trim: '#9333ea', glow: 70 },
    scarf: { on: false, color: '#171226', style: 'void', trim: '#a855f7', glow: 70 },
    crown: { on: false, color: '#c4b5fd', style: 'crown', glow: 70 },
    wings: { on: false, color: '#2e2442', style: 'seraph', glow: 70 },
    aura: { on: true, color: '#9333ea', style: 'sparks', accent: '#f43f5e', glow: 25 },
    visor: { on: false, color: '#0d0a16', style: 'rift', lens: '#c026d3', glow: 70 },
    ears: { on: false, color: '#e8833a', style: 'fox', inner: '#f6c9b3', glow: 70 },
    tail: { on: false, color: '#e8833a', style: 'fluffy', tip: '#fdf4e7', glow: 70 },
    headwear: { on: false, color: '#2a2236', style: 'top-hat', second: '#f9a8d4', glow: 70 },
    back: { on: false, color: '#3b2f4f', style: 'backpack', second: '#a855f7', glow: 70 },
    walk: { style: 'default', color: '#9333ea', accent: '#c026d3', glow: 60 },
    emotes: { color: '#9333ea', accent: '#c026d3', glow: 75, wheel: ['wave', 'crimson-salute', 'backflip', 'void-rift-summon', 'shadow-meditation', 'breakdance', 'sit', 'facepalm'] },
  });
  // walk styles, emote colours and the wheel
  const ae = cosmetics.normalize({ walk: { style: 'shadow-sprint', color: '#FF0000', glow: 500 }, emotes: { wheel: ['backflip', 'nope', null, 'wave'] }, visor: { on: true, style: 'shard' } });
  assert.deepStrictEqual(ae.walk, { style: 'shadow-sprint', color: '#ff0000', accent: '#c026d3', glow: 100 });
  assert.deepStrictEqual(ae.emotes.wheel, ['backflip', null, null, 'wave', null, null, null, null]);
  assert.strictEqual(cosmetics.normalize({ walk: { style: 'moonwalk' } }).walk.style, 'default');
  assert.strictEqual(ae.visor.style, 'shard');
  // the service keeps the same, minus your wheel (that only matters on your own PC)
  const wc = worker.clean(ae);
  assert.deepStrictEqual(wc.walk, ae.walk);
  assert.deepStrictEqual(wc.emotes, { color: '#9333ea', accent: '#c026d3', glow: 75 });
  assert.deepStrictEqual(wc.visor, ae.visor);
  assert.strictEqual(cosmetics.normalize({ wings: { on: true, style: 'fallen' } }).wings.style, 'fallen');
  assert.strictEqual(cosmetics.normalize({ wings: { on: true, style: 'dragon' } }).wings.style, 'seraph');
  assert.strictEqual(cosmetics.normalize({ scarf: { style: 'crimson' } }).scarf.style, 'crimson');
  assert.strictEqual(cosmetics.normalize({ crown: { style: 'halo' } }).crown.style, 'halo');
  assert.strictEqual(cosmetics.normalize({ aura: { glow: 0 } }).aura.glow, 0, 'no glow is allowed');
  // saves from before scarves: the cloak's scarf style becomes a real scarf, and "orbit" is now Runes
  const preScarf = cosmetics.normalize({ cloak: { on: true, style: 'scarf', color: '#222222', trim: '#ff0000' }, aura: { on: true, style: 'orbit' } });
  assert.deepStrictEqual([preScarf.cloak.on, preScarf.scarf.on, preScarf.scarf.style, preScarf.scarf.color, preScarf.scarf.trim], [false, true, 'void', '#222222', '#ff0000']);
  assert.strictEqual(preScarf.aura.style, 'runes');
  // very old saves: ears come back as fur ears, and your own cape picture moves onto the cloak
  const oldSave = cosmetics.normalize({ ears: { on: true, style: 'cat' }, cape: { on: true, custom: { sha: 'a'.repeat(64), frames: 2, delay: 50 } } });
  assert.deepStrictEqual([oldSave.ears.on, oldSave.ears.style], [true, 'fox']);
  assert.deepStrictEqual(oldSave.cloak.custom, { sha: 'a'.repeat(64), frames: 2, delay: 50 });
  // the simple Cat Ears and Fox Tail accessories became fur Ears and a Tail, colours kept (launcher and service alike)
  for (const fix of [cosmetics.normalize, worker.clean]) {
    const m = fix({ headwear: { on: true, style: 'cat-ears', color: '#111111', second: '#FF00AA' }, back: { on: true, style: 'fox-tail', color: '#ea7a2c', second: '#fdf4e7' } });
    assert.deepStrictEqual(m.ears, { on: true, color: '#111111', style: 'fox', inner: '#ff00aa', glow: 70 });
    assert.deepStrictEqual(m.tail, { on: true, color: '#ea7a2c', style: 'fluffy', tip: '#fdf4e7', glow: 70 });
    assert.deepStrictEqual([m.headwear.on, m.back.on], [false, false]);
  }
  assert.deepStrictEqual(worker.clean({ tail: { on: true, style: 'nine', color: '#F2D7A8', tip: '#FFFFFF' } }).tail, { on: true, color: '#f2d7a8', style: 'nine', tip: '#ffffff', glow: 70 });
  assert.deepStrictEqual(worker.clean({ aura: { on: true, style: 'runes', accent: '#FFFFFF', glow: '40' } }), { aura: { on: true, color: '#9333ea', style: 'runes', accent: '#ffffff', glow: 40 } });
  assert.deepStrictEqual(worker.clean({ cloak: { on: true, style: 'skull', trim: '#FFD34D' } }), { cloak: { on: true, color: '#12101a', style: 'rift', trim: '#ffd34d', glow: 70 } });
  // a skin link passes only if it's Mojang's own skin server
  assert.deepStrictEqual(worker.clean({ skin: { url: 'http://textures.minecraft.net/texture/3b60a1f6d562f52aaebbf1434f1de147933a3affe0e764fa49ea057536623cd3', slim: 1 } }).skin, { url: 'https://textures.minecraft.net/texture/3b60a1f6d562f52aaebbf1434f1de147933a3affe0e764fa49ea057536623cd3', slim: true });
  assert.strictEqual(worker.clean({ skin: { url: 'https://evil.example/texture/abcdef0123456789' } }).skin, undefined);
  assert.strictEqual(worker.clean({ skin: { url: 'https://textures.minecraft.net/texture/../x' } }).skin, undefined);
  assert.deepStrictEqual(worker.clean({ scarf: { on: true, style: 'tattered' } }), { scarf: { on: true, color: '#171226', style: 'tattered', trim: '#a855f7', glow: 70 } });
  assert.deepStrictEqual(worker.clean({ cloak: { on: true, style: 'scarf' } }).scarf.on, true, 'old launchers\' scarf');
  assert.deepStrictEqual(worker.clean({ horns: { on: true, color: '#00FF00' }, hat: { on: true }, evil: { on: true }, crown: 'x' }), { horns: { on: true, color: '#00ff00', style: 'swept', tip: '#c026d3', glow: 70 } });
  const nonce = await worker.makeNonce(SECRET);
  assert.ok(await worker.checkNonce(SECRET, nonce));
  assert.ok(!(await worker.checkNonce('other-secret', nonce)), 'nonce signed with another secret');
  assert.ok(!(await worker.checkNonce(SECRET, nonce, Date.now() + 3 * 60 * 1000)), 'nonce expires');
  assert.ok(!(await worker.checkNonce(SECRET, nonce.replace(/.$/, (c) => (c === '0' ? '1' : '0')))), 'tampered nonce');
  assert.strictEqual(cosmetics.isoToMillis('2026-10-08T01:02:03.123456Z'), Date.UTC(2026, 9, 8, 1, 2, 3, 123));
  assert.strictEqual(cosmetics.isoToMillis('2026-10-08T01:02:03Z'), Date.UTC(2026, 9, 8, 1, 2, 3));

  // ---- fake Cloudflare (KV + cache) and Mojang
  const kv = new Map();
  const env = {
    NONCE_SECRET: SECRET,
    COSMETICS: {
      get: async (k, type) => (kv.has(k) ? (type === 'json' ? JSON.parse(kv.get(k)) : type === 'arrayBuffer' ? kv.get(k).buffer.slice(kv.get(k).byteOffset, kv.get(k).byteOffset + kv.get(k).byteLength) : kv.get(k)) : null),
      put: async (k, v) => { kv.set(k, v); },
      delete: async (k) => { kv.delete(k); },
    },
  };
  global.caches = { default: { match: async () => undefined, put: async () => {} } };
  const ctx = { waitUntil: () => {} };
  const realFetch = global.fetch;
  // Fake Mojang: a "Mojang" signing key, and per-account player certificates signed by it,
  // exactly like https://api.minecraftservices.com/player/certificates.
  const mojang = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const mojangPub = mojang.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const PROFILES = { TOKEN: '0123456789abcdef0123456789abcdef', OTHER: 'ffffffffffffffffffffffffffffffff' };
  const pem = (label, der) => `-----BEGIN ${label}-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;
  function certFor(uuid, expiresAt = Date.now() + 48 * 3600e3) {
    const kp = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const spki = kp.publicKey.export({ type: 'spki', format: 'der' });
    const payload = Buffer.alloc(24 + spki.length);
    Buffer.from(uuid, 'hex').copy(payload, 0);
    payload.writeBigUInt64BE(BigInt(expiresAt), 16);
    spki.copy(payload, 24);
    const iso = new Date(expiresAt).toISOString().replace('Z', '456Z'); // Mojang sends microseconds
    return {
      keyPair: { privateKey: pem('RSA PRIVATE KEY', kp.privateKey.export({ type: 'pkcs8', format: 'der' })), publicKey: pem('RSA PUBLIC KEY', spki) },
      publicKeySignatureV2: crypto.sign('sha1', payload, mojang.privateKey).toString('base64'),
      expiresAt: iso, refreshedAfter: iso,
    };
  }
  let certCalls = 0;
  global.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.startsWith('https://api.example.test/')) return worker.default.fetch(new Request(u, opts), env, ctx);
    if (u === 'https://api.minecraftservices.com/publickeys') return Response.json({ playerCertificateKeys: [{ publicKey: mojangPub }] });
    if (u === 'https://api.minecraftservices.com/player/certificates') {
      certCalls++;
      const uuid = PROFILES[String(opts.headers?.Authorization || '').replace('Bearer ', '')];
      return uuid ? Response.json(certFor(uuid)) : new Response('', { status: 401 });
    }
    throw new Error(`unexpected fetch ${u}`);
  };

  const API = 'https://api.example.test';
  const acc = { uuid: '0123456789abcdef0123456789abcdef', name: 'Jerrix', mcToken: 'TOKEN' };
  const items = cosmetics.normalize({ horns: { on: true }, aura: { on: true }, wings: { on: true, style: 'fallen', color: '#7f1d1d' }, crown: { on: true, style: 'halo' } });

  // ---- saving works end to end
  const r = await cosmetics.saveAndSync(API, acc, items);
  assert.strictEqual(r.synced, true, r.error);
  assert.deepStrictEqual(cosmetics.get(acc.uuid), { items, synced: true });
  const res = await fetch(`${API}/v1/cosmetics?uuids=${acc.uuid},ffffffffffffffffffffffffffffffff,not-a-uuid`);
  const all = await res.json();
  assert.deepStrictEqual(Object.keys(all), [acc.uuid]);
  assert.strictEqual(all[acc.uuid].horns.on, true);
  assert.strictEqual(all[acc.uuid].cloak.on, false);
  assert.strictEqual(all[acc.uuid].wings.style, 'fallen');
  assert.strictEqual(all[acc.uuid].crown.style, 'halo');

  // ---- someone else can't save as you
  const signNonce = (c, nonce) => {
    const key = crypto.createPrivateKey({ key: Buffer.from(c.keyPair.privateKey.replace(/-----[^-]+-----|\s/g, ''), 'base64'), format: 'der', type: 'pkcs8' });
    return crypto.sign('sha256', Buffer.from(nonce), key).toString('base64');
  };
  const certBody = (c) => ({ publicKey: c.keyPair.publicKey.replace(/-----[^-]+-----|\s/g, ''), expiresAt: cosmetics.isoToMillis(c.expiresAt), signature: c.publicKeySignatureV2 });
  let ch = await (await fetch(`${API}/v1/challenge`, { method: 'POST' })).json();
  const other = certFor(PROFILES.OTHER);
  // their own valid key, but claiming to be you
  let bad = await fetch(`${API}/v1/me`, { method: 'PUT', body: JSON.stringify({ uuid: acc.uuid, nonce: ch.nonce, cert: certBody(other), sig: signNonce(other, ch.nonce), cosmetics: { cloak: { on: true } } }) });
  assert.strictEqual(bad.status, 403, "another player's key can't save as you");
  // a key Mojang never signed
  const forged = certFor(acc.uuid); forged.publicKeySignatureV2 = other.publicKeySignatureV2;
  bad = await fetch(`${API}/v1/me`, { method: 'PUT', body: JSON.stringify({ uuid: acc.uuid, nonce: ch.nonce, cert: certBody(forged), sig: signNonce(forged, ch.nonce), cosmetics: {} }) });
  assert.strictEqual(bad.status, 403, 'forged key');
  // the right key but signing a different code
  const mine = certFor(acc.uuid);
  bad = await fetch(`${API}/v1/me`, { method: 'PUT', body: JSON.stringify({ uuid: acc.uuid, nonce: ch.nonce, cert: certBody(mine), sig: signNonce(mine, 'something else'), cosmetics: {} }) });
  assert.strictEqual(bad.status, 403, 'signature must cover the code');
  // an expired key
  const old = certFor(acc.uuid, Date.now() - 1000);
  bad = await fetch(`${API}/v1/me`, { method: 'PUT', body: JSON.stringify({ uuid: acc.uuid, nonce: ch.nonce, cert: certBody(old), sig: signNonce(old, ch.nonce), cosmetics: {} }) });
  assert.strictEqual(bad.status, 403, 'expired key');
  // ...and a code can't be used twice
  const ok = await fetch(`${API}/v1/me`, { method: 'PUT', body: JSON.stringify({ uuid: acc.uuid, nonce: ch.nonce, cert: certBody(mine), sig: signNonce(mine, ch.nonce), cosmetics: items }) });
  assert.strictEqual(ok.status, 200, await ok.clone().text());
  bad = await fetch(`${API}/v1/me`, { method: 'PUT', body: JSON.stringify({ uuid: acc.uuid, nonce: ch.nonce, cert: certBody(mine), sig: signNonce(mine, ch.nonce), cosmetics: items }) });
  assert.strictEqual(bad.status, 400, 'nonce reuse');
  // the built-in Mojang keys parse, and the live list gets cached
  assert.ok(JSON.parse(kv.get('mojangkeys')).includes(mojangPub));

  // ---- wrong token: saved locally, not online, with a readable reason
  PROFILES.TOKEN3 = 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
  const acc3 = { uuid: PROFILES.TOKEN3, name: 'Friend', mcToken: 'EXPIRED' };
  const r2 = await cosmetics.saveAndSync(API, acc3, { ...items, cloak: { on: true, color: '#ffffff' } });
  assert.strictEqual(r2.synced, false);
  assert.match(r2.error, /login has expired/);
  assert.strictEqual(cosmetics.get(acc3.uuid).items.cloak.on, true);
  assert.strictEqual(cosmetics.get(acc3.uuid).synced, false);
  // the launch-time retry fixes it once the login works
  await cosmetics.retryIfNeeded(API, { ...acc3, mcToken: 'TOKEN3' });
  assert.strictEqual(cosmetics.get(acc3.uuid).synced, true);
  const after = await (await fetch(`${API}/v1/cosmetics?uuids=${acc3.uuid}`)).json();
  assert.strictEqual(after[acc3.uuid].cloak.color, '#ffffff');
  // the signed key is reused while it's valid, even if the login token has expired since
  const calls = certCalls;
  assert.strictEqual((await cosmetics.saveAndSync(API, { ...acc, mcToken: 'EXPIRED' }, items)).synced, true);
  assert.strictEqual(certCalls, calls);

  // ---- service offline: still saved for you
  const r3 = await cosmetics.saveAndSync('https://offline.example.test', acc, items);
  assert.strictEqual(r3.synced, false);
  assert.match(r3.error, /Couldn't reach/);

  // ---- the file the in-game mod reads
  const game = path.join(tmp, 'game');
  cosmetics.writeForGame(game, API, acc);
  const forGame = JSON.parse(fs.readFileSync(path.join(game, 'config', 'voidscar-cosmetics.json'), 'utf8'));
  assert.strictEqual(forGame.api, API);
  assert.strictEqual(forGame.uuid, acc.uuid);
  assert.strictEqual(forGame.items.horns.on, true);

  // ---- cape pictures: saved on this PC, uploaded with the cosmetics, served to everyone
  const zlib = require('zlib');
  const png = (w, h) => {
    const crc = (buf) => { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
    const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
    const raw = Buffer.alloc((w * 4 + 1) * h, 0x7f);
    for (let y = 0; y < h; y++) raw[y * (w * 4 + 1)] = 0;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  };
  assert.throws(() => cosmetics.saveCapePicture(png(64, 64).toString('base64'), 1, 100), /wrong size/);
  const strip = png(60, 96 * 3);
  const custom = cosmetics.saveCapePicture(strip.toString('base64'), 3, 70);
  assert.strictEqual(custom.frames, 3);
  assert.strictEqual(custom.sha, crypto.createHash('sha256').update(strip).digest('hex'));
  const withCape = cosmetics.normalize({ ...items, cloak: { on: true, style: 'sigil', custom } });
  assert.deepStrictEqual(withCape.cloak.custom, custom);
  const r4 = await cosmetics.saveAndSync(API, acc, withCape);
  assert.strictEqual(r4.synced, true, r4.error);
  const online = (await (await fetch(`${API}/v1/cosmetics?uuids=${acc.uuid}`)).json())[acc.uuid].cloak;
  assert.strictEqual(online.image, custom.sha);
  assert.strictEqual(online.frames, 3);
  assert.strictEqual(online.delay, 70);
  assert.strictEqual(online.custom, undefined, 'local-only fields never go online');
  const served = await fetch(`${API}/v1/cape/${custom.sha}.png`);
  assert.strictEqual(served.status, 200);
  assert.ok(Buffer.from(await served.arrayBuffer()).equals(strip));
  // the game gets your own picture straight from this PC
  cosmetics.writeForGame(path.join(tmp, 'game2'), API, acc, { showCapePictures: false });
  const g2 = JSON.parse(fs.readFileSync(path.join(tmp, 'game2', 'config', 'voidscar-cosmetics.json'), 'utf8'));
  assert.strictEqual(g2.showCapePictures, false);
  assert.strictEqual(g2.items.cloak.image, custom.sha);
  assert.ok(fs.existsSync(g2.items.cloak.file));
  // moderation: an admin can take a picture down, and it can't come back
  env.ADMIN_TOKEN = 'admin-secret';
  let down = await fetch(`${API}/v1/admin/remove-cape`, { method: 'POST', headers: { authorization: 'Bearer nope' }, body: JSON.stringify({ uuid: acc.uuid }) });
  assert.strictEqual(down.status, 403);
  down = await fetch(`${API}/v1/admin/remove-cape`, { method: 'POST', headers: { authorization: 'Bearer admin-secret' }, body: JSON.stringify({ uuid: acc.uuid }) });
  assert.strictEqual((await down.json()).removed, true);
  assert.strictEqual((await fetch(`${API}/v1/cape/${custom.sha}.png`)).status, 404);
  const again = await cosmetics.saveAndSync(API, acc, withCape);
  assert.strictEqual(again.synced, false);
  assert.match(again.error, /isn't allowed/);
  // a wrong-sized upload straight to the service is refused
  assert.throws(() => worker.checkCapeImage({ png: png(60, 100).toString('base64'), frames: 1 }), /wrong size/);

  // ---- what you wear comes from the launcher only: an old in-game edit file is removed, never merged
  const editGame = fs.mkdtempSync(path.join(os.tmpdir(), 'game-'));
  fs.mkdirSync(path.join(editGame, 'config'));
  const editPath = path.join(editGame, 'config', 'voidscar-cosmetics-edit.json');
  const before = JSON.stringify(cosmetics.get(acc.uuid).items);
  assert.strictEqual(cosmetics.dropOldGameEdits(editGame), false, 'nothing there');
  fs.writeFileSync(editPath, JSON.stringify({ uuid: acc.uuid.replace(/-/g, ''), items: { horns: { on: true, color: '#5a3a28' } } }));
  assert.strictEqual(cosmetics.dropOldGameEdits(editGame), true);
  assert.strictEqual(fs.existsSync(editPath), false);
  assert.strictEqual(JSON.stringify(cosmetics.get(acc.uuid).items), before, 'saved cosmetics untouched');

  // ---- banned by Voidscar staff: no live pass, and the game is told (with the reason and end time)
  {
    const admin = await import('../cosmetics-worker/admin.js');
    class St { constructor() { this.m = new Map(); } async get(k) { return structuredClone(this.m.get(k)); } async put(k, v) { this.m.set(k, structuredClone(v)); } async delete(k) { for (const x of [].concat(k)) this.m.delete(x); }
      async list({ prefix = '', reverse = false, limit = Infinity } = {}) { let ks = [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort(); if (reverse) ks.reverse(); return new Map(ks.slice(0, limit).map((k) => [k, this.m.get(k)])); } }
    const hubs = new Map();
    env.ADMIN = { idFromName: (n) => n, get: (id) => ({ fetch: async (u, i) => { if (!hubs.has(id)) hubs.set(id, new worker.AdminHub({ storage: new St() }, env)); return hubs.get(id).fetch(u instanceof Request ? u : new Request(u, i)); } }) };
    env.ADMIN_PASSWORD_HASH = await admin.hashPassword('test admin password', 1000);
    env.ADMIN_JWT_SECRET = 'jwt';
    const login = await (await fetch(`${API}/api/admin/login`, { method: 'POST', body: JSON.stringify({ password: 'test admin password' }) })).json();
    const until = Date.now() + 86400000;
    await fetch(`${API}/api/admin/ban`, { method: 'POST', headers: { authorization: `Bearer ${login.token}` }, body: JSON.stringify({ uuid: acc.uuid, reason: 'Offensive cape', hours: 24 }) });
    await assert.rejects(cosmetics.liveToken(API, acc), (e) => e.banned === true && /suspended/.test(e.message));
    // what the launcher asks right before launching
    const st = await cosmetics.banStatus(API, acc);
    assert.strictEqual(st.banned, true);
    assert.strictEqual(st.reason, 'Offensive cape');
    assert.ok(Math.abs(st.expiresAt - until) < 60000);
    assert.strictEqual(await cosmetics.banStatus('', acc), null, 'no service set up: never blocks');
    const banGame = path.join(tmp, 'banned-game');
    cosmetics.writeForGame(banGame, API, acc);
    const cfg = JSON.parse(fs.readFileSync(path.join(banGame, 'config', 'voidscar-cosmetics.json'), 'utf8'));
    assert.strictEqual(cfg.live, null, 'no live pass while banned');
    assert.strictEqual(cfg.ban.reason, 'Offensive cape');
    assert.ok(Math.abs(cfg.ban.until - until) < 60000);
    // unbanned: the next pass works and the ban is gone from the game's settings
    await fetch(`${API}/api/admin/unban`, { method: 'POST', headers: { authorization: `Bearer ${login.token}` }, body: JSON.stringify({ uuid: acc.uuid }) });
    const pass = await cosmetics.liveToken(API, acc);
    assert.ok(pass.token);
    assert.strictEqual((await cosmetics.banStatus(API, acc)).banned, false);
    cosmetics.writeForGame(banGame, API, acc);
    const cfg2 = JSON.parse(fs.readFileSync(path.join(banGame, 'config', 'voidscar-cosmetics.json'), 'utf8'));
    assert.strictEqual(cfg2.ban, null);
    assert.strictEqual(cfg2.live.token, pass.token);
    delete env.ADMIN;
  }

  global.fetch = realFetch;
  assert.ok(certCalls >= 2);
  console.log('cosmetics tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
