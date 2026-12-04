// Installs Voidscar Client (the in-game mod, voidscar-client) into Fabric instances.
// The jar for each Minecraft version is published on the launcher's GitHub releases
// as voidscar-client-v<version>-mc<minecraft version>.jar by the release workflow.
const fs = require('fs');
const path = require('path');
const { fetchJson, download } = require('./net');
const instances = require('./instances');
const mods = require('./mods');

const PREFIX = 'voidscar-client-';
// The mod's jars from before it was renamed to Voidscar: always removed, so the two never load together.
const OLD_PREFIX = 'catgirl-client-';
let releaseCache = { at: 0, data: null };

async function latestRelease(github) {
  if (Date.now() - releaseCache.at < 10 * 60 * 1000 && releaseCache.data) return releaseCache.data;
  const data = await fetchJson(`https://api.github.com/repos/${encodeURIComponent(github.owner)}/${encodeURIComponent(github.repo)}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  releaseCache = { at: Date.now(), data };
  return data;
}

function removeMenuJars(dir, keep) {
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) {
    if ((f.startsWith(PREFIX) && f !== keep) || f.startsWith(OLD_PREFIX)) fs.rmSync(path.join(dir, f), { force: true });
  }
}

// enabled=false removes the mod; otherwise installs/updates it. Never throws: the game
// should still launch even if GitHub can't be reached.
// Settings the in-game mod reads from <game>/config/voidscar-client.json
function writeConfig(inst, settings = {}, discord = {}, launcherCommand = []) {
  const file = path.join(instances.gameDir(inst.id), 'config', 'voidscar-client.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.rmSync(path.join(path.dirname(file), 'catgirl-client.json'), { force: true }); // from before the rename
  const accent = /^#[0-9a-f]{6}$/i.test(settings.accentHex || '') ? settings.accentHex : '#a855f7';
  fs.writeFileSync(file, JSON.stringify({
    menuPosition: ['right', 'left', 'top', 'bottom', 'hidden'].includes(settings.menuPosition) ? settings.menuPosition : 'right',
    iconsOnly: !!settings.menuIconsOnly,
    accent,
    windowTitle: 'Voidscar Client',
    launcherCommand: Array.isArray(launcherCommand) ? launcherCommand.map(String) : [],
    splashes: settings.splashes !== false,
    nowPlaying: {
      enabled: settings.nowPlaying !== false,
      position: ['bottom-right', 'bottom-left', 'top-right', 'top-left', 'hotbar', 'video'].includes(settings.nowPlayingPos) ? settings.nowPlayingPos : 'bottom-right',
    },
    discord: {
      enabled: !!discord.enabled,
      clientId: String(discord.clientId || ''),
      showServer: discord.showServer !== false,
      showPlaytime: discord.showPlaytime !== false,
      downloadUrl: discord.downloadUrl || null,
    },
  }, null, 2));
}

// Returns true when the in-game mod is installed and will run (it then also handles Discord).
async function sync(inst, { enabled, github, settings, discord, launcherCommand }, log) {
  const dir = path.join(instances.gameDir(inst.id), 'mods');
  if (!enabled || inst.loader !== 'fabric') { removeMenuJars(dir); return false; }
  try { writeConfig(inst, settings, discord, launcherCommand); } catch (e) { log(`[Voidscar] Couldn't write Voidscar Client settings: ${e.message}`); }
  const installed = () => fs.existsSync(dir) && fs.readdirSync(dir).some((f) => f.startsWith(PREFIX) && f.endsWith('.jar'));
  if (!github?.owner || !github?.repo) { log('[Voidscar] Voidscar Client: no GitHub repo set in config.json yet, skipping.'); return installed(); }
  try {
    const rel = await latestRelease(github);
    const suffix = `-mc${inst.mcVersion}.jar`;
    const asset = rel.assets?.find((a) => a.name.startsWith(`${PREFIX}v`) && a.name.endsWith(suffix));
    if (!asset) { log(`[Voidscar] Voidscar Client isn't built for Minecraft ${inst.mcVersion} yet, skipping.`); removeMenuJars(dir); return false; }
    const fileName = asset.name; // voidscar-client-v<version>-mc<minecraft>.jar
    fs.mkdirSync(dir, { recursive: true });
    removeMenuJars(dir, fileName);
    if (!fs.existsSync(path.join(dir, fileName))) {
      log(`[Voidscar] Installing Voidscar Client ${rel.tag_name}`);
      await download(asset.browser_download_url, path.join(dir, fileName), { size: asset.size });
    }
    // The menu needs Fabric API.
    const hasFapi = fs.readdirSync(dir).some((f) => /^fabric-api.*\.jar$/i.test(f));
    if (!hasFapi) await mods.install(inst.id, 'fabric-api');
  } catch (e) {
    log(`[Voidscar] Couldn't update Voidscar Client: ${e.message}`);
  }
  return installed();
}

// voidscar-cosmetics: the small in-game companion (cosmetics, walk styles and emotes only: no title
// screen, no menu, no gameplay changes). Published as voidscar-cosmetics-v<version>-mc<minecraft>.jar.
const COS_PREFIX = 'voidscar-cosmetics-';
function removeCosmeticsJars(dir, keep) {
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) if (f.startsWith(COS_PREFIX) && f.endsWith('.jar') && f !== keep) fs.rmSync(path.join(dir, f), { force: true });
}
async function syncCosmetics(inst, { enabled, github }, log) {
  const dir = path.join(instances.gameDir(inst.id), 'mods');
  if (!enabled || inst.loader !== 'fabric') { removeCosmeticsJars(dir); return false; }
  const installed = () => fs.existsSync(dir) && fs.readdirSync(dir).some((f) => f.startsWith(COS_PREFIX) && f.endsWith('.jar'));
  if (!github?.owner || !github?.repo) return installed();
  try {
    const rel = await latestRelease(github);
    const asset = rel.assets?.find((a) => a.name.startsWith(`${COS_PREFIX}v`) && a.name.endsWith(`-mc${inst.mcVersion}.jar`));
    if (!asset) { log(`[Voidscar] Voidscar Cosmetics isn't built for Minecraft ${inst.mcVersion} yet, skipping.`); removeCosmeticsJars(dir); return false; }
    fs.mkdirSync(dir, { recursive: true });
    removeCosmeticsJars(dir, asset.name);
    if (!fs.existsSync(path.join(dir, asset.name))) {
      log(`[Voidscar] Installing Voidscar Cosmetics ${rel.tag_name}`);
      await download(asset.browser_download_url, path.join(dir, asset.name), { size: asset.size });
    }
    if (!fs.readdirSync(dir).some((f) => /^fabric-api.*\.jar$/i.test(f))) await mods.install(inst.id, 'fabric-api');
  } catch (e) {
    log(`[Voidscar] Couldn't update Voidscar Cosmetics: ${e.message}`);
  }
  return installed();
}

module.exports = { sync, syncCosmetics, writeConfig };
