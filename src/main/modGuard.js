// Pre-launch mod conflict guard: reads every enabled Fabric mod's fabric.mod.json (including the
// mods bundled inside other mods, like Fabric API's modules), and finds required mods that are
// missing and mods that say they break each other. Missing ones are fetched from Modrinth when a
// project with that id exists; anything left over stops the launch with a clear reason.
const fs = require('fs');
const path = require('path');
const { filesInZip } = require('./unzip');

// Provided by Minecraft / Fabric Loader itself.
const BUILT_IN = new Set(['minecraft', 'java', 'fabricloader', 'fabric-loader', 'mixinextras']);

function parseFmj(buf) {
  try {
    return JSON.parse(buf.toString('utf8').replace(/^﻿/, '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' '));
  } catch { return null; }
}

/** One jar's mods: itself plus everything nested in META-INF/jars, as [{ id, version, name, depends, breaks, provides }]. */
function modsInJar(buf, depth = 0) {
  let files;
  try { files = filesInZip(buf); } catch { return []; }
  const fmjEntry = files.find((f) => f.name === 'fabric.mod.json');
  if (!fmjEntry) return [];
  const j = parseFmj(fmjEntry.read());
  if (!j?.id) return [];
  const out = [{ id: j.id, version: String(j.version || ''), name: j.name || j.id, depends: j.depends || {}, breaks: j.breaks || {}, provides: Array.isArray(j.provides) ? j.provides : [] }];
  if (depth < 3) {
    for (const nested of j.jars || []) {
      const f = files.find((x) => x.name === nested.file);
      if (f) { try { out.push(...modsInJar(f.read(), depth + 1)); } catch {} }
    }
  }
  return out;
}

// A small version-range check for "breaks" (">=1.2", "<0.5", "1.x", "*"). Unknown formats count as a match.
function vparts(v) { const m = /(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(String(v)); return m ? [+m[1], +(m[2] || 0), +(m[3] || 0)] : null; }
function cmp(a, b) { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; return 0; }
function inRange(spec, version) {
  const specs = Array.isArray(spec) ? spec : [spec];
  const v = vparts(version);
  if (!v) return true;
  return specs.some((s) => String(s).split(/\s+/).filter(Boolean).every((term) => {
    if (term === '*') return true;
    const m = /^(>=|<=|>|<|=|~|\^)?(.+)$/.exec(term);
    if (/[x*]/i.test(m[2])) return m[2].split('.').every((x, i) => i > 2 || /^[x*]$/i.test(x) || +x === v[i]);
    const want = vparts(m[2]);
    if (!want) return true;
    const c = cmp(v, want);
    return { '>=': c >= 0, '<=': c <= 0, '>': c > 0, '<': c < 0, '~': c >= 0 && v[0] === want[0] && v[1] === want[1], '^': c >= 0 && v[0] === want[0] }[m[1]] ?? c === 0;
  }));
}

/** Checks a mods folder. Returns { missing: [{ id, neededBy: [names] }], breaks: [{ a, b }], mods }. */
function check(modsDir) {
  const mods = [];
  let names = [];
  try { names = fs.readdirSync(modsDir).filter((f) => f.endsWith('.jar')); } catch {}
  for (const f of names) {
    let buf;
    try { buf = fs.readFileSync(path.join(modsDir, f)); } catch { continue; }
    const inJar = modsInJar(buf);
    inJar.forEach((m, i) => mods.push({ ...m, file: f, top: i === 0 }));
  }
  const present = new Map();
  for (const m of mods) {
    present.set(m.id, m);
    for (const p of m.provides) if (!present.has(p)) present.set(p, m);
  }
  const hasFapi = present.has('fabric-api') || present.has('fabric');
  const missing = new Map();
  for (const m of mods) {
    if (!m.top) continue; // a bundled module's needs are its parent's business
    for (const dep of Object.keys(m.depends)) {
      if (BUILT_IN.has(dep) || present.has(dep)) continue;
      if (hasFapi && /^fabric(-|$)/.test(dep)) continue; // Fabric API modules come inside Fabric API
      if (!missing.has(dep)) missing.set(dep, new Set());
      missing.get(dep).add(m.name);
    }
  }
  const breaks = [];
  for (const m of mods) {
    if (!m.top) continue;
    for (const [id, spec] of Object.entries(m.breaks)) {
      const other = present.get(id);
      if (other && other.file !== m.file && inRange(spec, other.version)) breaks.push({ a: m.name, b: other.name, fileA: m.file, fileB: other.file });
    }
  }
  return { missing: [...missing].map(([id, by]) => ({ id, neededBy: [...by] })), breaks, mods: mods.filter((m) => m.top) };
}

/**
 * Runs the guard for an instance. Tries to install missing mods from Modrinth (by id), then
 * checks again. Returns { ok, fixed: [titles], missing, breaks, message }.
 */
async function guard(modsDir, installer, log = () => {}) {
  let r = check(modsDir);
  const fixed = [];
  for (const m of r.missing) {
    try {
      const added = await installer(m.id);
      if (added?.length) { fixed.push(...added); log(`[Voidscar] Added ${added.join(', ')} (needed by ${m.neededBy.join(', ')})`); }
    } catch { /* not on Modrinth under that id */ }
  }
  if (fixed.length) r = check(modsDir);
  const parts = [];
  if (r.missing.length) parts.push(`Missing mods: ${r.missing.map((m) => `${m.id} (needed by ${m.neededBy.join(', ')})`).join('; ')}.`);
  if (r.breaks.length) parts.push(`Mods that can't run together: ${r.breaks.map((b) => `${b.a} and ${b.b}`).join('; ')}.`);
  return { ok: !parts.length, fixed, missing: r.missing, breaks: r.breaks, message: parts.join(' ') };
}

module.exports = { check, guard, modsInJar, inRange };
