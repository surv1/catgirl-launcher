// Dev probe: a few real shared skins (for the launcher's screenshot harness) and a live check of
// the session-server and NameMC paths the Skins tab uses.
import fs from 'fs';
const UA = { 'User-Agent': 'VoidscarLauncher (github.com/surv1/catgirl-launcher)' };
fs.mkdirSync('probe-out', { recursive: true });
const log = [];
const j = async (u) => { const r = await fetch(u, { headers: UA }); log.push(`${r.status} ${u}`); return r.ok ? r.json() : null; };
const index = [];
for (const q of ['', 'knight', 'hoodie']) {
  const b = await j(`https://api.mineskin.org/v2/skins?size=8${q ? `&filter=${q}` : ''}`);
  for (const s of b?.skins || []) {
    const r = await fetch(`https://textures.minecraft.net/texture/${s.texture}`, { headers: UA });
    if (!r.ok) continue;
    fs.writeFileSync(`probe-out/${s.texture}.png`, Buffer.from(await r.arrayBuffer()));
    index.push({ q, id: s.uuid, name: s.name, hash: s.texture });
  }
}
fs.writeFileSync('probe-out/index.json', JSON.stringify(index, null, 1));
const prof = await j('https://sessionserver.mojang.com/session/minecraft/profile/069a79f444e94726a5befca90e38aaf5');
const tex = prof && JSON.parse(Buffer.from(prof.properties[0].value, 'base64').toString());
log.push(`session ${prof?.name} ${JSON.stringify(tex?.textures?.SKIN)}`);
for (const n of ['Jerrix', 'Jerrix3', 'fulpe', 'Fulpe']) { const r = await fetch(`https://api.mojang.com/users/profiles/minecraft/${n}`, { headers: UA }); log.push(`name ${n} ${r.status} ${r.ok ? JSON.stringify(await r.json()) : ''}`); }
for (const l of log) console.log(`::notice title=probe::${l}`);
