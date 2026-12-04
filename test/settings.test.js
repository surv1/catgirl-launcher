// Settings v2: checking, sections, reset, moving old settings over; shared pack folders; disk usage.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-'));
const paths = require('../src/main/paths');
paths.init(tmp);
const settings = require('../src/main/settings');

// old flat settings are moved into sections once
fs.writeFileSync(paths.dirs().settings, JSON.stringify({ theme: 'sakura', javaArgs: '-XX:+UseG1GC', javaPath: 'C:\\java\\bin\\javaw.exe', customResolution: true, width: 1920, height: 1080, discordPresence: false, shareServers: false, background: 'paws' }));
let s = settings.get();
assert.strictEqual(s.v, 3);
assert.strictEqual(s.appearance.theme, 'voidscar');
assert.strictEqual(s.appearance.backdrop, 'crystal');
assert.strictEqual(s.performance.jvmPreset, 'custom');
assert.strictEqual(s.performance.customArgs, '-XX:+UseG1GC');
assert.deepStrictEqual(s.java.paths, { any: 'C:\\java\\bin\\javaw.exe' });
assert.deepStrictEqual([s.game.width, s.game.height, s.game.shareServers, s.network.discordEnabled], [1920, 1080, false, false]);
assert.strictEqual(JSON.parse(fs.readFileSync(paths.dirs().settings, 'utf8')).v, 3, 'saved in the new format');
// v2 → v3: kept as it was, except the old title screen/menu goes off and the companion comes on
{
  const m = settings.migrate({ v: 2, game: { voidscarMenu: true, width: 1600, shareOptions: false }, network: { threads: 8 } });
  assert.strictEqual(m.v, 3);
  assert.strictEqual(m.game.voidscarMenu, false);
  assert.strictEqual(m.game.cosmeticsMod, true);
  assert.strictEqual(m.game.width, 1600);
  assert.strictEqual(m.network.threads, 8);
}
console.log('ok - old settings move over');

// every value is checked
s = settings.set('network', { threads: 99, discordShowPlaytime: 'yes', junk: 1 });
assert.strictEqual(s.network.threads, 32);
assert.strictEqual(s.network.discordShowPlaytime, true, 'bad values keep the old/default one');
assert.strictEqual(s.network.junk, undefined);
s = settings.set('performance', { ramMB: 5000, jvmPreset: 'turbo' });
assert.strictEqual(s.performance.ramMB, 5120, 'RAM snaps to 512 MB steps');
assert.strictEqual(s.performance.jvmPreset, 'custom', 'unknown preset keeps the current one');
s = settings.set('java', { paths: { 21: 'C:\\jdk21\\bin\\javaw.exe', evil: 'x', 17: '' } });
assert.deepStrictEqual(s.java.paths, { 21: 'C:\\jdk21\\bin\\javaw.exe' });
assert.throws(() => settings.set('nope', {}), /Unknown settings section/);
console.log('ok - values are checked');

// reset one section only
s = settings.reset('network');
assert.strictEqual(s.network.threads, 16);
assert.strictEqual(s.network.discordEnabled, true);
assert.strictEqual(s.performance.ramMB, 5120, 'other sections untouched');
settings._resetCache();
assert.strictEqual(settings.get().performance.ramMB, 5120, 'saved to disk');
console.log('ok - reset section');

// RAM: the instance's own, else the setting, else what suits this PC
assert.strictEqual(settings.ramFor({ memoryMode: 'custom', memoryMB: 8192 }), 8192);
assert.strictEqual(settings.ramFor({ memoryMode: 'global', memoryMB: 8192 }), 5120);
assert.strictEqual(settings.ramFor({ memoryMB: 4096 }), 5120, 'old instances on the old default follow the setting');
assert.strictEqual(settings.ramFor({ memoryMB: 10240 }), 10240, 'old instances with their own number keep it');
assert.strictEqual(settings.defaultRamMB(6000), 3072);
console.log('ok - RAM for an instance');

// shared resource/shader pack folders
const shared = require('../src/main/sharedFolders');
const game = path.join(tmp, 'inst', 'minecraft');
fs.mkdirSync(path.join(game, 'resourcepacks'), { recursive: true });
fs.writeFileSync(path.join(game, 'resourcepacks', 'Faithful.zip'), 'a');
fs.mkdirSync(path.join(shared.sharedDir('resourcepacks')), { recursive: true });
fs.writeFileSync(path.join(shared.sharedDir('resourcepacks'), 'Faithful.zip'), 'b');
shared.apply(game, true);
assert.ok(shared.isLink(path.join(game, 'resourcepacks')));
assert.deepStrictEqual(fs.readdirSync(path.join(game, 'resourcepacks')).sort(), ['Faithful (2).zip', 'Faithful.zip'], 'nothing is overwritten');
assert.deepStrictEqual(shared.apply(game, true), [], 'linking twice changes nothing');
shared.apply(game, false);
assert.ok(!shared.isLink(path.join(game, 'resourcepacks')));
assert.strictEqual(fs.readdirSync(path.join(game, 'resourcepacks')).length, 2, 'turning it off copies the packs back');
console.log('ok - shared pack folders');

// disk usage and cleaning
const storage = require('../src/main/storage');
const inst = path.join(paths.dirs().instances, 'a', 'minecraft');
fs.mkdirSync(path.join(inst, 'crash-reports'), { recursive: true });
fs.mkdirSync(path.join(inst, 'logs'), { recursive: true });
fs.writeFileSync(path.join(inst, 'crash-reports', 'crash.txt'), 'x'.repeat(1000));
fs.writeFileSync(path.join(inst, 'logs', 'latest.log'), 'x'.repeat(500));
fs.writeFileSync(path.join(paths.dirs().cache, 'thing'), 'x'.repeat(200));
fs.mkdirSync(path.join(inst, 'saves', 'World'), { recursive: true });
fs.writeFileSync(path.join(inst, 'saves', 'World', 'level.dat'), 'x'.repeat(300));
(async () => {
  let u = await storage.usage();
  assert.strictEqual(u.logsCache, 1700);
  assert.ok(u.instances >= 300);
  const freed = await storage.clean({ running: ['a'] });
  assert.strictEqual(freed, 1200, 'the running game keeps its latest.log');
  assert.ok(fs.existsSync(path.join(inst, 'logs', 'latest.log')));
  assert.ok(fs.existsSync(path.join(inst, 'saves', 'World', 'level.dat')), 'worlds are never touched');
  console.log('ok - disk usage and cleaning\n\n6 tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
