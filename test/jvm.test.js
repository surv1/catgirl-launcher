// JVM flags: the checker, and every preset started on every real Java this machine has
// (GitHub's runners have Java 8, 11, 17, 21 and 25 in JAVA_HOME_<n>_X64).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const jvm = require('../src/main/jvm');

// the checker
let v = jvm.validate('-XX:+UseG1GC -XX:MaxGCPauseMillis=40 -Dfoo=bar -Xss2M --add-opens java.base/java.lang=ALL-UNNAMED');
assert.deepStrictEqual(v.errors, []);
assert.strictEqual(v.args.length, 6);
v = jvm.validate('UseG1GC -Xmx8G -XX:UseZGC -jar');
assert.strictEqual(v.errors.length, 4, JSON.stringify(v.errors));
v = jvm.validate('-XX:+UseG1GC -XX:+UseZGC');
assert.match(v.errors[0].message, /one garbage collector/);
v = jvm.validate('-XX:G1NewSizePercent=30');
assert.strictEqual(v.warnings.length, 1);
v = jvm.validate('-Dname="two words" -XX:+UseZGC');
assert.deepStrictEqual(v.args, ['-Dname=two words', '-XX:+UseZGC']);
console.log('ok - the flag checker');

// your own collector replaces the preset's
assert.deepStrictEqual(jvm.flagsFor({ preset: 'ultra-zgc', customArgs: '-XX:+UseG1GC', javaMajor: 21 }).args, ['-XX:+UseG1GC']);
assert.ok(jvm.flagsFor({ preset: 'ultra-zgc', customArgs: '', javaMajor: 21 }).args.includes('-XX:+ZGenerational'));
assert.ok(!jvm.flagsFor({ preset: 'ultra-zgc', customArgs: '', javaMajor: 25 }).args.includes('-XX:+ZGenerational'));
assert.ok(jvm.flagsFor({ preset: 'ultra-zgc', customArgs: '', javaMajor: 8 }).args.includes('-XX:+UseG1GC'), 'no ZGC on Java 8');
console.log('ok - presets per Java version');

// RAM advice
assert.strictEqual(jvm.ramAdvice(4096, 16384).level, 'good');
assert.strictEqual(jvm.ramAdvice(14336, 16384).level, 'bad');
assert.strictEqual(jvm.ramAdvice(12288, 32768, { preset: 'g1-low-latency' }).level, 'warn');
assert.deepStrictEqual(jvm.ramAdvice(4096, 16384).sweet, [4096, 6144]);
console.log('ok - RAM advice');

// every preset really starts on every Java we can find
const javas = new Map();
for (const [k, home] of Object.entries(process.env)) {
  const m = /^JAVA_HOME_(\d+)_X64$/.exec(k);
  if (m && fs.existsSync(path.join(home, 'bin'))) javas.set(+m[1], path.join(home, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'));
}
if (!javas.size) {
  try {
    const out = execFileSync('java', ['-version'], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
    void out;
  } catch (e) { /* handled below */ }
  try {
    const text = require('child_process').spawnSync('java', ['-version'], { encoding: 'utf8' }).stderr || '';
    const m = /version "(\d+)(?:\.(\d+))?/.exec(text);
    if (m) javas.set(m[1] === '1' ? +m[2] : +m[1], 'java');
  } catch {}
}
let tried = 0;
for (const [major, java] of javas) {
  for (const preset of ['ultra-zgc', 'g1-low-latency', 'heavy-modpack']) {
    const args = [...jvm.presetFlags(preset, major), '-Xmx1G', '-Xms256M', '-version'];
    const r = require('child_process').spawnSync(java, args, { encoding: 'utf8', env: { ...process.env, JAVA_TOOL_OPTIONS: '', _JAVA_OPTIONS: '' } });
    assert.strictEqual(r.status, 0, `${preset} on Java ${major} failed:\n${r.stderr}`);
    assert.ok(!/Unrecognized|Ignoring option|Error/i.test(r.stderr.replace(/Picked up.*\n/g, '')), `${preset} on Java ${major} printed:\n${r.stderr}`);
    tried++;
  }
}
console.log(`ok - ${tried} preset starts on Java ${[...javas.keys()].sort((a, b) => a - b).join(', ') || '(none found)'}\n\n4 tests passed`);
