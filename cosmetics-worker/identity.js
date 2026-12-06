/*
 * Cracked / offline-mode servers (online-mode=false) don't give players their real Minecraft UUID:
 * the server makes one from the name, UUID v3 of "OfflinePlayer:<name>" (Java's
 * UUID.nameUUIDFromBytes). So every Voidscar player is also stored under that UUID and under their
 * name in lower case, and lookups follow those aliases to the real UUID:
 *
 *   nm:<uuid>         → { name, at }   the player's name, from Mojang (never from the client)
 *   n:<lower name>    → <uuid>
 *   a:<offline uuid>  → <uuid>
 *
 * The name always comes from Mojang's session server for a UUID the player proved they own, so an
 * alias can't be claimed by someone else. A name that changes hands moves with the next save.
 */

// ---- MD5 (Workers' crypto has it, Node's Web Crypto doesn't; this is small and runs in both)
const K = new Int32Array(64).map((_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);
const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
export function md5(bytes) {
  const n = ((bytes.length + 8) >> 6) + 1, w = new Int32Array(n * 16);
  for (let i = 0; i < bytes.length; i++) w[i >> 2] |= bytes[i] << ((i % 4) * 8);
  w[bytes.length >> 2] |= 0x80 << ((bytes.length % 4) * 8);
  w[n * 16 - 2] = bytes.length * 8;
  let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
  for (let j = 0; j < w.length; j += 16) {
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16) { f = (b & c) | (~b & d); g = i; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); g = (7 * i) % 16; }
      const t = d; d = c; c = b;
      const x = (a + f + K[i] + w[j + g]) | 0, s = S[(i >> 4) * 4 + (i % 4)];
      b = (b + ((x << s) | (x >>> (32 - s)))) | 0;
      a = t;
    }
    a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
  }
  const out = new Uint8Array(16);
  [a0, b0, c0, d0].forEach((v, i) => { for (let k = 0; k < 4; k++) out[i * 4 + k] = (v >>> (8 * k)) & 255; });
  return out;
}

/** The UUID an offline-mode server gives this name (exact case, as Java's UUID.nameUUIDFromBytes does), 32 hex. */
export function offlineUuid(name) {
  const h = md5(new TextEncoder().encode(`OfflinePlayer:${name}`));
  h[6] = (h[6] & 0x0f) | 0x30; // version 3
  h[8] = (h[8] & 0x3f) | 0x80; // IETF variant
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const isName = (s) => /^[A-Za-z0-9_]{2,16}$/.test(String(s || ''));
/** Version 3 (name-based): an offline-mode UUID, never a real Minecraft account. */
export const isOfflineUuid = (u) => /^[0-9a-f]{12}3[0-9a-f]{19}$/.test(u);

const NAME_TTL = 6 * 3600 * 1000;
/** The player's current name, from Mojang (cached 6 hours); '' if Mojang can't be reached. */
export async function nameOf(env, uuid) {
  const cached = await env.COSMETICS.get(`nm:${uuid}`, 'json');
  if (cached?.name && Date.now() - cached.at < NAME_TTL) return cached.name;
  try {
    const r = await fetch(`https://sessionserver.mojang.com/session/minecraft/profile/${uuid}`, { headers: { 'User-Agent': 'Voidscar (catgirlclient.lol)' } });
    const name = r.ok ? (await r.json()).name : '';
    if (isName(name)) { await remember(env, uuid, name, cached?.name); return name; }
  } catch { /* use what we had */ }
  return cached?.name || '';
}

/** Points the name and offline-UUID aliases at this player (and takes them off an old name). */
async function remember(env, uuid, name, oldName) {
  const lower = name.toLowerCase();
  if (oldName && oldName !== name) {
    if ((await env.COSMETICS.get(`n:${oldName.toLowerCase()}`)) === uuid && oldName.toLowerCase() !== lower) await env.COSMETICS.delete(`n:${oldName.toLowerCase()}`);
    const oldAlias = offlineUuid(oldName);
    if ((await env.COSMETICS.get(`a:${oldAlias}`)) === uuid) await env.COSMETICS.delete(`a:${oldAlias}`);
  }
  await Promise.all([
    env.COSMETICS.put(`nm:${uuid}`, JSON.stringify({ name, at: Date.now() })),
    env.COSMETICS.put(`n:${lower}`, uuid),
    env.COSMETICS.put(`a:${offlineUuid(name)}`, uuid),
  ]);
}

/**
 * The real UUID behind something a server or player knows someone by: a real UUID (returned as it
 * is), an offline-mode UUID or a name. null if it's no Voidscar player we know of.
 */
export async function realUuid(env, { uuid, name } = {}) {
  if (uuid) {
    if (!isOfflineUuid(uuid)) return uuid;
    return (await env.COSMETICS.get(`a:${uuid}`)) || null;
  }
  if (isName(name)) return (await env.COSMETICS.get(`n:${name.toLowerCase()}`)) || null;
  return null;
}
