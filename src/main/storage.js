// How much disk the launcher uses, and cleaning up caches and crash logs.
const fs = require('fs');
const path = require('path');
const paths = require('./paths');

/** Size of a file or folder in bytes (links are not followed, so shared folders count once). */
async function sizeOf(p) {
  let st;
  try { st = await fs.promises.lstat(p); } catch { return 0; }
  if (st.isSymbolicLink()) return 0;
  if (!st.isDirectory()) return st.size;
  let total = 0;
  let names = [];
  try { names = await fs.promises.readdir(p); } catch { return 0; }
  for (const n of names) total += await sizeOf(path.join(p, n));
  return total;
}

function instanceGames() {
  const root = paths.dirs().instances;
  let ids = [];
  try { ids = fs.readdirSync(root); } catch {}
  return ids.map((id) => ({ id, inst: path.join(root, id), game: path.join(root, id, 'minecraft') }));
}

/** Logs, crash reports and old log archives in every instance, plus the download cache. */
function junk({ running = [] } = {}) {
  const files = [];
  for (const { id, inst, game } of instanceGames()) {
    const busy = running.includes(id);
    for (const dir of [path.join(game, 'crash-reports')]) {
      try { for (const f of fs.readdirSync(dir)) files.push(path.join(dir, f)); } catch {}
    }
    for (const dir of [path.join(game, 'logs'), path.join(inst, 'logs')]) {
      try {
        for (const f of fs.readdirSync(dir)) {
          // keep the log of a game that's running right now
          if (busy && (f === 'latest.log' || f === 'game-output.log' || f === 'debug.log')) continue;
          files.push(path.join(dir, f));
        }
      } catch {}
    }
    try { for (const f of fs.readdirSync(game)) if (/^hs_err_pid\d+\.log$/.test(f)) files.push(path.join(game, f)); } catch {}
  }
  return files;
}

async function usage({ running = [] } = {}) {
  const d = paths.dirs();
  let logs = 0;
  for (const f of junk({ running })) logs += await sizeOf(f);
  const cache = await sizeOf(d.cache);
  const instances = Math.max(0, (await sizeOf(d.instances)) - logs);
  const shared = await sizeOf(path.join(d.base, 'shared'));
  return {
    instances: instances + shared,
    java: await sizeOf(d.runtime),
    game: (await sizeOf(d.versions)) + (await sizeOf(d.libraries)) + (await sizeOf(d.assets)),
    logsCache: logs + cache,
  };
}

/** Deletes caches and crash logs. Returns how many bytes were freed. */
async function clean({ running = [] } = {}) {
  let freed = 0;
  for (const f of junk({ running })) { freed += await sizeOf(f); fs.rmSync(f, { recursive: true, force: true }); }
  const cache = paths.dirs().cache;
  try { for (const f of fs.readdirSync(cache)) { const p = path.join(cache, f); freed += await sizeOf(p); fs.rmSync(p, { recursive: true, force: true }); } } catch {}
  return freed;
}

module.exports = { usage, clean, sizeOf, junk };
