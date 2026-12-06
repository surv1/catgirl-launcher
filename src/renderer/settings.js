/* Voidscar Launcher – Settings: five sections in a floating glass shell. Every change saves
   straight away; "Reset section" puts one section back to how it started. */

const SECTIONS = {
  performance: { title: 'Performance & FPS', sub: 'How Minecraft uses your memory and CPU, and how quiet the launcher is while you play.' },
  java: { title: 'Java & Engine', sub: 'Which Java runs each Minecraft version, the graphics card it uses, and the flags it starts with.' },
  game: { title: 'Game & Global Sync', sub: 'The game window, and what every instance shares so you set things up once.' },
  network: { title: 'Network & Discord', sub: 'How fast downloads run, and what your friends see on Discord.' },
  appearance: { title: 'Appearance & Storage', sub: 'The look of the launcher, and the space it takes on your disk.' },
};
const THEMES = [
  { id: 'voidscar', name: 'Voidscar', dots: ['#09080d', '#9333ea', '#c026d3'] },
  { id: 'crimson', name: 'Crimson Rift', dots: ['#0c0709', '#f43f5e', '#9333ea'] },
  { id: 'abyssal', name: 'Abyssal', dots: ['#05090f', '#22d3ee', '#6366f1'] },
  { id: 'obsidian', name: 'Obsidian', dots: ['#0a0a0c', '#e4e4e7', '#9333ea'] },
  { id: 'eclipse', name: 'Eclipse', dots: ['#0b0906', '#f59e0b', '#f43f5e'] },
  { id: 'wraith', name: 'Wraith', dots: ['#07100d', '#34d399', '#22d3ee'] },
  { id: 'ash', name: 'Ash (light)', dots: ['#f4f3f7', '#7c3aed', '#e11d48'] },
  { id: 'custom', name: 'Custom', dots: ['#000', '#9333ea', '#c026d3'] },
];
const BACKDROPS = [
  { id: 'crystal', name: 'Amethyst Crystal', url: 'assets/voidscar-crystal.jpg' },
  { id: 'abyssal-rift', name: 'Abyssal Rift', url: 'assets/bg/abyssal-rift.svg' },
  { id: 'obsidian-grid', name: 'Obsidian Grid', url: 'assets/bg/obsidian-grid.svg' },
  { id: 'crimson-eclipse', name: 'Crimson Eclipse', url: 'assets/bg/crimson-eclipse.svg' },
  { id: 'custom', name: 'Your picture', url: null },
  { id: 'none', name: 'None', url: null },
];
const ACCENTS = ['#9333ea', '#c026d3', '#f43f5e', '#a855f7', '#6366f1', '#22d3ee', '#34d399', '#f59e0b', '#e11d48', '#f8fafc'];

const set = { s: null, sec: 'performance', bgUrl: null, javas: null, scanning: false, usage: null };

/* ---------------- theme + backdrop on the whole launcher ---------------- */
const hexToRgb = (h) => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbToHex = (r) => '#' + r.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => rgbToHex(hexToRgb(a).map((v, i) => v + (hexToRgb(b)[i] - v) * t));
const lum = (h) => { const [r, g, b] = hexToRgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
function customThemeVars(bg, accent) {
  const dark = lum(bg) < 0.4, toward = dark ? '#ffffff' : '#000000';
  const text = dark ? mix('#f8fafc', accent, 0.04) : mix('#09080d', accent, 0.1);
  return {
    '--bg': bg, '--bg-2': mix(bg, toward, 0.035), '--panel': mix(bg, toward, 0.08), '--panel-2': mix(bg, toward, 0.13), '--line': `color-mix(in srgb, ${accent} 20%, transparent)`,
    '--text': text, '--muted': mix(text, bg, 0.4), '--accent': accent, '--accent-2': dark ? mix(accent, '#ffffff', 0.35) : mix(accent, '#000000', 0.2),
    '--accent-3': mix(accent, '#c026d3', 0.55), '--on-accent': lum(accent) > 0.45 ? '#09080d' : '#f8fafc',
    '--hero-a': mix(bg, accent, dark ? 0.35 : 0.3), '--hero-b': mix(bg, accent, 0.1), '--hero-c': bg,
    '--console': dark ? mix(bg, '#000000', 0.4) : '#1d1630', '--console-text': dark ? mix(text, bg, 0.15) : '#e2dbfa', '--backdrop': dark ? 'rgba(0,0,0,.6)' : 'rgba(40,30,60,.3)',
  };
}
function accentOf(a) { return a.theme === 'custom' ? a.customAccent : (THEMES.find((t) => t.id === a.theme) || THEMES[0]).dots[1]; }

function applyAppearance(a) {
  const body = document.body;
  body.dataset.theme = THEMES.some((t) => t.id === a.theme) ? a.theme : 'voidscar';
  const custom = customThemeVars(a.customBg, a.customAccent);
  for (const k of Object.keys(custom)) body.style.removeProperty(k);
  if (a.theme === 'custom') for (const [k, v] of Object.entries(custom)) body.style.setProperty(k, v);
  const bd = BACKDROPS.find((b) => b.id === a.backdrop) || BACKDROPS[0];
  const url = bd.id === 'custom' ? set.bgUrl : bd.url;
  const on = bd.id !== 'none' && !!url;
  body.classList.toggle('has-bg', on);
  const bg = $('#appBg');
  bg.style.backgroundImage = on ? `url("${url}")` : 'none';
  bg.style.filter = on && a.bgBlur ? `blur(${a.bgBlur}px)` : 'none';
  bg.style.inset = on && a.bgBlur ? `-${a.bgBlur * 2}px` : '0';
  $('#appBgDim').style.opacity = on ? String(a.bgDim / 100) : '0';
  body.classList.remove('nav-left', 'nav-right', 'nav-top', 'nav-bottom');
  body.classList.add(`nav-${a.navPosition}`);
  body.classList.toggle('nav-icons', !!a.navIcons);
  body.classList.toggle('perf', a.quality === 'performance');
  window.dispatchEvent(new CustomEvent('voidscar:quality', { detail: a.quality }));
}

/* ---------------- saving ---------------- */
let savedTimer = null;
function flashSaved(text = 'Saved') {
  const el = $('#setSaved');
  el.textContent = `✓ ${text}`;
  el.classList.add('on');
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => el.classList.remove('on'), 1600);
}
const pending = {};
async function save(section, patch, { quiet = false, rerender = false, delay = 0 } = {}) {
  Object.assign(set.s[section], patch);
  if (section === 'appearance') {
    if ('theme' in patch || 'customAccent' in patch) set.s.appearance.accentHex = accentOf(set.s.appearance);
    applyAppearance(set.s.appearance);
  }
  const run = async () => {
    const send = section === 'appearance' ? { ...patch, accentHex: set.s.appearance.accentHex } : patch;
    try {
      const next = await window.voidscar.settings.set(section, send);
      set.s = { ...next, meta: set.s.meta };
      if (!quiet) flashSaved();
      if (rerender) render();
    } catch (e) { toast(e.message, 'err'); }
  };
  if (!delay) return run();
  clearTimeout(pending[section + Object.keys(patch).join()]);
  pending[section + Object.keys(patch).join()] = setTimeout(run, delay);
}

/* ---------------- building blocks ---------------- */
const fmtGb = (mb) => `${(mb / 1024).toFixed(mb % 1024 ? 1 : 0)} GB`;
const fmtBytes = (b) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : b >= 1048576 ? `${Math.round(b / 1048576)} MB` : `${Math.round(b / 1024)} KB`);
function row(label, desc, control, extra = '') {
  return `<div class="set-row ${extra}"><div class="set-label"><b>${label}</b>${desc ? `<small>${desc}</small>` : ''}</div><div class="set-control">${control}</div></div>`;
}
function toggle(section, key, label, desc, { disabled = false } = {}) {
  const on = !!set.s[section][key];
  return row(label, desc, `<label class="switch"><input type="checkbox" data-toggle-set="${section}.${key}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''} aria-label="${esc(label)}" /><i></i></label>`, disabled ? 'off' : '');
}
function seg(section, key, options, label, desc) {
  const cur = set.s[section][key];
  return row(label, desc, `<div class="seg pill">${options.map(([v, l]) => `<button type="button" data-seg-set="${section}.${key}" data-v="${v}" class="${cur === v ? 'on' : ''}">${l}</button>`).join('')}</div>`);
}
function group(title, inner) { return `<div class="set-group"><h3>${title}</h3>${inner}</div>`; }

/* ---------------- the sections ---------------- */
function performanceHtml() {
  const p = set.s.performance, meta = set.s.meta;
  const presets = Object.entries(meta.presets).map(([id, pr]) => `
    <button type="button" class="preset ${p.jvmPreset === id ? 'on' : ''}" data-preset="${id}">
      <span class="preset-top"><b>${esc(pr.name)}</b><span class="tag">${esc(pr.tag)}</span></span>
      <small>${esc(pr.about)}${id === 'custom' ? ' Edit them in Java &amp; Engine.' : ''}</small>
    </button>`).join('');
  const total = meta.totalMemMB, max = Math.max(4096, Math.floor((total - 2048) / 512) * 512);
  const ram = p.ramMB || meta.defaultRamMB;
  return group('JVM preset', `<div class="presets">${presets}</div>`)
    + group('Memory', `
      <div class="ram">
        <div class="ram-top"><div><b class="num" id="ramVal">${fmtGb(ram)}</b> <span class="muted" id="ramMode">${p.ramMB ? '' : '· picked for this PC'}</span></div>
          <div class="ram-pc muted">This PC has <b class="num">${fmtGb(Math.round(total / 1024) * 1024)}</b></div></div>
        <div class="ram-track" id="ramTrack"><input type="range" id="ramSlider" min="1024" max="${max}" step="512" value="${ram}" aria-label="Memory for Minecraft" /></div>
        <div class="ram-scale num"><span>1 GB</span><span id="ramSweetLabel"></span><span>${fmtGb(max)}</span></div>
        <div class="ram-notes" id="ramNotes"></div>
        <div class="ram-actions"><button class="ghost small" id="ramAuto">Pick for this PC</button><span class="muted">Instances can use their own amount in the Inspector.</span></div>
      </div>`)
    + group('While you play', toggle('performance', 'ecoMode', 'Eco Mode in-game', 'The 3D stage always stops while Minecraft runs. This also stops the glow and animations, so the launcher uses next to no CPU or GPU.')
      + seg('performance', 'afterLaunch', [['minimize', 'Minimise'], ['keep', 'Keep open'], ['close', 'Close']], 'When the game starts', 'Closing the launcher never closes Minecraft.'))
    + group('Mods', toggle('performance', 'autoFpsPack', 'FPS Pack on every launch', 'Fabric instances get Sodium, Lithium, FerriteCore, ImmediatelyFast and Entity Culling, the builds for their Minecraft version, kept up to date before each launch. Mods from it that you switch off stay off.'));
}

function javaHtml() {
  const j = set.s.java;
  const wanted = [[8, 'Minecraft 1.16 and older'], [17, 'Minecraft 1.17 – 1.20.4'], [21, 'Minecraft 1.20.5 and newer']];
  const list = set.javas || [];
  const javaRows = wanted.map(([major, note]) => {
    const choices = list.filter((x) => x.major === major || (major === 17 && x.major >= 16 && x.major < 21));
    const cur = j.paths[String(major)] || '';
    const opts = [`<option value="">Automatic · Voidscar's Temurin ${major}</option>`]
      .concat(choices.map((x) => `<option value="${esc(x.path)}" ${x.path === cur ? 'selected' : ''}>Java ${esc(x.version)} · ${esc(x.vendor || x.source)} · ${esc(x.source)}</option>`))
      .concat(cur && !choices.some((x) => x.path === cur) ? [`<option value="${esc(cur)}" selected>${esc(cur)}</option>`] : []);
    return `<div class="java-row"><div><b>Java ${major}</b><small class="muted">${note}</small></div>
      <select data-java-major="${major}">${opts.join('')}</select>
      <button class="ghost small" data-java-dl="${major}" title="Download Eclipse Temurin ${major}">Get Temurin ${major}</button></div>`;
  }).join('');
  const found = set.scanning ? '<div class="muted"><span class="spinner"></span>Looking for Java on this PC…</div>'
    : list.length ? `<div class="java-found">${list.map((x) => `<div class="java-chip"><b class="num">${x.major}</b><span><b>${esc(x.version)}</b><small>${esc(x.vendor || 'Java')} · ${esc(x.source)}</small><small class="path">${esc(x.home)}</small></span></div>`).join('')}</div>`
      : '<div class="muted">No Java found yet. Voidscar downloads the right one by itself when you press Play.</div>';
  const any = j.paths.any ? `<p class="muted small-note">An older setting makes every version use <code>${esc(j.paths.any)}</code>. <button class="link" id="javaClearAny">Go back to automatic</button></p>` : '';
  return group('Java for each Minecraft version', `${javaRows}${any}<p class="muted small-note" id="javaDlStatus"></p>`)
    + group(`Installed Java <button class="link" id="javaRescan">Scan again</button>`, found)
    + group('Engine', toggle('java', 'highPerfGpu', 'Use the high-performance GPU', set.s.meta.platform === 'win32' ? 'Tells Windows to run Minecraft\'s Java on your fast graphics card, not the built-in one. Applied each time you press Play.' : 'Windows only: tells Windows to run Java on your fast graphics card.', { disabled: set.s.meta.platform !== 'win32' })
      + toggle('java', 'conflictGuard', 'Pre-Launch Mod Conflict Guard', 'Before launching, checks every mod has what it needs and that no two mods break each other. Missing mods are fetched from Modrinth when possible.')
      + toggle('java', 'autoFixMods', 'Keep mods matched to the Minecraft version', 'Out-of-date mods are updated before each launch; ones that can\'t run are switched off so the game doesn\'t crash.'))
    + group('Custom JVM arguments', `
      <p class="muted small-note">Used by the <b>Custom</b> preset (Performance &amp; FPS). Memory comes from the RAM slider, so leave out -Xmx and -Xms.</p>
      <textarea id="jvmArgs" class="code" spellcheck="false" rows="4" placeholder="-XX:+UseG1GC -XX:MaxGCPauseMillis=40">${esc(set.s.performance.customArgs)}</textarea>
      <div class="jvm-check" id="jvmCheck"></div>`);
}

function gameHtml() {
  const g = set.s.game;
  return group('Game window', seg('game', 'windowMode', [['custom', 'Width × Height'], ['maximized', 'Maximized']], 'Launch size', g.windowMode === 'maximized' ? 'Fills your screen (above the taskbar) each time it starts.' : 'The size Minecraft opens at.')
      + (g.windowMode === 'custom' ? row('Size', '', `<div class="size-row"><input type="number" id="gameW" class="num" min="640" max="7680" value="${g.width}" /> <span>×</span> <input type="number" id="gameH" class="num" min="480" max="4320" value="${g.height}" />
        <div class="seg pill small">${[[1280, 720], [1600, 900], [1920, 1080]].map(([w, h]) => `<button type="button" data-size="${w}x${h}" class="${g.width === w && g.height === h ? 'on' : ''}">${h}p</button>`).join('')}</div></div>`) : ''))
    + group('Frame rate', toggle('game', 'uncapFps', 'Uncapped FPS', 'Minecraft starts every new install at 120 FPS with VSync on. This sets each instance to Unlimited with VSync off on its first launch, so a fast PC can run as fast as it can. Change it in Video Settings any time and Voidscar leaves it alone.'
      + toggle('game', 'voidscarPerf', 'Show Voidscar render time', 'A small meter in the bottom-right corner of the game: how many microseconds each frame spends drawing Voidscar cosmetics, walk styles, emotes and particles. Green means under 0.1 ms.')))
    + group('Shared across every instance', toggle('game', 'shareOptions', 'Share options.txt', 'Keybinds, FOV, mouse sensitivity, video, sound and chat settings follow you to every instance. Resource pack choices stay per instance.')
      + toggle('game', 'shareServers', 'Share servers.dat', 'One multiplayer server list everywhere.', { disabled: !g.shareOptions })
      + toggle('game', 'sharePacks', 'Share resource packs & shader packs', 'One real folder for each, linked into every instance, so a pack is stored once. Turning it off gives each instance its own copy back.')
      + toggle('game', 'showSnapshots', 'Show snapshot versions', 'Test versions of Minecraft in the version list.'))
    + group('In-game theme', toggle('game', 'themeInGame', 'Voidscar theme in game', 'Glass buttons and a dark, themed title screen, pause menu and loading screen. Works next to Essential. Needs Voidscar Cosmetics.', { disabled: !g.cosmeticsMod })
      + (g.themeInGame && g.cosmeticsMod ? `<div class="game-themes">${set.s.meta.themes.map((t) => {
        const c1 = t.id === 'custom' ? g.inGamePrimary : t.primary, c2 = t.id === 'custom' ? g.inGameAccent : t.accent;
        return `<button type="button" class="game-theme ${g.inGameTheme === t.id ? 'on' : ''}" data-gtheme="${t.id}" style="--c1:${c1};--c2:${c2}">
          <span class="gt-art"><i></i><b>VOIDSCAR</b><span class="gt-btn"></span><span class="gt-btn"></span></span><span class="gt-name">${esc(t.name)}</span><small>${esc(t.about)}</small></button>`;
      }).join('')}</div>
      ${g.inGameTheme === 'custom' ? `<div class="custom-colors"><label class="color-pick"><input type="color" id="gPrimary" value="${g.inGamePrimary}" /> Primary</label><label class="color-pick"><input type="color" id="gAccent" value="${g.inGameAccent}" /> Accent</label></div>` : ''}
      <p class="muted small-note">Changes show straight away in a game that's running. A theme you pick on the pause menu comes back here when the game closes.</p>` : ''))
    + group('In game (Fabric)', toggle('game', 'cosmeticsMod', 'Voidscar Cosmetics', `Your cosmetics, walk style and emotes in Minecraft, and every other Voidscar player's. Hold ${'B'} for your emote wheel. Nothing else in the game changes.`)
      + toggle('game', 'showCapePictures', 'Show other players\' cloak pictures', 'Off shows their cloaks in plain colours.')
      + toggle('game', 'emoteSounds', 'Emote sounds', 'Each emote has its own sound, heard from where the player is (Minecraft\'s Players volume). Off mutes them.')
      + toggle('game', 'voidscarMenu', 'Voidscar Client (Right Shift)', 'FPS, CPS and Ping on your HUD, switched and placed from a small Right Shift menu. No other changes to the game, so it costs next to nothing per frame.'));
}

function networkHtml() {
  const n = set.s.network;
  return group('Downloads', row('Parallel downloads', 'How many files download at once (Minecraft assets, libraries, Modrinth). More is faster on a good connection; lower it if downloads fail.',
    `<div class="slider-row"><input type="range" id="threads" min="4" max="32" step="1" value="${n.threads}" aria-label="Parallel downloads" /><b class="num" id="threadsVal">${n.threads}</b></div>`))
    + group('Discord Rich Presence', toggle('network', 'discordEnabled', 'Show what I\'m playing on Discord', 'Needs the Discord desktop app open.')
      + toggle('network', 'discordShowServer', 'Show the server name', '', { disabled: !n.discordEnabled })
      + toggle('network', 'discordShowPlaytime', 'Show how long I\'ve played', 'The "elapsed" timer on your profile.', { disabled: !n.discordEnabled }));
}

function appearanceHtml() {
  const a = set.s.appearance;
  const themes = THEMES.map((t) => `<button type="button" class="theme-swatch ${t.id === 'custom' ? 'custom' : ''} ${a.theme === t.id ? 'on' : ''}" data-theme="${t.id}"><div class="dots">${t.dots.map((c) => `<i style="background:${c}"></i>`).join('')}</div><span>${t.name}</span></button>`).join('');
  const custom = a.theme === 'custom' ? `<div class="custom-colors"><label class="color-pick"><input type="color" id="customBg" value="${a.customBg}" /> Background</label><label class="color-pick"><input type="color" id="customAccent" value="${a.customAccent}" /> Accent</label><div class="presets-dots">${ACCENTS.map((c) => `<button type="button" style="background:${c}" data-accent="${c}" aria-label="${c}"></button>`).join('')}</div></div>` : '';
  const tiles = BACKDROPS.map((b) => {
    const url = b.id === 'custom' ? set.bgUrl : b.url;
    return `<button type="button" class="bg-tile ${b.id === 'none' ? 'none' : ''} ${a.backdrop === b.id ? 'on' : ''}" data-backdrop="${b.id}" ${url ? `style="background-image:url('${url}')"` : ''}><span>${b.name}</span></button>`;
  }).join('');
  const u = set.usage;
  const parts = u ? [['Instances', u.instances, 'var(--accent)'], ['Game files', u.game, 'var(--accent-3)'], ['Java runtimes', u.java, '#22d3ee'], ['Logs & cache', u.logsCache, 'var(--scar)']] : [];
  const total = parts.reduce((s, p) => s + p[1], 0) || 1;
  const disk = u ? `<div class="disk-bar">${parts.map(([, b, c]) => `<i style="flex:${Math.max(b / total, 0.004)};background:${c}"></i>`).join('')}</div>
    <div class="disk-legend">${parts.map(([l, b, c]) => `<div><i style="background:${c}"></i><span>${l}</span><b class="num">${fmtBytes(b)}</b></div>`).join('')}</div>
    <div class="disk-actions"><button class="ghost" id="cleanCache">Clear cache &amp; crash logs</button><span class="muted num">${fmtBytes(total)} in all · <code>${esc(state.info?.dataDir || '')}</code></span></div>`
    : '<div class="muted"><span class="spinner"></span>Measuring…</div>';
  return group('Theme', `<div class="themes">${themes}</div>${custom}`)
    + group('Backdrop', `<div class="bg-grid">${tiles}</div>
      <div class="slider-row labeled"><span>Dim</span><input type="range" id="bgDim" min="0" max="95" step="1" value="${a.bgDim}" /><b class="num" id="bgDimVal">${a.bgDim}%</b></div>
      <div class="slider-row labeled"><span>Blur</span><input type="range" id="bgBlur" min="0" max="30" step="1" value="${a.bgBlur}" /><b class="num" id="bgBlurVal">${a.bgBlur}px</b></div>
      <button class="ghost small" id="bgPick">Use my own picture…</button>`)
    + group('Interface', seg('appearance', 'quality', [['ultra', 'Ultra'], ['performance', 'Performance']], 'Glass & bloom quality', a.quality === 'ultra' ? 'Frosted glass, glow and full-resolution 3D.' : 'No glass blur, no glow sprites and lighter 3D: easier on older PCs.')
      + seg('appearance', 'navPosition', [['left', 'Left'], ['right', 'Right'], ['top', 'Top'], ['bottom', 'Bottom']], 'Menu position', '')
      + toggle('appearance', 'navIcons', 'Icons only in the menu', ''))
    + group('Storage', disk);
}

const BUILD = { performance: performanceHtml, java: javaHtml, game: gameHtml, network: networkHtml, appearance: appearanceHtml };

function render() {
  if (!set.s) return;
  $$('#setNav [data-sec]').forEach((b) => b.classList.toggle('on', b.dataset.sec === set.sec));
  $('#setTitle').textContent = SECTIONS[set.sec].title;
  $('#setSub').textContent = SECTIONS[set.sec].sub;
  const scroll = $('#setContent').scrollTop;
  $('#setContent').innerHTML = BUILD[set.sec]();
  $('#setContent').scrollTop = scroll;
  if (set.sec === 'performance') ramUpdate(+$('#ramSlider').value, false);
  if (set.sec === 'java') { checkArgs(); if (!set.javas && !set.scanning) scanJava(false); }
  if (set.sec === 'appearance' && !set.usage) measure();
}

/* ---------------- section behaviour ---------------- */
let adviceId = 0;
async function ramUpdate(mb, persist) {
  const p = set.s.performance, total = set.s.meta.totalMemMB;
  $('#ramVal').textContent = fmtGb(mb);
  const myId = ++adviceId;
  const adv = await safe(() => window.voidscar.jvm.advice(mb, { preset: p.jvmPreset, heavy: p.jvmPreset === 'heavy-modpack' }));
  if (!adv || myId !== adviceId || !$('#ramTrack')) return;
  const slider = $('#ramSlider'), min = +slider.min, max = +slider.max;
  const pct = (v) => ((Math.max(min, Math.min(max, v)) - min) / (max - min)) * 100;
  $('#ramTrack').style.setProperty('--s0', `${pct(adv.sweet[0])}%`);
  $('#ramTrack').style.setProperty('--s1', `${pct(adv.sweet[1])}%`);
  $('#ramTrack').dataset.level = adv.level;
  $('#ramSweetLabel').textContent = `sweet spot ${fmtGb(adv.sweet[0])}–${fmtGb(adv.sweet[1])}`;
  $('#ramNotes').innerHTML = adv.notes.length ? adv.notes.map((n) => `<div class="note ${adv.level}">${esc(n)}</div>`).join('') : `<div class="note good">In the sweet spot: garbage collection stays short, so no GC stutter.</div>`;
  void total;
  if (persist) save('performance', { ramMB: mb }, { delay: 300 });
}

let argsTimer = null;
async function checkArgs(persist = false) {
  const el = $('#jvmArgs');
  if (!el) return;
  const r = await safe(() => window.voidscar.jvm.validate(el.value));
  if (!r || !$('#jvmCheck')) return;
  const items = [...r.errors.map((e) => `<div class="note bad"><code>${esc(e.token)}</code> ${esc(e.message)}</div>`), ...r.warnings.map((w) => `<div class="note warn"><code>${esc(w.token)}</code> ${esc(w.message)}</div>`)];
  $('#jvmCheck').innerHTML = items.join('') || (el.value.trim() ? `<div class="note good">${r.args.length} valid flag${r.args.length === 1 ? '' : 's'}.</div>` : '');
  el.classList.toggle('bad', r.errors.length > 0);
  if (persist && !r.errors.length) save('performance', { customArgs: el.value.trim() });
}

async function scanJava(fresh) {
  set.scanning = true;
  if (set.sec === 'java') render();
  set.javas = (await safe(() => window.voidscar.java.scan(fresh))) || [];
  set.scanning = false;
  if (set.sec === 'java') render();
}

async function measure() {
  set.usage = await safe(() => window.voidscar.storage.usage());
  if (set.sec === 'appearance') render();
}

const content = $('#setContent');
content.addEventListener('change', (e) => {
  const t = e.target.closest('[data-toggle-set]');
  if (t) { const [sec, key] = t.dataset.toggleSet.split('.'); save(sec, { [key]: t.checked }, { rerender: true }); return; }
  const j = e.target.closest('[data-java-major]');
  if (j) {
    const paths = { ...set.s.java.paths };
    if (j.value) paths[j.dataset.javaMajor] = j.value; else delete paths[j.dataset.javaMajor];
    save('java', { paths });
  }
  if (e.target.id === 'gameW' || e.target.id === 'gameH') save('game', { width: +$('#gameW').value, height: +$('#gameH').value }, { rerender: true });
  if (e.target.id === 'customBg' || e.target.id === 'customAccent') save('appearance', { [e.target.id]: e.target.value });
  if (e.target.id === 'gPrimary' || e.target.id === 'gAccent') save('game', { [e.target.id === 'gPrimary' ? 'inGamePrimary' : 'inGameAccent']: e.target.value }, { rerender: true });
  if (['bgDim', 'bgBlur', 'threads'].includes(e.target.id)) flashSaved();
});
content.addEventListener('input', (e) => {
  const id = e.target.id;
  if (id === 'ramSlider') { $('#ramMode').textContent = ''; ramUpdate(+e.target.value, true); }
  if (id === 'jvmArgs') { clearTimeout(argsTimer); argsTimer = setTimeout(() => checkArgs(true), 400); }
  if (id === 'threads') { $('#threadsVal').textContent = e.target.value; save('network', { threads: +e.target.value }, { quiet: true, delay: 300 }); }
  if (id === 'bgDim') { $('#bgDimVal').textContent = `${e.target.value}%`; save('appearance', { bgDim: +e.target.value }, { quiet: true, delay: 250 }); }
  if (id === 'bgBlur') { $('#bgBlurVal').textContent = `${e.target.value}px`; save('appearance', { bgBlur: +e.target.value }, { quiet: true, delay: 250 }); }
  if (id === 'customBg' || id === 'customAccent') { set.s.appearance[id] = e.target.value; applyAppearance(set.s.appearance); }
});
content.addEventListener('click', async (e) => {
  // only things inside the settings panel (body itself carries data-theme, so never match past it)
  const hit = (sel) => { const el = e.target.closest(sel); return el && content.contains(el) ? el : null; };
  const sg = hit('[data-seg-set]');
  if (sg) { const [sec, key] = sg.dataset.segSet.split('.'); return save(sec, { [key]: sg.dataset.v }, { rerender: true }); }
  const pr = hit('[data-preset]');
  if (pr) return save('performance', { jvmPreset: pr.dataset.preset }, { rerender: true });
  const th = hit('[data-theme]');
  if (th) return save('appearance', { theme: th.dataset.theme }, { rerender: true });
  const ac = hit('[data-accent]');
  if (ac) return save('appearance', { customAccent: ac.dataset.accent }, { rerender: true });
  const bd = hit('[data-backdrop]');
  if (bd) {
    if (bd.dataset.backdrop === 'custom' && !set.bgUrl) return pickBackdrop();
    return save('appearance', { backdrop: bd.dataset.backdrop }, { rerender: true });
  }
  const gt = hit('[data-gtheme]');
  if (gt) return save('game', { inGameTheme: gt.dataset.gtheme }, { rerender: true });
  const sz = hit('[data-size]');
  if (sz) { const [w, h] = sz.dataset.size.split('x').map(Number); return save('game', { width: w, height: h }, { rerender: true }); }
  const dl = hit('[data-java-dl]');
  if (dl) {
    const major = +dl.dataset.javaDl;
    $$('[data-java-dl]').forEach((b) => { b.disabled = true; });
    $('#javaDlStatus').textContent = `Getting Temurin ${major}…`;
    const r = await safe(() => window.voidscar.java.download(major));
    $$('[data-java-dl]').forEach((b) => { b.disabled = false; });
    if (r) { set.javas = r.list; toast(`Java ${major} (Temurin) is ready.`, 'ok'); render(); }
    else $('#javaDlStatus').textContent = '';
    return;
  }
  if (e.target.id === 'javaRescan') return scanJava(true);
  if (e.target.id === 'javaClearAny') { const paths = { ...set.s.java.paths }; delete paths.any; return save('java', { paths }, { rerender: true }); }
  if (e.target.id === 'ramAuto') { await save('performance', { ramMB: null }, { rerender: true }); return; }
  if (e.target.id === 'bgPick') return pickBackdrop();
  if (e.target.id === 'cleanCache') {
    e.target.disabled = true;
    const freed = await safe(() => window.voidscar.storage.clean());
    if (freed !== undefined) toast(`Cleared ${fmtBytes(freed)}.`, 'ok');
    set.usage = null; render();
  }
});
window.voidscar.java.onProgress(({ stage }) => { const el = $('#javaDlStatus'); if (el) el.textContent = stage; });

async function pickBackdrop() {
  const url = await safe(() => window.voidscar.bg.pickFile());
  if (!url) return;
  set.bgUrl = url;
  save('appearance', { backdrop: 'custom' }, { rerender: true });
}

$('#setNav').addEventListener('click', (e) => {
  const b = e.target.closest('[data-sec]');
  if (!b) return;
  set.sec = b.dataset.sec;
  $('#setContent').scrollTop = 0;
  render();
});
$('#setReset').addEventListener('click', async () => {
  if (!confirm(`Put everything in ${SECTIONS[set.sec].title} back to how it started?`)) return;
  const next = await safe(() => window.voidscar.settings.reset(set.sec));
  if (!next) return;
  set.s = next;
  if (set.sec === 'appearance') applyAppearance(next.appearance);
  if (set.sec === 'java') set.javas = set.javas || null;
  render();
  flashSaved('Section reset');
});

/* app.js calls this at start and when the Settings page opens */
async function loadSettings() {
  const s = await safe(() => window.voidscar.settings.get());
  if (!s) return;
  set.s = s;
  if (set.bgUrl === null) set.bgUrl = (await safe(() => window.voidscar.bg.get())) || null;
  applyAppearance(s.appearance);
  $('#appVersion').textContent = `Voidscar Launcher v${state.info?.version || ''}`;
  if (!state.info?.canUpdate) $('#updateText').textContent = 'Auto-updates work in the installed app.';
  if ($('#page-settings').classList.contains('active')) { set.usage = null; render(); }
}
function currentSettings() { return set.s; }
// a theme picked in game came back when it closed
window.voidscar.settings.onChanged?.((next) => { if (!set.s) return; set.s = { ...next, meta: set.s.meta }; if ($('#page-settings').classList.contains('active')) render(); });
