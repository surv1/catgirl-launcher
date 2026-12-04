// Shared resource packs and shader packs: one real folder in the launcher's data folder, linked
// into every instance (a directory junction on Windows, a symlink elsewhere), so a pack is stored
// once however many instances use it. Turning it off gives each instance its own copy back.
const fs = require('fs');
const path = require('path');
const paths = require('./paths');

const FOLDERS = ['resourcepacks', 'shaderpacks'];

function sharedDir(name) {
  const d = path.join(paths.dirs().base, 'shared', name);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

function isLink(p) { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } }
function linkTarget(p) { try { return path.resolve(path.dirname(p), fs.readlinkSync(p)); } catch { return null; } }
const same = (a, b) => path.resolve(a).replace(/[\\/]+$/, '').toLowerCase() === path.resolve(b).replace(/[\\/]+$/, '').toLowerCase();

/** Moves anything inside an instance's own folder into the shared one (never overwriting). */
function adopt(own, shared) {
  for (const f of fs.readdirSync(own)) {
    const from = path.join(own, f);
    let to = path.join(shared, f);
    if (fs.existsSync(to)) {
      const ext = path.extname(f), base = f.slice(0, f.length - ext.length);
      let n = 2;
      while (fs.existsSync(to)) to = path.join(shared, `${base} (${n++})${ext}`);
    }
    try { fs.renameSync(from, to); } catch { fs.cpSync(from, to, { recursive: true }); fs.rmSync(from, { recursive: true, force: true }); }
  }
}

/** Links (on) or unlinks (off) one instance's game folder. Returns what changed. */
function apply(gameDir, on) {
  const changed = [];
  for (const name of FOLDERS) {
    const here = path.join(gameDir, name);
    const shared = sharedDir(name);
    if (on) {
      if (isLink(here) && same(linkTarget(here), shared)) continue;
      if (isLink(here)) fs.unlinkSync(here);
      else if (fs.existsSync(here)) { adopt(here, shared); fs.rmSync(here, { recursive: true, force: true }); }
      fs.mkdirSync(gameDir, { recursive: true });
      fs.symlinkSync(shared, here, process.platform === 'win32' ? 'junction' : 'dir');
      changed.push(`linked ${name}`);
    } else if (isLink(here)) {
      fs.unlinkSync(here);
      fs.mkdirSync(here, { recursive: true });
      fs.cpSync(shared, here, { recursive: true });
      changed.push(`copied ${name} back`);
    }
  }
  return changed;
}

module.exports = { apply, sharedDir, FOLDERS, isLink };
