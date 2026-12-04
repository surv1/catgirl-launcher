// Finds every Java on this PC (installed ones, Minecraft's own, and the ones Voidscar downloaded),
// and reads each one's version by asking it.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const paths = require('./paths');

const WIN = process.platform === 'win32';
const EXE = WIN ? 'java.exe' : 'java';

function exists(p) { try { return fs.existsSync(p); } catch { return false; } }
function subdirs(dir) { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(dir, d.name)); } catch { return []; } }

/** Java homes under a folder, looking a few levels down (vendors nest them differently). */
function homesUnder(dir, depth = 3, out = new Set()) {
  if (!exists(dir) || depth < 0) return out;
  if (exists(path.join(dir, 'bin', EXE))) { out.add(dir); return out; }
  const mac = path.join(dir, 'Contents', 'Home');
  if (exists(path.join(mac, 'bin', EXE))) { out.add(mac); return out; }
  for (const d of subdirs(dir)) homesUnder(d, depth - 1, out);
  return out;
}

function candidates() {
  const roots = [];
  const home = os.homedir();
  if (WIN) {
    const pf = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramW6432].filter(Boolean);
    for (const p of pf) for (const v of ['Java', 'Eclipse Adoptium', 'Eclipse Foundation', 'AdoptOpenJDK', 'Microsoft', 'Zulu', 'BellSoft', 'Amazon Corretto', 'Semeru', 'GraalVM']) roots.push([path.join(p, v), 'System']);
    if (process.env.APPDATA) roots.push([path.join(process.env.APPDATA, '.minecraft', 'runtime'), 'Minecraft']);
    if (process.env.LOCALAPPDATA) {
      roots.push([path.join(process.env.LOCALAPPDATA, 'Packages'), 'Minecraft', 2]); // the Microsoft Store launcher keeps its runtime in here
      roots.push([path.join(process.env.LOCALAPPDATA, 'Programs', 'Eclipse Adoptium'), 'System']);
    }
    for (const p of pf) roots.push([path.join(p, 'Minecraft Launcher', 'runtime'), 'Minecraft']);
  } else if (process.platform === 'darwin') {
    roots.push(['/Library/Java/JavaVirtualMachines', 'System'], [path.join(home, 'Library/Java/JavaVirtualMachines'), 'System'], [path.join(home, 'Library/Application Support/minecraft/runtime'), 'Minecraft']);
  } else {
    roots.push(['/usr/lib/jvm', 'System'], ['/usr/java', 'System'], ['/opt/java', 'System'], [path.join(home, '.minecraft', 'runtime'), 'Minecraft']);
  }
  roots.push([path.join(home, '.sdkman', 'candidates', 'java'), 'System'], [path.join(home, '.jdks'), 'System']);
  try { roots.push([paths.dirs().runtime, 'Voidscar']); } catch {}
  const found = new Map();
  for (const [root, source, depth] of roots) {
    // the Store launcher folder is huge: only look inside Microsoft.4297127D64EC6_* packages
    const starts = root.endsWith('Packages') ? subdirs(root).filter((d) => /Microsoft\.4297127D64EC6_/i.test(d)).map((d) => path.join(d, 'LocalCache', 'Local', 'runtime')) : [root];
    for (const s of starts) for (const h of homesUnder(s, depth ?? 4)) if (!found.has(h)) found.set(h, source);
  }
  if (process.env.JAVA_HOME && exists(path.join(process.env.JAVA_HOME, 'bin', EXE))) found.set(process.env.JAVA_HOME, found.get(process.env.JAVA_HOME) || 'JAVA_HOME');
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (exists(path.join(dir, EXE)) && path.basename(dir).toLowerCase() === 'bin') {
      let h = path.dirname(dir);
      try { h = path.dirname(path.dirname(fs.realpathSync(path.join(dir, EXE)))); } catch {}
      if (!found.has(h)) found.set(h, 'PATH');
    }
  }
  return found;
}

/** Asks a java for its version: { version, major, vendor, arch } or null. */
function probe(javaExe) {
  return new Promise((resolve) => {
    execFile(javaExe, ['-XshowSettings:properties', '-version'], { timeout: 8000, windowsHide: true, env: { ...process.env, JAVA_TOOL_OPTIONS: '', _JAVA_OPTIONS: '' } }, (err, stdout, stderr) => {
      const text = `${stdout || ''}\n${stderr || ''}`;
      const prop = (k) => (new RegExp(`^\\s*${k.replace('.', '\\.')} = (.*)$`, 'm').exec(text) || [])[1]?.trim();
      const version = prop('java.version') || (/version "([^"]+)"/.exec(text) || [])[1];
      if (!version) return resolve(null);
      const m = /^1\.(\d+)/.exec(version) || /^(\d+)/.exec(version);
      resolve({ version, major: m ? +m[1] : 0, vendor: prop('java.vendor') || '', arch: prop('os.arch') || '' });
    });
  });
}

let last = null;
/** Every Java found, newest first. Cached for a minute. */
async function scan({ fresh = false } = {}) {
  if (!fresh && last && Date.now() - last.at < 60000) return last.list;
  const list = [];
  for (const [home, source] of candidates()) {
    const info = await probe(path.join(home, 'bin', EXE));
    if (!info) continue;
    const launchExe = WIN && exists(path.join(home, 'bin', 'javaw.exe')) ? path.join(home, 'bin', 'javaw.exe') : path.join(home, 'bin', EXE);
    list.push({ home, path: launchExe, source, ...info });
  }
  list.sort((a, b) => b.major - a.major || a.source.localeCompare(b.source));
  last = { at: Date.now(), list };
  return list;
}

/** Which Java major a Minecraft version wants (when its version file doesn't say). */
function majorForMc(mc) {
  const m = /^1\.(\d+)(?:\.(\d+))?/.exec(String(mc || ''));
  if (!m) return 21;
  const minor = +m[1], patch = +(m[2] || 0);
  if (minor <= 16) return 8;
  if (minor === 17) return 16;
  if (minor < 20 || (minor === 20 && patch <= 4)) return 17;
  return 21;
}

module.exports = { scan, probe, candidates, majorForMc };
