// Voidscar Client cosmetics service (Cloudflare Worker + KV).
// Stores which free cosmetics each player wears, so every Voidscar Client player can see them.
//
// GET  /v1/cape/<sha256>.png                → a custom cape picture (public, cached forever)
// POST /v1/admin/remove-cape { uuid }       → takes down someone's cape picture (needs ADMIN_TOKEN)
// GET  /v1/cosmetics?uuids=<uuid>,<uuid>…  → { "<uuid>": { horns, cloak, scarf, crown, wings, aura, visor, walk, emotes } }   (public, cached)
//      An offline-mode UUID (cracked servers) is answered under that UUID for the player it belongs to.
//      &names=<name>,<name>… also looks players up by name: { …, names: { "<lower name>": "<uuid>" } }
// POST /v1/challenge                        → { nonce }   (one-time code, valid 2 minutes)
// PUT  /v1/me  { uuid, nonce, cert, sig, cosmetics, capeImage? } → saves your cosmetics
// POST /v1/live/token { uuid, nonce, cert, sig } → { token, expires }  (for the live connection, 24 h)
// GET  /v1/live?token=…&room=<16 hex>  (WebSocket) → live emotes and looks between players on the
//      same server. One Durable Object (LiveRoom) per server; messages are tiny JSON:
//        you → { t: 'look', look } · { t: 'emote', id } · { t: 'stop' } · { t: 'ping' }
//        you ← { t: 'peers', looks: { uuid: look } } · { t: 'look', u, look } · { t: 'emote', u, id, at }
//              { t: 'stop', u } · { t: 'leave', u } · { t: 'pong' }
//
// Proving you own an account without ever sending us your login: the launcher asks Mojang for the
// player's chat-signing key (the same one Minecraft uses to sign chat). Mojang hands out a key pair
// plus Mojang's own signature saying "this key belongs to <uuid> until <time>". The launcher signs
// our one-time code with that key. We check Mojang's signature with Mojang's public keys and the
// player's signature with their key — no call to Mojang needed (Mojang blocks Cloudflare servers).
//
// Setup: a KV namespace bound as COSMETICS, and a secret NONCE_SECRET (any long random text).
// Admin console: secrets ADMIN_PASSWORD_HASH and ADMIN_JWT_SECRET, and the ADMIN Durable Object
// (see admin.js and the README).

// Mojang's player-certificate keys (from https://api.minecraftservices.com/publickeys). Used if that
// page can't be reached from here; the live list is cached for a day when it can.
const MOJANG_CERT_KEYS = [
  "MIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAylB4B6m5lz7jwrcFz6Fd/fnfUhcvlxsTSn5kIK/2aGG1C3kMy4VjhwlxF6BFUSnfxhNswPjh3ZitkBxEAFY25uzkJFRwHwVA9mdwjashXILtR6OqdLXXFVyUPIURLOSWqGNBtb08EN5fMnG8iFLgEJIBMxs9BvF3s3/FhuHyPKiVTZmXY0WY4ZyYqvoKR+XjaTRPPvBsDa4WI2u1zxXMeHlodT3lnCzVvyOYBLXL6CJgByuOxccJ8hnXfF9yY4F0aeL080Jz/3+EBNG8RO4ByhtBf4Ny8NQ6stWsjfeUIvH7bU/4zCYcYOq4WrInXHqS8qruDmIl7P5XXGcabuzQstPf/h2CRAUpP/PlHXcMlvewjmGU6MfDK+lifScNYwjPxRo4nKTGFZf/0aqHCh/EAsQyLKrOIYRE0lDG3bzBh8ogIMLAugsAfBb6M3mqCqKaTMAf/VAjh5FFJnjS+7bE+bZEV0qwax1CEoPPJL1fIQjOS8zj086gjpGRCtSy9+bTPTfTR/SJ+VUB5G2IeCItkNHpJX2ygojFZ9n5Fnj7R9ZnOM+L8nyIjPu3aePvtcrXlyLhH/hvOfIOjPxOlqW+O5QwSFP4OEcyLAUgDdUgyW36Z5mB285uKW/ighzZsOTevVUG2QwDItObIV6i8RCxFbN2oDHyPaO5j1tTaBNyVt8CAwEAAQ==",
  "MIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAt4t9NPuu7cktclnaH7eZj0omkLcJHeLz5MKsyJEntHZ0INtuBjSSul3Pp3pBeJN8k3ADdcdBLUN90bcAi7WsQqTx3Ft363q3W7TbM8j2iTEdp/0uVspoRt/DP1tkaWFs/w2WwUv9jbVoBUzfUc4pSTIxRwdjmqjZQfvjwKNDbOx3IhP2H0WXodbISejPi1wBZqNW4m1rnZAXp/EpUguxA8mobCa4vUCBkyFDyXdl69/wUSJHyCPmgcMJ364OlAhIqtwVPShBZObvrK/f0BYk6ShJD3N7TFDatSYsIIdcTKRknaIm91s+EsMrdB9U4Yw+ZJ/pyCB4S3vk8zfDCnb0DWIxYH3/EMzaxl77djmTmMzi/JDITup5z3jfWtRZmrAhU2/+W5IO5hEpo3/bCS9PXIY5xb41Lmp2ZO8dXKtyD66Chchy0W129n8vPl2GIruOdrxsjZAHnneyAb9jm0uaGaphwnEnuecX/qgHY6ZMtayvLLsPst8PO6R1vufMy8WqjK+j7LnC1krL7CPDg0NEhyQTmw5l+NCNjSlvB1juM9V4PARg0bYCOkGXm7ydRCjSSH8CJXZpwnd5cBB5WKAX3KPzutRgMi/LFwNSMZzFuUyXaYOZPpD259yqph1LmGqegEdDriACVU+dVEONFMm8eIuBofe7ljmsAFKW9BINwK0CAwEAAQ=="
];

// What can be worn, walk styles and emotes: shared/cosmetics-schema.ts (copied here as schema.js).
import { SCHEMA } from './schema.js';
import { nameOf, realUuid, isName, isOfflineUuid, offlineUuid } from './identity.js';
// The moderator API and its Durable Object (see admin.js).
import { AdminHub, adminRoute, tell, banCheck, ipHash } from './admin.js';
export { AdminHub };
export const ITEMS = Object.fromEntries(SCHEMA.items.map((it) => [it.id, {
  color: it.color, styles: it.styles.map((st) => st.id), ...(it.second ? { second: [it.second[0], it.second[2]] } : {}),
}]));
const WALK_IDS = SCHEMA.walks.map((w) => w.id), EMOTE_IDS = new Set(SCHEMA.emotes.map((e) => e.id));
const MAX_UUIDS = 60;
const NONCE_TTL_MS = 2 * 60 * 1000;
// Custom cape pictures: a PNG "film strip" of frames stacked top to bottom, each 60×96 (cape shape).
export const CAPE_W = 60, CAPE_H = 96, MAX_FRAMES = 32, MAX_PNG = 1536 * 1024;

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...extra } });

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}
export async function serverIdFor(nonce) {
  return hex(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(nonce)));
}

export async function makeNonce(secret, now = Date.now()) {
  const rand = hex(crypto.getRandomValues(new Uint8Array(12)));
  const body = `${now}.${rand}`;
  return `${body}.${(await hmac(secret, body)).slice(0, 32)}`;
}
export async function checkNonce(secret, nonce, now = Date.now()) {
  const m = /^(\d{10,16})\.([0-9a-f]{24})\.([0-9a-f]{32})$/.exec(String(nonce || ''));
  if (!m) return false;
  if (now - Number(m[1]) > NONCE_TTL_MS || Number(m[1]) > now + 5000) return false;
  return (await hmac(secret, `${m[1]}.${m[2]}`)).slice(0, 32) === m[3];
}

// Only known items, booleans and #rrggbb colours are kept.
export function clean(input) {
  const out = {};
  const color = (c, d) => (/^#[0-9a-fA-F]{6}$/.test(c || '') ? c.toLowerCase() : d);
  input = input && typeof input === 'object' ? { ...input } : {};
  // older launchers: the scarf was a cloak style, and the Runes effect was called "orbit"
  if (input.cloak && typeof input.cloak === 'object' && input.cloak.style === 'scarf') {
    if (!input.scarf) input.scarf = { on: !!input.cloak.on, color: input.cloak.color, trim: input.cloak.trim, style: 'void' };
    input.cloak = { ...input.cloak, on: false, style: 'rift' };
  }
  if (input.aura && typeof input.aura === 'object' && input.aura.style === 'orbit') input.aura = { ...input.aura, style: 'runes' };
  // the old simple Cat Ears and Fox Tail accessories are now the fur Ears and Tail
  if (!input.ears && input.headwear && typeof input.headwear === 'object' && input.headwear.style === 'cat-ears') {
    input.ears = { on: !!input.headwear.on, color: input.headwear.color, inner: input.headwear.second, style: 'fox', glow: input.headwear.glow };
    input.headwear = { ...input.headwear, on: false, style: 'top-hat' };
  }
  if (!input.tail && input.back && typeof input.back === 'object' && input.back.style === 'fox-tail') {
    input.tail = { on: !!input.back.on, color: input.back.color, tip: input.back.second, style: 'fluffy', glow: input.back.glow };
    input.back = { ...input.back, on: false, style: 'backpack' };
  }
  for (const [k, def] of Object.entries(ITEMS)) {
    const v = input && typeof input === 'object' ? input[k] : null;
    if (!v || typeof v !== 'object') continue;
    out[k] = { on: !!v.on, color: color(v.color, def.color), style: def.styles.includes(v.style) ? v.style : def.styles[0] };
    if (def.second) out[k][def.second[0]] = color(v[def.second[0]], def.second[1]);
    const g = Number(v.glow);
    out[k].glow = glowOf(v.glow, 70);
  }
  // how you walk, and the colours of your emotes (your wheel stays on your PC)
  const w = input.walk;
  if (w && typeof w === 'object') out.walk = { style: WALK_IDS.includes(w.style) ? w.style : 'default', color: color(w.color, '#9333ea'), accent: color(w.accent, '#c026d3'), glow: glowOf(w.glow, 60) };
  const e = input.emotes;
  if (e && typeof e === 'object') out.emotes = { color: color(e.color, '#9333ea'), accent: color(e.accent, '#c026d3'), glow: glowOf(e.glow, 75) };
  // a skin just put on in the launcher, until every game catches up: only Mojang's own skin links
  const sk = input.skin;
  if (sk && typeof sk === 'object' && /^https?:\/\/textures\.minecraft\.net\/texture\/[0-9a-f]{16,128}$/.test(sk.url || '')) {
    out.skin = { url: sk.url.replace(/^http:/, 'https:'), slim: !!sk.slim };
  }
  return out;
}
function glowOf(v, d) {
  const g = Number(v);
  return v !== undefined && v !== null && v !== '' && Number.isFinite(g) ? Math.max(0, Math.min(100, Math.round(g))) : d;
}

const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// Checks an uploaded cape picture. Returns { bytes, frames, delay } or throws a readable error.
export function checkCapeImage(img) {
  if (!img || typeof img !== 'object' || typeof img.png !== 'string') throw new Error('Bad cape picture.');
  if (img.png.length > Math.ceil(MAX_PNG / 3) * 4 + 8) throw new Error('That cape picture is too big.');
  const bytes = b64ToBytes(img.png);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 33 || sig.some((b, i) => bytes[i] !== b)) throw new Error('Cape pictures must be PNG.');
  const dv = new DataView(bytes.buffer);
  const w = dv.getUint32(16), h = dv.getUint32(20);
  const frames = Number(img.frames);
  if (!Number.isInteger(frames) || frames < 1 || frames > MAX_FRAMES) throw new Error('Too many frames in that GIF.');
  if (w !== CAPE_W || h !== CAPE_H * frames) throw new Error('That cape picture is the wrong size.');
  const delay = Math.max(20, Math.min(2000, Math.round(Number(img.delay) || 100)));
  return { bytes, frames, delay };
}

const b64 = (s) => Uint8Array.from(atob(String(s || '').replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));

async function mojangKeys(env) {
  try {
    const cached = await env.COSMETICS.get('mojangkeys', 'json');
    if (cached?.length) return cached;
    const res = await fetch('https://api.minecraftservices.com/publickeys', { headers: { 'User-Agent': 'VoidscarClient-Cosmetics/1.0' } });
    if (res.ok) {
      const keys = ((await res.json()).playerCertificateKeys || []).map((k) => k.publicKey).filter(Boolean);
      if (keys.length) { await env.COSMETICS.put('mojangkeys', JSON.stringify(keys), { expirationTtl: 86400 }); return keys; }
    }
  } catch { /* use the built-in ones */ }
  return MOJANG_CERT_KEYS;
}

// Checks Mojang's signature on the player's key, then the player's signature on our code.
// Returns the verified uuid, or throws a readable error.
export async function verifyPlayer(keys, { uuid, nonce, cert, sig }, now = Date.now()) {
  uuid = String(uuid || '').toLowerCase().replace(/-/g, '');
  if (!/^[0-9a-f]{32}$/.test(uuid) || !cert || typeof cert !== 'object') throw new Error('Bad request');
  const expiresAt = Number(cert.expiresAt);
  if (!Number.isSafeInteger(expiresAt) || expiresAt < now) throw new Error('Your Minecraft key has expired. Try again.');
  const der = b64(cert.publicKey);
  const payload = new Uint8Array(24 + der.length);
  for (let i = 0; i < 16; i++) payload[i] = parseInt(uuid.substr(i * 2, 2), 16);
  new DataView(payload.buffer).setBigUint64(16, BigInt(expiresAt));
  payload.set(der, 24);
  const mojangSig = b64(cert.signature);
  let trusted = false;
  for (const k of keys) {
    try {
      const key = await crypto.subtle.importKey('spki', b64(k), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-1' }, false, ['verify']);
      if (await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, mojangSig, payload)) { trusted = true; break; }
    } catch { /* try the next key */ }
  }
  if (!trusted) throw new Error("Couldn't confirm you own that Minecraft account.");
  const playerKey = await crypto.subtle.importKey('spki', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', playerKey, b64(sig), new TextEncoder().encode(String(nonce))))) {
    throw new Error("Couldn't confirm you own that Minecraft account.");
  }
  return uuid;
}

const normUuid = (u) => String(u || '').toLowerCase().replace(/-/g, '');

// A pass for the live connection: "<uuid>.<expires ms>.<hmac>", made after the same ownership check
// as saving cosmetics, so nobody can send emotes as someone else.
const LIVE_TTL_MS = 24 * 60 * 60 * 1000;
export async function makeLiveToken(secret, uuid, now = Date.now()) {
  const exp = now + LIVE_TTL_MS;
  return { token: `${uuid}.${exp}.${(await hmac(secret, `live.${uuid}.${exp}`)).slice(0, 40)}`, expires: exp };
}
export async function checkLiveToken(secret, token, now = Date.now()) {
  const m = /^([0-9a-f]{32})\.(\d{10,16})\.([0-9a-f]{40})$/.exec(String(token || ''));
  if (!m || Number(m[2]) < now) return null;
  return (await hmac(secret, `live.${m[1]}.${m[2]}`)).slice(0, 40) === m[3] ? m[1] : null;
}

// Checks a nonce + Mojang-signed proof (the same as PUT /v1/me). Returns { uuid } or { error, status }.
async function proveOwner(env, body) {
  if (!body) return { error: 'Bad request', status: 400 };
  if (!(await checkNonce(env.NONCE_SECRET, body.nonce))) return { error: 'That code expired. Try again.', status: 400 };
  const used = `n:${body.nonce}`;
  if (await env.COSMETICS.get(used)) return { error: 'That code was already used. Try again.', status: 400 };
  let uuid;
  try { uuid = await verifyPlayer(await mojangKeys(env), body); } catch (e) { return { error: e.message, status: e.message === 'Bad request' ? 400 : 403 }; }
  await env.COSMETICS.put(used, '1', { expirationTtl: 300 });
  return { uuid };
}

/* ------------------------------------------------------------------ live rooms
   One per Minecraft server (the room id is a hash of the server address). The mod also says which
   server it is in its hello, for the admin console.
   Uses WebSocket hibernation: an idle room costs nothing. */
export class LiveRoom {
  constructor(state, env) { this.state = state; this.env = env || {}; }

  async fetch(request) {
    const url = new URL(request.url);
    // from AdminHub only (the worker never forwards these paths)
    if (url.pathname === '/internal/kick' || url.pathname === '/internal/reset') return this.moderate(url.pathname.slice(10), await request.json().catch(() => ({})));
    const uuid = request.headers.get('x-voidscar-uuid');
    if (!uuid) return new Response('no', { status: 400 });
    // their name as Mojang has it (a cracked server knows them only by that)
    const name = request.headers.get('x-voidscar-name') || '';
    // one connection per player: a newer one replaces the old
    for (const ws of this.state.getWebSockets(uuid)) { try { ws.close(4000, 'replaced'); } catch { /* gone */ } }
    const [client, server] = Object.values(new WebSocketPair());
    this.state.acceptWebSocket(server, [uuid]);
    const banned = request.headers.get('x-voidscar-banned');
    if (banned !== null) {
      // tell the mod why and until when, then close with the code that stops it reconnecting
      const reason = decodeURIComponent(request.headers.get('x-voidscar-ban-reason') || '');
      server.send(JSON.stringify({ t: 'moderation', action: 'ban', reason, until: Number(request.headers.get('x-voidscar-ban-until')) || 0 }));
      server.close(4003, reason.slice(0, 100));
      return new Response(null, { status: 101, webSocket: client });
    }
    const cid = crypto.randomUUID().slice(0, 16);
    const room = request.headers.get('x-voidscar-room') || '';
    server.serializeAttachment({ uuid, name, look: null, emotes: [], cid, room, locked: request.headers.get('x-voidscar-locked') === '1', seenAt: Date.now() });
    // everyone already here: their looks and names (names: so a cracked server's players can be matched)
    const looks = {}, names = {};
    for (const ws of this.state.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a || a.uuid === uuid) continue;
      if (a.look) looks[a.uuid] = a.look;
      if (a.name) names[a.uuid] = a.name;
    }
    server.send(JSON.stringify({ t: 'peers', looks, names }));
    // and they hear about the newcomer by name too
    if (name) this.broadcast(server, { t: 'join', u: uuid, n: name });
    await tell(this.env, 'seen', { uuid, online: true, connected: true, room, cid, via: 'game', ...(name ? { name } : {}), ip: request.headers.get('x-voidscar-ip-hash') || '' });
    return new Response(null, { status: 101, webSocket: client });
  }

  /** A moderator kicked/banned (close with a code the mod obeys) or reset someone's cosmetics. */
  async moderate(action, b) {
    const uuid = String(b.uuid || '');
    let name = '';
    for (const ws of this.state.getWebSockets(uuid)) {
      name = ws.deserializeAttachment()?.name || name;
      if (action === 'kick') {
        // the mod disconnects the player from their server and shows this (KICK) or saves it (BAN)
        const ban = Number(b.code) === 4003;
        try { ws.send(JSON.stringify({ t: 'moderation', action: ban ? 'ban' : 'kick', reason: String(b.reason || ''), until: Number(b.until) || 0 })); } catch { /* gone */ }
        try { ws.close(ban ? 4003 : 4001, String(b.reason || '').slice(0, 100)); } catch { /* gone */ }
      }
      else {
        const a = ws.deserializeAttachment() || {};
        a.look = null;
        if (b.lock) a.locked = true;
        ws.serializeAttachment(a);
      }
    }
    this.broadcast(null, { t: action === 'kick' ? 'leave' : 'reset', u: uuid, n: name });
    return new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } });
  }

  broadcast(from, msg) {
    const text = JSON.stringify(msg);
    for (const ws of this.state.getWebSockets()) {
      if (ws === from) continue;
      try { ws.send(text); } catch { /* closing */ }
    }
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 4096) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const a = ws.deserializeAttachment() || {};
    const now = Date.now();
    if (m.t === 'ping') {
      // keeps the admin console's "online" honest without a write on every ping
      if (now - (a.seenAt || 0) > 120000) { a.seenAt = now; ws.serializeAttachment(a); await tell(this.env, 'seen', { uuid: a.uuid, online: true, room: a.room, cid: a.cid }); }
      return ws.send('{"t":"pong"}');
    }
    if (m.t === 'hello') {
      a.seenAt = now;
      ws.serializeAttachment(a);
      return tell(this.env, 'seen', { uuid: a.uuid, online: true, room: a.room, cid: a.cid, name: a.name || m.name, mc: m.mc, mod: m.mod, server: m.server });
    }
    if (m.t === 'look') {
      if (a.locked) return; // a moderator reset and locked their cosmetics
      a.look = clean(m.look);
      ws.serializeAttachment(a);
      this.broadcast(ws, { t: 'look', u: a.uuid, n: a.name || '', look: a.look });
      return tell(this.env, 'seen', { uuid: a.uuid, online: true, room: a.room, cid: a.cid, look: a.look });
    }
    if (m.t === 'emote' && EMOTE_IDS.has(m.id)) {
      a.emotes = (a.emotes || []).filter((x) => now - x < 60000);
      if (a.emotes.length >= SCHEMA.live.maxEmotesPerMinute) return;
      a.emotes.push(now);
      ws.serializeAttachment(a);
      return this.broadcast(ws, { t: 'emote', u: a.uuid, n: a.name || '', id: m.id, at: now });
    }
    if (m.t === 'stop') return this.broadcast(ws, { t: 'stop', u: a.uuid, n: a.name || '' });
  }

  async webSocketClose(ws) {
    const a = ws.deserializeAttachment();
    if (a?.uuid) {
      this.broadcast(ws, { t: 'leave', u: a.uuid, n: a.name || '' });
      if (a.cid) await tell(this.env, 'left', { uuid: a.uuid, cid: a.cid });
    }
  }
  async webSocketError(ws) { await this.webSocketClose(ws); }
}

function bannedText(ban) {
  const until = ban.until ? ` until ${new Date(ban.until).toUTCString()}` : '';
  return `Your Voidscar cosmetics access is suspended${until}. Reason: ${ban.reason || 'not given'}`;
}

/**
 * Looks for these UUIDs (an offline-mode UUID is followed to its player's look, answered under the
 * UUID asked about) and, by name, for these names (answered under the real UUID, plus names → uuid).
 */
async function getMany(env, uuids, names = []) {
  const result = {};
  const lookOf = async (u) => {
    const v = await env.COSMETICS.get(`c:${u}`, 'json');
    return v && !v.banned ? v : null; // banned players' cosmetics aren't shown
  };
  await Promise.all(uuids.map(async (u) => {
    const real = isOfflineUuid(u) ? await realUuid(env, { uuid: u }) : u;
    const v = real && (await lookOf(real));
    if (v) result[u] = v;
  }));
  if (names.length) {
    result.names = {};
    await Promise.all(names.map(async (n) => {
      const real = await realUuid(env, { name: n });
      if (!real) return;
      result.names[n] = real;
      const v = result[real] || (await lookOf(real));
      if (v) result[real] = v;
    }));
  }
  return result;
}

/**
 * A player's skin for the website's try-on, which can't ask Mojang itself (Mojang sends no CORS
 * headers): a username, a UUID, or a NameMC player or skin link → the 64×64 PNG, with its arm shape
 * in X-Skin-Model. Kept at the edge for 5 minutes.
 */
const MOJANG_UA = { 'User-Agent': 'Voidscar (catgirlclient.lol)' };
export function parseSkinQuery(text) {
  const t = String(text || '').trim();
  let m = /^(?:https?:\/\/)?(?:[a-z]+\.)?namemc\.com\/profile\/([A-Za-z0-9_]{2,16})(?:\.\d+)?\/?$/i.exec(t);
  if (m) return { name: m[1] };
  m = /^(?:https?:\/\/)?(?:[a-z]+\.)?namemc\.com\/skin\/([0-9a-f]{16})\/?$/i.exec(t);
  if (m) return { namemc: m[1].toLowerCase() };
  const id = t.replace(/-/g, '').toLowerCase();
  if (/^[0-9a-f]{32}$/.test(id)) return { uuid: id };
  if (/^[A-Za-z0-9_]{2,16}$/.test(t)) return { name: t };
  return null;
}
export async function skinFor(query) {
  if (query.namemc) {
    const r = await fetch(`https://s.namemc.com/i/${query.namemc}.png`, { headers: MOJANG_UA });
    return r.ok ? { png: await r.arrayBuffer(), model: null } : null;
  }
  let uuid = query.uuid;
  if (!uuid) {
    const r = await fetch(`https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(query.name)}`, { headers: MOJANG_UA });
    if (!r.ok) return null;
    uuid = (await r.json()).id;
  }
  const p = await fetch(`https://sessionserver.mojang.com/session/minecraft/profile/${uuid}`, { headers: MOJANG_UA });
  if (!p.ok) return null;
  const prop = ((await p.json()).properties || []).find((x) => x.name === 'textures');
  const skin = prop ? JSON.parse(atob(prop.value)).textures?.SKIN : null;
  if (!skin?.url || !/^https?:\/\/textures\.minecraft\.net\/texture\/[0-9a-f]+$/.test(skin.url)) return null;
  const t = await fetch(skin.url.replace(/^http:/, 'https:'));
  return t.ok ? { png: await t.arrayBuffer(), model: skin.metadata?.model === 'slim' ? 'slim' : 'classic' } : null;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/api/admin/')) return await adminRoute(request, env);

      // Is this player banned from Voidscar right now? Asked by the launcher before every launch and by
      // the game at startup, on the title screen and before joining a server or opening a world.
      // { banned, reason, expiresAt } (expiresAt: ms since 1970, or null for a permanent ban). Kept at
      // the edge for 10 seconds per player; a new ban reaches a running game at once over the live link.
      // Also ?uuid=<offline-mode UUID> or ?name=<name>: the player they belong to (cracked servers).
      if (request.method === 'GET' && url.pathname === '/api/ban-status') {
        const asked = normUuid(url.searchParams.get('uuid') || '');
        const byName = url.searchParams.get('name') || '';
        if (asked ? !/^[0-9a-f]{32}$/.test(asked) : !isName(byName)) return json({ error: 'uuid must be a Minecraft UUID (or name a Minecraft username)' }, 400);
        const cache = caches.default;
        const key = new Request(`${url.origin}/api/ban-status?${asked ? `uuid=${asked}` : `name=${byName.toLowerCase()}`}`);
        const hit = await cache.match(key);
        if (hit) return hit;
        const uuid = await realUuid(env, asked ? { uuid: asked } : { name: byName });
        const ban = uuid ? await banCheck(env, uuid) : { banned: false };
        const res = json({ banned: !!ban.banned, reason: ban.banned ? ban.reason || '' : '', expiresAt: ban.banned && ban.until ? ban.until : null });
        res.headers.set('cache-control', 'public, max-age=10');
        ctx.waitUntil(cache.put(key, res.clone()));
        return res;
      }

      if (request.method === 'GET' && url.pathname === '/api/skin') {
        const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'x-skin-model' };
        const query = parseSkinQuery(url.searchParams.get('q'));
        if (!query) return json({ error: 'Type a Minecraft username, a UUID, or a NameMC link.' }, 400, cors);
        const cache = caches.default;
        const key = new Request(`${url.origin}/api/skin?q=${encodeURIComponent(JSON.stringify(query))}`);
        const hit = await cache.match(key);
        if (hit) return hit;
        const got = await skinFor(query).catch(() => null);
        if (!got) return json({ error: 'No skin found for that player.' }, 404, { ...cors, 'cache-control': 'public, max-age=60' });
        const res = new Response(got.png, { headers: { ...cors, 'content-type': 'image/png', 'cache-control': 'public, max-age=300', ...(got.model ? { 'x-skin-model': got.model } : {}) } });
        ctx.waitUntil(cache.put(key, res.clone()));
        return res;
      }

      if (request.method === 'GET' && url.pathname === '/v1/cosmetics') {
        const uuids = [...new Set((url.searchParams.get('uuids') || '').split(',').map(normUuid).filter((u) => /^[0-9a-f]{32}$/.test(u)))].slice(0, MAX_UUIDS);
        const names = [...new Set((url.searchParams.get('names') || '').split(',').filter(isName).map((n) => n.toLowerCase()))].slice(0, MAX_UUIDS);
        if (!uuids.length && !names.length) return json({});
        const cache = caches.default;
        const key = new Request(`${url.origin}/v1/cosmetics?uuids=${uuids.sort().join(',')}&names=${names.sort().join(',')}`);
        const hit = await cache.match(key);
        if (hit) return hit;
        const res = json(await getMany(env, uuids, names), 200, { 'cache-control': 'public, max-age=30' });
        ctx.waitUntil(cache.put(key, res.clone()));
        return res;
      }

      if (request.method === 'POST' && url.pathname === '/v1/challenge') {
        return json({ nonce: await makeNonce(env.NONCE_SECRET) });
      }

      if (request.method === 'POST' && url.pathname === '/v1/live/token') {
        const body = await request.json().catch(() => null);
        const p = await proveOwner(env, body);
        if (p.error) return json({ error: p.error }, p.status);
        const ban = await banCheck(env, p.uuid);
        if (ban.banned) return json({ error: bannedText(ban), banned: true, reason: ban.reason || '', until: ban.until || 0 }, 403);
        // their name and offline-mode UUID point at them from now on (for cracked servers)
        const name = await nameOf(env, p.uuid);
        ctx.waitUntil(tell(env, 'seen', { uuid: p.uuid, via: 'launcher', name: name || body?.name, ip: await ipHash(env.NONCE_SECRET, request.headers.get('cf-connecting-ip')) }));
        return json({ ...(await makeLiveToken(env.NONCE_SECRET, p.uuid)), ...(name ? { name, offlineUuid: offlineUuid(name) } : {}) });
      }

      if (url.pathname === SCHEMA.live.path) {
        if (request.headers.get('upgrade') !== 'websocket') return json({ error: 'Expected a WebSocket' }, 426);
        if (!env.LIVE) return json({ error: 'Live sync is not set up on this server' }, 503);
        const uuid = await checkLiveToken(env.NONCE_SECRET, url.searchParams.get('token'));
        if (!uuid) return json({ error: 'Bad or expired live pass' }, 401);
        const room = /^[0-9a-f]{16}$/.test(url.searchParams.get('room') || '') ? url.searchParams.get('room') : 'lobby';
        const headers = new Headers(request.headers);
        headers.set('x-voidscar-uuid', uuid);
        headers.set('x-voidscar-name', await nameOf(env, uuid));
        headers.set('x-voidscar-room', room);
        headers.set('x-voidscar-ip-hash', await ipHash(env.NONCE_SECRET, request.headers.get('cf-connecting-ip')));
        const ban = await banCheck(env, uuid);
        headers.delete('x-voidscar-banned');
        if (ban.banned) {
          headers.set('x-voidscar-banned', '1');
          headers.set('x-voidscar-ban-reason', encodeURIComponent(ban.reason || ''));
          headers.set('x-voidscar-ban-until', String(ban.until || 0));
        }
        headers.set('x-voidscar-locked', ban.locked ? '1' : '0');
        return env.LIVE.get(env.LIVE.idFromName(room)).fetch(new Request(request.url, { headers }));
      }

      if (request.method === 'PUT' && url.pathname === '/v1/me') {
        const body = await request.json().catch(() => null);
        const p = await proveOwner(env, body);
        if (p.error) return json({ error: p.error }, p.status);
        const uuid = p.uuid;
        const ban = await banCheck(env, uuid);
        if (ban.banned) return json({ error: bannedText(ban), banned: true, reason: ban.reason || '', until: ban.until || 0 }, 403);
        if (ban.locked) return json({ error: `A moderator locked your cosmetics until ${new Date(ban.lockUntil).toUTCString()}.` }, 403);
        const cosmetics = clean(body.cosmetics);
        if (body.capeImage && cosmetics.cloak) {
          let img;
          try { img = checkCapeImage(body.capeImage); } catch (e) { return json({ error: e.message }, 400); }
          const sha = hex(await crypto.subtle.digest('SHA-256', img.bytes));
          if (await env.COSMETICS.get(`blockimg:${sha}`)) return json({ error: "That cape picture isn't allowed." }, 403);
          await env.COSMETICS.put(`img:${sha}`, img.bytes);
          Object.assign(cosmetics.cloak, { image: sha, frames: img.frames, delay: img.delay });
        }
        await env.COSMETICS.put(`c:${uuid}`, JSON.stringify(cosmetics));
        ctx.waitUntil(nameOf(env, uuid)); // findable by name and offline-mode UUID too
        ctx.waitUntil(tell(env, 'seen', { uuid, via: 'launcher', name: body.name, look: cosmetics, ip: await ipHash(env.NONCE_SECRET, request.headers.get('cf-connecting-ip')) }));
        return json({ ok: true, uuid, cosmetics });
      }

      const capeMatch = /^\/v1\/cape\/([0-9a-f]{64})\.png$/.exec(url.pathname);
      if (request.method === 'GET' && capeMatch) {
        const sha = capeMatch[1];
        if (await env.COSMETICS.get(`blockimg:${sha}`)) return json({ error: 'Not found' }, 404);
        const bytes = await env.COSMETICS.get(`img:${sha}`, 'arrayBuffer');
        if (!bytes) return json({ error: 'Not found' }, 404);
        return new Response(bytes, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable' } });
      }

      // Moderation: remove a player's cape picture and stop it ever being shown again.
      if (request.method === 'POST' && url.pathname === '/v1/admin/remove-cape') {
        if (!env.ADMIN_TOKEN || request.headers.get('authorization') !== `Bearer ${env.ADMIN_TOKEN}`) return json({ error: 'Not allowed' }, 403);
        const body = await request.json().catch(() => null);
        const uuid = normUuid(body?.uuid);
        const rec = await env.COSMETICS.get(`c:${uuid}`, 'json');
        const sha = rec?.cloak?.image;
        if (!sha) return json({ ok: true, removed: false });
        await env.COSMETICS.put(`blockimg:${sha}`, '1');
        await env.COSMETICS.delete(`img:${sha}`);
        delete rec.cloak.image; delete rec.cloak.frames; delete rec.cloak.delay;
        await env.COSMETICS.put(`c:${uuid}`, JSON.stringify(rec));
        return json({ ok: true, removed: true });
      }

      if (url.pathname === '/' || url.pathname === '/v1') return json({ service: 'Voidscar Client cosmetics', ok: true });
      return json({ error: 'Not found' }, 404);
    } catch (e) {
      return json({ error: 'Something went wrong' }, 500);
    }
  },
};
