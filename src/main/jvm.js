// Java (JVM) flags for Minecraft: tuned presets, checks for your own flags, RAM advice, and the
// Windows "use the fast graphics card" preference. Every preset is checked against real Java
// 8, 17, 21 and 25 in the tests (test/jvm.test.js) so none of them stops the game from starting.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const PRESETS = {
  'ultra-zgc': {
    name: 'Voidscar Ultra FPS',
    tag: 'ZGC',
    about: 'Pauses under a millisecond with ZGC, so there are no garbage-collection stutters. Best with 6 GB or more. On Java older than 17 it uses the low-latency G1 setup instead.',
  },
  'g1-low-latency': {
    name: 'Low-Latency G1GC',
    tag: 'G1GC',
    about: 'G1 tuned for short, frequent collections (40 ms target). Smooth on every Java version and good with 4–6 GB.',
  },
  'heavy-modpack': {
    name: 'Heavy Modpack',
    tag: 'G1GC',
    about: 'G1 with bigger regions and more room for young objects, for packs with hundreds of mods. Give it 8–12 GB.',
  },
  custom: { name: 'Custom', tag: 'Custom', about: 'Only the flags you type below.' },
};

// G1 flags that work on Java 8 through 25 (the experimental ones need the unlock flag first).
function g1(heavy) {
  return [
    '-XX:+UseG1GC',
    '-XX:+ParallelRefProcEnabled',
    `-XX:MaxGCPauseMillis=${heavy ? 50 : 40}`,
    '-XX:+UnlockExperimentalVMOptions',
    '-XX:+DisableExplicitGC',
    `-XX:G1NewSizePercent=${heavy ? 40 : 30}`,
    `-XX:G1MaxNewSizePercent=${heavy ? 50 : 40}`,
    `-XX:G1HeapRegionSize=${heavy ? 16 : 8}M`,
    `-XX:G1ReservePercent=${heavy ? 15 : 20}`,
    '-XX:G1HeapWastePercent=5',
    '-XX:G1MixedGCCountTarget=4',
    `-XX:InitiatingHeapOccupancyPercent=${heavy ? 20 : 15}`,
    '-XX:G1MixedGCLiveThresholdPercent=90',
    '-XX:SurvivorRatio=32',
    '-XX:MaxTenuringThreshold=1',
    '-XX:+PerfDisableSharedMem',
  ];
}

function zgc(major) {
  const f = ['-XX:+UseZGC'];
  // Generational ZGC: a flag on Java 21–22, the only mode from 23 (where the flag is deprecated).
  if (major >= 21 && major <= 22) f.push('-XX:+ZGenerational');
  f.push('-XX:+DisableExplicitGC', '-XX:+PerfDisableSharedMem');
  return f;
}

/** The flags a preset adds for a Java version (custom adds nothing: your flags come separately). */
function presetFlags(preset, javaMajor) {
  switch (preset) {
    case 'ultra-zgc': return javaMajor >= 17 ? zgc(javaMajor) : g1(false);
    case 'g1-low-latency': return g1(false);
    case 'heavy-modpack': return g1(true);
    default: return [];
  }
}

const GC_FLAGS = ['UseG1GC', 'UseZGC', 'UseShenandoahGC', 'UseParallelGC', 'UseSerialGC', 'UseConcMarkSweepGC', 'UseEpsilonGC'];
const NEEDS_UNLOCK = ['G1NewSizePercent', 'G1MaxNewSizePercent', 'G1MixedGCLiveThresholdPercent'];
const VALUE_TAKERS = new Set(['--add-opens', '--add-exports', '--add-modules', '--add-reads', '--enable-native-access', '--patch-module']);

/** Splits a flag line like a shell would ("quoted values" stay together). */
function splitArgs(text) {
  const out = [];
  let cur = null, quote = null;
  for (const ch of String(text || '')) {
    if (quote) { if (ch === quote) quote = null; else cur += ch; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur ??= ''; continue; }
    if (/\s/.test(ch)) { if (cur !== null) out.push(cur); cur = null; continue; }
    cur = (cur ?? '') + ch;
  }
  if (cur !== null) out.push(cur);
  return out;
}

/**
 * Checks your own JVM flags. Returns { args, errors: [{ token, message }], warnings: [...] }.
 * Errors stop a launch; warnings don't.
 */
function validate(text) {
  const tokens = splitArgs(text);
  const errors = [], warnings = [], args = [];
  const gcs = new Set();
  let unlocked = false;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const err = (message) => errors.push({ token: t, message });
    if (VALUE_TAKERS.has(t)) {
      if (!tokens[i + 1] || tokens[i + 1].startsWith('-')) { err(`${t} needs a value after it.`); continue; }
      args.push(t, tokens[++i]);
      continue;
    }
    if (!t.startsWith('-')) { err(`"${t}" isn't a flag. Every flag starts with a dash, like -XX:+UseG1GC.`); continue; }
    if (/^-(jar|cp|classpath)$/.test(t)) { err(`${t} is set by the launcher. Leave it out.`); continue; }
    if (/^-Xm[xs]/i.test(t)) { err('Set memory with the RAM slider, not -Xmx / -Xms.'); continue; }
    if (t.startsWith('-XX:')) {
      const m = /^-XX:(?:([+-])([A-Za-z][A-Za-z0-9_]*)|([A-Za-z][A-Za-z0-9_]*)=(\S+))$/.exec(t);
      if (!m) { err(`"${t}" isn't a valid -XX flag. Use -XX:+Name, -XX:-Name or -XX:Name=value.`); continue; }
      const name = m[2] || m[3];
      if (m[1] === '+' && GC_FLAGS.includes(name)) gcs.add(name);
      if (name === 'UnlockExperimentalVMOptions' && m[1] === '+') unlocked = true;
      if (NEEDS_UNLOCK.includes(name) && !unlocked) warnings.push({ token: t, message: `${name} needs -XX:+UnlockExperimentalVMOptions before it.` });
      if (name === 'ZGenerational') warnings.push({ token: t, message: 'ZGenerational only exists on Java 21–22; newer Java ignores or rejects it.' });
      args.push(t); continue;
    }
    if (/^-D[^=\s]+(=.*)?$/.test(t)) { args.push(t); continue; }
    if (/^-Xss\d+[kKmMgG]?$/.test(t) || /^-X[a-z][A-Za-z0-9:=,.\-_]*$/.test(t)) { args.push(t); continue; }
    if (/^--[a-z][a-z-]*(=.+)?$/.test(t) || /^-(ea|da|esa|dsa|server|client|verbose(:\w+)?)$/.test(t) || /^-agentlib:\S+$/.test(t)) { args.push(t); continue; }
    err(`"${t}" isn't a Java flag we recognise.`);
  }
  if (gcs.size > 1) errors.push({ token: [...gcs].map((g) => `-XX:+${g}`).join(' '), message: 'Pick one garbage collector: these can\'t be used together.' });
  return { args, errors, warnings, gc: [...gcs][0] || null };
}

/** Every JVM flag for a launch: the preset's, then yours (only when they're valid). */
function flagsFor({ preset, customArgs, javaMajor }) {
  const custom = preset === 'custom' || customArgs ? validate(customArgs) : { args: [], errors: [], gc: null };
  let base = presetFlags(preset, javaMajor);
  if (custom.gc && preset !== 'custom') base = []; // your own collector wins over the preset's
  return { args: [...base, ...custom.args], errors: custom.errors, warnings: custom.warnings || [] };
}

/**
 * RAM advice for the slider. The "sweet spot" is where garbage collection stays quick:
 * 4–6 GB for normal play (more makes each G1 collection longer: stutter), 6–10 GB for big modpacks.
 */
function ramAdvice(mb, totalMB, { heavy = false, preset = 'ultra-zgc' } = {}) {
  const sweet = heavy ? [6144, 10240] : [4096, 6144];
  const notes = [];
  let level = 'good';
  if (mb < 2048) { level = 'bad'; notes.push('Under 2 GB, Minecraft runs out of memory and freezes while it cleans up.'); }
  else if (mb < sweet[0]) { level = 'warn'; notes.push(heavy ? 'Modpacks this big want 6 GB or more.' : 'Fine for vanilla, but mods and shaders want 4 GB or more.'); }
  if (mb > sweet[1] && preset !== 'ultra-zgc') { level = level === 'bad' ? 'bad' : 'warn'; notes.push('More than you need: with G1, a bigger heap means longer collections, which you feel as stutter.'); }
  if (totalMB && mb > totalMB * 0.75) { level = 'bad'; notes.push("That's most of this PC's memory. Windows starts swapping to disk, which is much worse than any stutter."); }
  else if (totalMB && mb > totalMB * 0.6) { level = level === 'good' ? 'warn' : level; notes.push('Over half of this PC\'s memory: fine if Minecraft is the only big thing open.'); }
  const max = totalMB ? Math.max(sweet[0], Math.floor(Math.min(sweet[1], totalMB * 0.6) / 512) * 512) : sweet[1];
  return { level, notes, sweet: [Math.min(sweet[0], max), max] };
}

/* ---------------- Windows: run Java on the fast graphics card ---------------- */
const GPU_KEY = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences';
function reg(args) {
  return new Promise((resolve) => execFile('reg', args, { windowsHide: true }, (err) => resolve(!err)));
}
/**
 * Tells Windows to run this java on the high-performance GPU (the same as Settings → Display →
 * Graphics → High performance). Switching the setting off removes only the entries we added.
 */
async function setGpuPreference(javaPath, on, stateFile) {
  if (process.platform !== 'win32' || !javaPath) return false;
  let mine = [];
  try { mine = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch {}
  const exes = [javaPath, path.join(path.dirname(javaPath), path.basename(javaPath).toLowerCase() === 'javaw.exe' ? 'java.exe' : 'javaw.exe')];
  if (on) {
    for (const exe of exes) if (fs.existsSync(exe)) await reg(['add', GPU_KEY, '/v', exe, '/t', 'REG_SZ', '/d', 'GpuPreference=2;', '/f']);
    mine = [...new Set([...mine, ...exes])];
  } else {
    for (const exe of mine) await reg(['delete', GPU_KEY, '/v', exe, '/f']);
    mine = [];
  }
  try { fs.writeFileSync(stateFile, JSON.stringify(mine)); } catch {}
  return true;
}

module.exports = { PRESETS, presetFlags, flagsFor, validate, splitArgs, ramAdvice, setGpuPreference, g1, zgc };
