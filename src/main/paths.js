const path = require('path');
const fs = require('fs');

let base = null;

// Everything lives in one folder, e.g. %APPDATA%\VoidscarLauncher on Windows.
// The folder from before the rename (CatgirlLauncher) is moved over the first time, so your
// instances, accounts and settings come with you.
function init(appDataDir) {
  base = path.join(appDataDir, 'VoidscarLauncher');
  migrate(path.join(appDataDir, 'CatgirlLauncher'), base);
  for (const d of [base, dirs().versions, dirs().libraries, dirs().assets, dirs().runtime, dirs().instances, dirs().cache]) {
    fs.mkdirSync(d, { recursive: true });
  }
}

function migrate(from, to) {
  if (fs.existsSync(to) || !fs.existsSync(from)) return;
  try { fs.renameSync(from, to); } catch {
    try { fs.cpSync(from, to, { recursive: true }); } catch { /* start fresh rather than not start */ }
  }
}

function dirs() {
  if (!base) throw new Error('paths not initialised');
  return {
    base,
    versions: path.join(base, 'versions'),
    libraries: path.join(base, 'libraries'),
    assets: path.join(base, 'assets'),
    runtime: path.join(base, 'runtime'),
    instances: path.join(base, 'instances'),
    cache: path.join(base, 'cache'),
    accounts: path.join(base, 'accounts.json'),
    settings: path.join(base, 'settings.json'),
  };
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

module.exports = { init, dirs, readJson, writeJson };
