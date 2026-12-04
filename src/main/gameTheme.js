// The in-game Voidscar theme: <game>/config/voidscar-theme.json, read (and hot-reloaded) by the
// voidscar-cosmetics mod. Written on every launch and whenever the setting changes while a game runs;
// a theme picked in game is taken back into the launcher's settings when that game closes.
const fs = require('fs');
const path = require('path');
const SCHEMA = require('./schema.json');

const fileFor = (gameDir) => path.join(gameDir, 'config', 'voidscar-theme.json');

function themeJson(game) {
  const preset = SCHEMA.themes.find((t) => t.id === game.inGameTheme) || SCHEMA.themes[0];
  const custom = preset.id === 'custom';
  const on = game.themeInGame !== false;
  return {
    theme: preset.id,
    name: preset.name,
    primary: custom ? game.inGamePrimary : preset.primary,
    accent: custom ? game.inGameAccent : preset.accent,
    particles: preset.particles,
    titleScreen: on,
    pauseMenu: on,
    loadingScreen: on,
  };
}

function write(gameDir, game) {
  const f = fileFor(gameDir);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(themeJson(game), null, 2));
  fs.renameSync(tmp, f);
}

/** A theme picked in game since we last wrote the file: { inGameTheme } to save, or null. */
function pickedInGame(gameDir) {
  try {
    const o = JSON.parse(fs.readFileSync(fileFor(gameDir), 'utf8'));
    if (!o.changedInGame || !SCHEMA.themes.some((t) => t.id === o.theme)) return null;
    return { inGameTheme: o.theme };
  } catch { return null; }
}

module.exports = { themeJson, write, pickedInGame, fileFor };
