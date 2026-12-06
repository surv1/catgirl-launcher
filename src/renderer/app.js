/* Voidscar Launcher – renderer */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ICONS = { rift: '🌑', crystal: '🔮', sword: '⚔️', pick: '⛏️', flame: '🔥', moon: '🌙', skull: '💀', star: '⭐' };
// Icons from before Voidscar, so older instances still show one.
const OLD_ICONS = { cat: 'rift', heart: 'crystal', fish: 'skull', yarn: 'flame' };
const state = {
  info: null,
  instances: [],
  accounts: { selected: null, accounts: [] },
  running: new Set(),
  launching: new Set(),
  progress: {},
  logs: {},
  consoleInst: null,
  modsInst: null,
  modsTab: 'installed',
  modOffset: 0,
};

/* ---------- helpers ---------- */
function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = `toast ${kind}`;
  t.textContent = msg;
  $('#toasts').append(t);
  setTimeout(() => t.remove(), kind === 'err' ? 7000 : 3500);
}
async function safe(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(okMsg, 'ok'); return r; } catch (e) {
    toast(e.message, 'err');
    if (/Instance not found/i.test(e.message)) setTimeout(() => refreshInstances(), 0); // a stale card: redraw
    return undefined;
  }
}
/* ---------- player heads, drawn from each account's own skin ----------
   The skin comes from Mojang by UUID (cached on this PC, so it's there at once next time); we draw
   the face and its hat layer ourselves, pixel for pixel. */
const faces = new Map(); // uuid → data URL of the face, or a Promise while it loads
function drawFace(dataUrl) {
  return new Promise((resolve) => {
    if (!dataUrl) return resolve('assets/logo.png');
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = 72;
      const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
      x.drawImage(img, 8, 8, 8, 8, 4, 4, 64, 64);     // face
      x.drawImage(img, 40, 8, 8, 8, 0, 0, 72, 72);    // hat layer, a little bigger, like in game
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => resolve('assets/logo.png');
    img.src = dataUrl;
  });
}
function showFace(uuid, url) { faces.set(uuid, url); $$(`img[data-head="${CSS.escape(uuid)}"]`).forEach((el) => { el.src = url; }); }
function head(uuid) {
  if (!uuid) return 'assets/logo.png';
  const f = faces.get(uuid);
  if (typeof f === 'string') return f;
  if (!f) {
    faces.set(uuid, window.voidscar.skins.account(uuid).then((s) => drawFace(s.dataUrl)).then((url) => showFace(uuid, url)).catch(() => faces.delete(uuid)));
  }
  return 'assets/logo.png';
}
window.voidscar.skins.onAccount?.((s) => { if (s?.uuid) drawFace(s.dataUrl).then((url) => showFace(s.uuid, url)); });
function fmtPlay(ms) {
  if (!ms) return 'Never played';
  const h = Math.floor(ms / 3600000), m = Math.round((ms % 3600000) / 60000);
  return h ? `${h}h ${m}m played` : `${m}m played`;
}
function fmtNum(n) { return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(0) + 'k' : String(n); }

/* ---------- navigation ---------- */
function go(page) {
  $$('.page').forEach((p) => p.classList.toggle('active', p.id === `page-${page}`));
  $$('.nav').forEach((n) => n.classList.toggle('active', n.dataset.page === page));
  if (page === 'mods') renderMods();
  if (page === 'console') renderConsole();
  if (page === 'accounts') renderAccounts();
  if (page === 'settings') loadSettings();
  if (page === 'cosmetics') renderCosmetics();
}
document.addEventListener('click', (e) => {
  const nav = e.target.closest('[data-page]');
  if (nav) go(nav.dataset.page);
  const w = e.target.closest('[data-win]');
  if (w) window.voidscar.win[w.dataset.win]();
  const play = e.target.closest('[data-play]');
  if (play) playOrStop(play.dataset.play);
});

$('#navWardrobe').addEventListener('click', () => safe(() => window.voidscar.wardrobe.open()));

/* ---------- data ---------- */
async function refreshInstances() {
  [state.instances, state.tiers] = await Promise.all([
    safe(() => window.voidscar.instances.list()).then((l) => l || []),
    window.voidscar.instances.tiers().catch(() => ({})),
  ]);
  renderHome();
  renderInstances();
  fillInstanceSelects();
}
async function refreshAccounts() {
  state.accounts = (await safe(() => window.voidscar.auth.list())) || { selected: null, accounts: [] };
  const sel = state.accounts.accounts.find((a) => a.uuid === state.accounts.selected);
  $('#accountName').textContent = sel ? (sel.needsLogin ? `${sel.name} · sign in again` : sel.name) : 'Not signed in';
  $('#accountHead').dataset.head = sel?.uuid || '';
  $('#accountHead').src = sel ? head(sel.uuid) : 'assets/logo.png';
  renderHome();
  if ($('#page-accounts').classList.contains('active')) renderAccounts();
}

/* ---------- play buttons + progress ---------- */
function playLabel(id) {
  if (state.running.has(id)) return 'Running';
  if (state.launching.has(id)) return 'Starting…';
  return 'Play';
}
function progressHtml(id) {
  const p = state.progress[id];
  if (!state.launching.has(id) || !p) return '<div class="progress hidden"><div class="bar"></div><span></span></div>';
  const pct = p.total ? Math.round((p.done / p.total) * 100) : null;
  return `<div class="progress ${pct == null ? 'indeterminate' : ''}" style="--p:${pct ?? 0}%"><div class="bar"></div><span>${esc(p.stage)}${pct != null ? ` · ${pct}%` : ''}</span></div>`;
}
function updatePlayUI(id) {
  $$(`[data-play="${CSS.escape(id)}"]`).forEach((b) => {
    b.textContent = playLabel(id);
    b.classList.toggle('running', state.running.has(id));
    b.disabled = state.launching.has(id);
    b.title = state.running.has(id) ? 'Click to force stop' : '';
  });
  $$(`[data-progress="${CSS.escape(id)}"]`).forEach((el) => { el.innerHTML = progressHtml(id); });
  if (id === state.heroId) {
    const p = state.progress[id];
    const el = $('#heroProgress');
    if (state.launching.has(id) && p) {
      const pct = p.total ? Math.round((p.done / p.total) * 100) : null;
      el.classList.remove('hidden');
      el.classList.toggle('indeterminate', pct == null);
      el.style.setProperty('--p', `${pct ?? 0}%`);
      $('span', el).textContent = p.stage + (pct != null ? ` · ${pct}%` : '');
    } else el.classList.add('hidden');
  }
}

async function playOrStop(id) {
  if (state.running.has(id)) {
    if (confirm('Force stop Minecraft? Unsaved progress may be lost.')) window.voidscar.launch.kill(id);
    return;
  }
  if (!state.accounts.selected) { toast('Sign in with your Microsoft account first.', 'err'); go('accounts'); return; }
  state.launching.add(id);
  state.progress[id] = { stage: 'Getting ready', done: 0, total: 0 };
  state.logs[id] = [];
  state.consoleInst = id;
  updatePlayUI(id);
  try {
    await window.voidscar.launch.start(id);
  } catch (e) {
    state.launching.delete(id);
    toast(e.message, 'err');
    pushLog(id, `[Voidscar] Launch failed: ${e.message}`);
    if (/Instance not found/i.test(e.message)) refreshInstances();
  }
  updatePlayUI(id);
}

// Banned by Voidscar staff: the launch is refused; say why and for how long (counting down)
let banTimer = null;
window.voidscar.launch.onBanned(({ name, reason, expiresAt }) => {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  openModal(`<div class="ban-box">
    <h3>Banned from Voidscar</h3>
    <p class="ban-who">${name ? `${esc(name)} can't play through Voidscar right now.` : "This account can't play through Voidscar right now."}</p>
    <div class="ban-row"><span>Reason</span><b>${esc(reason || 'No reason given')}</b></div>
    <div class="ban-row"><span>${expiresAt ? 'Ends' : 'Length'}</span><b>${expiresAt ? esc(new Date(expiresAt).toLocaleString()) : 'Permanent'}</b></div>
    ${expiresAt ? '<div class="ban-row"><span>Time left</span><b id="banLeft"></b></div>' : ''}
    <p class="ban-note">If you think this is a mistake, contact Voidscar staff.</p>
    <div class="actions"><button class="primary" id="banOk">OK</button></div>
  </div>`);
  $('#banOk').addEventListener('click', closeModal);
  clearInterval(banTimer);
  if (expiresAt) {
    const tick = () => {
      const el = $('#banLeft');
      if (!el) { clearInterval(banTimer); return; }
      let s = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
      if (!s) { el.textContent = 'Ended. You can play again.'; clearInterval(banTimer); return; }
      const d = Math.floor(s / 86400); s %= 86400;
      const h = Math.floor(s / 3600); s %= 3600;
      const m = Math.floor(s / 60); s %= 60;
      el.textContent = `${d ? `${d}d ` : ''}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    };
    tick(); banTimer = setInterval(tick, 1000);
  }
});

// (also covers a restart started from inside the game, which the launcher runs by itself)
window.voidscar.launch.onProgress((p) => { if (!state.running.has(p.instId)) state.launching.add(p.instId); state.progress[p.instId] = p; updatePlayUI(p.instId); });
window.voidscar.launch.onStarted(({ instId }) => {
  state.launching.delete(instId);
  state.running.add(instId);
  updatePlayUI(instId);
  toast('Minecraft is starting.', 'ok');
  refreshInstances();
});
window.voidscar.launch.onExit(({ instId, code, error }) => {
  state.launching.delete(instId);
  state.running.delete(instId);
  updatePlayUI(instId);
  if (error) toast(`Couldn't start Java: ${error}`, 'err');
  else if (code !== 0 && code !== null) { toast(`Minecraft closed with an error (code ${code}). Check the Console.`, 'err'); }
  refreshInstances();
});
window.voidscar.launch.onLog(({ instId, line }) => pushLog(instId, line));

function pushLog(id, line) {
  const log = (state.logs[id] ||= []);
  log.push(line);
  if (log.length > 5000) log.splice(0, log.length - 5000);
  if (state.consoleInst === id && $('#page-console').classList.contains('active')) appendConsoleLine(line);
}

/* ---------- home ---------- */
function renderHome() {
  const acc = state.accounts.accounts.find((a) => a.uuid === state.accounts.selected);
  const hero = [...state.instances].sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0))[0];
  state.heroId = hero?.id || null;
  const play = $('#heroPlay');
  $('#heroName').textContent = acc ? `Hi, ${acc.name}!` : 'Welcome!';
  if (hero) {
    $('#heroPill').textContent = hero.lastPlayed ? 'Continue playing' : 'Ready to play';
    $('#heroTagline').textContent = hero.name;
    $('#heroMeta').innerHTML = `<span class="tag">${esc(hero.mcVersion)}</span><span class="tag">${hero.loader === 'fabric' ? 'Fabric' : 'Vanilla'}</span>${hero.joinServer ? `<span class="muted">joins ${esc(hero.joinServer)}</span>` : ''}<span class="muted">${fmtPlay(hero.playTimeMs)}</span>`;
    play.dataset.play = hero.id;
    updatePlayUI(hero.id);
    renderHeroServer(hero);
  } else {
    renderHeroServer(null);
    $('#heroPill').textContent = 'Voidscar Launcher';
    $('#heroTagline').textContent = 'Create an instance to start playing any Minecraft version.';
    $('#heroMeta').innerHTML = '';
    delete play.dataset.play;
    play.textContent = 'New instance';
    play.disabled = false;
    play.classList.remove('running');
    $('#heroProgress').classList.add('hidden');
  }

  const rest = state.instances.filter((i) => i.id !== state.heroId).slice(0, 4);
  $('#recentInstances').innerHTML = rest.length
    ? rest.map(instanceCard).join('')
    : `<div class="empty">${hero ? 'Make more instances for other versions or modpacks.' : 'No instances yet.'} <button class="link" id="emptyNew">Create one</button></div>`;
}
$('#heroPlay').addEventListener('click', () => { if (!state.heroId) instanceModal(); });

// The big picture on the home screen shows the last server you played on (its real icon,
// MOTD and player count). Without a server it shows the Voidscar rift.
const pingCache = new Map();
async function renderHeroServer(inst) {
  const art = $('.hero-art');
  const motd = $('#heroMotd');
  const address = inst && (inst.lastServer || inst.joinServer);
  if (!address) {
    art.className = 'hero-art';
    art.innerHTML = '';
    motd.classList.add('hidden');
    return;
  }
  const key = address.toLowerCase();
  let entry = pingCache.get(key);
  if (!entry || Date.now() - entry.at > 60000) {
    entry = { at: Date.now(), promise: window.voidscar.ping(address).catch(() => null) };
    pingCache.set(key, entry);
  }
  const info = await entry.promise;
  if (state.heroId !== inst.id) return; // hero changed while waiting
  art.className = 'hero-art server';
  const online = info && info.online != null;
  art.innerHTML = `<img src="${info?.favicon || 'assets/logo.png'}" alt="" />
    <span class="online ${online ? '' : 'off'}">${online ? `● ${info.online}/${info.max} online` : 'Offline'}</span>`;
  motd.textContent = `${address}${info?.motd ? `\n${info.motd}` : ''}`;
  motd.classList.remove('hidden');
}
window.voidscar.launch.onServer(({ instId, server }) => {
  const inst = state.instances.find((i) => i.id === instId);
  if (inst) { inst.lastServer = server; if (state.heroId === instId) renderHeroServer(inst); }
});
document.addEventListener('click', (e) => {
  if (e.target.id === 'emptyNew') instanceModal();
  const ed = e.target.closest('[data-edit]');
  if (ed) openInspector(ed.dataset.edit);
});

/* ---------- instances (cards + Inspector live in instances.js) ---------- */
$('#newInstanceBtn').addEventListener('click', () => instanceModal());

function openModal(html) {
  $('#modal .modal').classList.remove('wide');
  $('#modalBody').innerHTML = html;
  $('#modal').classList.remove('hidden');
}
function closeModal() {
  $('#modal').classList.add('hidden');
  $('#modalBody').innerHTML = '';
  if (state.loginPending) { window.voidscar.auth.cancel(); state.loginPending = false; }
}
$('#modalClose').addEventListener('click', closeModal);
$('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').classList.contains('hidden')) closeModal(); });

async function instanceModal(existing = null) {
  const editing = !!existing;
  const inst = existing || { name: '', mcVersion: '', loader: 'fabric', loaderVersion: null, joinServer: '', icon: 'rift' };
  openModal(`
    <h3>${editing ? 'Edit instance' : 'New instance'}</h3>
    ${editing ? '' : '<button class="ghost" id="iPack" style="width:100%;margin:-4px 0 16px">📦 Install a modpack instead</button>'}
    <div class="field"><label>Name</label><input id="iName" value="${esc(inst.name)}" placeholder="My survival world" maxlength="40" /></div>
    <div class="field"><label>Icon</label><div class="seg" id="iIcon">${Object.entries(ICONS).map(([k, v]) => `<button data-v="${k}" class="${(OLD_ICONS[inst.icon] || inst.icon) === k ? 'on' : ''}">${v}</button>`).join('')}</div></div>
    <div class="field"><label>Minecraft version</label><select id="iVersion"><option>Loading…</option></select></div>
    <div class="field"><label>Mod loader</label><div class="seg" id="iLoader">
      <button data-v="vanilla" class="${inst.loader === 'vanilla' ? 'on' : ''}">Vanilla</button>
      <button data-v="fabric" class="${inst.loader === 'fabric' ? 'on' : ''}">Fabric</button></div></div>
    <div class="field ${inst.loader === 'fabric' ? '' : 'hidden'}" id="iLoaderVerWrap"><label>Fabric loader <small>Latest stable is picked automatically</small></label><select id="iLoaderVer"><option value="">Latest stable</option></select></div>
    <div class="field"><label>Join a server on launch <small>Optional, e.g. play.example.net</small></label><input id="iServer" value="${esc(inst.joinServer)}" /></div>
    <div class="field"><label class="check"><input type="checkbox" id="iShare" ${inst.shareSettings === false ? '' : 'checked'} /> Use my shared Minecraft settings</label></div>
    ${editing ? '' : '<p class="muted small-note">Memory and Java flags come from Settings › Performance. Give this instance its own in Inspect › FPS &amp; JVM.</p>'}
    <div class="actions">
      <span class="spacer" style="flex:1"></span>
      <button class="primary" id="iSave">${editing ? 'Save' : 'Create'}</button>
    </div>`);

  $('#iPack')?.addEventListener('click', modpackModal);
  let loader = inst.loader, icon = inst.icon;
  $$('#iIcon button').forEach((b) => b.addEventListener('click', () => { icon = b.dataset.v; $$('#iIcon button').forEach((x) => x.classList.toggle('on', x === b)); }));
  $$('#iLoader button').forEach((b) => b.addEventListener('click', () => {
    loader = b.dataset.v;
    $$('#iLoader button').forEach((x) => x.classList.toggle('on', x === b));
    $('#iLoaderVerWrap').classList.toggle('hidden', loader !== 'fabric');
    loadLoaders();
  }));

  const loadLoaders = async () => {
    const sel = $('#iLoaderVer');
    if (!sel || loader !== 'fabric') return;
    sel.innerHTML = '<option value="">Latest stable</option>';
    const list = await safe(() => window.voidscar.versions.fabric($('#iVersion').value));
    if (!list) return;
    if (!list.length) { sel.innerHTML = '<option value="">Fabric doesn\'t support this version</option>'; return; }
    sel.innerHTML += list.slice(0, 40).map((l) => `<option value="${esc(l.version)}" ${l.version === inst.loaderVersion ? 'selected' : ''}>${esc(l.version)}${l.stable ? '' : ' (beta)'}</option>`).join('');
  };

  const versions = await safe(() => window.voidscar.versions.list());
  if (!$('#iVersion')) return;
  if (versions) {
    const ids = versions.versions.map((v) => v.id);
    if (inst.mcVersion && !ids.includes(inst.mcVersion)) ids.unshift(inst.mcVersion);
    $('#iVersion').innerHTML = ids.map((id) => `<option ${id === (inst.mcVersion || versions.latest.release) ? 'selected' : ''}>${esc(id)}</option>`).join('');
  } else {
    $('#iVersion').innerHTML = inst.mcVersion ? `<option>${esc(inst.mcVersion)}</option>` : '<option value="">Offline: can\'t load versions</option>';
  }
  $('#iVersion').addEventListener('change', loadLoaders);
  loadLoaders();

  $('#iSave').addEventListener('click', async () => {
    const data = {
      name: $('#iName').value.trim(),
      mcVersion: $('#iVersion').value,
      loader,
      loaderVersion: loader === 'fabric' ? $('#iLoaderVer').value || null : null,
      icon,
      shareSettings: $('#iShare').checked,
    };
    data.joinServer = $('#iServer').value.trim();
    if (!data.name) return toast('Give your instance a name.', 'err');
    if (!data.mcVersion) return toast('Pick a Minecraft version.', 'err');
    const versionChanged = editing && (data.mcVersion !== inst.mcVersion || data.loader !== inst.loader);
    const r = editing ? await safe(() => window.voidscar.instances.update(inst.id, data), 'Saved') : await safe(() => window.voidscar.instances.create(data), 'Instance created');
    if (!r) return;
    closeModal();
    await refreshInstances();
    if (editing && typeof inspector !== 'undefined' && inspector.id === inst.id) renderInspector();
    if (versionChanged && data.loader === 'fabric') migrateMods(r);
  });
}

// After a version change, swap every Modrinth mod for the build made for the new version.
async function migrateMods(inst) {
  const mods = (await safe(() => window.voidscar.mods.list(inst.id))) || [];
  if (!mods.some((m) => m.projectId)) return;
  toast(`Updating ${inst.name}'s mods for Minecraft ${inst.mcVersion}…`);
  const r = await safe(() => window.voidscar.mods.migrate(inst.id));
  if (!r) return;
  const parts = [];
  if (r.updated.length) parts.push(`${r.updated.length} updated`);
  if (r.unchanged.length) parts.push(`${r.unchanged.length} already fine`);
  if (r.disabled.length) parts.push(`${r.disabled.length} disabled (no ${inst.mcVersion} version yet: ${r.disabled.join(', ')})`);
  toast(`Mods for ${inst.mcVersion}: ${parts.join(', ')}`, r.disabled.length ? '' : 'ok');
  if ($('#page-mods').classList.contains('active')) renderMods();
}

/* ---------- modpacks ---------- */
let packSearchId = 0;
async function modpackModal() {
  openModal(`
    <h3>Install a modpack</h3>
    <p class="muted" style="margin:-8px 0 12px">Fabric modpacks from Modrinth. Every mod comes in the exact version the pack was made for.</p>
    <input id="packSearch" class="search" placeholder="Search modpacks… (Fabulously Optimized, Cobblemon, Simply Optimized)" />
    <div class="pack-list" id="packResults"><div class="empty"><span class="spinner"></span>Loading…</div></div>`);
  $('#modal .modal').classList.add('wide');
  let timer = null;
  const run = async () => {
    const q = $('#packSearch')?.value.trim() || '';
    const myId = ++packSearchId;
    const r = await safe(() => window.voidscar.packs.search(q, 0));
    if (myId !== packSearchId || !$('#packResults')) return;
    if (!r) { $('#packResults').innerHTML = '<div class="empty">Couldn\'t reach Modrinth.</div>'; return; }
    $('#packResults').innerHTML = r.hits.map((h) => `
      <div class="mod">
        ${h.icon ? `<img src="${esc(h.icon)}" alt="" loading="lazy" />` : '<div class="ph"></div>'}
        <div class="info"><b>${esc(h.title)}</b><small>${esc(h.description)}</small><small>by ${esc(h.author)} · ${fmtNum(h.downloads)} downloads${h.versions.length ? ` · MC ${esc(h.versions[h.versions.length - 1])}` : ''}</small></div>
        <button class="primary small" data-pack="${esc(h.id)}">Install</button>
      </div>`).join('') || '<div class="empty">No modpacks found.</div>';
  };
  $('#packSearch').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 300); });
  $('#packResults').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pack]');
    if (!b) return;
    $$('[data-pack]').forEach((x) => { x.disabled = true; });
    b.innerHTML = '<span class="spinner"></span>Starting';
    state.packBtn = b;
    const inst = await safe(() => window.voidscar.packs.install(b.dataset.pack));
    state.packBtn = null;
    if (inst) {
      closeModal();
      toast(`${inst.name} is installed. Press Play!`, 'ok');
      refreshInstances();
    } else {
      $$('[data-pack]').forEach((x) => { x.disabled = false; });
      b.textContent = 'Install';
    }
  });
  run();
}
window.voidscar.packs.onProgress(({ stage, done, total }) => {
  if (!state.packBtn) return;
  state.packBtn.innerHTML = `<span class="spinner"></span>${esc(stage)}${total ? ` ${Math.round((done / total) * 100)}%` : ''}`;
});

/* ---------- mods ---------- */
function fillInstanceSelects() {
  const opts = state.instances.map((i) => `<option value="${esc(i.id)}">${esc(i.name)} (${esc(i.mcVersion)}${i.loader === 'fabric' ? ' Fabric' : ''})</option>`).join('');
  for (const [sel, key] of [['#modsInstance', 'modsInst'], ['#consoleInstance', 'consoleInst']]) {
    $(sel).innerHTML = opts;
    if (!state[key] || !state.instances.some((i) => i.id === state[key])) state[key] = state.instances[0]?.id || null;
    $(sel).value = state[key] || '';
  }
}
$('#modsInstance').addEventListener('change', (e) => { state.modsInst = e.target.value; renderMods(); });
$$('.tab').forEach((t) => t.addEventListener('click', () => {
  state.modsTab = t.dataset.tab;
  $$('.tab').forEach((x) => x.classList.toggle('active', x === t));
  renderMods();
}));

async function renderMods() {
  const inst = state.instances.find((i) => i.id === state.modsInst);
  const browse = state.modsTab === 'browse';
  $('#modsInstalled').classList.toggle('hidden', browse);
  $('#modsBrowse').classList.toggle('hidden', !browse);
  if (!inst) { $('#modsInstalled').innerHTML = '<div class="empty">Create an instance first.</div>'; return; }
  if (inst.loader === 'vanilla') {
    const msg = '<div class="empty">This instance is Vanilla. Switch it to Fabric (✎ on the instance) to use mods.</div>';
    $('#modsInstalled').innerHTML = msg; $('#modResults').innerHTML = msg; return;
  }
  if (browse) return searchMods(true);
  const list = (await safe(() => window.voidscar.mods.list(inst.id))) || [];
  $('#modsInstalled').innerHTML = list.length ? list.map((m) => `
    <div class="mod ${m.enabled ? '' : 'disabled'}">
      <div class="ph"></div>
      <div class="info"><b>${esc(m.title)}</b><small>${esc(m.version || m.file)}</small></div>
      <button class="ghost small" data-toggle="${esc(m.file)}">${m.enabled ? 'Disable' : 'Enable'}</button>
      <button class="danger small" data-rmmod="${esc(m.file)}">Remove</button>
    </div>`).join('') : '<div class="empty">No mods installed. Find some under Browse Modrinth.</div>';
}
document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-toggle]');
  if (t) { await safe(() => window.voidscar.mods.toggle(state.modsInst, t.dataset.toggle)); renderMods(); }
  const r = e.target.closest('[data-rmmod]');
  if (r) { await safe(() => window.voidscar.mods.remove(state.modsInst, r.dataset.rmmod), 'Mod removed'); renderMods(); }
  const ins = e.target.closest('[data-install]');
  if (ins) {
    ins.disabled = true; ins.innerHTML = '<span class="spinner"></span>Installing';
    const got = await safe(() => window.voidscar.mods.install(state.modsInst, ins.dataset.install));
    if (got) { ins.textContent = 'Installed'; toast(got.length > 1 ? `Installed ${got.join(', ')}` : 'Installed', 'ok'); }
    else { ins.disabled = false; ins.textContent = 'Install'; }
  }
});

let searchTimer = null;
$('#modSearch').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => searchMods(true), 300); });
$('#modSearch').addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(searchTimer); searchMods(true); } });
$('#modMore').addEventListener('click', () => searchMods(false));

let modSearchId = 0;
async function searchMods(reset) {
  const myId = ++modSearchId; // only the newest search may show its results
  if (reset) { state.modOffset = 0; $('#modResults').innerHTML = '<div class="empty"><span class="spinner"></span>Searching Modrinth…</div>'; }
  const q = $('#modSearch').value.trim();
  const r = await safe(() => window.voidscar.mods.search(state.modsInst, q, state.modOffset));
  if (myId !== modSearchId) return; // a newer search started while this one was loading
  if (!r) { $('#modResults').innerHTML = '<div class="empty">Couldn\'t reach Modrinth.</div>'; return; }
  const html = r.hits.map((h) => `
    <div class="mod">
      ${h.icon ? `<img src="${esc(h.icon)}" alt="" loading="lazy" />` : '<div class="ph"></div>'}
      <div class="info"><b>${esc(h.title)}</b><small>${esc(h.description)}</small><small>by ${esc(h.author)} · ${fmtNum(h.downloads)} downloads</small></div>
      <button class="${h.installed ? 'ghost' : 'primary'} small" data-install="${esc(h.id)}" ${h.installed ? 'disabled' : ''}>${h.installed ? 'Installed' : 'Install'}</button>
    </div>`).join('');
  if (reset) $('#modResults').innerHTML = html || '<div class="empty">No mods found for this version.</div>';
  else $('#modResults').insertAdjacentHTML('beforeend', html);
  state.modOffset += r.hits.length;
  $('#modMore').classList.toggle('hidden', state.modOffset >= r.total);
}

/* ---------- console ---------- */
function lineClass(l) { return l.startsWith('[Voidscar]') ? 'brand' : /\b(ERROR|FATAL|Exception)\b/.test(l) ? 'err' : /\bWARN\b/.test(l) ? 'warn' : ''; }
function appendConsoleLine(line) {
  const out = $('#consoleOut');
  const atBottom = out.scrollHeight - out.scrollTop - out.clientHeight < 40;
  const span = document.createElement('span');
  span.className = lineClass(line);
  span.textContent = line + '\n';
  out.append(span);
  if (atBottom) out.scrollTop = out.scrollHeight;
}
function renderConsole() {
  $('#consoleInstance').value = state.consoleInst || '';
  const out = $('#consoleOut');
  out.innerHTML = '';
  const lines = state.logs[state.consoleInst] || [];
  if (!lines.length) out.textContent = 'Nothing here yet. Launch the instance and its log appears here.';
  else for (const l of lines) appendConsoleLine(l);
  out.scrollTop = out.scrollHeight;
}
$('#consoleInstance').addEventListener('change', (e) => { state.consoleInst = e.target.value; renderConsole(); });
$('#consoleCopy').addEventListener('click', () => safe(() => window.voidscar.copy((state.logs[state.consoleInst] || []).join('\n')), 'Log copied'));
$('#consoleKill').addEventListener('click', () => { if (state.running.has(state.consoleInst)) window.voidscar.launch.kill(state.consoleInst); else toast('That instance isn\'t running.'); });

/* ---------- accounts ---------- */
function renderAccounts() {
  const { accounts, selected } = state.accounts;
  $('#accountList').innerHTML = accounts.length ? accounts.map((a) => `
    <div class="account ${a.uuid === selected ? 'selected' : ''}">
      <img src="${head(a.uuid)}" data-head="${esc(a.uuid)}" alt="" />
      <div class="info"><b>${esc(a.name)}</b><br /><small>${a.needsLogin ? 'Sign-in needs refreshing' : esc(a.uuid)}</small></div>
      ${a.needsLogin ? '<button class="primary small" data-relogin>Sign in again</button>' : ''}
      ${a.uuid === selected ? '<span class="tag">Active</span>' : `<button class="ghost small" data-useacc="${esc(a.uuid)}">Use</button>`}
      <button class="danger small" data-rmacc="${esc(a.uuid)}">Remove</button>
    </div>`).join('') : '<div class="empty">No accounts yet. Add your Microsoft account to play.</div>';
}
document.addEventListener('click', async (e) => {
  const u = e.target.closest('[data-useacc]');
  if (u) { await safe(() => window.voidscar.auth.select(u.dataset.useacc)); refreshAccounts(); }
  if (e.target.closest('[data-relogin]')) addAccount();
  const r = e.target.closest('[data-rmacc]');
  if (r && confirm('Remove this account from the launcher?')) { await safe(() => window.voidscar.auth.remove(r.dataset.rmacc)); refreshAccounts(); }
});

$('#addAccountBtn').addEventListener('click', addAccount);
async function addAccount() {
  openModal('<h3>Sign in with Microsoft</h3><p class="muted"><span class="spinner"></span>Getting a login code…</p>');
  const d = await safe(() => window.voidscar.auth.start());
  if (!d) { closeModal(); return; }
  openModal(`
    <h3>Sign in with Microsoft</h3>
    <p class="muted">Open <b>${esc(d.verificationUri)}</b> and enter this code:</p>
    <div class="code-box">${esc(d.userCode)}</div>
    <div class="actions" style="justify-content:center">
      <button class="ghost" id="copyCode">Copy code</button>
      <button class="primary" id="openLink">Open login page</button>
    </div>
    <p class="muted" style="text-align:center;margin-top:18px"><span class="spinner"></span>Waiting for you to finish signing in…</p>`);
  $('#copyCode').addEventListener('click', () => safe(() => window.voidscar.copy(d.userCode), 'Code copied'));
  $('#openLink').addEventListener('click', () => { window.voidscar.copy(d.userCode); window.voidscar.openExternal(d.verificationUri); });
  state.loginPending = true;
  try {
    const acc = await window.voidscar.auth.poll({ deviceCode: d.deviceCode, interval: d.interval });
    state.loginPending = false;
    closeModal();
    toast(`Welcome, ${acc.name}.`, 'ok');
    refreshAccounts();
  } catch (e) {
    if (state.loginPending) { state.loginPending = false; closeModal(); toast(e.message, 'err'); }
  }
}

window.voidscar.mods.onFixed((r) => {
  const parts = [];
  if (r.updated.length) parts.push(`updated ${r.updated.length} mod${r.updated.length > 1 ? 's' : ''}`);
  if (r.disabled.length) parts.push(`turned off ${r.disabled.length} that can't run on this version (see Console)`);
  toast(`Mods checked: ${parts.join(', ')}.`, 'ok');
  if ($('#page-mods').classList.contains('active')) renderMods();
});

/* ---------- updates ---------- */
function showUpdate(u) {
  if (!u) return;
  const text = {
    checking: 'Checking for updates…',
    latest: "You're on the latest version.",
    downloading: `Downloading v${u.version || ''}${u.percent ? ` · ${u.percent}%` : ''}…`,
    ready: `v${u.version} is ready to install.`,
    error: `Update check failed: ${u.message || ''}`,
  }[u.state] || '';
  $('#updateText').textContent = text;
  $('#updateBanner').classList.toggle('hidden', u.state !== 'ready');
  if (u.state === 'ready') $('#updateBannerText').textContent = `Voidscar Launcher v${u.version} is ready`;
}
window.voidscar.update.onStatus(showUpdate);
$('#updateRestart').addEventListener('click', () => window.voidscar.update.install());
$('#checkUpdates').addEventListener('click', () => safe(() => window.voidscar.update.check()));

/* ---------- boot ---------- */
$('#accountHead').addEventListener('error', (e) => { e.target.src = 'assets/logo.png'; });
// runs once settings.js and instances.js have loaded too
document.addEventListener('DOMContentLoaded', async function boot() {
  state.info = await safe(() => window.voidscar.info());
  await loadSettings(); // settings.js: applies the theme and backdrop too
  showUpdate(state.info?.update);
  for (const id of state.info?.running || []) state.running.add(id);
  await Promise.all([refreshInstances(), refreshAccounts()]);
  if (!state.accounts.accounts.length) setTimeout(() => toast('Add your Microsoft account to start playing.'), 600);
});

/* Eco Mode: main says when a game is running with Eco Mode on */
window.voidscar.onEco(({ on, playing }) => {
  document.body.classList.toggle('eco', !!on);
  document.body.classList.toggle('playing', !!playing);
  // the 3D stage stops whenever Minecraft runs, Eco Mode or not
  window.dispatchEvent(new CustomEvent('voidscar:eco', { detail: !!(on || playing) }));
});

// ------------------------------------------------------------------ Voidscar Admin
// Opened with Ctrl+Shift+A or three quick clicks on the logo. Nothing admin-related is in the page
// until then; the session lives in the main process.
(() => {
  const overlay = document.getElementById('adminOverlay'), root = document.getElementById('adminRoot');
  let mounted = null;
  async function open() {
    if (!overlay.classList.contains('hidden')) return;
    let signedIn = false;
    try { signedIn = (await window.voidscar.admin.status()).signedIn; } catch { /* not signed in */ }
    overlay.classList.remove('hidden');
    mounted = window.VoidscarAdmin.mount(root, window.voidscar.admin, { signedIn, onClose: close });
  }
  function close() {
    if (mounted) mounted.destroy();
    mounted = null;
    overlay.classList.add('hidden');
  }
  window.voidscarAdminOpen = open;
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'A' || e.key === 'a')) { e.preventDefault(); overlay.classList.contains('hidden') ? open() : close(); }
    else if (e.key === 'Escape' && !overlay.classList.contains('hidden') && !document.querySelector('.vsa-pop')) close();
  });
  const logo = document.querySelector('.brand-logo');
  let clicks = [];
  logo?.addEventListener('click', () => {
    const now = Date.now();
    clicks = clicks.filter((t) => now - t < 700).concat(now);
    if (clicks.length >= 3) { clicks = []; open(); }
  });
})();
