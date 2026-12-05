// Launcher settings, version 2: five sections, every value checked on the way in, saved on every
// change. Settings from older launchers are carried over once.
const os = require('os');
const paths = require('./paths');

const VERSION = 3; // 3: the in-game side is the small Voidscar Cosmetics companion; the old menu is opt-in
const THEMES = ['voidscar', 'crimson', 'abyssal', 'obsidian', 'eclipse', 'wraith', 'ash', 'custom'];
const BACKDROPS = ['crystal', 'abyssal-rift', 'obsidian-grid', 'crimson-eclipse', 'custom', 'none'];
const PRESETS = ['ultra-zgc', 'g1-low-latency', 'heavy-modpack', 'custom'];

/** The RAM a standard game should get on this PC: 4 GB, or 3 GB on small machines. */
function defaultRamMB(totalMB = os.totalmem() / 1048576) { return totalMB < 8192 ? 3072 : 4096; }

// field types: [kind, default, ...rule]
const SCHEMA = {
  performance: {
    jvmPreset: ['enum', 'ultra-zgc', PRESETS],
    ramMB: ['int', null, 1024, 65536, 512],          // null = pick for this PC
    customArgs: ['text', '', 2000],
    ecoMode: ['bool', true],
    autoFpsPack: ['bool', true],
    afterLaunch: ['enum', 'minimize', ['minimize', 'keep', 'close']],
  },
  java: {
    paths: ['javaPaths', {}],                          // { "8": path, "21": path, "any": path }: missing = automatic
    highPerfGpu: ['bool', true],
    conflictGuard: ['bool', true],
    autoFixMods: ['bool', true],
  },
  game: {
    windowMode: ['enum', 'custom', ['custom', 'maximized']],
    width: ['int', 1280, 640, 7680, 1],
    height: ['int', 720, 480, 4320, 1],
    shareOptions: ['bool', true],
    shareServers: ['bool', true],
    sharePacks: ['bool', false],
    showSnapshots: ['bool', false],
    uncapFps: ['bool', true],
    voidscarPerf: ['bool', false],    // -Dvoidscar.perf=true: an in-game meter of Voidscar's time per frame        // first launch of each instance: Unlimited framerate, VSync off
    cosmeticsMod: ['bool', true],
    // the Voidscar theme in game (title screen, pause menu, loading screen): config/voidscar-theme.json
    themeInGame: ['bool', true],
    inGameTheme: ['enum', 'amethyst', ['amethyst', 'crimson', 'abyssal', 'obsidian', 'custom']],
    inGamePrimary: ['color', '#9333ea'],
    inGameAccent: ['color', '#c026d3'],    // Voidscar Cosmetics in game: cosmetics, walk styles and emotes only
    voidscarMenu: ['bool', false],   // the old Voidscar Client (title screen + Right Shift menu)
    readyAddons: ['bool', true],
    splashes: ['bool', true],
    nowPlaying: ['bool', true],
    nowPlayingPos: ['enum', 'bottom-right', ['bottom-right', 'bottom-left', 'top-right', 'top-left', 'hotbar', 'video']],
    menuPosition: ['enum', 'right', ['right', 'left', 'top', 'bottom', 'hidden']],
    menuIconsOnly: ['bool', false],
    showCapePictures: ['bool', true],
    emoteSounds: ['bool', true],
  },
  network: {
    threads: ['int', 16, 4, 32, 1],
    discordEnabled: ['bool', true],
    discordShowServer: ['bool', true],
    discordShowPlaytime: ['bool', true],
  },
  appearance: {
    theme: ['enum', 'voidscar', THEMES],
    customBg: ['color', '#09080d'],
    customAccent: ['color', '#9333ea'],
    accentHex: ['color', '#9333ea'],
    backdrop: ['enum', 'crystal', BACKDROPS],
    bgDim: ['int', 62, 0, 95, 1],
    bgBlur: ['int', 8, 0, 30, 1],
    quality: ['enum', 'ultra', ['ultra', 'performance']],
    navPosition: ['enum', 'left', ['left', 'right', 'top', 'bottom']],
    navIcons: ['bool', false],
  },
};
const SECTIONS = Object.keys(SCHEMA);

function clean(kind, value, def, a, b, step) {
  switch (kind) {
    case 'bool': return typeof value === 'boolean' ? value : def;
    case 'enum': return a.includes(value) ? value : def;
    case 'text': return typeof value === 'string' ? value.slice(0, a) : def;
    case 'color': return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : def;
    case 'int': {
      if (value === null && def === null) return null;
      const n = Number(value);
      if (!Number.isFinite(n)) return def;
      return Math.max(a, Math.min(b, Math.round(n / step) * step));
    }
    case 'javaPaths': {
      const out = {};
      if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) if (/^(\d{1,2}|any)$/.test(k) && typeof v === 'string' && v.trim()) out[k] = v.trim().slice(0, 500);
      return out;
    }
    default: return def;
  }
}

function defaults() {
  const out = { v: VERSION };
  for (const s of SECTIONS) {
    out[s] = {};
    for (const [k, [, def]] of Object.entries(SCHEMA[s])) out[s][k] = def && typeof def === 'object' ? { ...def } : def;
  }
  return out;
}

/** Everything checked: unknown keys dropped, bad values replaced by the fallback's (default: the defaults). */
function normalize(raw, fallback = defaults()) {
  const out = JSON.parse(JSON.stringify(fallback));
  out.v = VERSION;
  for (const s of SECTIONS) {
    const src = raw && typeof raw[s] === 'object' && raw[s] ? raw[s] : {};
    for (const [k, [kind, def, a, b, step]] of Object.entries(SCHEMA[s])) {
      if (!(k in src)) continue;
      const back = fallback[s][k];
      // a null RAM means "pick for this PC", so null is allowed there
      out[s][k] = kind === 'int' && src[k] === null && def === null ? null : clean(kind, src[k], back === null && kind === 'int' && def !== null ? def : back, a, b, step);
    }
  }
  return out;
}

const OLD_THEMES = ['sakura', 'lavender', 'midnight', 'strawberry', 'mint', 'peach', 'ocean', 'sunset', 'neon', 'mocha', 'cottoncandy', 'snow'];
/** Settings from launchers before v2 (one flat list) moved into their sections. */
function migrate(old) {
  if (!old || typeof old !== 'object') return defaults();
  if (old.v === VERSION) return normalize(old);
  // v2 → v3: everything stays, but the old title screen and menu are switched off
  if (old.v === 2) return normalize({ ...old, v: VERSION, game: { ...(old.game || {}), voidscarMenu: false } });
  const pick = (k, d) => (k in old ? old[k] : d);
  const theme = OLD_THEMES.includes(old.theme) ? 'voidscar' : old.theme;
  const backdrop = { none: 'none', custom: 'custom', 'abyssal-rift': 'abyssal-rift', 'obsidian-grid': 'obsidian-grid', 'crimson-eclipse': 'crimson-eclipse' }[old.background] || 'crystal';
  const javaPath = typeof old.javaPath === 'string' && old.javaPath.trim() ? old.javaPath.trim() : '';
  return normalize({
    v: VERSION,
    performance: { jvmPreset: old.javaArgs ? 'custom' : 'ultra-zgc', customArgs: old.javaArgs || '', afterLaunch: old.afterLaunch },
    java: { paths: javaPath ? { any: javaPath } : {}, autoFixMods: old.autoFixMods },
    game: {
      windowMode: 'custom', width: old.customResolution ? old.width : 1280, height: old.customResolution ? old.height : 720,
      shareOptions: old.shareOptions, shareServers: old.shareServers, showSnapshots: old.showSnapshots,
      voidscarMenu: false, readyAddons: old.readyAddons, splashes: old.splashes,
      nowPlaying: old.nowPlaying, nowPlayingPos: old.nowPlayingPos, menuPosition: old.menuPosition, menuIconsOnly: old.menuIconsOnly,
      showCapePictures: old.showCapePictures,
    },
    network: { discordEnabled: old.discordPresence, discordShowServer: old.discordShowServer },
    appearance: {
      theme, customBg: old.customBg, customAccent: old.customAccent, accentHex: OLD_THEMES.includes(old.theme) ? '#9333ea' : old.accentHex,
      backdrop, bgDim: old.bgDim, bgBlur: old.bgBlur, navPosition: old.navPosition, navIcons: old.navIcons,
    },
  });
}

let cache = null;
function file() { return paths.dirs().settings; }
function get() {
  if (cache) return cache;
  const raw = paths.readJson(file(), null);
  cache = raw && raw.v === VERSION ? normalize(raw) : migrate(raw);
  if (!raw || raw.v !== VERSION) paths.writeJson(file(), cache);
  return cache;
}

/** Change some values in one section. Returns the whole, checked settings. */
function set(section, patch) {
  if (!SECTIONS.includes(section)) throw new Error(`Unknown settings section: ${section}`);
  const cur = get();
  const next = normalize({ [section]: patch || {} }, cur);
  cache = next;
  paths.writeJson(file(), next);
  return next;
}

function reset(section) {
  if (!SECTIONS.includes(section)) throw new Error(`Unknown settings section: ${section}`);
  const cur = get();
  cache = { ...cur, [section]: defaults()[section] };
  paths.writeJson(file(), cache);
  return cache;
}

/** RAM for a game: an instance's own choice, else the setting, else what suits this PC. */
function ramFor(inst, s = get()) {
  // instances from before v2 only had a number: anything but the old 4 GB default was your choice
  const own = inst && (inst.memoryMode === 'custom' || (inst.memoryMode === undefined && inst.memoryMB && inst.memoryMB !== 4096));
  if (own) return inst.memoryMB;
  return s.performance.ramMB || defaultRamMB();
}

function _resetCache() { cache = null; }

module.exports = { VERSION, SCHEMA, SECTIONS, PRESETS, defaults, normalize, migrate, get, set, reset, ramFor, defaultRamMB, _resetCache };
