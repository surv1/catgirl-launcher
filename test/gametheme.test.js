// The in-game theme file the launcher writes for Voidscar Cosmetics, and reading back a theme picked in game.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const gameTheme = require('../src/main/gameTheme');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vtheme-'));
const game = { themeInGame: true, inGameTheme: 'crimson', inGamePrimary: '#112233', inGameAccent: '#445566' };
gameTheme.write(dir, game);
let o = JSON.parse(fs.readFileSync(gameTheme.fileFor(dir), 'utf8'));
assert.deepStrictEqual([o.theme, o.primary, o.accent, o.particles, o.titleScreen], ['crimson', '#f43f5e', '#9333ea', 'embers', true]);
console.log('ok - presets write their own colours and particles');

gameTheme.write(dir, { ...game, inGameTheme: 'custom' });
o = JSON.parse(fs.readFileSync(gameTheme.fileFor(dir), 'utf8'));
assert.deepStrictEqual([o.theme, o.primary, o.accent], ['custom', '#112233', '#445566']);
gameTheme.write(dir, { ...game, themeInGame: false });
o = JSON.parse(fs.readFileSync(gameTheme.fileFor(dir), 'utf8'));
assert.deepStrictEqual([o.titleScreen, o.pauseMenu, o.loadingScreen], [false, false, false]);
console.log('ok - custom colours, and switching it all off');

assert.strictEqual(gameTheme.pickedInGame(dir), null, 'nothing picked in game yet');
fs.writeFileSync(gameTheme.fileFor(dir), JSON.stringify({ ...o, theme: 'abyssal', changedInGame: Date.now() }));
assert.deepStrictEqual(gameTheme.pickedInGame(dir), { inGameTheme: 'abyssal' });
fs.writeFileSync(gameTheme.fileFor(dir), JSON.stringify({ theme: 'nope', changedInGame: 1 }));
assert.strictEqual(gameTheme.pickedInGame(dir), null, 'unknown themes are ignored');
console.log('ok - a theme picked in game comes back');
console.log('\n3 tests passed');
