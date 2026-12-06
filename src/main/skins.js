// Skins: wear a new skin on your Minecraft account, copy a player's skin, and keep a history
// of every skin you've worn so nothing is ever lost.
// Uses the official Minecraft services API (the same one minecraft.net uses).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const paths = require('./paths');
const { UA } = require('./net');

const MC = 'https://api.minecraftservices.com';
const MAX_HISTORY = 80;
const MAX_BYTES = 2 * 1024 * 1024;

function dir() {
  const d = path.join(paths.dirs().base, 'skins');
  fs.mkdirSync(d, { recursive: true });
  return d;
}
const indexFile = () => path.join(dir(), 'history.json');
const readIndex = () => paths.readJson(indexFile(), []);
const writeIndex = (list) => paths.writeJson(indexFile(), list);

// ---------- checking a picture really is a Minecraft skin ----------
function pngSize(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null;
  if (buf.readUInt32BE(0) !== 0x89504e47 || buf.readUInt32BE(4) !== 0x0d0a1a0a) return null;
  if (buf.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function checkSkin(buf) {
  const size = pngSize(buf);
  if (!size) throw new Error("That isn't a skin picture (Minecraft skins are PNG images).");
  if (buf.length > MAX_BYTES) throw new Error('That picture is too big to be a skin.');
  const ok = size.width === 64 && (size.height === 64 || size.height === 32);
  if (!ok) {
    throw new Error(`That picture is ${size.width}×${size.height}. A skin file is 64×64. On skin sites, use the Download button rather than the preview picture.`);
  }
  return size;
}

const sha1 = (buf) => crypto.createHash('sha1').update(buf).digest('hex');
const toDataUrl = (buf) => `data:image/png;base64,${buf.toString('base64')}`;
const fromDataUrl = (url) => {
  const m = /^data:image\/png;base64,(.+)$/.exec(url || '');
  if (!m) throw new Error('Not a PNG picture.');
  return Buffer.from(m[1], 'base64');
};

async function fetchBuffer(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { 'User-Agent': UA, ...(opts.headers || {}) } });
  if (!res.ok) throw new Error(`Couldn't download that (${res.status}).`);
  return Buffer.from(await res.arrayBuffer());
}

// ---------- history ("Old skins used") ----------
function addToHistory(buf, { variant = 'classic', name = '', source = '', account = '' } = {}) {
  checkSkin(buf);
  const id = sha1(buf);
  const file = path.join(dir(), `${id}.png`);
  if (!fs.existsSync(file)) fs.writeFileSync(file, buf);
  const list = readIndex();
  const existing = list.find((e) => e.id === id && e.account === account);
  // always newer than everything else, so the skin you just used is at the top
  const now = Math.max(Date.now(), ...list.map((e) => (e.lastUsed || 0) + 1));
  if (existing) {
    existing.variant = variant || existing.variant;
    existing.lastUsed = now;
    if (name && !existing.name) existing.name = name;
  } else {
    list.unshift({ id, variant, name, source, account, addedAt: now, lastUsed: now });
  }
  list.sort((a, b) => b.lastUsed - a.lastUsed);
  // keep the newest; delete pictures nothing points to any more
  const kept = list.slice(0, MAX_HISTORY);
  const keepIds = new Set(kept.map((e) => e.id));
  for (const e of list.slice(MAX_HISTORY)) {
    if (!keepIds.has(e.id)) fs.rmSync(path.join(dir(), `${e.id}.png`), { force: true });
  }
  writeIndex(kept);
  return id;
}

function history(account = '') {
  return readIndex()
    .filter((e) => !account || !e.account || e.account === account)
    .map((e) => {
      let dataUrl = null;
      try { dataUrl = toDataUrl(fs.readFileSync(path.join(dir(), `${e.id}.png`))); } catch {}
      return { ...e, dataUrl };
    })
    .filter((e) => e.dataUrl);
}

function removeFromHistory(id, account = '') {
  const list = readIndex().filter((e) => !(e.id === id && (!account || e.account === account)));
  writeIndex(list);
  if (!list.some((e) => e.id === id)) fs.rmSync(path.join(dir(), `${id}.png`), { force: true });
}

function historyBuffer(id) {
  if (!/^[0-9a-f]{40}$/.test(id)) throw new Error('Unknown skin.');
  return fs.readFileSync(path.join(dir(), `${id}.png`));
}

// ---------- your Minecraft account ----------
function explain(status, body) {
  if (status === 401) return 'Your login has expired. Remove and re-add your account in the launcher.';
  if (status === 429) return "Minecraft only allows a few skin changes per minute. Wait a moment and try again.";
  if (status === 400) return `Minecraft didn't accept that skin${body?.errorMessage ? `: ${body.errorMessage}` : '.'}`;
  return `Minecraft's skin service said no (${status}).`;
}

async function currentSkin(token) {
  const res = await fetch(`${MC}/minecraft/profile`, { headers: { Authorization: `Bearer ${token}`, 'User-Agent': UA } });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(explain(res.status, body));
  const active = (body.skins || []).find((s) => s.state === 'ACTIVE');
  if (!active?.url) return null;
  const buf = await fetchBuffer(active.url.replace(/^http:/, 'https:'));
  return { buf, variant: String(active.variant || 'classic').toLowerCase() === 'slim' ? 'slim' : 'classic' };
}

// Save whatever you're wearing now, so it's never lost.
async function rememberCurrent(account) {
  try {
    const cur = await currentSkin(account.mcToken);
    if (cur) addToHistory(cur.buf, { variant: cur.variant, name: 'Skin you were wearing', source: 'account', account: account.uuid });
  } catch { /* not fatal */ }
}

async function wear(account, buf, { variant = 'classic', name = '', source = '' } = {}) {
  checkSkin(buf);
  if (!['classic', 'slim'].includes(variant)) variant = 'classic';
  await rememberCurrent(account);
  const form = new FormData();
  form.append('variant', variant);
  form.append('file', new Blob([buf], { type: 'image/png' }), 'skin.png');
  const res = await fetch(`${MC}/minecraft/profile/skins`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${account.mcToken}`, 'User-Agent': UA },
    body: form,
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(explain(res.status, body));
  // A game that's already running only picks up a new skin when you rejoin; until then the Voidscar
  // mods show this one (yours straight away, and to other Voidscar players through the live link).
  try {
    const url = (body?.skins || []).find((x) => x.state === 'ACTIVE')?.url || '';
    const file = path.join(dir(), `worn-${String(account.uuid).replace(/-/g, '')}.png`);
    fs.mkdirSync(dir(), { recursive: true });
    fs.writeFileSync(file, buf);
    worn.set(String(account.uuid).replace(/-/g, '').toLowerCase(), { file, slim: variant === 'slim', url: /^https?:\/\/textures\.minecraft\.net\/texture\/[0-9a-f]+$/.test(url) ? url.replace(/^http:/, 'https:') : '', at: Date.now() });
  } catch { /* the game will show it after you rejoin */ }
  try { setAccountSkin(account.uuid, buf, variant); } catch { /* fetched again later */ }
  return addToHistory(buf, { variant, name, source, account: account.uuid });
}

// The skin you put on from this launcher in the last few hours (after that, every game and server
// has caught up with Mojang anyway): { file, slim, url, at } or null.
const worn = new Map();
function recentlyWorn(uuid) {
  const w = worn.get(String(uuid || '').replace(/-/g, '').toLowerCase());
  return w && Date.now() - w.at < 6 * 60 * 60 * 1000 && fs.existsSync(w.file) ? w : null;
}

// ---------- the signed-in player's own skin ----------
// Straight from Mojang's session server by UUID (no login needed, so it works for every account
// in the list), kept on disk so the studio, outfit cards and the Home avatar show it at once next
// time. The cached copy answers immediately; a fresh one is fetched at most every few minutes.
const SESSION = 'https://sessionserver.mojang.com/session/minecraft/profile';
const plain = (uuid) => String(uuid || '').replace(/-/g, '').toLowerCase();
const accountFiles = (uuid) => ({ png: path.join(dir(), `account-${plain(uuid)}.png`), json: path.join(dir(), `account-${plain(uuid)}.json`) });

/** { buf, variant, url, name } for a UUID from Mojang, or null for a default (Steve/Alex) skin. */
async function profileSkin(uuid) {
  const id = plain(uuid);
  if (!/^[0-9a-f]{32}$/.test(id)) throw new Error('Unknown player.');
  const res = await fetch(`${SESSION}/${id}`, { headers: { 'User-Agent': UA } });
  if (res.status === 204 || res.status === 404) throw new Error('No such player.');
  if (!res.ok) throw new Error(`Couldn't reach Mojang (${res.status}).`);
  const prof = await res.json();
  const prop = (prof.properties || []).find((p) => p.name === 'textures');
  const tex = prop ? JSON.parse(Buffer.from(prop.value, 'base64').toString('utf8')).textures?.SKIN : null;
  if (!tex?.url) return { buf: null, variant: 'classic', url: '', name: prof.name || '' };
  const url = tex.url.replace(/^http:/, 'https:');
  const buf = await fetchBuffer(url);
  checkSkin(buf);
  return { buf, variant: tex.metadata?.model === 'slim' ? 'slim' : 'classic', url, name: prof.name || '' };
}

const REFRESH_MS = 3 * 60 * 1000;
const refreshing = new Map();
function cachedAccountSkin(uuid) {
  const f = accountFiles(uuid);
  const meta = paths.readJson(f.json, null);
  if (!meta) return null;
  let dataUrl = null;
  try { if (meta.url !== 'default') dataUrl = toDataUrl(fs.readFileSync(f.png)); } catch { return null; }
  return { dataUrl, variant: meta.variant === 'slim' ? 'slim' : 'classic', name: meta.name || '', at: meta.at || 0, url: meta.url || '' };
}

/**
 * The skin a player wears now: { dataUrl (null = a default skin), variant, name, at }.
 * Answers from the disk cache when there is one and fetches a fresh copy behind it (onFresh is
 * called if it changed); waits for Mojang only the very first time. A skin put on from this
 * launcher wins for a while, since Mojang's session server takes a minute or so to catch up.
 */
async function accountSkin(uuid, { onFresh, force = false } = {}) {
  const w = recentlyWorn(uuid);
  if (w) {
    try { return { dataUrl: toDataUrl(fs.readFileSync(w.file)), variant: w.slim ? 'slim' : 'classic', name: '', at: w.at }; } catch { /* fall through */ }
  }
  const cached = cachedAccountSkin(uuid);
  const fetchFresh = () => {
    const key = plain(uuid);
    if (!refreshing.has(key)) {
      refreshing.set(key, (async () => {
        try {
          const got = await profileSkin(uuid);
          const f = accountFiles(uuid);
          if (got.buf) fs.writeFileSync(f.png, got.buf);
          paths.writeJson(f.json, { variant: got.variant, url: got.buf ? got.url : 'default', name: got.name, at: Date.now() });
          return cachedAccountSkin(uuid);
        } finally { refreshing.delete(key); }
      })());
    }
    return refreshing.get(key);
  };
  if (cached && !force) {
    if (Date.now() - cached.at > REFRESH_MS) {
      fetchFresh().then((fresh) => { if (fresh && (fresh.url !== cached.url || fresh.variant !== cached.variant)) onFresh?.(fresh); }).catch(() => {});
    }
    return cached;
  }
  try { return await fetchFresh(); } catch (e) { if (cached) return cached; throw e; }
}

/** After putting a skin on: the cache shows it straight away. */
function setAccountSkin(uuid, buf, variant, url = '') {
  const f = accountFiles(uuid);
  fs.writeFileSync(f.png, buf);
  const old = paths.readJson(f.json, {}) || {};
  paths.writeJson(f.json, { variant, url: url || `local:${sha1(buf)}`, name: old.name || '', at: Date.now() });
}

// ---------- getting skins from elsewhere ----------
async function fromUrl(url) {
  if (!/^https:\/\//i.test(url || '')) throw new Error('Paste a link that starts with https://');
  const buf = await fetchBuffer(url);
  checkSkin(buf);
  return { dataUrl: toDataUrl(buf), source: new URL(url).hostname };
}

function fromFile(file) {
  const buf = fs.readFileSync(file);
  checkSkin(buf);
  return { dataUrl: toDataUrl(buf), name: path.basename(file, path.extname(file)), source: 'file' };
}

async function fromPlayer(username) {
  const name = String(username || '').trim();
  if (!/^[A-Za-z0-9_]{2,16}$/.test(name)) throw new Error('Type a Minecraft username (letters, numbers and _ only).');
  const res = await fetch(`https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(name)}`, { headers: { 'User-Agent': UA } });
  if (res.status === 404 || res.status === 204) throw new Error(`No player called ${name}.`);
  if (!res.ok) throw new Error(`Couldn't look up ${name} (${res.status}).`);
  const { id, name: realName } = await res.json();
  const prof = await fetch(`https://sessionserver.mojang.com/session/minecraft/profile/${id}`, { headers: { 'User-Agent': UA } }).then((r) => r.json());
  const prop = (prof.properties || []).find((p) => p.name === 'textures');
  if (!prop) throw new Error(`${realName} is using a default skin.`);
  const tex = JSON.parse(Buffer.from(prop.value, 'base64').toString('utf8')).textures?.SKIN;
  if (!tex?.url) throw new Error(`${realName} is using a default skin.`);
  const buf = await fetchBuffer(tex.url.replace(/^http:/, 'https:'));
  checkSkin(buf);
  return { dataUrl: toDataUrl(buf), name: `${realName}'s skin`, source: 'player', variant: tex.metadata?.model === 'slim' ? 'slim' : 'classic' };
}

// ---------- the studio's Skins tab: find a player, a NameMC link, or browse ----------
const TEX = 'https://textures.minecraft.net/texture/';
const texDir = () => { const d = path.join(dir(), 'textures'); fs.mkdirSync(d, { recursive: true }); return d; };

/** A skin from textures.minecraft.net by its hash, kept on disk (they never change). */
async function texture(hash) {
  if (!/^[0-9a-f]{20,80}$/.test(hash || '')) throw new Error('Unknown skin.');
  const file = path.join(texDir(), `${hash}.png`);
  let buf;
  try { buf = fs.readFileSync(file); } catch {
    buf = await fetchBuffer(TEX + hash);
    checkSkin(buf);
    fs.writeFileSync(file, buf);
  }
  return toDataUrl(buf);
}

/**
 * Whatever someone typed or pasted into the search box: a username, a UUID, a NameMC profile or
 * skin link, a textures.minecraft.net link or any https link to a skin PNG.
 * → { dataUrl, name, source, variant? }
 */
async function lookup(input) {
  const text = String(input || '').trim();
  if (!text) throw new Error('Type a username or paste a NameMC link.');
  let url = null;
  try { url = /^https?:\/\//i.test(text) ? new URL(text) : /^(www\.)?namemc\.com\//i.test(text) ? new URL(`https://${text}`) : null; } catch { throw new Error("That link doesn't look right."); }
  if (url) {
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    const parts = url.pathname.split('/').filter(Boolean);
    if (host === 'namemc.com' || host.endsWith('.namemc.com')) {
      // namemc.com/profile/Name or Name.1 → that player's current skin
      if (parts[0] === 'profile' && parts[1]) return fromPlayer(decodeURIComponent(parts[1]).replace(/\.\d+$/, ''));
      // namemc.com/skin/<id> → NameMC's own copy of the skin file (the same file its Download button gives you)
      if (parts[0] === 'skin' && /^[0-9a-f]{16}$/i.test(parts[1] || '')) {
        const buf = await fetchBuffer(`https://s.namemc.com/i/${parts[1].toLowerCase()}.png`);
        checkSkin(buf);
        return { dataUrl: toDataUrl(buf), name: 'Skin from NameMC', source: 'namemc.com' };
      }
      if (parts[0] === 'i' && /^[0-9a-f]{16}\.png$/i.test(parts[1] || '')) return { ...(await fromUrl(url.href)), name: 'Skin from NameMC' };
      throw new Error('Paste a NameMC player page (namemc.com/profile/…) or a skin page (namemc.com/skin/…).');
    }
    if (host === 'textures.minecraft.net' && parts[0] === 'texture' && parts[1]) return { dataUrl: await texture(parts[1].toLowerCase()), name: 'Minecraft skin', source: host };
    if (url.protocol !== 'https:') throw new Error('Paste a link that starts with https://');
    return fromUrl(url.href);
  }
  if (/^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(text)) {
    const got = await profileSkin(text);
    if (!got.buf) throw new Error(`${got.name || 'That player'} is using a default skin.`);
    return { dataUrl: toDataUrl(got.buf), name: `${got.name}'s skin`, source: 'player', variant: got.variant };
  }
  return fromPlayer(text);
}

/**
 * Skins people have uploaded to MineSkin's public gallery (mineskin.org), newest first, or
 * those whose name matches a keyword. → { items: [{ id, name, hash }], next }
 */
async function browse({ q = '', after = '' } = {}) {
  const u = new URL('https://api.mineskin.org/v2/skins');
  u.searchParams.set('size', '24');
  if (q) u.searchParams.set('filter', String(q).slice(0, 40));
  if (after && /^[0-9a-f]{32}$/.test(after)) u.searchParams.set('after', after);
  const res = await fetch(u, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (res.status === 429) throw new Error('Too many searches for a moment. Try again in a minute.');
  if (!res.ok) throw new Error(`Couldn't load skins (${res.status}).`);
  const body = await res.json();
  const items = (body.skins || [])
    .filter((x) => /^[0-9a-f]{20,80}$/.test(x.texture || ''))
    .map((x) => ({ id: x.uuid, name: (x.name || '').slice(0, 40), hash: x.texture }));
  return { items, next: body.pagination?.next?.after || '' };
}

module.exports = { texture, lookup, browse, accountSkin, profileSkin, setAccountSkin, recentlyWorn, pngSize, checkSkin, addToHistory, history, removeFromHistory, historyBuffer, currentSkin, rememberCurrent, wear, fromUrl, fromFile, fromPlayer, toDataUrl, fromDataUrl };
