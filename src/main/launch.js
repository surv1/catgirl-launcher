// Prepares files and starts Minecraft for an instance.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const paths = require('./paths');
const versions = require('./versions');
const instances = require('./instances');
const { ensureJava } = require('./java');
const { download, downloadAll } = require('./net');
const { resolveLibrary, buildArgs } = require('./rules');
const { extractZip } = require('./unzip');
const jvm = require('./jvm');
const javaScan = require('./javaScan');
const settingsStore = require('./settings');

const running = new Map(); // instId -> child process

async function prepareAssets(version, game, report) {
  const assetsDir = paths.dirs().assets;
  const idx = version.assetIndex;
  const idxFile = path.join(assetsDir, 'indexes', `${idx.id}.json`);
  await download(idx.url, idxFile, { sha1: idx.sha1 });
  const index = JSON.parse(fs.readFileSync(idxFile, 'utf8'));

  const jobs = Object.values(index.objects).map(({ hash, size }) => ({
    url: `https://resources.download.minecraft.net/${hash.slice(0, 2)}/${hash}`,
    path: path.join(assetsDir, 'objects', hash.slice(0, 2), hash),
    size,
  }));
  await downloadAll(jobs, (d, t) => report('Downloading assets', d, t));

  // Very old versions read assets from a flat folder instead of hashed objects.
  let legacyDir = null;
  if (index.map_to_resources || index.virtual) {
    legacyDir = index.map_to_resources ? path.join(game, 'resources') : path.join(assetsDir, 'virtual', idx.id);
    for (const [name, { hash }] of Object.entries(index.objects)) {
      const dst = path.join(legacyDir, name);
      if (fs.existsSync(dst)) continue;
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(path.join(assetsDir, 'objects', hash.slice(0, 2), hash), dst);
    }
  }
  return { assetsDir, legacyDir };
}

/**
 * Starts an instance. s = the launcher settings (v2). opts: { msClientId, resolution: { width, height } }.
 */
async function launch(instId, account, s, events, opts = {}) {
  if (running.has(instId)) throw new Error('This instance is already running.');
  const inst = instances.get(instId);
  const game = instances.gameDir(instId);
  fs.mkdirSync(game, { recursive: true });
  const report = (stage, done = 0, total = 0) => events.progress({ instId, stage, done, total });

  report('Reading version info');
  const version = await versions.resolveVersion(inst);
  instances.save(inst); // keeps the chosen Fabric loader version

  // Java
  const major = version.javaVersion?.majorVersion || javaScan.majorForMc(inst.mcVersion);
  let javaPath = s.java.paths[String(major)] || s.java.paths.any || '';
  let javaMajor = major;
  if (javaPath) {
    const info = fs.existsSync(javaPath) ? await javaScan.probe(javaPath.replace(/javaw\.exe$/i, 'java.exe')) : null;
    if (!info) { events.log({ instId, line: `[Voidscar] The Java you picked (${javaPath}) isn't there any more: using the automatic one.` }); javaPath = ''; }
    else javaMajor = info.major;
  }
  if (!javaPath) javaPath = await ensureJava(major, (st) => report(st));
  if (opts.gpuStateFile) { try { await jvm.setGpuPreference(javaPath, s.java.highPerfGpu, opts.gpuStateFile); } catch {} }

  // Client jar
  report('Downloading Minecraft');
  const jarId = version.jarId;
  const clientJar = path.join(paths.dirs().versions, jarId, `${jarId}.jar`);
  const client = version.downloads.client;
  await download(client.url, clientJar, { sha1: client.sha1, size: client.size });

  // Libraries
  const libDir = paths.dirs().libraries;
  const resolved = version.libraries.map((l) => resolveLibrary(l, libDir)).filter(Boolean);
  const libJobs = [];
  for (const r of resolved) {
    if (r.artifact) libJobs.push(r.artifact);
    if (r.natives) libJobs.push(r.natives);
  }
  const unique = [...new Map(libJobs.map((j) => [j.path, j])).values()];
  await downloadAll(unique, (d, t) => report('Downloading libraries', d, t));

  // Natives: old versions ship them in classifier jars; 1.19+ ships "natives-<os>" jars on the
  // classpath. Unzip both into one folder like the official launcher does.
  const nativesDir = path.join(instances.instDir(instId), 'natives');
  fs.rmSync(nativesDir, { recursive: true, force: true });
  fs.mkdirSync(nativesDir, { recursive: true });
  for (const r of resolved) {
    const jar = r.natives?.path || (r.artifact && /:natives-/.test(r.name) ? r.artifact.path : null);
    if (!jar) continue;
    report('Unpacking natives');
    await extractZip(jar, nativesDir);
  }
  fs.rmSync(path.join(nativesDir, 'META-INF'), { recursive: true, force: true });

  // Assets
  const { assetsDir, legacyDir } = await prepareAssets(version, game, report);

  // Arguments
  const cpEntries = [...new Set(resolved.filter((r) => r.artifact).map((r) => r.artifact.path))];
  cpEntries.push(clientJar);
  const classpath = cpEntries.join(path.delimiter);

  const server = (inst.joinServer || '').trim();
  const supportsQuickPlay = JSON.stringify(version.arguments?.game || []).includes('quickPlayMultiplayer');
  const vars = {
    auth_player_name: account.name,
    version_name: version.id,
    game_directory: game,
    assets_root: assetsDir,
    game_assets: legacyDir || assetsDir,
    assets_index_name: version.assetIndex.id,
    auth_uuid: account.uuid,
    auth_access_token: account.mcToken,
    auth_session: `token:${account.mcToken}:${account.uuid}`,
    clientid: opts.msClientId || '',
    auth_xuid: account.xuid || '0',
    user_type: 'msa',
    user_properties: '{}',
    version_type: version.type || 'release',
    natives_directory: nativesDir,
    launcher_name: 'voidscar-launcher',
    launcher_version: '0.1.0',
    classpath,
    classpath_separator: path.delimiter,
    library_directory: libDir,
    resolution_width: opts.resolution?.width || s.game.width,
    resolution_height: opts.resolution?.height || s.game.height,
    quickPlayMultiplayer: server,
  };
  const features = {
    is_demo_user: false,
    has_custom_resolution: true,
    is_quick_play_multiplayer: !!server && supportsQuickPlay,
  };
  const { jvm: jvmArgs, game: gameArgs } = buildArgs(version, vars, features);

  if (server && !supportsQuickPlay) {
    const [host, port = '25565'] = server.split(':');
    gameArgs.push('--server', host, '--port', port);
  }

  // Memory and JVM flags: the instance's own choice, or the global preset
  const memory = Math.max(1024, settingsStore.ramFor(inst, s));
  const ownPreset = inst.jvmPreset && inst.jvmPreset !== 'global';
  const preset = ownPreset ? inst.jvmPreset : s.performance.jvmPreset;
  const customArgs = ownPreset ? (inst.javaArgs || '') : s.performance.customArgs;
  const flags = jvm.flagsFor({ preset, customArgs: preset === 'custom' ? customArgs : '', javaMajor });
  if (flags.errors.length) throw new Error(`Your Java arguments have a problem: ${flags.errors.map((e) => `${e.token}: ${e.message}`).join(' ')}`);
  for (const w of flags.warnings) events.log({ instId, line: `[Voidscar] Java argument ${w.token}: ${w.message}` });
  events.log({ instId, line: `[Voidscar] Java ${javaMajor}, ${Math.round(memory / 102.4) / 10} GB, ${jvm.PRESETS[preset]?.name || preset}` });
  // Voidscar's frame-time meter (Settings, Game): shows how long Voidscar code takes each frame
  const voidscarFlags = s.game.voidscarPerf ? ['-Dvoidscar.perf=true'] : [];
  const args = [`-Xmx${memory}M`, `-Xms${Math.min(memory, 1024)}M`, ...flags.args, ...voidscarFlags, ...jvmArgs, version.mainClass, ...gameArgs];

  report('Starting Minecraft');
  const safeLog = args.map((a) => (a === account.mcToken ? '********' : a));
  events.log({ instId, line: `[Voidscar] ${javaPath} ${safeLog.join(' ')}` });

  // The game runs fully detached from the launcher: closing the launcher never closes Minecraft.
  // Its output goes to a log file, which the launcher follows for the Console tab.
  const logDir = path.join(instances.instDir(instId), 'logs');
  fs.mkdirSync(logDir, { recursive: true });
  const logFile = path.join(logDir, 'game-output.log');
  const fd = fs.openSync(logFile, 'w');
  const child = spawn(javaPath, args, { cwd: game, detached: true, stdio: ['ignore', fd, fd], windowsHide: false });
  fs.closeSync(fd);
  child.unref();
  running.set(instId, child);
  const started = Date.now();
  instances.markLaunched(instId);

  const tail = followLog(logFile, (line) => {
    const clean = line.split(account.mcToken).join('********');
    const server = parseServer(clean);
    if (server) { try { instances.setLastServer(instId, server); } catch {} events.server?.({ instId, server }); }
    events.log({ instId, line: clean });
  });

  child.on('error', (e) => {
    tail.stop();
    running.delete(instId);
    events.exit({ instId, code: -1, error: e.message });
  });
  child.on('exit', (code) => {
    setTimeout(() => {
      tail.stop();
      running.delete(instId);
      try { instances.recordPlay(instId, Date.now() - started); } catch {}
      events.exit({ instId, code });
    }, 400); // let the last log lines arrive
  });

  events.started({ instId });
}

// "Connecting to play.example.net, 25565" -> "play.example.net" (port kept if not default)
function parseServer(line) {
  const m = /Connecting to ([^,\s]+), (\d+)/.exec(line);
  if (!m) return null;
  return m[2] === '25565' ? m[1] : `${m[1]}:${m[2]}`;
}

// Poll a growing text file and emit complete lines.
function followLog(file, onLine) {
  let pos = 0;
  let buf = '';
  const read = () => {
    let size;
    try { size = fs.statSync(file).size; } catch { return; }
    if (size < pos) pos = 0;
    if (size === pos) return;
    const fd = fs.openSync(file, 'r');
    const chunk = Buffer.alloc(size - pos);
    fs.readSync(fd, chunk, 0, chunk.length, pos);
    fs.closeSync(fd);
    pos = size;
    buf += chunk.toString('utf8');
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    for (const l of lines) onLine(l);
  };
  const timer = setInterval(read, 250);
  return { stop() { clearInterval(timer); read(); if (buf) onLine(buf); } };
}

function kill(instId) {
  const c = running.get(instId);
  if (c) c.kill();
}

function runningIds() { return [...running.keys()]; }

module.exports = { launch, kill, runningIds, parseServer, followLog };
