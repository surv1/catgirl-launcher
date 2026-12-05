// Voidscar Admin: the moderator API behind the admin console (website /admin and the launcher).
//
// Security
//  - The admin password is never stored or shipped anywhere: only a salted PBKDF2-SHA256 hash, in
//    the Worker secret ADMIN_PASSWORD_HASH ("pbkdf2_sha256$<iterations>$<salt b64>$<hash b64>",
//    made by `node tools/admin-password.js`). For `wrangler dev`, put it in cosmetics-worker/.dev.vars.
//  - Logins are rate limited (per IP: 5 failures per 15 minutes; everyone together: 50), checked
//    in one Durable Object so the counts are exact.
//  - A login returns a signed session token (JWT, HS256, secret ADMIN_JWT_SECRET) valid 8 hours.
//    Logging out revokes it; changing ADMIN_JWT_SECRET revokes every session.
//  - IP addresses are never stored: only a keyed hash (HMAC with NONCE_SECRET), enough to tell
//    two players apart or spot alt accounts.
//
// Endpoints (JSON; all but login need "Authorization: Bearer <token>")
//   POST /api/admin/login            { password }                → { token, expires }
//   POST /api/admin/logout
//   GET  /api/admin/players?q=&status=online|all&limit=          → { players, online, total, now }
//   GET  /api/admin/bans                                         → { bans }
//   POST /api/admin/ban              { uuid, reason, hours }     (hours 0 or missing = permanent)
//   POST /api/admin/unban            { uuid }
//   POST /api/admin/kick             { uuid, reason }
//   POST /api/admin/cosmetics/reset  { uuid, lockHours }         (lockHours: stop them setting new ones)
//   GET  /api/admin/log?limit=                                   → { entries }
//
// Everything lives in one Durable Object, AdminHub ("hub"): who is online (the live rooms report
// joins, hellos, looks and leaves), bans, cosmetic locks, the audit log and the login counters.

const enc = new TextEncoder();
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)), (c) => c.charCodeAt(0));
const fromB64 = (s) => Uint8Array.from(atob(String(s)), (c) => c.charCodeAt(0));
const hexOf = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export const SESSION_MS = 8 * 60 * 60 * 1000;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000, LOGIN_MAX_PER_IP = 5, LOGIN_MAX_ALL = 50;
const ONLINE_MS = 5 * 60 * 1000;      // a live connection reports in at least every 2 minutes
const LOG_KEEP = 500;

/** Constant-time comparison of two byte arrays. */
function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

// ------------------------------------------------------------------ password hash
/** Checks a password against "pbkdf2_sha256$<iterations>$<salt b64>$<hash b64>". */
export async function verifyPassword(password, stored) {
  const m = /^pbkdf2_sha256\$(\d{4,7})\$([A-Za-z0-9+/=]{16,})\$([A-Za-z0-9+/=]{40,})$/.exec(String(stored || '').trim());
  if (!m || typeof password !== 'string' || !password) return false;
  const iterations = Number(m[1]);
  if (iterations < 1000 || iterations > 100000) return false; // Workers' PBKDF2 tops out at 100,000
  const salt = fromB64(m[2]), want = fromB64(m[3]);
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const got = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, want.length * 8));
  return sameBytes(got, want);
}

/** Makes a stored hash (used by tools/admin-password.js and the tests). */
export async function hashPassword(password, iterations = 100000, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  const b64 = (u) => btoa(String.fromCharCode(...new Uint8Array(u)));
  return `pbkdf2_sha256$${iterations}$${b64(salt)}$${b64(bits)}`;
}

// ------------------------------------------------------------------ session tokens (JWT HS256)
async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signJwt(secret, payload) {
  const head = b64url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

/** The payload if the token is well-formed, correctly signed, for "admin" and not expired; else null. */
export async function verifyJwt(secret, token, now = Date.now()) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || !secret) return null;
  try {
    const head = JSON.parse(new TextDecoder().decode(fromB64url(parts[0])));
    if (head.alg !== 'HS256') return null; // never "none" or anything else
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromB64url(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(fromB64url(parts[1])));
    if (p.sub !== 'admin' || typeof p.exp !== 'number' || p.exp * 1000 <= now || typeof p.jti !== 'string') return null;
    return p;
  } catch { return null; }
}

// ------------------------------------------------------------------ helpers
/** A keyed hash of an IP address (16 hex): the address itself is never kept. */
export async function ipHash(secret, ip) {
  if (!ip) return '';
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(`ip:${secret || ''}`), enc.encode(ip));
  return hexOf(sig).slice(0, 16);
}

export const normUuid = (u) => String(u || '').toLowerCase().replace(/-/g, '');
export const isUuid = (u) => /^[0-9a-f]{32}$/.test(u);
const clip = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, n);

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra } });

export function hub(env) { return env.ADMIN.get(env.ADMIN.idFromName('hub')); }

/** Sends an internal message to AdminHub (never reachable from outside: the worker only forwards /api/admin/*). */
export async function tell(env, path, body) {
  if (!env.ADMIN) return null;
  try {
    const res = await hub(env).fetch(`https://hub/internal/${path}`, { method: 'POST', body: JSON.stringify(body) });
    return res.ok ? res.json() : null;
  } catch { return null; }
}

/** Is this player banned? { banned, reason, until } (fails open if the hub can't be reached). */
export async function banCheck(env, uuid) {
  const r = await tell(env, 'check', { uuid });
  return r || { banned: false };
}

// ------------------------------------------------------------------ CORS for the website console
export function corsHeaders(env, request) {
  const origin = request.headers.get('origin');
  const allowed = String(env.ADMIN_ORIGINS || 'https://catgirlclient.lol,https://www.catgirlclient.lol').split(',').map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-max-age': '600',
    vary: 'origin',
  };
}

/** Worker entry for /api/admin/*: CORS, the caller's IP hash, then AdminHub does the rest. */
export async function adminRoute(request, env) {
  const cors = corsHeaders(env, request);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (!env.ADMIN) return json({ error: 'The admin console is not set up on this server' }, 503, cors);
  const url = new URL(request.url);
  const headers = new Headers({ 'content-type': 'application/json' });
  const auth = request.headers.get('authorization');
  if (auth) headers.set('authorization', auth);
  headers.set('x-voidscar-ip-hash', await ipHash(env.NONCE_SECRET, request.headers.get('cf-connecting-ip')));
  const body = request.method === 'POST' ? (await request.text()).slice(0, 4096) : undefined;
  const res = await hub(env).fetch(`https://hub${url.pathname}${url.search}`, { method: request.method, headers, body });
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
  out.headers.set('cache-control', 'no-store');
  return out;
}

// ------------------------------------------------------------------ the hub
export class AdminHub {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.players = null; // uuid -> record, loaded once
  }

  async load() {
    if (this.players) return;
    this.players = new Map();
    const all = await this.state.storage.list({ prefix: 'p:' });
    for (const [k, v] of all) this.players.set(k.slice(2), v);
  }

  async save(p) {
    this.players.set(p.uuid, p);
    await this.state.storage.put(`p:${p.uuid}`, p);
  }

  async ban(uuid) {
    const b = await this.state.storage.get(`ban:${uuid}`);
    if (b && b.until && b.until <= Date.now()) { await this.state.storage.delete(`ban:${uuid}`); await this.setKvBanned(uuid, false); return null; }
    return b || null;
  }

  async lock(uuid) {
    const l = await this.state.storage.get(`lock:${uuid}`);
    if (l && l.until && l.until <= Date.now()) { await this.state.storage.delete(`lock:${uuid}`); return null; }
    return l || null;
  }

  async log(action, uuid, detail, ip) {
    const at = Date.now();
    // a running number after the time keeps entries from the same millisecond in order
    const seq = ((await this.state.storage.get('logSeq')) || 0) + 1;
    await this.state.storage.put('logSeq', seq);
    const key = `log:${String(at).padStart(15, '0')}:${String(seq).padStart(10, '0')}`;
    await this.state.storage.put(key, { at, action, uuid: uuid || '', name: this.players?.get(uuid)?.name || '', detail: detail || '', ip: ip || '' });
    const n = ((await this.state.storage.get('logCount')) || 0) + 1;
    await this.state.storage.put('logCount', n);
    if (n > LOG_KEEP + 100) {
      const old = await this.state.storage.list({ prefix: 'log:', limit: n - LOG_KEEP });
      await this.state.storage.delete([...old.keys()]);
      await this.state.storage.put('logCount', LOG_KEEP);
    }
  }

  /** Mirrors a ban onto the player's stored cosmetics so the public list hides them (no extra reads). */
  async setKvBanned(uuid, banned) {
    const kv = this.env.COSMETICS;
    if (!kv) return;
    const rec = (await kv.get(`c:${uuid}`, 'json')) || {};
    if (banned) rec.banned = true; else delete rec.banned;
    if (!banned && !Object.keys(rec).length) await kv.delete(`c:${uuid}`);
    else await kv.put(`c:${uuid}`, JSON.stringify(rec));
  }

  /** Tells the live room a player is in to drop or reset them. */
  async toRoom(uuid, path, body) {
    const p = this.players.get(uuid);
    if (!p?.room || !this.env.LIVE) return false;
    try {
      const res = await this.env.LIVE.get(this.env.LIVE.idFromName(p.room)).fetch(`https://room/internal/${path}`, { method: 'POST', body: JSON.stringify({ uuid, ...body }) });
      return res.ok;
    } catch { return false; }
  }

  async fetch(request) {
    const url = new URL(request.url);
    try {
      await this.load();
      if (url.pathname.startsWith('/internal/')) return await this.internal(url.pathname.slice(10), await request.json().catch(() => ({})));
      return await this.api(request, url);
    } catch (e) {
      return json({ error: 'Something went wrong' }, 500);
    }
  }

  // ---------------------------------------------------------------- from the worker and live rooms
  async internal(path, b) {
    const uuid = normUuid(b.uuid);
    if (path === 'check') {
      if (!isUuid(uuid)) return json({ banned: false });
      const ban = await this.ban(uuid), lock = await this.lock(uuid);
      return json({ banned: !!ban, reason: ban?.reason || '', until: ban?.until || 0, locked: !!lock, lockUntil: lock?.until || 0 });
    }
    if (!isUuid(uuid)) return json({ ok: false }, 400);
    const now = Date.now();
    const p = this.players.get(uuid) || { uuid, firstSeen: now };
    if (path === 'seen') {
      if (b.name) p.name = clip(b.name, 16);
      if (b.mc) p.mc = clip(b.mc, 24);
      if (b.mod) p.mod = clip(b.mod, 24);
      if (b.server !== undefined) p.server = clip(b.server, 80);
      if (b.ip) p.ip = clip(b.ip, 16);
      if (b.look && typeof b.look === 'object') p.look = summary(b.look);
      if (b.via) p.via = b.via === 'game' ? 'game' : 'launcher';
      if (b.online) { p.online = true; p.room = clip(b.room, 16); p.cid = clip(b.cid, 16); p.since = b.connected ? now : (p.since || now); }
      p.lastSeen = now;
      await this.save(p);
      return json({ ok: true });
    }
    if (path === 'left') {
      if (p.cid && b.cid && p.cid !== b.cid) return json({ ok: true }); // an older connection closing after a newer one opened
      p.online = false;
      p.lastSeen = now;
      await this.save(p);
      return json({ ok: true });
    }
    return json({ error: 'Not found' }, 404);
  }

  // ---------------------------------------------------------------- the console's API
  async api(request, url) {
    const ip = request.headers.get('x-voidscar-ip-hash') || '';
    const path = url.pathname.replace(/^\/api\/admin/, '') || '/';
    if (path === '/login' && request.method === 'POST') return this.login(request, ip);

    const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const session = await verifyJwt(this.env.ADMIN_JWT_SECRET, token);
    if (!session || (await this.state.storage.get(`revoked:${session.jti}`))) return json({ error: 'Please log in again' }, 401);

    if (path === '/logout' && request.method === 'POST') {
      await this.state.storage.put(`revoked:${session.jti}`, session.exp * 1000);
      await this.log('logout', '', '', ip);
      return json({ ok: true });
    }
    if (path === '/players' && request.method === 'GET') return this.listPlayers(url);
    if (path === '/bans' && request.method === 'GET') return this.listBans();
    if (path === '/log' && request.method === 'GET') {
      const limit = Math.max(1, Math.min(500, Number(url.searchParams.get('limit')) || 100));
      const entries = [...(await this.state.storage.list({ prefix: 'log:', reverse: true, limit })).values()];
      return json({ entries });
    }
    if (request.method !== 'POST') return json({ error: 'Not found' }, 404);
    const b = await request.json().catch(() => ({}));
    const uuid = normUuid(b.uuid);
    if (!isUuid(uuid)) return json({ error: 'That isn\'t a Minecraft UUID' }, 400);

    if (path === '/ban') {
      const hours = Math.max(0, Math.min(24 * 3650, Number(b.hours) || 0));
      const ban = { uuid, reason: clip(b.reason || 'Banned by a moderator', 200), at: Date.now(), until: hours ? Date.now() + hours * 3600_000 : 0, name: this.players.get(uuid)?.name || '' };
      await this.state.storage.put(`ban:${uuid}`, ban);
      await this.setKvBanned(uuid, true);
      const dropped = await this.toRoom(uuid, 'kick', { code: 4003, reason: ban.reason, until: ban.until });
      await this.log('ban', uuid, `${ban.reason}${hours ? ` (${hours} h)` : ' (permanent)'}`, ip);
      return json({ ok: true, ban, disconnected: dropped });
    }
    if (path === '/unban') {
      const had = await this.state.storage.get(`ban:${uuid}`);
      await this.state.storage.delete(`ban:${uuid}`);
      await this.setKvBanned(uuid, false);
      await this.log('unban', uuid, had ? had.reason : 'was not banned', ip);
      return json({ ok: true, wasBanned: !!had });
    }
    if (path === '/kick') {
      const reason = clip(b.reason || 'Disconnected by a moderator', 200);
      const dropped = await this.toRoom(uuid, 'kick', { code: 4001, reason });
      await this.log('kick', uuid, reason, ip);
      return json({ ok: true, disconnected: dropped });
    }
    if (path === '/cosmetics/reset') {
      const lockHours = Math.max(0, Math.min(24 * 365, Number(b.lockHours) || 0));
      const kv = this.env.COSMETICS;
      if (kv) {
        const rec = (await kv.get(`c:${uuid}`, 'json')) || {};
        const keep = rec.banned ? { banned: true } : null;
        if (keep) await kv.put(`c:${uuid}`, JSON.stringify(keep)); else await kv.delete(`c:${uuid}`);
      }
      if (lockHours) await this.state.storage.put(`lock:${uuid}`, { until: Date.now() + lockHours * 3600_000 });
      const p = this.players.get(uuid);
      if (p) { p.look = {}; await this.save(p); }
      const live = await this.toRoom(uuid, 'reset', { lock: lockHours > 0 });
      await this.log('reset', uuid, lockHours ? `locked ${lockHours} h` : '', ip);
      return json({ ok: true, live });
    }
    return json({ error: 'Not found' }, 404);
  }

  async login(request, ip) {
    if (!this.env.ADMIN_PASSWORD_HASH || !this.env.ADMIN_JWT_SECRET) return json({ error: 'The admin login is not set up on this server' }, 503);
    const now = Date.now();
    const per = await this.attempts(`rl:${ip || 'unknown'}`, now), all = await this.attempts('rl:*', now);
    if (per.count >= LOGIN_MAX_PER_IP || all.count >= LOGIN_MAX_ALL) {
      const wait = Math.ceil(((per.count >= LOGIN_MAX_PER_IP ? per.since : all.since) + LOGIN_WINDOW_MS - now) / 1000);
      return json({ error: `Too many tries. Wait ${Math.ceil(wait / 60)} minute(s).` }, 429, { 'retry-after': String(Math.max(1, wait)) });
    }
    const b = await request.json().catch(() => ({}));
    const ok = await verifyPassword(typeof b.password === 'string' ? b.password.slice(0, 256) : '', this.env.ADMIN_PASSWORD_HASH);
    if (!ok) {
      await this.state.storage.put(`rl:${ip || 'unknown'}`, { count: per.count + 1, since: per.since });
      await this.state.storage.put('rl:*', { count: all.count + 1, since: all.since });
      await this.log('login-failed', '', '', ip);
      return json({ error: 'Wrong password' }, 401);
    }
    await this.state.storage.delete(`rl:${ip || 'unknown'}`);
    const exp = Math.floor((now + SESSION_MS) / 1000);
    const token = await signJwt(this.env.ADMIN_JWT_SECRET, { sub: 'admin', iat: Math.floor(now / 1000), exp, jti: crypto.randomUUID() });
    await this.log('login', '', '', ip);
    return json({ token, expires: exp * 1000 });
  }

  async attempts(key, now) {
    const a = await this.state.storage.get(key);
    if (!a || now - a.since > LOGIN_WINDOW_MS) return { count: 0, since: now };
    return a;
  }

  async listPlayers(url) {
    const now = Date.now();
    const q = String(url.searchParams.get('q') || '').toLowerCase().trim();
    const status = url.searchParams.get('status') === 'online' ? 'online' : 'all';
    const limit = Math.max(1, Math.min(1000, Number(url.searchParams.get('limit')) || 300));
    const bans = new Map([...(await this.state.storage.list({ prefix: 'ban:' })).values()].map((b) => [b.uuid, b]));
    let online = 0;
    const rows = [];
    for (const p of this.players.values()) {
      const isOnline = !!p.online && now - (p.lastSeen || 0) < ONLINE_MS;
      if (isOnline) online++;
      if (status === 'online' && !isOnline) continue;
      if (q && !`${p.name || ''} ${p.uuid} ${p.server || ''} ${p.ip || ''}`.toLowerCase().includes(q)) continue;
      const ban = bans.get(p.uuid);
      const banned = !!ban && (!ban.until || ban.until > now);
      rows.push({
        uuid: p.uuid, name: p.name || '', mc: p.mc || '', mod: p.mod || '', server: p.server || '',
        status: isOnline ? 'online' : 'offline', via: p.via || '', ip: p.ip || '',
        cosmetics: p.look || {}, lastSeen: p.lastSeen || 0, since: isOnline ? p.since || 0 : 0, banned,
      });
    }
    rows.sort((a, b) => (b.status === 'online') - (a.status === 'online') || b.lastSeen - a.lastSeen);
    return json({ players: rows.slice(0, limit), online, total: this.players.size, now });
  }

  async listBans() {
    const now = Date.now();
    const bans = [...(await this.state.storage.list({ prefix: 'ban:' })).values()].filter((b) => !b.until || b.until > now);
    bans.sort((a, b) => b.at - a.at);
    return json({ bans: bans.map((b) => ({ ...b, name: b.name || this.players.get(b.uuid)?.name || '' })) });
  }
}

/** What someone wears, short: { horns: 'swept', wings: 'abyssal', walk: 'void-stride', … }. */
export function summary(look) {
  const out = {};
  for (const [k, v] of Object.entries(look || {})) {
    if (k === 'banned' || !v || typeof v !== 'object') continue;
    if (k === 'walk') { if (v.style && v.style !== 'default') out.walk = clip(v.style, 24); continue; }
    if (k === 'emotes') continue;
    if (v.on) out[k] = clip(v.style || 'on', 24);
  }
  return out;
}
