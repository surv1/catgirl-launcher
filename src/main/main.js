const { app, BrowserWindow, ipcMain, shell, dialog, clipboard } = require('electron');

// On PCs with two GPUs, draw the launcher on the fast one (Chromium's own switch). Minecraft's Java
// gets the same treatment from Windows' per-app setting, applied at launch (jvm.setGpuPreference).
app.commandLine.appendSwitch('force_high_performance_gpu');
const path = require('path');
const fs = require('fs');

const paths = require('./paths');
const auth = require('./auth');
const versions = require('./versions');
const instances = require('./instances');
const mods = require('./mods');
const clientmod = require('./clientmod');
const admin = require('./admin');
const { ping } = require('./ping');
const assets = require('./userAssets');
const { DiscordPresence, buildActivity } = require('./discord');
const sharedOptions = require('./sharedOptions');
const skins = require('./skins');
const wardrobe = require('./wardrobe');
const cosmetics = require('./cosmetics');
const outfits = require('./outfits');
const launcher = require('./launch');
const settingsStore = require('./settings');
const jvm = require('./jvm');
const javaScan = require('./javaScan');
const { ensureJava } = require('./java');
const modGuard = require('./modGuard');
const fpsPack = require('./fpsPack');
const sharedFolders = require('./sharedFolders');
const storage = require('./storage');
const inspector = require('./inspector');
const net = require('./net');
const gameTheme = require('./gameTheme');
const os = require('os');

let autoUpdater = null;
try { ({ autoUpdater } = require('electron-updater')); } catch { /* not installed: updates disabled */ }

const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'config.json'), 'utf8'));
let win = null;

// ---------- Discord Rich Presence ----------
const presence = new DiscordPresence(config.discordClientId);
const playing = { inst: null, server: null, startedAt: 0, gameHandlesDiscord: false };
// How the in-game mod starts this launcher (or pokes the running one) to open the Wardrobe.
function launcherCommand() {
  return app.isPackaged ? [process.execPath] : [process.execPath, app.getAppPath()];
}
function downloadUrl() {
  const gh = config.github;
  return gh?.owner && gh?.repo ? `https://github.com/${gh.owner}/${gh.repo}/releases/latest` : null;
}
function updatePresence() {
  const s = settings();
  // While a game with the Voidscar mod runs, the game itself shows the Discord status
  // (so it stays even if the launcher is closed). The launcher steps aside.
  if (!s.network.discordEnabled || !presence.configured || playing.gameHandlesDiscord) { presence.stop(); return; }
  presence.start();
  presence.set(buildActivity({
    playing: !!playing.inst, inst: playing.inst, server: playing.server, startedAt: playing.startedAt,
    showServer: s.network.discordShowServer, showPlaytime: s.network.discordShowPlaytime,
    downloadUrl: downloadUrl(),
  }));
}
let updateState = { state: 'idle' };

const settings = () => settingsStore.get();
function send(channel, payload) { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); }

// Optional: a server instance the launcher creates for you (set "featured" in config.json).
function ensureFeatured() {
  const f = config.featured;
  if (!f || !f.address) return;
  try { instances.get('featured'); } catch {
    instances.create({ id: 'featured', name: f.name, mcVersion: f.mcVersion, loader: f.loader || 'fabric', joinServer: f.address, icon: 'star', featured: true });
  }
}

async function installStarterMods(inst) {
  const f = config.featured;
  if (!inst.featured || !f || inst.starterModsInstalled || inst.loader === 'vanilla') return;
  for (const slug of f.mods || []) {
    send('launch:progress', { instId: inst.id, stage: `Installing ${slug}`, done: 0, total: 0 });
    try { await mods.install(inst.id, slug); } catch (e) { send('launch:log', { instId: inst.id, line: `[Voidscar] Skipped ${slug}: ${e.message}` }); }
  }
  instances.save({ ...instances.get(inst.id), starterModsInstalled: true });
}

// ---------- auto updates (only in the installed app, from GitHub Releases) ----------
function setUpdate(s) { updateState = s; send('update:status', s); }

function setupUpdates() {
  if (!autoUpdater || !app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => setUpdate({ state: 'checking' }));
  autoUpdater.on('update-not-available', () => setUpdate({ state: 'latest' }));
  autoUpdater.on('update-available', (i) => setUpdate({ state: 'downloading', version: i.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => setUpdate({ ...updateState, state: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (i) => setUpdate({ state: 'ready', version: i.version }));
  autoUpdater.on('error', (e) => setUpdate({ state: 'error', message: e?.message || String(e) }));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 3000);
  setInterval(check, 4 * 60 * 60 * 1000);
  // A downloaded update installs by itself: when you quit, or, if the launcher stays open (in the
  // tray or minimised) and you've been away from the PC for 10 minutes with no game running, it
  // restarts into the new version on its own. Never while you're playing or using the launcher.
  setInterval(() => {
    if (updateState.state !== 'ready' || launcher.runningIds().length) return;
    const away = require('electron').powerMonitor.getSystemIdleTime() >= 600;
    const inUse = win && !win.isDestroyed() && win.isVisible() && !win.isMinimized() && win.isFocused();
    if (away && !inUse) autoUpdater.quitAndInstall(true, true);
  }, 60 * 1000);
}


function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 740,
    minWidth: 940,
    minHeight: 600,
    frame: false,
    backgroundColor: '#09080d',
    title: 'Voidscar Launcher',
    icon: path.join(__dirname, '..', 'renderer', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try { return { ok: true, data: await fn(...args) }; } catch (err) { return { ok: false, error: err.message || String(err) }; }
  });
}

// While a game runs the 3D stage always stops (it would compete with Minecraft for the GPU). Eco Mode,
// on by default, also pauses the launcher's other animations and glow.
function updateEco() {
  const playing = launcher.runningIds().length > 0;
  const on = settings().performance.ecoMode && playing;
  send('app:eco', { on, playing });
  try { win?.webContents.setBackgroundThrottling(true); } catch {}
}

// The game window size: your numbers, or the whole screen's working area for "Maximized".
function gameResolution(s) {
  if (s.game.windowMode !== 'maximized') return { width: s.game.width, height: s.game.height };
  try {
    const { screen } = require('electron');
    const a = screen.getPrimaryDisplay().workAreaSize;
    return { width: a.width, height: a.height - 30 };
  } catch { return { width: s.game.width, height: s.game.height }; }
}

// Starts an instance: syncs mods / settings / cosmetics, then launches Minecraft.
async function startGame(id) {
  const account = await auth.getLaunchAccount();
  const inst = instances.get(id);
  const s = settings();
  const log = (line) => send('launch:log', { instId: id, line });
  const stage = (st) => send('launch:progress', { instId: id, stage: st, done: 0, total: 0 });
  // Banned by Voidscar staff: no launching at all until the ban ends (if the service can't be
  // reached, the game still enforces a ban it already knows about).
  stage('Checking your account');
  const ban = await cosmetics.banStatus(config.cosmeticsApi, account);
  if (ban?.banned) {
    send('launch:banned', { instId: id, name: account.name || '', reason: ban.reason, expiresAt: ban.expiresAt });
    const until = ban.expiresAt ? ` until ${new Date(ban.expiresAt).toLocaleString()}` : ' permanently';
    throw new Error(`Banned from Voidscar${until}. Reason: ${ban.reason || 'not given'}`);
  }
  await installStarterMods(inst);
  if (s.java.autoFixMods && inst.loader === 'fabric') {
    stage('Checking your mods');
    try {
      const r = await mods.syncToVersion(id, log);
      if (r.updated.length || r.disabled.length) send('mods:fixed', { instId: id, ...r });
    } catch (e) { log(`[Voidscar] Couldn't check mods: ${e.message}`); }
  }
  if (s.game.shareOptions) {
    try {
      sharedOptions.collect();
      if (sharedOptions.apply(inst, { servers: s.game.shareServers })) log('[Voidscar] Applied your shared Minecraft settings');
    } catch (e) { log(`[Voidscar] Couldn't share settings: ${e.message}`); }
  }
  if (s.game.uncapFps) {
    try { if (sharedOptions.uncapFps(instances.get(id))) log('[Voidscar] Uncapped FPS: Unlimited framerate, VSync off'); }
    catch (e) { log(`[Voidscar] Couldn't uncap FPS: ${e.message}`); }
  }
  try {
    const changed = sharedFolders.apply(instances.gameDir(id), s.game.sharePacks);
    if (changed.length) log(`[Voidscar] Shared packs: ${changed.join(', ')}`);
  } catch (e) { log(`[Voidscar] Couldn't link the shared pack folders: ${e.message}`); }
  if (inst.loader === 'fabric' && s.performance.autoFpsPack) {
    stage('Checking the FPS Pack');
    const r = await fpsPack.beforeLaunch(id, log, (st, done, total) => send('fps:progress', { instId: id, stage: st, done, total }));
    if (r && (r.installed.length || r.updated.length)) send('fps:done', { instId: id, ...r });
  }
  await clientmod.sync(inst, {
    // the menu starts in the in-game theme's colour (Amethyst, Crimson Rift, Abyssal Cyan, Obsidian) until you pick one in it
    enabled: s.game.voidscarMenu, github: config.github, settings: { accentHex: s.game.themeInGame ? gameTheme.themeJson(s.game).primary : s.appearance.accentHex, theme: s.game.inGameTheme },
  }, log);
  if (inst.loader === 'fabric' && s.java.conflictGuard) {
    stage('Checking mods work together');
    const g = await modGuard.guard(path.join(instances.gameDir(id), 'mods'), (modId) => mods.install(id, modId), log);
    if (g.fixed.length) send('mods:fixed', { instId: id, updated: g.fixed, disabled: [] });
    if (!g.ok) throw new Error(`${g.message} Fix this in the instance's Mods tab, or turn off the Mod Conflict Guard in Settings → Java & Engine.`);
  }
  const cosmeticsInGame = inst.loader === 'fabric' && (await clientmod.syncCosmetics(inst, { enabled: s.game.cosmeticsMod, github: config.github }, log));
  if (inst.loader === 'fabric' && (s.game.voidscarMenu || cosmeticsInGame)) {
    // What you wear comes from here only (Save in the Studio). Older versions of the game's menu left
    // their own edits in a file that used to be merged in on the next launch, putting old colours back:
    // throw any such leftover away.
    cosmetics.dropOldGameEdits(instances.gameDir(id));
    // a pass for live emotes (best effort: without it you still see everyone's cosmetics)
    if (cosmeticsInGame && config.cosmeticsApi) {
      try { await Promise.race([cosmetics.liveToken(config.cosmeticsApi, account), new Promise((_, no) => setTimeout(() => no(new Error('timed out')), 8000))]); }
      catch (e) { log(e.banned ? `[Voidscar] ${e.message} Voidscar cosmetics stay off in game until then.` : `[Voidscar] Live emotes are off this time: ${e.message}`); }
    }
    try { cosmetics.writeForGame(instances.gameDir(id), config.cosmeticsApi, account, gameCosmeticOptions(account)); } catch (e) { log(`[Voidscar] Couldn't write cosmetics: ${e.message}`); }
    if (cosmeticsInGame) { try { gameTheme.write(instances.gameDir(id), s.game); } catch (e) { log(`[Voidscar] Couldn't write the in-game theme: ${e.message}`); } }
    cosmetics.retryIfNeeded(config.cosmeticsApi, account);
  }
  await launcher.launch(id, account, s, {
    progress: (p) => send('launch:progress', p),
    log: (l) => send('launch:log', l),
    server: (x) => { send('launch:server', x); playing.server = x.server; updatePresence(); },
    started: (x) => {
      send('launch:started', x);
      Object.assign(playing, { inst: instances.get(id), server: inst.joinServer || null, startedAt: Date.now(), gameHandlesDiscord: false }); // the launcher shows your Discord status (the in-game menu doesn't)
      updatePresence();
      updateEco();
      if (s.performance.afterLaunch === 'minimize') win?.minimize();
      // Minecraft runs on its own, so the launcher can close without stopping the game.
      if (s.performance.afterLaunch === 'close') setTimeout(() => app.quit(), 1500);
    },
    exit: (x) => {
      send('launch:exit', x);
      // a theme picked in game (pause menu or the Voidscar screen) becomes the launcher's setting
      const picked = gameTheme.pickedInGame(instances.gameDir(id));
      if (picked && picked.inGameTheme !== settings().game.inGameTheme) { settingsStore.set('game', picked); send('settings:changed', settings()); }
      if (settings().game.shareOptions) { try { sharedOptions.collect(); } catch {} }
      if (playing.inst?.id === id) { Object.assign(playing, { inst: null, server: null, startedAt: 0, gameHandlesDiscord: false }); updatePresence(); }
      updateEco();
      if (s.performance.afterLaunch === 'minimize' && win?.isMinimized()) win.restore();
    },
  }, { msClientId: config.msClientId, resolution: gameResolution(s), gpuStateFile: path.join(paths.dirs().base, 'gpu-preferences.json') });
}

// What the game's cosmetics file says besides what you wear.
function gameCosmeticOptions(account) {
  const g = settings().game;
  return { showCapePictures: g.showCapePictures, emoteSounds: g.emoteSounds, skin: skins.recentlyWorn(account?.uuid) };
}

// New Fabric instances get the FPS pack straight away (if that's switched on).
async function autoFpsPack(inst) {
  if (!inst || inst.loader !== 'fabric' || !settings().performance.autoFpsPack) return;
  try {
    const r = await fpsPack.boost(inst.id, (stage, done, total) => send('fps:progress', { instId: inst.id, stage, done, total }));
    send('fps:done', { instId: inst.id, ...r });
  } catch (e) { send('fps:done', { instId: inst.id, error: e.message }); }
}

function registerIpc() {
  ipcMain.on('win:minimize', () => win?.minimize());
  ipcMain.on('win:maximize', () => (win?.isMaximized() ? win.unmaximize() : win?.maximize()));
  ipcMain.on('win:close', () => win?.close());

  handle('app:info', () => ({
    version: app.getVersion(), config, dataDir: paths.dirs().base, running: launcher.runningIds(),
    canUpdate: !!autoUpdater && app.isPackaged, update: updateState,
    totalMemMB: Math.round(require('os').totalmem() / 1048576),
  }));
  handle('app:openExternal', (url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); });
  handle('app:copy', (text) => clipboard.writeText(String(text)));
  handle('settings:get', () => ({ ...settings(), meta: { themes: cosmetics.SCHEMA.themes, totalMemMB: Math.round(os.totalmem() / 1048576), cpus: os.cpus().length, platform: process.platform, defaultRamMB: settingsStore.defaultRamMB(), presets: jvm.PRESETS } }));
  const afterSettings = (section) => {
    const s = settings();
    if (section === 'network') { net.setThreads(s.network.threads); updatePresence(); }
    if (section === 'performance') updateEco();
    // the in-game theme changes live in any game that's running
    if (section === 'game') for (const id of launcher.runningIds()) { try { gameTheme.write(instances.gameDir(id), s.game); } catch { /* next launch */ } }
    return s;
  };
  handle('settings:set', (section, patch) => { settingsStore.set(section, patch); return afterSettings(section); });
  handle('settings:reset', (section) => { settingsStore.reset(section); return afterSettings(section); });
  handle('jvm:validate', (text) => jvm.validate(text));
  handle('jvm:advice', (mb, opts) => jvm.ramAdvice(mb, Math.round(os.totalmem() / 1048576), opts));
  handle('java:scan', (fresh) => javaScan.scan({ fresh }));
  handle('java:download', async (major) => {
    const m = Number(major);
    if (![8, 11, 16, 17, 21, 25].includes(m)) throw new Error('Pick Java 8, 17, 21 or 25.');
    const p = await ensureJava(m, (stage) => send('java:progress', { major: m, stage }));
    return { path: p, list: await javaScan.scan({ fresh: true }) };
  });
  handle('storage:usage', () => storage.usage({ running: launcher.runningIds() }));
  handle('storage:clean', () => storage.clean({ running: launcher.runningIds() }));
  handle('settings:pickJava', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose a java executable', properties: ['openFile'] });
    return r.canceled ? null : r.filePaths[0];
  });

  handle('server:ping', (address) => ping(address));

  handle('bg:get', () => assets.getBackground());
  handle('bg:pickFile', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose a background picture', properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }] });
    return r.canceled ? null : assets.setBackgroundFromFile(r.filePaths[0]);
  });
  handle('bg:fromUrl', (url) => assets.setBackgroundFromUrl(url));
  handle('font:get', () => assets.getFont());
  handle('font:pickFile', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose a font file', properties: ['openFile'], filters: [{ name: 'Fonts', extensions: ['ttf', 'otf', 'woff', 'woff2'] }] });
    return r.canceled ? null : assets.setFontFromFile(r.filePaths[0]);
  });

  handle('update:check', async () => {
    if (!autoUpdater || !app.isPackaged) throw new Error('Updates work in the installed app, not when running with npm start.');
    await autoUpdater.checkForUpdates();
  });
  // Silent (no setup wizard, keeps the same install folder), then start the launcher again.
  handle('update:install', () => { if (updateState.state === 'ready') autoUpdater.quitAndInstall(true, true); });

  handle('auth:list', () => auth.listAccounts());
  handle('auth:start', () => auth.startDeviceLogin());
  handle('auth:poll', ({ deviceCode, interval }) => auth.pollDeviceLogin(deviceCode, interval).then(({ uuid, name, skinUrl }) => ({ uuid, name, skinUrl })));
  handle('auth:cancel', () => auth.cancelLogin());
  handle('auth:select', (uuid) => auth.selectAccount(uuid));
  handle('auth:remove', (uuid) => auth.removeAccount(uuid));

  handle('versions:list', () => versions.listGameVersions(settings().game.showSnapshots));
  handle('versions:fabric', (mc) => versions.listFabricLoaders(mc));

  handle('inst:list', () => instances.list());
  handle('inst:create', (data) => { const inst = instances.create(data); autoFpsPack(inst); return inst; });
  handle('inst:tiers', () => Object.fromEntries(instances.list().map((i) => [i.id, fpsPack.tier(i.id)])));
  handle('fps:status', (id) => fpsPack.status(id));
  handle('fps:boost', (id) => fpsPack.boost(id, (stage, done, total) => send('fps:progress', { instId: id, stage, done, total })));
  handle('insp:worlds', (id) => inspector.worlds(id));
  handle('insp:removeWorld', (id, name) => inspector.removeWorld(id, name));
  handle('insp:content', (id, kind) => inspector.content(id, kind));
  handle('insp:removeContent', (id, kind, name) => inspector.removeContent(id, kind, name));
  handle('insp:search', (id, kind, q, offset) => inspector.search(id, kind, q, offset));
  handle('insp:install', (id, kind, projectId) => inspector.install(id, kind, projectId));
  handle('insp:openFolder', (id, sub) => {
    const dir = path.join(instances.gameDir(id), ['saves', 'resourcepacks', 'shaderpacks', 'mods', 'screenshots'].includes(sub) ? sub : '');
    fs.mkdirSync(dir, { recursive: true });
    return shell.openPath(dir);
  });
  handle('insp:guard', (id) => modGuard.check(path.join(instances.gameDir(id), 'mods')));
  handle('inst:update', (id, data) => instances.update(id, data));
  handle('inst:remove', (id) => {
    if (launcher.runningIds().includes(id)) throw new Error('Close Minecraft for this instance before deleting it.');
    instances.remove(id);
    return true;
  });
  handle('inst:openFolder', (id) => shell.openPath(instances.gameDir(id)));

  handle('mods:search', (id, q, offset) => mods.search(id, q, offset));
  handle('mods:install', (id, projectId) => mods.install(id, projectId));
  handle('mods:list', (id) => mods.listInstalled(id));
  handle('mods:toggle', (id, file) => mods.toggle(id, file));
  handle('mods:remove', (id, file) => mods.remove(id, file));
  handle('mods:migrate', (id) => mods.migrate(id, (stage, done, total) => send('mods:progress', { instId: id, stage, done, total })));
  handle('packs:search', (q, offset) => mods.searchPacks(q, offset));
  handle('packs:install', (projectId) => mods.installPack(projectId, (stage, done, total) => send('pack:progress', { projectId, stage, done, total })));

  handle('launch:start', startGame);
  handle('launch:kill', (id) => launcher.kill(id));


  // ---------- wardrobe ----------
  handle('wardrobe:open', () => openWardrobe({ fromGame: false }));
  handle('wardrobe:search', (site, q) => wardrobe.search(site, q));
  handle('wardrobe:nav', (cmd) => wardrobe.nav(cmd));
  handle('wardrobe:grab', () => wardrobe.grabFromPage());
  handle('wardrobe:window', (cmd) => wardrobe.windowCmd(cmd));
  handle('wardrobe:sites', () => Object.fromEntries(Object.entries(wardrobe.SITES).map(([k, v]) => [k, v.name])));
  handle('skins:history', async () => {
    let acc = null;
    try { acc = await auth.getLaunchAccount(); } catch {}
    return { account: acc ? { uuid: acc.uuid, name: acc.name } : null, items: skins.history(acc?.uuid || '') };
  });
  handle('skins:remember', async () => { const acc = await auth.getLaunchAccount(); await skins.rememberCurrent(acc); return true; });
  handle('skins:wear', async ({ dataUrl, historyId, variant, name, source }) => {
    const acc = await auth.getLaunchAccount();
    const buf = historyId ? skins.historyBuffer(historyId) : skins.fromDataUrl(dataUrl);
    await skins.wear(acc, buf, { variant, name, source });
    sendSkin(acc.uuid, { dataUrl: skins.toDataUrl(buf), variant: variant === 'slim' ? 'slim' : 'classic', at: Date.now() }); // Home, the studio and the Wardrobe all show it now
    return skins.history(acc.uuid);
  });
  handle('skins:remove', async (id) => { let acc = null; try { acc = await auth.getLaunchAccount(); } catch {} skins.removeFromHistory(id, acc?.uuid || ''); return true; });
  // ---------- cosmetics ----------
  // Voidscar Admin (Ctrl+Shift+A): every request goes through admin.js, which keeps the session
  handle('admin:login', (password) => admin.login(config.cosmeticsApi, password));
  handle('admin:call', (method, path, body) => admin.call(config.cosmeticsApi, method, path, body));
  handle('admin:logout', () => admin.logout(config.cosmeticsApi));
  handle('admin:status', () => ({ signedIn: admin.signedIn() }));
  handle('cosmetics:get', async () => {
    const acc = await auth.getLaunchAccount();
    // the skin you wear now, from the cache straight away (a newer one from Mojang follows by event)
    let skin = null;
    try { const cur = await skins.accountSkin(acc.uuid, { onFresh: (fresh) => sendSkin(acc.uuid, fresh) }); if (cur?.dataUrl) skin = { dataUrl: cur.dataUrl, variant: cur.variant }; } catch {}
    const cur = cosmetics.get(acc.uuid);
    return { account: { uuid: acc.uuid, name: acc.name }, ...cur, capePicture: cosmetics.capePictureDataUrl(cur.items.cloak.custom), skin, online: !!config.cosmeticsApi };
  });
  handle('cosmetics:save', async (items) => {
    const acc = await auth.getLaunchAccount();
    const r = await cosmetics.saveAndSync(config.cosmeticsApi, acc, items);
    // Show them straight away in any game that's already running.
    for (const id of launcher.runningIds()) {
      try { cosmetics.writeForGame(instances.gameDir(id), config.cosmeticsApi, acc, gameCosmeticOptions(acc)); } catch {}
    }
    return r;
  });
  handle('cosmetics:pickCapeFile', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose a picture or GIF for your cape', properties: ['openFile'], filters: [{ name: 'Pictures and GIFs', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }] });
    if (r.canceled) return null;
    const f = r.filePaths[0];
    if (fs.statSync(f).size > 25 * 1024 * 1024) throw new Error('That file is too big (25 MB max).');
    const ext = path.extname(f).slice(1).toLowerCase();
    const type = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
    return { name: path.basename(f), type, base64: fs.readFileSync(f).toString('base64') };
  });
  // ---------- saved outfits ----------
  handle('outfits:list', async () => outfits.list((await auth.getLaunchAccount()).uuid));
  handle('outfits:save', async (o) => outfits.save((await auth.getLaunchAccount()).uuid, o));
  handle('outfits:rename', async (id, name) => outfits.rename((await auth.getLaunchAccount()).uuid, id, name));
  handle('outfits:update', async (id, o) => outfits.update((await auth.getLaunchAccount()).uuid, id, o));
  handle('outfits:remove', async (id) => outfits.remove((await auth.getLaunchAccount()).uuid, id));
  handle('cosmetics:saveCapePicture', ({ png, frames, delay }) => cosmetics.saveCapePicture(png, frames, delay));
  handle('skins:fromUrl', (url) => skins.fromUrl(url));
  handle('skins:lookup', (text) => skins.lookup(text));
  handle('skins:browse', (q, after) => skins.browse({ q, after }));
  handle('skins:texture', (hash) => skins.texture(hash));
  // Your skin, or another signed-in account's (for its avatar): from the cache at once, then Mojang.
  handle('skins:account', async (uuid) => {
    let id = uuid;
    if (!id) { const acc = await auth.getLaunchAccount(); id = acc.uuid; }
    const got = await skins.accountSkin(id, { onFresh: (fresh) => sendSkin(id, fresh) });
    return { uuid: id, ...got };
  });
  handle('skins:fromPlayer', (name) => skins.fromPlayer(name));
  handle('skins:pickFile', async () => {
    const parent = BrowserWindow.getFocusedWindow() || win;
    const r = await dialog.showOpenDialog(parent, { title: 'Choose a skin file', properties: ['openFile'], filters: [{ name: 'Skin (PNG)', extensions: ['png'] }] });
    return r.canceled ? null : skins.fromFile(r.filePaths[0]);
  });
}

function sendSkin(uuid, skin) {
  for (const w of BrowserWindow.getAllWindows()) { try { w.webContents.send('skins:account', { uuid, ...skin }); } catch { /* closing */ } }
}

function openWardrobe({ fromGame }) {
  wardrobe.open({ fromGame });
}

// Only one launcher at a time. Starting it again (e.g. from the in-game Wardrobe button)
// just pokes the running one.
// Electron's own data (window state, the Wardrobe's site logins…) lived under the old name: move it
// before anything opens it.
(() => {
  const now = app.getPath('userData'), before = path.join(app.getPath('appData'), 'Catgirl Launcher');
  if (now !== before && !fs.existsSync(now) && fs.existsSync(before)) { try { fs.renameSync(before, now); } catch { /* fresh start */ } }
})();
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
// "Restart now" in the game's Voidscar menu: the game closes itself and asks us (started fresh or
// already running) to open the same instance again once it's gone.
async function relaunchFromGame(argv) {
  const arg = argv.find((a) => a.startsWith('--relaunch='));
  if (!arg) return false;
  const dir = path.resolve(arg.slice('--relaunch='.length));
  const inst = instances.list().find((i) => path.resolve(instances.gameDir(i.id)) === dir);
  if (!inst) return true;
  await new Promise((r) => setTimeout(r, 2500));
  for (let i = 0; i < 120 && launcher.runningIds().includes(inst.id); i++) await new Promise((r) => setTimeout(r, 500));
  try { await startGame(inst.id); } catch (e) {
    send('launch:log', { instId: inst.id, line: `[Voidscar] Couldn't restart Minecraft: ${e.message}` });
    send('launch:exit', { instId: inst.id, code: -1, error: e.message });
  }
  return true;
}

app.on('second-instance', (_e, argv) => {
  if (argv.includes('--wardrobe')) { openWardrobe({ fromGame: true }); return; }
  if (argv.some((a) => a.startsWith('--relaunch='))) { relaunchFromGame(argv); return; }
  if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
});

app.whenReady().then(() => {
  if (!gotLock) return;
  paths.init(app.getPath('appData'));
  wardrobe.init({ icon: path.join(__dirname, '..', 'renderer', 'assets', 'icon.png'), preload: path.join(__dirname, 'preload.js'), renderer: path.join(__dirname, '..', 'renderer') });
  auth.setClientId(config.msClientId);
  ensureFeatured();
  try { net.setThreads(settings().network.threads); if (settings().game.shareOptions) sharedOptions.collect(); } catch {}
  registerIpc();
  createWindow();
  if (process.argv.includes('--wardrobe')) { win.minimize(); openWardrobe({ fromGame: true }); }
  if (process.argv.some((a) => a.startsWith('--relaunch='))) win.webContents.once('did-finish-load', () => relaunchFromGame(process.argv));
  setupUpdates();
  updatePresence();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('before-quit', () => presence.stop());
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
