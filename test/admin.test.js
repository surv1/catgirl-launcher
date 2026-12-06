// Voidscar Admin API: the real worker + AdminHub code, with Cloudflare's KV and Durable Objects faked
// in memory. Covers the login (hash, rate limit, tokens), presence, ban/unban/kick/reset and CORS.
'use strict';
const assert = require('assert');

class FakeStorage {
  constructor() { this.m = new Map(); }
  async get(k) { return structuredClone(this.m.get(k)); }
  async put(k, v) { this.m.set(k, structuredClone(v)); }
  async delete(k) { for (const x of Array.isArray(k) ? k : [k]) this.m.delete(x); }
  async list({ prefix = '', reverse = false, limit = Infinity } = {}) {
    let keys = [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort();
    if (reverse) keys.reverse();
    return new Map(keys.slice(0, limit).map((k) => [k, structuredClone(this.m.get(k))]));
  }
}
class FakeKV {
  constructor() { this.m = new Map(); }
  async get(k, type) { const v = this.m.get(k); if (v === undefined) return null; return type === 'json' ? JSON.parse(v) : v; }
  async put(k, v) { this.m.set(k, typeof v === 'string' ? v : JSON.stringify(v)); }
  async delete(k) { this.m.delete(k); }
}
function namespace(Cls, env) {
  const live = new Map();
  return {
    idFromName: (n) => n,
    get: (id) => ({
      fetch: async (url, init) => {
        if (!live.has(id)) live.set(id, new Cls({ storage: new FakeStorage(), getWebSockets: () => [] }, env));
        return live.get(id).fetch(url instanceof Request ? url : new Request(url, init));
      },
    }),
  };
}

module.exports = async function run() {
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  const worker = await import('../cosmetics-worker/worker.js');
  const admin = await import('../cosmetics-worker/admin.js');
  const PASSWORD = 'correct horse battery staple';
  const env = { COSMETICS: new FakeKV(), NONCE_SECRET: 'nonce-secret', ADMIN_JWT_SECRET: 'jwt-secret-for-tests', ADMIN_PASSWORD_HASH: await admin.hashPassword(PASSWORD, 2000) };
  env.ADMIN = namespace(worker.AdminHub, env);
  env.LIVE = namespace(worker.LiveRoom, env);
  const ctx = { waitUntil: () => {} };
  const call = async (method, path, { body, token, ip = '203.0.113.7', origin } = {}) => {
    const headers = { 'content-type': 'application/json', 'cf-connecting-ip': ip };
    if (token) headers.authorization = `Bearer ${token}`;
    if (origin) headers.origin = origin;
    const res = await worker.default.fetch(new Request(`https://api.example${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, ctx);
    let data = null;
    try { data = await res.clone().json(); } catch { /* empty */ }
    return { status: res.status, data, headers: res.headers };
  };

  // the stored hash format, and nothing else, is accepted
  assert.ok(await admin.verifyPassword(PASSWORD, env.ADMIN_PASSWORD_HASH));
  assert.ok(!(await admin.verifyPassword('wrong', env.ADMIN_PASSWORD_HASH)));
  assert.ok(!(await admin.verifyPassword(PASSWORD, PASSWORD)), 'a plain-text "hash" is never accepted');
  assert.ok(!(await admin.verifyPassword(PASSWORD, '')));

  // CORS: only the Voidscar website
  let r = await call('OPTIONS', '/api/admin/login', { origin: 'https://catgirlclient.lol' });
  assert.strictEqual(r.status, 204);
  assert.strictEqual(r.headers.get('access-control-allow-origin'), 'https://catgirlclient.lol');
  r = await call('OPTIONS', '/api/admin/login', { origin: 'https://evil.example' });
  assert.strictEqual(r.headers.get('access-control-allow-origin'), null);

  // nothing without a session
  r = await call('GET', '/api/admin/players');
  assert.strictEqual(r.status, 401);

  // rate limit: 5 wrong passwords from one address, then it waits (even for the right one)
  for (let i = 0; i < 5; i++) assert.strictEqual((await call('POST', '/api/admin/login', { body: { password: 'nope' } })).status, 401);
  r = await call('POST', '/api/admin/login', { body: { password: PASSWORD } });
  assert.strictEqual(r.status, 429, 'locked out after 5 failures');
  assert.ok(Number(r.headers.get('retry-after')) > 0);

  // another address can still log in
  r = await call('POST', '/api/admin/login', { body: { password: PASSWORD }, ip: '198.51.100.2' });
  assert.strictEqual(r.status, 200);
  const token = r.data.token;
  assert.ok(token.split('.').length === 3 && r.data.expires > Date.now());

  // forged tokens fail: changed payload, "none" algorithm, wrong secret, expired
  const [h, p, s] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), exp: 9e9 })).toString('base64url');
  assert.strictEqual((await call('GET', '/api/admin/players', { token: `${h}.${forged}.${s}` })).status, 401);
  const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  assert.strictEqual((await call('GET', '/api/admin/players', { token: `${none}.${p}.` })).status, 401);
  assert.strictEqual(await admin.verifyJwt('other-secret', token), null);
  assert.strictEqual(await admin.verifyJwt(env.ADMIN_JWT_SECRET, token, Date.now() + admin.SESSION_MS + 1000), null, 'expired');

  // a player joins a server (what a live room reports), then the console lists them
  const uuid = '0123456789abcdef0123456789abcdef';
  await admin.tell(env, 'seen', { uuid, online: true, connected: true, room: 'abcdefabcdefabcd', cid: 'c1', via: 'game', ip: await admin.ipHash(env.NONCE_SECRET, '192.0.2.55') });
  await admin.tell(env, 'seen', { uuid, online: true, room: 'abcdefabcdefabcd', cid: 'c1', name: 'Jerrix', mc: '1.21.11', server: 'play.example.net', look: { horns: { on: true, style: 'ram' }, walk: { style: 'void-stride' }, wings: { on: false } } });
  await env.COSMETICS.put(`c:${uuid}`, JSON.stringify({ horns: { on: true, style: 'ram' } }));
  r = await call('GET', '/api/admin/players?status=online', { token });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.data.online, 1);
  const row = r.data.players[0];
  assert.deepStrictEqual([row.name, row.mc, row.server, row.status], ['Jerrix', '1.21.11', 'play.example.net', 'online']);
  assert.deepStrictEqual(row.cosmetics, { horns: 'ram', walk: 'void-stride' });
  assert.ok(/^[0-9a-f]{16}$/.test(row.ip) && !JSON.stringify(r.data).includes('192.0.2.55'), 'only a hash of the IP');
  assert.strictEqual((await call('GET', '/api/admin/players?q=jerr', { token })).data.players.length, 1);
  assert.strictEqual((await call('GET', '/api/admin/players?q=nobody', { token })).data.players.length, 0);

  // ban: listed, enforced (check + hidden from the public cosmetics list)
  r = await call('POST', '/api/admin/ban', { token, body: { uuid, reason: 'Offensive cape', hours: 24 } });
  assert.strictEqual(r.status, 200);
  assert.ok((await admin.banCheck(env, uuid)).banned);
  assert.strictEqual((await call('GET', `/v1/cosmetics?uuids=${uuid}`)).data[uuid], undefined, 'banned cosmetics are hidden');
  r = await call('GET', '/api/admin/bans', { token });
  assert.strictEqual(r.data.bans[0].reason, 'Offensive cape');
  assert.ok(r.data.bans[0].until > Date.now());
  assert.strictEqual((await call('POST', '/api/admin/ban', { token, body: { uuid: 'not-a-uuid' } })).status, 400);
  // the public ban status the launcher and the game ask for
  r = await call('GET', `/api/ban-status?uuid=${uuid}`);
  assert.strictEqual(r.data.banned, true);
  assert.strictEqual(r.data.reason, 'Offensive cape');
  assert.ok(r.data.expiresAt > Date.now() + 23 * 3600_000);
  assert.strictEqual((await call('GET', '/api/ban-status?uuid=nope')).status, 400);
  // on a cracked server the same player is a name and an offline-mode UUID: still banned
  const ident = await import('../cosmetics-worker/identity.js');
  await env.COSMETICS.put('n:banme', uuid);
  await env.COSMETICS.put(`a:${ident.offlineUuid('BanMe')}`, uuid);
  assert.strictEqual((await call('GET', '/api/ban-status?name=BanMe')).data.banned, true, 'by name, any case');
  assert.strictEqual((await call('GET', `/api/ban-status?uuid=${ident.offlineUuid('BanMe')}`)).data.reason, 'Offensive cape', 'by offline-mode UUID');
  assert.strictEqual((await call('GET', `/api/ban-status?uuid=${ident.offlineUuid('SomeoneElse')}`)).data.banned, false);
  assert.strictEqual((await call('GET', '/api/ban-status?name=bad%20name')).status, 400);
  assert.deepStrictEqual((await call('GET', `/api/ban-status?uuid=${'b'.repeat(32)}`)).data, { banned: false, reason: '', expiresAt: null });

  // the website's skin lookup (Mojang sends no CORS headers, so the site asks us)
  const realFetch = globalThis.fetch;
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  globalThis.fetch = async (u) => {
    u = String(u);
    const j = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    if (u.endsWith('/users/profiles/minecraft/Jerrix')) return j(200, { id: '6'.repeat(32), name: 'Jerrix' });
    if (u.endsWith('/users/profiles/minecraft/Nobody')) return new Response(null, { status: 404 });
    if (u.endsWith(`/session/minecraft/profile/${'6'.repeat(32)}`)) return j(200, { properties: [{ name: 'textures', value: btoa(JSON.stringify({ textures: { SKIN: { url: 'http://textures.minecraft.net/texture/abc123', metadata: { model: 'slim' } } } })) }] });
    if (u === 'https://textures.minecraft.net/texture/abc123') return new Response(png, { headers: { 'content-type': 'image/png' } });
    if (u === 'https://s.namemc.com/i/5d5eb6d84b57ea29.png') return new Response(png, { headers: { 'content-type': 'image/png' } });
    return new Response(null, { status: 404 });
  };
  try {
    let s = await call('GET', '/api/skin?q=Jerrix');
    assert.strictEqual(s.status, 200);
    assert.strictEqual(s.headers.get('x-skin-model'), 'slim');
    assert.strictEqual(s.headers.get('access-control-allow-origin'), '*');
    assert.ok(/x-skin-model/.test(s.headers.get('access-control-expose-headers')));
    s = await call('GET', `/api/skin?q=${encodeURIComponent('https://namemc.com/profile/Jerrix.1')}`);
    assert.strictEqual(s.status, 200);
    s = await call('GET', `/api/skin?q=${encodeURIComponent('namemc.com/skin/5d5eb6d84b57ea29')}`);
    assert.strictEqual(s.status, 200);
    assert.strictEqual(s.headers.get('x-skin-model'), null);
    assert.strictEqual((await call('GET', '/api/skin?q=Nobody')).status, 404);
    assert.strictEqual((await call('GET', `/api/skin?q=${encodeURIComponent('<script>')}`)).status, 400);
  } finally { globalThis.fetch = realFetch; }

  // unban
  r = await call('POST', '/api/admin/unban', { token, body: { uuid } });
  assert.ok(r.data.wasBanned);
  assert.ok(!(await admin.banCheck(env, uuid)).banned);
  assert.strictEqual((await call('GET', `/api/ban-status?uuid=${uuid}`)).data.banned, false);
  assert.ok((await call('GET', `/v1/cosmetics?uuids=${uuid}`)).data[uuid], 'shown again');

  // kick (a live room is told), reset with a lock
  r = await call('POST', '/api/admin/kick', { token, body: { uuid, reason: 'spam' } });
  assert.strictEqual(r.status, 200);
  r = await call('POST', '/api/admin/cosmetics/reset', { token, body: { uuid, lockHours: 24 } });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(await env.COSMETICS.get(`c:${uuid}`), null, 'stored cosmetics cleared');
  assert.ok((await admin.banCheck(env, uuid)).locked, 'locked from setting new ones');

  // the log shows what happened, newest first
  r = await call('GET', '/api/admin/log', { token });
  const actions = r.data.entries.map((e) => e.action);
  assert.deepStrictEqual(actions.slice(0, 5), ['reset', 'kick', 'unban', 'ban', 'login']);
  assert.strictEqual(actions.filter((a) => a === 'login-failed').length, 5);

  // a player leaving: an older connection closing doesn't mark a newer one offline
  await admin.tell(env, 'seen', { uuid, online: true, connected: true, room: 'abcdefabcdefabcd', cid: 'c2' });
  await admin.tell(env, 'left', { uuid, cid: 'c1' });
  assert.strictEqual((await call('GET', '/api/admin/players?status=online', { token })).data.online, 1);
  await admin.tell(env, 'left', { uuid, cid: 'c2' });
  assert.strictEqual((await call('GET', '/api/admin/players?status=online', { token })).data.online, 0);

  // a live room: kick and ban send the reason (and end time) first, then close with the code the mod obeys
  const sent = [], closed = [];
  const sock = { send: (m) => sent.push(JSON.parse(m)), close: (code, why) => closed.push([code, why]), deserializeAttachment: () => ({ uuid }), serializeAttachment() {} };
  const room = new worker.LiveRoom({ getWebSockets: (tag) => (tag === undefined || tag === uuid ? [sock] : []) }, env);
  await room.fetch(new Request('https://room/internal/kick', { method: 'POST', body: JSON.stringify({ uuid, code: 4001, reason: 'Spamming emotes' }) }));
  assert.deepStrictEqual(sent[0], { t: 'moderation', action: 'kick', reason: 'Spamming emotes', until: 0 });
  assert.deepStrictEqual(closed[0], [4001, 'Spamming emotes']);
  const until = Date.now() + 3600_000;
  await room.fetch(new Request('https://room/internal/kick', { method: 'POST', body: JSON.stringify({ uuid, code: 4003, reason: 'Offensive cape', until }) }));
  assert.deepStrictEqual(sent.find((m) => m.action === 'ban'), { t: 'moderation', action: 'ban', reason: 'Offensive cape', until });
  assert.deepStrictEqual(closed[1], [4003, 'Offensive cape']);

  // logging out ends the session
  assert.strictEqual((await call('POST', '/api/admin/logout', { token })).status, 200);
  assert.strictEqual((await call('GET', '/api/admin/players', { token })).status, 401);

  // not set up: says so rather than letting anyone in
  const bare = { ...env, ADMIN_PASSWORD_HASH: '' };
  bare.ADMIN = namespace(worker.AdminHub, bare);
  const res = await worker.default.fetch(new Request('https://api.example/api/admin/login', { method: 'POST', body: JSON.stringify({ password: PASSWORD }) }), bare, ctx);
  assert.strictEqual(res.status, 503);
  console.log('ok - admin API (hash, rate limit, tokens, presence, ban/unban/kick/reset, CORS)');
};

if (require.main === module) module.exports().catch((e) => { console.error(e); process.exit(1); });
