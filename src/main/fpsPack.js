// Voidscar FPS Boost: the official Modrinth performance mods, in the build made for an instance's
// Minecraft version. Installs what's missing, updates what's old, switches back on what's off.
const fs = require('fs');
const path = require('path');
const { fetchJson, download } = require('./net');
const instances = require('./instances');
const mods = require('./mods');
const { filesInZip } = require('./unzip');

const API = 'https://api.modrinth.com/v2';
const PACK = [
  { slug: 'sodium', id: 'sodium', name: 'Sodium', what: 'A much faster renderer' },
  { slug: 'lithium', id: 'lithium', name: 'Lithium', what: 'Faster game logic' },
  { slug: 'ferrite-core', id: 'ferritecore', name: 'FerriteCore', what: 'Less memory used' },
  { slug: 'immediatelyfast', id: 'immediatelyfast', name: 'ImmediatelyFast', what: 'Faster HUD and text' },
  { slug: 'entityculling', id: 'entityculling', name: 'Entity Culling', what: 'Skips hidden mobs' },
];
// These replace the renderer their own way; Sodium and ImmediatelyFast can't run next to them.
const RENDERER_CONFLICTS = ['vulkanmod', 'optifabric', 'embeddium', 'rubidium', 'canvas', 'blaze4d'];

function modsDir(id) { return path.join(instances.gameDir(id), 'mods'); }

function jarId(file) {
  try {
    const f = filesInZip(fs.readFileSync(file)).find((x) => x.name === 'fabric.mod.json');
    if (!f) return null;
    const j = JSON.parse(f.read().toString('utf8').replace(/^﻿/, ''));
    return { id: j.id, version: String(j.version || '') };
  } catch { return null; }
}

/** What's in the folder right now (no network). */
function status(instId) {
  const inst = instances.get(instId);
  const dir = modsDir(instId);
  const found = {};
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.jar') || f.endsWith('.jar.disabled')); } catch {}
  const ids = new Set();
  for (const f of files) {
    const info = jarId(path.join(dir, f));
    if (!info) continue;
    ids.add(info.id);
    const p = PACK.find((x) => x.id === info.id);
    if (p) found[p.slug] = { file: f, enabled: f.endsWith('.jar'), version: info.version };
  }
  const items = PACK.map((p) => ({ ...p, ...(found[p.slug] || {}), installed: !!found[p.slug] }));
  const on = items.filter((i) => i.installed && i.enabled).length;
  return { fabric: inst.loader === 'fabric', items, on, total: PACK.length, clash: RENDERER_CONFLICTS.find((c) => ids.has(c)) || null };
}

/** The performance tier shown on cards: Ultra (all five), Boosted (some), Stock (none) or Vanilla. */
function tier(instId) {
  try {
    const s = status(instId);
    if (!s.fabric) return { id: 'vanilla', label: 'Vanilla', on: 0, total: s.total };
    const id = s.on === s.total ? 'ultra' : s.on > 0 ? 'boosted' : 'stock';
    return { id, label: { ultra: 'Ultra FPS', boosted: 'Boosted', stock: 'Stock' }[id], on: s.on, total: s.total };
  } catch { return { id: 'stock', label: 'Stock', on: 0, total: PACK.length }; }
}

async function latest(slug, inst) {
  const q = `loaders=${encodeURIComponent('["fabric"]')}&game_versions=${encodeURIComponent(JSON.stringify([inst.mcVersion]))}`;
  const versions = await fetchJson(`${API}/project/${slug}/version?${q}`);
  return versions.find((v) => v.version_type === 'release') || versions[0] || null;
}

/**
 * Installs or updates the pack. progress(stage, done, total).
 * Returns { installed: [], updated: [], enabled: [], current: [], skipped: [{ name, why }] }.
 */
async function boost(instId, progress = () => {}, { keepDisabled = false } = {}) {
  const inst = instances.get(instId);
  if (inst.loader !== 'fabric') throw new Error('The FPS Boost needs Fabric. Switch this instance to Fabric first.');
  const result = { installed: [], updated: [], enabled: [], current: [], skipped: [] };
  const dir = modsDir(instId);
  fs.mkdirSync(dir, { recursive: true });
  let st = status(instId);
  let n = 0;
  for (const p of PACK) {
    progress(`Checking ${p.name}`, n++, PACK.length);
    const have = st.items.find((i) => i.slug === p.slug);
    if (st.clash && (p.slug === 'sodium' || p.slug === 'immediatelyfast')) { result.skipped.push({ name: p.name, why: `can't run next to ${st.clash}` }); continue; }
    if (have.installed && !have.enabled && keepDisabled) { result.skipped.push({ name: p.name, why: 'switched off by you' }); continue; }
    let v;
    try { v = await latest(p.slug, inst); } catch (e) { result.skipped.push({ name: p.name, why: `couldn't reach Modrinth (${e.message})` }); continue; }
    if (!v) { result.skipped.push({ name: p.name, why: `no build for Minecraft ${inst.mcVersion} yet` }); continue; }
    const file = v.files.find((f) => f.primary) || v.files[0];
    if (have.installed && path.basename(have.file).replace(/\.disabled$/, '') === file.filename) {
      if (!have.enabled && keepDisabled) result.skipped.push({ name: p.name, why: 'switched off by you' });
      else if (!have.enabled) { fs.renameSync(path.join(dir, have.file), path.join(dir, file.filename)); result.enabled.push(p.name); }
      else result.current.push(p.name);
      continue;
    }
    progress(`Downloading ${p.name}`, n, PACK.length);
    await download(file.url, path.join(dir, file.filename), { sha1: file.hashes?.sha1, size: file.size });
    if (have.installed && have.file !== file.filename) fs.rmSync(path.join(dir, have.file), { force: true });
    (have.installed ? result.updated : result.installed).push(p.name);
    // remember it in the mods list like any other Modrinth mod, and add what it needs
    try {
      const idxFile = path.join(instances.instDir(instId), 'mods.json');
      const idx = (() => { try { return JSON.parse(fs.readFileSync(idxFile, 'utf8')); } catch { return {}; } })();
      idx[v.project_id] = { file: file.filename, title: p.name, version: v.version_number };
      fs.writeFileSync(idxFile, JSON.stringify(idx, null, 2));
      for (const dep of v.dependencies || []) if (dep.dependency_type === 'required' && dep.project_id) { try { await mods.install(instId, dep.project_id); } catch {} }
    } catch {}
  }
  progress('Done', PACK.length, PACK.length);
  // the in-game Voidscar menu shouldn't add these again
  try { const cur = instances.get(instId); const ready = { ...(cur.readyAddons || {}) }; for (const p of PACK) ready[p.slug] = true; instances.save({ ...cur, readyAddons: ready }); } catch {}
  return result;
}

/**
 * Before each launch of a Fabric instance: makes sure the pack is there and current for its
 * Minecraft version. Asks Modrinth at most every 6 hours while everything is installed (so a launch
 * isn't slowed down by five web requests); right away if a pack mod is missing. Mods you switched
 * off stay off. Never throws: the game still launches if Modrinth can't be reached.
 */
const RECHECK_MS = 6 * 60 * 60 * 1000;
async function beforeLaunch(instId, log = () => {}, progress = () => {}) {
  try {
    const inst = instances.get(instId);
    if (inst.loader !== 'fabric') return null;
    const st = status(instId);
    const missing = st.items.some((i) => !i.installed);
    if (!missing && Date.now() - (inst.fpsPackCheckedAt || 0) < RECHECK_MS) return null;
    const r = await boost(instId, progress, { keepDisabled: true });
    try { instances.save({ ...instances.get(instId), fpsPackCheckedAt: Date.now() }); } catch {}
    if (r.installed.length) log(`[Voidscar] FPS Pack: installed ${r.installed.join(', ')}`);
    if (r.updated.length) log(`[Voidscar] FPS Pack: updated ${r.updated.join(', ')}`);
    for (const k of r.skipped) log(`[Voidscar] FPS Pack: ${k.name} skipped (${k.why})`);
    return r;
  } catch (e) {
    log(`[Voidscar] FPS Pack check failed: ${e.message}`);
    return null;
  }
}

module.exports = { PACK, status, tier, boost, beforeLaunch };
