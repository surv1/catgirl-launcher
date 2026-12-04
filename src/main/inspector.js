// The Instance Inspector's data: worlds, resource packs and shader packs in an instance, and
// installing packs from Modrinth.
const fs = require('fs');
const path = require('path');
const { fetchJson, download } = require('./net');
const instances = require('./instances');
const { sizeOf } = require('./storage');

const API = 'https://api.modrinth.com/v2';
const KINDS = {
  resourcepacks: { type: 'resourcepack', loaders: ['minecraft'] },
  shaderpacks: { type: 'shader', loaders: ['iris', 'optifine'] },
};

function safeName(name) {
  const n = path.basename(String(name || ''));
  if (!n || n === '.' || n === '..') throw new Error('Bad name.');
  return n;
}

async function worlds(instId) {
  const dir = path.join(instances.gameDir(instId), 'saves');
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch {}
  const out = [];
  for (const name of names) {
    const p = path.join(dir, name);
    let played = 0;
    try { played = fs.statSync(path.join(p, 'level.dat')).mtimeMs; } catch { continue; }
    const icon = fs.existsSync(path.join(p, 'icon.png')) ? `data:image/png;base64,${fs.readFileSync(path.join(p, 'icon.png')).toString('base64')}` : null;
    out.push({ name, played, size: await sizeOf(p), icon });
  }
  return out.sort((a, b) => b.played - a.played);
}

function removeWorld(instId, name) {
  fs.rmSync(path.join(instances.gameDir(instId), 'saves', safeName(name)), { recursive: true, force: true });
  return true;
}

async function content(instId, kind) {
  if (!KINDS[kind]) throw new Error('Unknown folder.');
  const dir = path.join(instances.gameDir(instId), kind);
  let names = [];
  try { names = fs.readdirSync(dir); } catch {}
  const out = [];
  for (const name of names) out.push({ name, size: await sizeOf(path.join(dir, name)) });
  let shared = false;
  try { shared = fs.lstatSync(dir).isSymbolicLink(); } catch {}
  return { items: out.sort((a, b) => a.name.localeCompare(b.name)), shared, dir };
}

function removeContent(instId, kind, name) {
  if (!KINDS[kind]) throw new Error('Unknown folder.');
  fs.rmSync(path.join(instances.gameDir(instId), kind, safeName(name)), { recursive: true, force: true });
  return true;
}

async function search(instId, kind, query, offset = 0) {
  const k = KINDS[kind];
  if (!k) throw new Error('Unknown folder.');
  const inst = instances.get(instId);
  const facets = [[`project_type:${k.type}`], [`versions:${inst.mcVersion}`]];
  const r = await fetchJson(`${API}/search?limit=18&offset=${offset}&index=${query ? 'relevance' : 'downloads'}&query=${encodeURIComponent(query || '')}&facets=${encodeURIComponent(JSON.stringify(facets))}`);
  return { total: r.total_hits, hits: r.hits.map((h) => ({ id: h.project_id, title: h.title, author: h.author, description: h.description, icon: h.icon_url, downloads: h.downloads })) };
}

async function install(instId, kind, projectId) {
  const k = KINDS[kind];
  if (!k) throw new Error('Unknown folder.');
  const inst = instances.get(instId);
  const q = `game_versions=${encodeURIComponent(JSON.stringify([inst.mcVersion]))}&loaders=${encodeURIComponent(JSON.stringify(k.loaders))}`;
  const versions = await fetchJson(`${API}/project/${encodeURIComponent(projectId)}/version?${q}`);
  const v = versions.find((x) => x.version_type === 'release') || versions[0];
  if (!v) throw new Error(`No version of this for Minecraft ${inst.mcVersion}.`);
  const file = v.files.find((f) => f.primary) || v.files[0];
  const dir = path.join(instances.gameDir(instId), kind);
  fs.mkdirSync(dir, { recursive: true });
  await download(file.url, path.join(dir, safeName(file.filename)), { sha1: file.hashes?.sha1, size: file.size });
  return file.filename;
}

module.exports = { worlds, removeWorld, content, removeContent, search, install, KINDS };
