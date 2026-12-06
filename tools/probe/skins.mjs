// Dev probe (run in CI, which can reach these services): the real shapes of the skin APIs we use.
const UA = { 'User-Agent': 'VoidscarLauncher/0.18 (+https://catgirlclient.lol)' };
const out = [];
async function hit(label, url, opts = {}) {
  try {
    const r = await fetch(url, { ...opts, headers: { ...UA, ...(opts.headers || {}) } });
    const type = r.headers.get('content-type') || '';
    let body = type.includes('json') ? JSON.stringify(await r.json()).slice(0, 1500) : `${type} ${(await r.arrayBuffer()).byteLength} bytes`;
    out.push(`${label} ${r.status} ${body}`);
  } catch (e) { out.push(`${label} ERR ${e}`); }
}
await hit('mojang-name', 'https://api.mojang.com/users/profiles/minecraft/fulpe');
await hit('mineskin-list', 'https://api.mineskin.org/v2/skins?size=3');
await hit('mineskin-list-filter', 'https://api.mineskin.org/v2/skins?size=3&filter=knight');
await hit('mineskin-v1-list', 'https://api.mineskin.org/get/list/1?size=3&filter=knight');
await hit('namemc-texture', 'https://s.namemc.com/i/5d5eb6d84b57ea29.png');
await hit('namemc-skin-page', 'https://namemc.com/skin/5d5eb6d84b57ea29');
await hit('namemc-trending', 'https://namemc.com/minecraft-skins/trending');
await hit('services-noauth', 'https://api.minecraftservices.com/minecraft/profile');
for (const l of out) console.log(`::notice title=probe::${l.replace(/\n/g, ' ')}`);
