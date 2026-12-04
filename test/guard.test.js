// Pre-launch mod guard: missing dependencies (with Fabric API's bundled modules), "breaks", auto-fix.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { zip } = require('./helpers-zip');
const guard = require('../src/main/modGuard');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-'));
const jar = (file, fmj, extra = {}) => fs.writeFileSync(path.join(dir, file), zip({ 'fabric.mod.json': fmj, ...extra }));
// Fabric API bundles its modules as nested jars
jar('fabric-api.jar', { id: 'fabric-api', version: '0.110.0', jars: [{ file: 'META-INF/jars/fabric-api-base.jar' }] }, {
  'META-INF/jars/fabric-api-base.jar': zip({ 'fabric.mod.json': { id: 'fabric-api-base', version: '0.4.0' } }),
});
jar('sodium.jar', { id: 'sodium', version: '0.6.5', depends: { minecraft: '1.21.x', fabricloader: '>=0.16', 'fabric-rendering-v1': '*' } });
jar('cool.jar', { id: 'coolmod', name: 'Cool Mod', version: '1.0.0', depends: { cloth_config: '*', 'fabric-api-base': '*' } });
jar('old-optimizer.jar', { id: 'oldopt', name: 'Old Optimizer', version: '2.0.0', breaks: { sodium: '<0.7' } });
fs.writeFileSync(path.join(dir, 'off.jar.disabled'), zip({ 'fabric.mod.json': { id: 'off', depends: { nothing: '*' } } }));

let r = guard.check(dir);
assert.deepStrictEqual(r.missing, [{ id: 'cloth_config', neededBy: ['Cool Mod'] }]);
assert.deepStrictEqual(r.breaks.map((b) => [b.a, b.b]), [['Old Optimizer', 'sodium']]);
assert.strictEqual(r.mods.length, 4, 'nested jars are not counted as separate mods');
console.log('ok - finds missing mods and mods that break each other');

assert.strictEqual(guard.inRange('<0.7', '0.6.5'), true);
assert.strictEqual(guard.inRange('<0.7', '0.7.1'), false);
assert.strictEqual(guard.inRange('1.21.x', '1.21.4'), true);
assert.strictEqual(guard.inRange('1.20.x', '1.21.4'), false);
assert.strictEqual(guard.inRange(['>=2 <3', '1.0'], '1.0.0'), true);
console.log('ok - version ranges');

(async () => {
  fs.rmSync(path.join(dir, 'old-optimizer.jar'));
  // the installer finds cloth_config on "Modrinth" and drops it in
  const res = await guard.guard(dir, async (id) => {
    if (id !== 'cloth_config') return [];
    jar('cloth.jar', { id: 'cloth_config', name: 'Cloth Config', version: '15' });
    return ['Cloth Config'];
  });
  assert.strictEqual(res.ok, true, res.message);
  assert.deepStrictEqual(res.fixed, ['Cloth Config']);
  jar('needy.jar', { id: 'needy', name: 'Needy', depends: { 'not-on-modrinth': '*' } });
  const bad = await guard.guard(dir, async () => { throw new Error('404'); });
  assert.strictEqual(bad.ok, false);
  assert.match(bad.message, /not-on-modrinth \(needed by Needy\)/);
  console.log('ok - fixes what it can and explains the rest\n\n3 tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
