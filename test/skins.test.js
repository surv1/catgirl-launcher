// Skin service: validation, history, wearing a skin, copying a player's skin (network faked).
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-'));
require('../src/main/paths').init(tmp);
const skins = require('../src/main/skins');
const fx = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', n));

let current = { buf: fx('skin-pink.png'), variant: 'CLASSIC' };
const calls = [];
let sessionHits = 0, myTex = 'aaaa1111bbbb2222cccc', myModel = null, lastBrowse = null;
global.fetch = async (url, opts = {}) => {
  calls.push({ url, method: opts.method || 'GET' });
  const json = (status, body) => ({ ok: status < 300, status, json: async () => body, arrayBuffer: async () => Buffer.from(JSON.stringify(body)) });
  const bin = (buf) => ({ ok: true, status: 200, arrayBuffer: async () => buf, json: async () => ({}) });
  if (url === 'https://api.minecraftservices.com/minecraft/profile') {
    assert.strictEqual(opts.headers.Authorization, 'Bearer TOKEN');
    return json(200, { id: 'u', name: 'Jerrix3', skins: [{ state: 'ACTIVE', url: 'http://textures.minecraft.net/texture/current', variant: current.variant }] });
  }
  if (url === 'https://textures.minecraft.net/texture/current') return bin(current.buf);
  if (url === 'https://api.minecraftservices.com/minecraft/profile/skins') {
    if (opts.headers.Authorization !== 'Bearer TOKEN') return json(401, {});
    const variant = opts.body.get('variant');
    const file = opts.body.get('file');
    const buf = Buffer.from(await file.arrayBuffer());
    current = { buf, variant: variant.toUpperCase() };
    return json(200, { skins: [{ state: 'ACTIVE', variant }] });
  }
  if (url === 'https://api.mojang.com/users/profiles/minecraft/Notch') return json(200, { id: 'abc', name: 'Notch' });
  if (url === 'https://api.mojang.com/users/profiles/minecraft/Nobody123') return json(404, {});
  if (url === 'https://sessionserver.mojang.com/session/minecraft/profile/abc') {
    const tex = Buffer.from(JSON.stringify({ textures: { SKIN: { url: 'http://textures.minecraft.net/texture/notch', metadata: { model: 'slim' } } } })).toString('base64');
    return json(200, { properties: [{ name: 'textures', value: tex }] });
  }
  if (url === 'https://textures.minecraft.net/texture/notch') return bin(fx('skin-old.png'));
  if (url === 'https://cdn.example/skin.png') return bin(fx('skin-purple.png'));
  // the Skins tab: your own skin by UUID, NameMC links, the MineSkin gallery
  if (url === 'https://sessionserver.mojang.com/session/minecraft/profile/0123456789abcdef0123456789abcdef') {
    sessionHits++;
    const tex = Buffer.from(JSON.stringify({ textures: { SKIN: { url: `http://textures.minecraft.net/texture/${myTex}`, metadata: myModel ? { model: myModel } : undefined } } })).toString('base64');
    return json(200, { id: '0123456789abcdef0123456789abcdef', name: 'Jerrix', properties: [{ name: 'textures', value: tex }] });
  }
  if (url === 'https://textures.minecraft.net/texture/aaaa1111bbbb2222cccc') return bin(fx('skin-pink.png'));
  if (url === 'https://textures.minecraft.net/texture/dddd3333eeee4444ffff') return bin(fx('skin-purple.png'));
  if (url === 'https://s.namemc.com/i/5d5eb6d84b57ea29.png') return bin(fx('skin-purple.png'));
  if (String(url).startsWith('https://api.mineskin.org/v2/skins')) {
    lastBrowse = new URL(String(url));
    return json(200, { skins: [{ uuid: 'f'.repeat(32), name: 'knight', texture: 'aaaa1111bbbb2222cccc' }, { uuid: 'e'.repeat(32), name: null, texture: 'not a hash!' }], pagination: { next: { after: 'f'.repeat(32) } } });
  }
  if (url === 'https://cdn.example/big.png') return bin(fx('not-a-skin.png'));
  return json(404, {});
};

(async () => {
  const account = { uuid: 'u', name: 'Jerrix3', mcToken: 'TOKEN' };

  assert.deepStrictEqual(skins.pngSize(fx('skin-purple.png')), { width: 64, height: 64 });
  assert.throws(() => skins.checkSkin(fx('not-a-skin.png')), /300×300/);
  assert.throws(() => skins.checkSkin(Buffer.from('<html>')), /isn't a skin/);
  skins.checkSkin(fx('skin-old.png')); // old 64x32 skins are fine
  console.log('ok - only real skin pictures are accepted');

  await skins.wear(account, fx('skin-purple.png'), { variant: 'slim', name: 'Purple girl', source: 'www.minecraftskins.com' });
  assert.ok(current.buf.equals(fx('skin-purple.png')));
  assert.strictEqual(current.variant, 'SLIM');
  let h = skins.history('u');
  assert.strictEqual(h.length, 2);
  assert.strictEqual(h[0].name, 'Purple girl');                 // newest first
  assert.strictEqual(h[1].name, 'Skin you were wearing');       // the old skin was saved first
  assert.ok(h[1].dataUrl.startsWith('data:image/png;base64,'));
  console.log('ok - wearing a skin saves the old one to "Old skins used" first');

  // switch back to the old one from history
  const old = h[1];
  await skins.wear(account, skins.historyBuffer(old.id), { variant: old.variant });
  assert.ok(current.buf.equals(fx('skin-pink.png')));
  h = skins.history('u');
  assert.strictEqual(h.length, 2);                              // no duplicates
  assert.strictEqual(h[0].id, old.id);
  console.log('ok - switching back works and never duplicates history');

  const p = await skins.fromPlayer('Notch');
  assert.strictEqual(p.variant, 'slim');
  assert.strictEqual(p.name, "Notch's skin");
  await assert.rejects(skins.fromPlayer('Nobody123'), /No player called Nobody123/);
  await assert.rejects(skins.fromPlayer('bad name!'), /username/);
  console.log("ok - copy a player's skin by username");

  assert.ok((await skins.fromUrl('https://cdn.example/skin.png')).dataUrl);
  await assert.rejects(skins.fromUrl('https://cdn.example/big.png'), /Download button/);
  await assert.rejects(skins.fromUrl('http://insecure/skin.png'), /https/);
  console.log('ok - skin links are checked');

  // your own skin: fetched by UUID once, then straight from the disk cache
  const me = '01234567-89ab-cdef-0123-456789abcdef';
  const first = await skins.accountSkin(me);
  assert.strictEqual(first.variant, 'classic');
  assert.ok(first.dataUrl.startsWith('data:image/png;base64,'));
  assert.strictEqual(sessionHits, 1);
  const again = await skins.accountSkin(me);
  assert.strictEqual(again.dataUrl, first.dataUrl);
  assert.strictEqual(sessionHits, 1, 'the second look comes from the cache');
  // changed on minecraft.net: an old cache answers at once, and the fresh skin follows
  myTex = 'dddd3333eeee4444ffff'; myModel = 'slim';
  const meta = path.join(require('../src/main/paths').dirs().base, 'skins', 'account-0123456789abcdef0123456789abcdef.json');
  const m = JSON.parse(fs.readFileSync(meta, 'utf8')); m.at = 0; fs.writeFileSync(meta, JSON.stringify(m));
  const fresh = await new Promise((resolve) => skins.accountSkin(me, { onFresh: resolve }).then((stale) => assert.strictEqual(stale.dataUrl, first.dataUrl)));
  assert.strictEqual(fresh.variant, 'slim');
  assert.notStrictEqual(fresh.dataUrl, first.dataUrl);
  console.log('ok - your own skin comes from Mojang by UUID and is cached, newer ones follow');

  // finding skins: usernames, UUIDs, NameMC player and skin links, textures links
  assert.strictEqual((await skins.lookup('Notch')).variant, 'slim');
  assert.strictEqual((await skins.lookup('https://namemc.com/profile/Notch.2')).name, "Notch's skin");
  assert.strictEqual((await skins.lookup('namemc.com/profile/Notch')).name, "Notch's skin");
  const nm = await skins.lookup('https://namemc.com/skin/5d5eb6d84b57ea29');
  assert.strictEqual(nm.dataUrl, skins.toDataUrl(fx('skin-purple.png')));
  assert.strictEqual(nm.source, 'namemc.com');
  assert.strictEqual((await skins.lookup('0123456789abcdef0123456789abcdef')).name, "Jerrix's skin");
  assert.ok((await skins.lookup('https://textures.minecraft.net/texture/aaaa1111bbbb2222cccc')).dataUrl);
  await assert.rejects(skins.lookup('https://namemc.com/minecraft-skins/trending'), /NameMC player page/);
  await assert.rejects(skins.lookup(''), /username/);
  console.log('ok - find a skin by username, UUID, NameMC link or texture link');

  // browsing MineSkin's shared skins: only real texture hashes, and the next page
  const page = await skins.browse({ q: 'knight' });
  assert.deepStrictEqual(page.items, [{ id: 'f'.repeat(32), name: 'knight', hash: 'aaaa1111bbbb2222cccc' }]);
  assert.strictEqual(page.next, 'f'.repeat(32));
  assert.strictEqual(lastBrowse.searchParams.get('filter'), 'knight');
  await skins.browse({ q: '', after: 'not-a-uuid' });
  assert.strictEqual(lastBrowse.searchParams.get('after'), null);
  assert.strictEqual(lastBrowse.searchParams.get('filter'), null);
  const before = calls.length;
  await skins.texture('aaaa1111bbbb2222cccc'); await skins.texture('aaaa1111bbbb2222cccc');
  assert.strictEqual(calls.filter((c, i) => i >= before && c.url.includes('textures.minecraft.net')).length, 0, 'textures already fetched are kept on disk');
  await assert.rejects(skins.texture('../../etc'), /Unknown skin/);
  console.log('ok - browse shared skins; textures kept on disk');

  await assert.rejects(skins.wear({ ...account, mcToken: 'EXPIRED' }, fx('skin-purple.png')), /login has expired/);
  skins.removeFromHistory(old.id, 'u');
  assert.ok(!skins.history('u').some((e) => e.id === old.id));
  console.log('ok - expired logins explained; history items can be removed\n\n9 tests passed');
  fs.rmSync(tmp, { recursive: true, force: true });
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
