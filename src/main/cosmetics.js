// Free Voidscar cosmetics (Void Horns, Rift Cloak, scarves, Floating Crown, Abyssal Wings, Void Aura
// effects). Saved on this PC per account, and sent to the Voidscar cosmetics service so every Voidscar
// Client player can see them in game.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const paths = require('./paths');

// Everything that can be worn, every walk style and emote: shared/cosmetics-schema.ts (via schema.json).
const SCHEMA = require('./schema.json');
const STYLES = {}, DEFAULTS = {}, SECOND = {};
for (const it of SCHEMA.items) {
  STYLES[it.id] = it.styles.map((s) => s.id);
  DEFAULTS[it.id] = { on: false, color: it.color, style: it.styles[0].id, ...(it.second ? { [it.second[0]]: it.second[2] } : {}), glow: 70 };
  if (it.second) SECOND[it.id] = it.second[0];
}
const WALK_IDS = SCHEMA.walks.map((w) => w.id), EMOTE_IDS = SCHEMA.emotes.map((e) => e.id);
const WALK_DEFAULT = { style: 'default', color: '#9333ea', accent: '#c026d3', glow: 60 };
const EMOTES_DEFAULT = { color: '#9333ea', accent: '#c026d3', glow: 75 };
const ITEMS = Object.keys(DEFAULTS);
const UA = 'VoidscarLauncher (+https://catgirlclient.lol)';
const hexColor = (c, d) => (/^#[0-9a-fA-F]{6}$/.test(c || '') ? c.toLowerCase() : d);
const glowOf = (g, d) => (Number.isFinite(Number(g)) && g !== null && g !== '' ? Math.max(0, Math.min(100, Math.round(Number(g)))) : d);

// Saves from before scarves and the new effects: the scarf was a cloak style, Runes were "orbit",
// and ears and tails were simple accessories.
function upgrade(src) {
  const o = { ...src };
  if (o.cloak && typeof o.cloak === 'object' && o.cloak.style === 'scarf') {
    if (!o.scarf) o.scarf = { on: !!o.cloak.on, color: o.cloak.color, trim: o.cloak.trim, style: 'void' };
    o.cloak = { ...o.cloak, on: false, style: 'rift' };
  }
  if (o.aura && typeof o.aura === 'object' && o.aura.style === 'orbit') o.aura = { ...o.aura, style: 'runes' };
  // the old simple Cat Ears and Fox Tail accessories are now the fur Ears and Tail
  if (!o.ears && o.headwear && typeof o.headwear === 'object' && o.headwear.style === 'cat-ears') {
    o.ears = { on: !!o.headwear.on, color: o.headwear.color, inner: o.headwear.second, style: 'fox', glow: o.headwear.glow };
    o.headwear = { ...o.headwear, on: false, style: 'top-hat' };
  }
  if (!o.tail && o.back && typeof o.back === 'object' && o.back.style === 'fox-tail') {
    o.tail = { on: !!o.back.on, color: o.back.color, tip: o.back.second, style: 'fluffy', glow: o.back.glow };
    o.back = { ...o.back, on: false, style: 'backpack' };
  }
  return o;
}

// Only known items, styles and #rrggbb colours. Same rules as the online service.
function normalize(input) {
  const out = {};
  const src = upgrade(input && typeof input === 'object' ? input : {});
  for (const k of ITEMS) {
    const v = src[k] && typeof src[k] === 'object' ? src[k] : {};
    out[k] = { on: !!v.on, color: hexColor(v.color, DEFAULTS[k].color), style: STYLES[k].includes(v.style) ? v.style : STYLES[k][0] };
    if (SECOND[k]) out[k][SECOND[k]] = hexColor(v[SECOND[k]], DEFAULTS[k][SECOND[k]]);
    out[k].glow = glowOf(v.glow, DEFAULTS[k].glow);
  }
  // Your own cloak picture (from before the cloak had its name, it lived on "cape": keep it).
  const c = (src.cloak && src.cloak.custom) || (!src.cloak && src.cape && src.cape.custom);
  if (c && /^[0-9a-f]{64}$/.test(c.sha || '')) out.cloak.custom = { sha: c.sha, frames: clampInt(c.frames, 1, MAX_FRAMES, 1), delay: clampInt(c.delay, 20, 2000, 100) };
  // how you walk, and your emotes' colours and wheel
  const w = src.walk && typeof src.walk === 'object' ? src.walk : {};
  out.walk = { style: WALK_IDS.includes(w.style) ? w.style : 'default', color: hexColor(w.color, WALK_DEFAULT.color), accent: hexColor(w.accent, WALK_DEFAULT.accent), glow: glowOf(w.glow, WALK_DEFAULT.glow) };
  const e = src.emotes && typeof src.emotes === 'object' ? src.emotes : {};
  const wheel = Array.isArray(e.wheel) ? e.wheel : SCHEMA.wheel.defaults;
  out.emotes = {
    color: hexColor(e.color, EMOTES_DEFAULT.color), accent: hexColor(e.accent, EMOTES_DEFAULT.accent), glow: glowOf(e.glow, EMOTES_DEFAULT.glow),
    wheel: Array.from({ length: SCHEMA.wheel.slots }, (_, i) => (EMOTE_IDS.includes(wheel[i]) ? wheel[i] : null)),
  };
  return out;
}

// ---------- your own cape picture ----------
// Stored as a PNG "film strip": frames of 60×96 stacked top to bottom (the launcher page builds it).
const CAPE_W = 60, CAPE_H = 96, MAX_FRAMES = 32, MAX_PNG = 1536 * 1024;
function clampInt(n, lo, hi, d) { n = Math.round(Number(n)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; }
const capeDir = () => path.join(paths.dirs().base, 'capes');
const capeFile = (sha) => path.join(capeDir(), `${sha}.png`);

function checkStrip(buf, frames) {
  if (buf.length > MAX_PNG) throw new Error('That cape picture is too big. Try a shorter GIF.');
  if (buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error("That isn't a picture we can use.");
  if (buf.readUInt32BE(16) !== CAPE_W || buf.readUInt32BE(20) !== CAPE_H * frames) throw new Error('That cape picture is the wrong size.');
}

function saveCapePicture(pngBase64, frames, delay) {
  frames = clampInt(frames, 1, MAX_FRAMES, 1);
  const buf = Buffer.from(String(pngBase64 || ''), 'base64');
  checkStrip(buf, frames);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  fs.mkdirSync(capeDir(), { recursive: true });
  fs.writeFileSync(capeFile(sha), buf);
  return { sha, frames, delay: clampInt(delay, 20, 2000, 100) };
}

function capePictureDataUrl(custom) {
  try { return custom ? `data:image/png;base64,${fs.readFileSync(capeFile(custom.sha)).toString('base64')}` : null; } catch { return null; }
}

const file = () => path.join(paths.dirs().base, 'cosmetics.json');
const store = () => paths.readJson(file(), {});

function get(uuid) {
  const e = store()[uuid];
  return { items: normalize(e?.items), synced: !!e?.synced };
}

function save(uuid, items, synced = false) {
  const all = store();
  all[uuid] = { items: normalize(items), synced };
  paths.writeJson(file(), all);
  return all[uuid];
}

const serverIdFor = (nonce) => crypto.createHash('sha1').update(nonce).digest('hex');

async function asJson(res) { return res.json().catch(() => null); }

// Prove we own the account (like joining a server), then save the cosmetics online.
// Your Minecraft "player certificate": the key pair Minecraft uses to sign chat, plus Mojang's
// signature saying it belongs to you. Kept in memory and reused until Mojang says to refresh it.
const certCache = new Map();
const pemBody = (pem) => String(pem || '').replace(/-----[^-]+-----|\s/g, '');
function isoToMillis(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?Z$/.exec(String(iso || ''));
  if (!m) return NaN;
  const ms = m[7] ? Number(m[7].slice(0, 3).padEnd(3, '0')) : 0;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) + ms;
}
async function playerCertificate(account) {
  const hit = certCache.get(account.uuid);
  if (hit && hit.refreshAt > Date.now()) return hit;
  const res = await fetch('https://api.minecraftservices.com/player/certificates', {
    method: 'POST',
    headers: { Authorization: `Bearer ${account.mcToken}`, 'Content-Type': 'application/json', 'User-Agent': UA },
  });
  if (res.status === 401 || res.status === 403) throw new Error('Your login has expired. Remove and re-add your account.');
  const body = await asJson(res);
  if (!res.ok || !body?.keyPair?.privateKey || !body.publicKeySignatureV2) throw new Error(`Minecraft's key service said no (${res.status}).`);
  const der = Buffer.from(pemBody(body.keyPair.privateKey), 'base64');
  let privateKey;
  try { privateKey = crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' }); } catch { privateKey = crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs1' }); }
  const cert = {
    privateKey,
    publicKey: pemBody(body.keyPair.publicKey),
    signature: body.publicKeySignatureV2,
    expiresAt: isoToMillis(body.expiresAt),
    refreshAt: Math.min(isoToMillis(body.refreshedAfter) || Infinity, isoToMillis(body.expiresAt) - 60000),
  };
  certCache.set(account.uuid, cert);
  return cert;
}
function signWithPlayerKey(cert, nonce) {
  return {
    cert: { publicKey: cert.publicKey, expiresAt: cert.expiresAt, signature: cert.signature },
    sig: crypto.sign('sha256', Buffer.from(String(nonce)), cert.privateKey).toString('base64'),
  };
}

// A one-time code from the service, signed with your Minecraft chat key: proves the account is yours.
async function prove(api, account) {
  if (!api) throw new Error('No cosmetics service is set up yet.');
  const base = api.replace(/\/+$/, '');
  let res;
  try { res = await fetch(`${base}/v1/challenge`, { method: 'POST', headers: { 'User-Agent': UA } }); } catch { throw new Error("Couldn't reach the Voidscar cosmetics service."); }
  const ch = await asJson(res);
  if (!res.ok || !ch?.nonce) throw new Error(`The cosmetics service isn't answering right now (${res.status}).`);
  return { base, body: { uuid: String(account.uuid).replace(/-/g, ''), name: account.name || '', nonce: ch.nonce, ...signWithPlayerKey(await playerCertificate(account), ch.nonce) } };
}

// The pass the game uses for live emotes (valid a day; kept in memory and reused).
const livePasses = new Map();
// Players the service refused because Voidscar staff banned them: { reason, until } (0 = permanent).
const bans = new Map();
const banFor = (uuid) => {
  const b = bans.get(String(uuid).replace(/-/g, '').toLowerCase());
  if (b && b.until && b.until <= Date.now()) { bans.delete(String(uuid).replace(/-/g, '').toLowerCase()); return null; }
  return b || null;
};
async function liveToken(api, account) {
  const uuid = String(account.uuid).replace(/-/g, '').toLowerCase();
  const have = livePasses.get(uuid);
  if (have && have.expires - Date.now() > 2 * 60 * 60 * 1000) return have;
  const { base, body } = await prove(api, account);
  const res = await fetch(`${base}/v1/live/token`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': UA }, body: JSON.stringify(body) });
  const r = await asJson(res);
  if (res.status === 403 && r?.banned) {
    // banned by Voidscar staff: no live pass, and the game is told (it won't connect until it ends)
    bans.set(uuid, { reason: String(r.reason || ''), until: Number(r.until) || 0 });
    livePasses.delete(uuid);
    const err = new Error(r.error || 'Banned from Voidscar.');
    err.banned = true;
    throw err;
  }
  if (!res.ok || !r?.token) throw new Error(r?.error || `No live pass (${res.status}).`);
  bans.delete(uuid);
  const pass = { token: r.token, expires: r.expires, url: `${base.replace(/^http/, 'ws')}${SCHEMA.live.path}` };
  livePasses.set(uuid, pass);
  return pass;
}

/**
 * Is this account banned from Voidscar right now? Asks the service's /api/ban-status (5 second
 * limit). Returns { banned, reason, expiresAt } (expiresAt in ms, null = permanent), or null when the
 * service can't be reached, so an outage never blocks anyone. The answer also updates what the game
 * is told in its cosmetics file.
 */
async function banStatus(api, account) {
  if (!api || !account?.uuid) return null;
  const uuid = String(account.uuid).replace(/-/g, '').toLowerCase();
  try {
    const res = await fetch(`${api.replace(/\/+$/, '')}/api/ban-status?uuid=${uuid}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const r = await res.json();
    const out = { banned: !!r.banned, reason: String(r.reason || ''), expiresAt: Number(r.expiresAt) > 0 ? Number(r.expiresAt) : null };
    if (out.banned) bans.set(uuid, { reason: out.reason, until: out.expiresAt || 0 });
    else bans.delete(uuid);
    return out;
  } catch { return null; }
}

async function upload(api, account, items) {
  if (!api) throw new Error('No cosmetics service is set up yet.');
  const base = api.replace(/\/+$/, '');
  let res;
  try {
    res = await fetch(`${base}/v1/challenge`, { method: 'POST', headers: { 'User-Agent': UA } });
  } catch {
    throw new Error("Couldn't reach the Voidscar cosmetics service.");
  }
  const ch = await asJson(res);
  if (!res.ok || !ch?.nonce) throw new Error(`The cosmetics service isn't answering right now (${res.status}).`);

  // Prove it's really you: sign the one-time code with your Minecraft chat-signing key, which Mojang
  // has vouched for. Your login never leaves this PC.
  const proof = signWithPlayerKey(await playerCertificate(account), ch.nonce);
  const put = await fetch(`${base}/v1/me`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({ uuid: String(account.uuid).replace(/-/g, ''), name: account.name || '', nonce: ch.nonce, ...proof, cosmetics: normalize(items), capeImage: capeUpload(normalize(items).cloak.custom) }),
  });
  const body = await asJson(put);
  if (!put.ok) throw new Error(body?.error || `The cosmetics service said no (${put.status}).`);
  return body;
}

function capeUpload(custom) {
  if (!custom) return null;
  try { return { png: fs.readFileSync(capeFile(custom.sha)).toString('base64'), frames: custom.frames, delay: custom.delay }; } catch { return null; }
}

// Save locally first (so you always see them yourself), then try to share them online.
async function saveAndSync(api, account, items) {
  save(account.uuid, items, false);
  try {
    await upload(api, account, items);
    save(account.uuid, items, true);
    return { items: normalize(items), synced: true };
  } catch (e) {
    return { items: normalize(items), synced: false, error: e.message };
  }
}

// Quietly retry an earlier save that couldn't reach the service.
async function retryIfNeeded(api, account) {
  const cur = get(account.uuid);
  if (cur.synced || !store()[account.uuid]) return;
  try { await upload(api, account, cur.items); save(account.uuid, cur.items, true); } catch { /* next time */ }
}

// Older in-game menus saved their own cosmetic edits to <game>/config/voidscar-cosmetics-edit.json,
// which the launcher merged in, sometimes over newer choices made here. What you wear is now decided
// only in the launcher's Studio, so a leftover file is simply removed.
function dropOldGameEdits(gameDir) {
  try { fs.unlinkSync(path.join(gameDir, 'config', 'voidscar-cosmetics-edit.json')); return true; } catch { return false; }
}

// What the in-game mod reads: <game>/config/voidscar-cosmetics.json. The mod watches this file,
// so changes show up while you're playing.
function writeForGame(gameDir, api, account, { showCapePictures = true, emoteSounds = true, skin = null } = {}) {
  const f = path.join(gameDir, 'config', 'voidscar-cosmetics.json');
  try { fs.unlinkSync(path.join(gameDir, 'config', 'catgirl-cosmetics.json')); } catch { /* not there */ }
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const uuid = account ? String(account.uuid).replace(/-/g, '').toLowerCase() : '';
  const items = uuid ? get(account.uuid).items : normalize({});
  // The game reads your own cloak picture straight from this PC, so it shows even before it's online.
  const c = items.cloak.custom;
  if (c) { Object.assign(items.cloak, { image: c.sha, frames: c.frames, delay: c.delay, file: capeFile(c.sha) }); delete items.cloak.custom; }
  const ban = uuid ? banFor(uuid) : null;
  const live = uuid && !ban ? livePasses.get(uuid) : null;
  fs.writeFileSync(f, JSON.stringify({
    api: api || '', uuid, showCapePictures: showCapePictures !== false, emoteSounds: emoteSounds !== false, items,
    // a skin you just put on in the launcher: shown on you now, and shared with Voidscar players nearby
    skin: skin && uuid ? { file: skin.file, slim: !!skin.slim, url: skin.url || '', at: skin.at } : null,
    live: live ? { url: live.url, token: live.token, expires: live.expires } : null,
    ban: ban ? { reason: ban.reason, until: ban.until } : null,
    wheelKey: SCHEMA.wheel.key,
  }, null, 2));
}

module.exports = { SCHEMA, liveToken, banFor, banStatus, STYLES, dropOldGameEdits, isoToMillis, ITEMS, DEFAULTS, normalize, get, save, upload, saveAndSync, retryIfNeeded, writeForGame, serverIdFor, saveCapePicture, capePictureDataUrl, CAPE_W, CAPE_H, MAX_FRAMES };
