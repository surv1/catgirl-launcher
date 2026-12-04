/* Voidscar Launcher – Instances: art cards and the Instance Inspector
   (Overview, Mods, Shaders & Packs, Worlds, FPS & JVM). */

const ARTS = [
  { id: 'crystal', name: 'Amethyst Crystal', url: 'assets/voidscar-crystal.jpg' },
  { id: 'abyssal-rift', name: 'Abyssal Rift', url: 'assets/bg/abyssal-rift.svg' },
  { id: 'obsidian-grid', name: 'Obsidian Grid', url: 'assets/bg/obsidian-grid.svg' },
  { id: 'crimson-eclipse', name: 'Crimson Eclipse', url: 'assets/bg/crimson-eclipse.svg' },
];
const artUrl = (inst) => (ARTS.find((a) => a.id === inst.art) || ARTS[0]).url;
const TIER_ICON = { ultra: '⚡', boosted: '▲', stock: '•', vanilla: '◇' };
const fmtSize = (b) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : b >= 1048576 ? `${(b / 1048576).toFixed(b < 10485760 ? 1 : 0)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
function fmtAgo(ms) {
  if (!ms) return 'Never';
  const d = (Date.now() - ms) / 1000;
  if (d < 60) return 'Just now';
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  if (d < 86400 * 30) return `${Math.round(d / 86400)} days ago`;
  return new Date(ms).toLocaleDateString();
}
function tierPill(inst) {
  const t = state.tiers?.[inst.id];
  if (!t || t.id === 'vanilla') return '';
  const title = t.id === 'vanilla' ? 'Vanilla: no mods' : `${t.on}/${t.total} Voidscar FPS mods on`;
  return `<span class="pill tier ${t.id}" title="${esc(title)}">${TIER_ICON[t.id] || ''} ${esc(t.label)}</span>`;
}
function iconHtml(inst) {
  return inst.iconUrl ? `<img src="${esc(inst.iconUrl)}" alt="" />` : ICONS[OLD_ICONS[inst.icon] || inst.icon] || ICONS.rift;
}

/* ---------------- cards ---------------- */
function instanceCard(inst) {
  return `<div class="icard" data-inst="${esc(inst.id)}">
    <div class="icard-art" style="background-image:url('${artUrl(inst)}')">
      <div class="icard-pills"><span class="pill mc">${esc(inst.mcVersion)}</span><span class="pill ${inst.loader === 'fabric' ? 'fabric' : 'vanilla'}">${inst.loader === 'fabric' ? 'Fabric' : 'Vanilla'}</span></div>
      ${tierPill(inst)}
      <div class="inst-icon ${inst.featured ? 'featured' : ''}">${iconHtml(inst)}</div>
    </div>
    <div class="icard-body">
      <h3 title="${esc(inst.name)}">${esc(inst.name)}</h3>
      <div class="icard-meta"><span>⏱ ${fmtPlay(inst.playTimeMs)}</span><span>${inst.lastPlayed ? fmtAgo(inst.lastPlayed) : 'New'}</span></div>
      ${inst.joinServer ? `<div class="icard-meta"><span class="muted">joins ${esc(inst.joinServer)}</span></div>` : ''}
      <div data-progress="${esc(inst.id)}">${progressHtml(inst.id)}</div>
      <div class="card-actions">
        <button class="primary" data-play="${esc(inst.id)}">${playLabel(inst.id)}</button>
        <button class="ghost" data-edit="${esc(inst.id)}" title="Inspect">Inspect</button>
      </div>
    </div>
  </div>`;
}

function renderInstances() {
  if (inspector.id && !state.instances.some((i) => i.id === inspector.id)) closeInspector();
  $('#instanceGrid').innerHTML = state.instances.length ? state.instances.map(instanceCard).join('')
    : '<div class="empty">No instances yet. <button class="link" id="emptyNew">Create one</button></div>';
  const n = state.instances.length, hours = state.instances.reduce((s, i) => s + (i.playTimeMs || 0), 0);
  $('#instSummary').textContent = n ? `${n} instance${n === 1 ? '' : 's'} · ${fmtPlay(hours)}` : '';
  if (inspector.id) renderInspectorHead();
}

/* ---------------- Inspector ---------------- */
const inspector = { id: null, tab: 'overview', packKind: 'shaderpacks', packOffset: 0 };
const TABS = [['overview', 'Overview'], ['mods', 'Mods'], ['packs', 'Shaders & Packs'], ['worlds', 'Worlds'], ['fps', 'FPS & JVM']];
const curInst = () => state.instances.find((i) => i.id === inspector.id);

function openInspector(id, tab = 'overview') {
  inspector.id = id; inspector.tab = tab;
  go('instances');
  $('#instList').classList.add('hidden');
  $('#inspector').classList.remove('hidden');
  renderInspector();
}
function closeInspector() {
  inspector.id = null;
  $('#inspector').classList.add('hidden');
  $('#instList').classList.remove('hidden');
}

function renderInspectorHead() {
  const inst = curInst();
  if (!inst) return;
  $('#inspHead').innerHTML = `
    <div class="insp-art" style="background-image:url('${artUrl(inst)}')"></div>
    <button class="ghost small insp-back" id="inspBack">← All instances</button>
    <div class="insp-id">
      <div class="inst-icon big ${inst.featured ? 'featured' : ''}">${iconHtml(inst)}</div>
      <div><h2>${esc(inst.name)}</h2>
        <div class="icard-pills"><span class="pill mc">Minecraft ${esc(inst.mcVersion)}</span><span class="pill ${inst.loader === 'fabric' ? 'fabric' : 'vanilla'}">${inst.loader === 'fabric' ? `Fabric${inst.loaderVersion ? ' ' + esc(inst.loaderVersion) : ''}` : 'Vanilla'}</span>${tierPill(inst)}<span class="pill">⏱ ${fmtPlay(inst.playTimeMs)}</span></div></div>
    </div>
    <div class="insp-play"><div data-progress="${esc(inst.id)}">${progressHtml(inst.id)}</div><button class="primary big" data-play="${esc(inst.id)}">${playLabel(inst.id)}</button></div>`;
  $('#inspTabs').innerHTML = TABS.map(([id, label]) => `<button data-itab="${id}" class="${inspector.tab === id ? 'on' : ''}">${label}</button>`).join('');
  updatePlayUI(inst.id);
}

async function renderInspector() {
  const inst = curInst();
  if (!inst) return closeInspector();
  renderInspectorHead();
  const body = $('#inspBody');
  body.dataset.tab = inspector.tab;
  const tab = inspector.tab;
  body.innerHTML = '<div class="empty"><span class="spinner"></span>Loading…</div>';
  const html = await ({ overview: overviewHtml, mods: modsHtml, packs: packsHtml, worlds: worldsHtml, fps: fpsHtml }[tab])(inst);
  if (inspector.tab !== tab || inspector.id !== inst.id) return; // switched while loading
  body.innerHTML = html;
  if (tab === 'packs') searchPacks(true);
  if (tab === 'fps') { instRam(); instArgsCheck(); }
}

const ibox = (title, inner, extra = '') => `<div class="ibox ${extra}"><h3>${title}</h3>${inner}</div>`;

/* ---- Overview */
async function overviewHtml(inst) {
  const [worlds, mods] = await Promise.all([
    window.voidscar.inspector.worlds(inst.id).catch(() => []),
    inst.loader === 'fabric' ? window.voidscar.mods.list(inst.id).catch(() => []) : [],
  ]);
  const stats = [['Played', fmtPlay(inst.playTimeMs)], ['Last played', fmtAgo(inst.lastPlayed)], ['Worlds', worlds.length], ['Mods', inst.loader === 'fabric' ? `${mods.filter((m) => m.enabled).length}/${mods.length}` : '—'], ['Created', inst.created ? new Date(inst.created).toLocaleDateString() : '—']];
  return `<div class="stats-row">${stats.map(([k, v]) => `<div class="stat"><small>${k}</small><b class="num">${esc(String(v))}</b></div>`).join('')}</div>
  <div class="igrid">
    ${ibox('Details', `
      <div class="field"><label>Name</label><input id="ovName" value="${esc(inst.name)}" maxlength="40" /></div>
      <div class="field"><label>Icon</label><div class="seg" id="ovIcon">${Object.entries(ICONS).map(([k, v]) => `<button data-v="${k}" class="${(OLD_ICONS[inst.icon] || inst.icon) === k ? 'on' : ''}">${v}</button>`).join('')}</div></div>
      <div class="field"><label>Join a server on launch <small>Optional</small></label><input id="ovServer" value="${esc(inst.joinServer || '')}" placeholder="play.example.net" /></div>
      <label class="check"><input type="checkbox" id="ovShare" ${inst.shareSettings === false ? '' : 'checked'} /> Use the shared settings (Settings › Game &amp; Global Sync)</label>`)}
    ${ibox('Card art', `<div class="art-grid">${ARTS.map((a) => `<button class="art-tile ${(inst.art || 'crystal') === a.id ? 'on' : ''}" data-art="${a.id}" style="background-image:url('${a.url}')"><span>${a.name}</span></button>`).join('')}</div>`)}
    ${ibox('Version', `<p class="muted">Minecraft <b>${esc(inst.mcVersion)}</b> · ${inst.loader === 'fabric' ? `Fabric ${esc(inst.loaderVersion || '(latest stable)')}` : 'Vanilla'}</p>
      <p class="muted small-note">Changing the version updates every Modrinth mod to its build for the new version.</p>
      <button class="ghost" id="ovVersion">Change version or loader…</button>`)}
    ${ibox('Files', `<div class="btn-row"><button class="ghost" data-folder="">Instance folder</button><button class="ghost" data-folder="screenshots">Screenshots</button><button class="ghost" data-folder="saves">Worlds</button></div>
      <div class="danger-zone"><div><b>Delete this instance</b><small class="muted">Removes its worlds, mods and settings. Can't be undone.</small></div><button class="danger" id="ovDelete">Delete</button></div>`)}
  </div>`;
}

/* ---- Mods */
async function modsHtml(inst) {
  if (inst.loader !== 'fabric') return `<div class="empty">This instance is Vanilla. <button class="link" id="ovVersion">Switch it to Fabric</button> to use mods.</div>`;
  const [list, fps, guard] = await Promise.all([
    window.voidscar.mods.list(inst.id).catch(() => []),
    window.voidscar.fps.status(inst.id).catch(() => null),
    window.voidscar.inspector.guard(inst.id).catch(() => null),
  ]);
  const problems = guard ? [...guard.missing.map((m) => `<div class="note bad"><b>${esc(m.id)}</b> is missing: ${esc(m.neededBy.join(', '))} need${m.neededBy.length === 1 ? 's' : ''} it.</div>`), ...guard.breaks.map((b) => `<div class="note bad"><b>${esc(b.a)}</b> and <b>${esc(b.b)}</b> can't run together.</div>`)] : [];
  return `${fps ? boostBanner(fps) : ''}
    ${ibox(`Conflict check <button class="link" id="reGuard">Check again</button>`, problems.length ? problems.join('') : '<div class="note good">Every mod has what it needs, and none of them clash.</div>')}
    ${ibox(`Installed mods <span class="muted num">${list.filter((m) => m.enabled).length} on / ${list.length}</span> <span class="spacer"></span><button class="ghost small" data-folder="mods">Open folder</button> <button class="primary small" id="browseMods">Browse Modrinth</button>`,
      list.length ? `<div class="ilist">${list.map((m) => `
        <div class="irow ${m.enabled ? '' : 'disabled'}">
          <div class="info"><b>${esc(m.title)}</b><small>${esc(m.version || m.file)}</small></div>
          <label class="switch" title="${m.enabled ? 'On' : 'Off'}"><input type="checkbox" data-imod-toggle="${esc(m.file)}" ${m.enabled ? 'checked' : ''} aria-label="${esc(m.title)} on" /><i></i></label>
          <button class="ghost small" data-imod-rm="${esc(m.file)}" title="Remove">✕</button>
        </div>`).join('')}</div>` : '<div class="empty">No mods yet. Press Voidscar FPS Boost, or browse Modrinth.</div>')}`;
}
function boostBanner(fps) {
  const full = fps.on === fps.total;
  return `<div class="boost ${full ? 'full' : ''}">
    <div class="boost-text"><b>⚡ Voidscar FPS Boost</b><small>${full ? 'All five performance mods are on. Press again any time to update them.' : 'One click installs or updates Sodium, Lithium, FerriteCore, ImmediatelyFast and Entity Culling for this Minecraft version, from Modrinth.'}</small>
      <div class="boost-items">${fps.items.map((i) => `<span class="bitem ${i.installed && i.enabled ? 'on' : i.installed ? 'off' : ''}" title="${esc(i.what)}">${i.installed && i.enabled ? '✓' : i.installed ? '⏸' : '+'} ${esc(i.name)}</span>`).join('')}</div>
      ${fps.clash ? `<small class="warn-text">${esc(fps.clash)} is installed, so Sodium and ImmediatelyFast are left out (they can't run together).</small>` : ''}
    </div>
    <button class="primary big" data-boost="${esc(inspector.id)}" ${state.boosting?.has(inspector.id) ? 'disabled' : ''}>${state.boosting?.has(inspector.id) ? '<span class="spinner"></span>Boosting…' : full ? 'Update' : 'Boost FPS'}</button>
  </div>`;
}

/* ---- Shaders & Packs */
async function packsHtml(inst) {
  const [shaders, packs] = await Promise.all([
    window.voidscar.inspector.content(inst.id, 'shaderpacks').catch(() => ({ items: [] })),
    window.voidscar.inspector.content(inst.id, 'resourcepacks').catch(() => ({ items: [] })),
  ]);
  const list = (kind, r, label) => ibox(`${label} <span class="muted num">${r.items.length}</span>${r.shared ? ' <span class="pill shared" title="Shared by every instance (Settings › Game & Global Sync)">Shared</span>' : ''} <span class="spacer"></span><button class="ghost small" data-folder="${kind}">Open folder</button>`,
    r.items.length ? `<div class="ilist">${r.items.map((it) => `<div class="irow"><div class="info"><b>${esc(it.name.replace(/\.zip$/i, ''))}</b><small class="num">${fmtSize(it.size)}</small></div><button class="ghost small" data-rmpack="${kind}" data-name="${esc(it.name)}" title="Delete">✕</button></div>`).join('')}</div>`
      : `<div class="empty">None yet.${kind === 'shaderpacks' && inst.loader === 'fabric' ? ' Installing a shader pack adds Iris too.' : ''}</div>`);
  return `<div class="igrid">${list('shaderpacks', shaders, 'Shader packs')}${list('resourcepacks', packs, 'Resource packs')}</div>
    ${ibox(`Get more from Modrinth <span class="spacer"></span><div class="seg pill small" id="packKind"><button data-k="shaderpacks" class="${inspector.packKind === 'shaderpacks' ? 'on' : ''}">Shaders</button><button data-k="resourcepacks" class="${inspector.packKind === 'resourcepacks' ? 'on' : ''}">Resource packs</button></div>`,
      `<input id="packQ" class="search" placeholder="${inspector.packKind === 'shaderpacks' ? 'Search shaders… (Complementary, BSL, Bliss)' : 'Search resource packs… (Faithful, Fresh Animations)'}" />
       <div class="results" id="packResults"></div><button class="ghost hidden" id="packMore">More</button>`)}`;
}
let packSearch = 0, packTimer = null;
async function searchPacks(reset) {
  const my = ++packSearch;
  if (reset) { inspector.packOffset = 0; $('#packResults').innerHTML = '<div class="empty"><span class="spinner"></span>Searching Modrinth…</div>'; }
  const r = await safe(() => window.voidscar.inspector.search(inspector.id, inspector.packKind, $('#packQ').value.trim(), inspector.packOffset));
  if (my !== packSearch || !$('#packResults')) return;
  if (!r) { $('#packResults').innerHTML = '<div class="empty">Couldn\'t reach Modrinth.</div>'; return; }
  const html = r.hits.map((h) => `<div class="mod">${h.icon ? `<img src="${esc(h.icon)}" alt="" loading="lazy" />` : '<div class="ph"></div>'}
    <div class="info"><b>${esc(h.title)}</b><small>${esc(h.description)}</small><small>by ${esc(h.author)} · ${fmtNum(h.downloads)} downloads</small></div>
    <button class="primary small" data-packinstall="${esc(h.id)}">Install</button></div>`).join('');
  if (reset) $('#packResults').innerHTML = html || '<div class="empty">Nothing found for this version.</div>';
  else $('#packResults').insertAdjacentHTML('beforeend', html);
  inspector.packOffset += r.hits.length;
  $('#packMore').classList.toggle('hidden', inspector.packOffset >= r.total);
}

/* ---- Worlds */
async function worldsHtml(inst) {
  const worlds = await window.voidscar.inspector.worlds(inst.id).catch(() => []);
  return ibox(`Worlds <span class="muted num">${worlds.length}</span><span class="spacer"></span><button class="ghost small" data-folder="saves">Open folder</button>`,
    worlds.length ? `<div class="world-grid">${worlds.map((w) => `<div class="world">
      <div class="world-icon">${w.icon ? `<img src="${w.icon}" alt="" />` : '🌍'}</div>
      <div class="info"><b title="${esc(w.name)}">${esc(w.name)}</b><small>${fmtAgo(w.played)} · <span class="num">${fmtSize(w.size)}</span></small></div>
      <button class="ghost small" data-rmworld="${esc(w.name)}" title="Delete world">✕</button></div>`).join('')}</div>`
      : '<div class="empty">No worlds yet. Make one in game, or drop a world folder into the Worlds folder.</div>');
}

/* ---- FPS & JVM */
async function fpsHtml(inst) {
  const [s, fps] = await Promise.all([window.voidscar.settings.get(), inst.loader === 'fabric' ? window.voidscar.fps.status(inst.id).catch(() => null) : null]);
  inspector.s = s;
  const presets = s.meta.presets, globalName = presets[s.performance.jvmPreset]?.name || s.performance.jvmPreset;
  const pick = inst.jvmPreset || 'global';
  const own = inst.memoryMode === 'custom' || (inst.memoryMode == null && inst.memoryMB && inst.memoryMB !== 4096);
  const max = Math.max(4096, Math.floor((s.meta.totalMemMB - 2048) / 512) * 512);
  const globalMb = s.performance.ramMB || s.meta.defaultRamMB;
  return `${fps ? boostBanner(fps) : `<div class="note warn">FPS Boost mods need Fabric. <button class="link" id="ovVersion">Switch to Fabric</button></div>`}
  <div class="igrid">
    ${ibox('JVM preset', `<div class="presets one">
      <button class="preset ${pick === 'global' ? 'on' : ''}" data-ipreset="global"><span class="preset-top"><b>Use Settings</b><span class="tag">${esc(globalName)}</span></span><small>Follows Settings › Performance &amp; FPS.</small></button>
      ${Object.entries(presets).map(([id, p]) => `<button class="preset ${pick === id ? 'on' : ''}" data-ipreset="${id}"><span class="preset-top"><b>${esc(p.name)}</b><span class="tag">${esc(p.tag)}</span></span><small>${esc(p.about)}</small></button>`).join('')}</div>`)}
    ${ibox('Memory', `<div class="seg pill small" id="iramMode"><button data-m="global" class="${own ? '' : 'on'}">Use Settings · ${(globalMb / 1024).toFixed(globalMb % 1024 ? 1 : 0)} GB</button><button data-m="custom" class="${own ? 'on' : ''}">Just this instance</button></div>
      <div class="ram ${own ? '' : 'hidden'}" id="iramBox" style="margin-top:12px">
        <div class="ram-top"><b class="num" id="iramVal"></b></div>
        <div class="ram-track" id="iramTrack"><input type="range" id="iramSlider" min="1024" max="${max}" step="512" value="${own ? inst.memoryMB : globalMb}" aria-label="Memory for this instance" /></div>
        <div class="ram-scale num"><span>1 GB</span><span id="iramSweet"></span><span>${(max / 1024).toFixed(0)} GB</span></div>
        <div class="ram-notes" id="iramNotes"></div></div>`)}
    ${ibox('Custom JVM arguments', `<p class="muted small-note">${pick === 'custom' ? 'Used by this instance\'s Custom preset.' : 'Pick the Custom preset above to use these. Memory comes from the slider, so leave out -Xmx/-Xms.'}</p>
      <textarea id="iArgs" class="code" rows="3" spellcheck="false" placeholder="-XX:+UseG1GC -XX:MaxGCPauseMillis=40">${esc(inst.javaArgs || '')}</textarea><div class="jvm-check" id="iArgsCheck"></div>`, 'wide')}
  </div>`;
}
let iramId = 0;
async function instRam(persist) {
  const sl = $('#iramSlider');
  if (!sl) return;
  const mb = +sl.value, inst = curInst();
  $('#iramVal').textContent = `${(mb / 1024).toFixed(mb % 1024 ? 1 : 0)} GB`;
  const my = ++iramId;
  const preset = inst.jvmPreset && inst.jvmPreset !== 'global' ? inst.jvmPreset : inspector.s?.performance.jvmPreset;
  const adv = await safe(() => window.voidscar.jvm.advice(mb, { preset, heavy: preset === 'heavy-modpack' }));
  if (!adv || my !== iramId || !$('#iramTrack')) return;
  const pct = (v) => ((Math.max(+sl.min, Math.min(+sl.max, v)) - +sl.min) / (+sl.max - +sl.min)) * 100;
  $('#iramTrack').style.setProperty('--s0', `${pct(adv.sweet[0])}%`);
  $('#iramTrack').style.setProperty('--s1', `${pct(adv.sweet[1])}%`);
  $('#iramTrack').dataset.level = adv.level;
  $('#iramSweet').textContent = `sweet spot ${adv.sweet[0] / 1024}–${adv.sweet[1] / 1024} GB`;
  $('#iramNotes').innerHTML = adv.notes.length ? adv.notes.map((n) => `<div class="note ${adv.level}">${esc(n)}</div>`).join('') : '<div class="note good">In the sweet spot: no GC stutter.</div>';
  if (persist) updateInst({ memoryMode: 'custom', memoryMB: mb }, 400);
}
let iArgsTimer = null;
async function instArgsCheck(persist) {
  const el = $('#iArgs');
  if (!el) return;
  const r = await safe(() => window.voidscar.jvm.validate(el.value));
  if (!r || !$('#iArgsCheck')) return;
  $('#iArgsCheck').innerHTML = [...r.errors.map((e) => `<div class="note bad"><code>${esc(e.token)}</code> ${esc(e.message)}</div>`), ...r.warnings.map((w) => `<div class="note warn"><code>${esc(w.token)}</code> ${esc(w.message)}</div>`)].join('')
    || (el.value.trim() ? `<div class="note good">${r.args.length} valid flag${r.args.length === 1 ? '' : 's'}.</div>` : '');
  el.classList.toggle('bad', r.errors.length > 0);
  if (persist && !r.errors.length) updateInst({ javaArgs: el.value.trim() });
}

/* ---------------- saving an instance ---------------- */
const instTimers = {};
function updateInst(patch, delay = 0) {
  const inst = curInst();
  if (!inst) return;
  Object.assign(inst, patch);
  const run = async () => {
    const r = await safe(() => window.voidscar.instances.update(inst.id, patch));
    if (r) Object.assign(inst, r);
    renderHome();
    renderInstances();
  };
  const key = Object.keys(patch).join();
  clearTimeout(instTimers[key]);
  if (delay) instTimers[key] = setTimeout(run, delay); else run();
}

/* ---------------- events ---------------- */
$('#inspTabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-itab]');
  if (b) { inspector.tab = b.dataset.itab; renderInspector(); }
});
$('#inspHead').addEventListener('click', (e) => { if (e.target.id === 'inspBack') closeInspector(); });
const ib = $('#inspBody');
ib.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.id === 'ovName') { if (t.value.trim()) updateInst({ name: t.value.trim() }); renderInspectorHead(); }
  if (t.id === 'ovServer') updateInst({ joinServer: t.value.trim() });
  if (t.id === 'ovShare') updateInst({ shareSettings: t.checked });
  if (t.dataset.imodToggle) { await safe(() => window.voidscar.mods.toggle(inspector.id, t.dataset.imodToggle)); refreshTier(); renderInspector(); }
});
ib.addEventListener('input', (e) => {
  if (e.target.id === 'iramSlider') instRam(true);
  if (e.target.id === 'iArgs') { clearTimeout(iArgsTimer); iArgsTimer = setTimeout(() => instArgsCheck(true), 400); }
  if (e.target.id === 'packQ') { clearTimeout(packTimer); packTimer = setTimeout(() => searchPacks(true), 300); }
});
ib.addEventListener('click', async (e) => {
  const t = e.target, inst = curInst();
  if (!inst) return;
  const ic = t.closest('#ovIcon [data-v]');
  if (ic) { $$('#ovIcon button').forEach((x) => x.classList.toggle('on', x === ic)); return updateInst({ icon: ic.dataset.v }); }
  const art = t.closest('[data-art]');
  if (art) { $$('[data-art]').forEach((x) => x.classList.toggle('on', x === art)); return updateInst({ art: art.dataset.art }); }
  const fo = t.closest('[data-folder]');
  if (fo) return safe(() => window.voidscar.inspector.openFolder(inst.id, fo.dataset.folder));
  if (t.id === 'ovVersion') return instanceModal(inst);
  if (t.id === 'ovDelete') {
    if (!confirm(`Delete "${inst.name}" and all its worlds, mods and settings? This can't be undone.`)) return;
    const ok = await safe(() => window.voidscar.instances.remove(inst.id), `${inst.name} deleted`);
    if (ok !== undefined) closeInspector();
    return refreshInstances();
  }
  if (t.id === 'browseMods') { state.modsInst = inst.id; state.modsTab = 'browse'; fillInstanceSelects(); $$('.tab').forEach((x) => x.classList.toggle('active', x.dataset.tab === 'browse')); return go('mods'); }
  if (t.id === 'reGuard') return renderInspector();
  const rm = t.closest('[data-imod-rm]');
  if (rm) { await safe(() => window.voidscar.mods.remove(inst.id, rm.dataset.imodRm), 'Mod removed'); refreshTier(); return renderInspector(); }
  const kind = t.closest('#packKind [data-k]');
  if (kind) { inspector.packKind = kind.dataset.k; return renderInspector(); }
  if (t.id === 'packMore') return searchPacks(false);
  const pi = t.closest('[data-packinstall]');
  if (pi) {
    pi.disabled = true; pi.innerHTML = '<span class="spinner"></span>Installing';
    const r = await safe(() => window.voidscar.inspector.install(inst.id, inspector.packKind, pi.dataset.packinstall));
    if (r) { pi.textContent = 'Installed'; toast(`Installed ${r}`, 'ok'); setTimeout(() => { if (inspector.tab === 'packs') renderInspector(); }, 600); }
    else { pi.disabled = false; pi.textContent = 'Install'; }
    return;
  }
  const rp = t.closest('[data-rmpack]');
  if (rp) {
    if (!confirm(`Delete ${rp.dataset.name}?${rp.closest('.ibox').querySelector('.pill.shared') ? ' It is shared, so every instance loses it.' : ''}`)) return;
    await safe(() => window.voidscar.inspector.removeContent(inst.id, rp.dataset.rmpack, rp.dataset.name), 'Deleted');
    return renderInspector();
  }
  const rw = t.closest('[data-rmworld]');
  if (rw) {
    if (!confirm(`Delete the world "${rw.dataset.rmworld}"? This can't be undone.`)) return;
    await safe(() => window.voidscar.inspector.removeWorld(inst.id, rw.dataset.rmworld), 'World deleted');
    return renderInspector();
  }
  const pr = t.closest('[data-ipreset]');
  if (pr) { updateInst({ jvmPreset: pr.dataset.ipreset }); return renderInspector(); }
  const mm = t.closest('#iramMode [data-m]');
  if (mm) {
    const custom = mm.dataset.m === 'custom';
    $$('#iramMode button').forEach((x) => x.classList.toggle('on', x === mm));
    $('#iramBox').classList.toggle('hidden', !custom);
    updateInst(custom ? { memoryMode: 'custom', memoryMB: +$('#iramSlider').value } : { memoryMode: 'global' });
    if (custom) instRam();
  }
});

/* FPS Boost: buttons on any page */
state.boosting = new Set();
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-boost]');
  if (!b) return;
  const id = b.dataset.boost;
  state.boosting.add(id);
  b.disabled = true; b.innerHTML = '<span class="spinner"></span>Boosting…';
  try {
    const r = await window.voidscar.fps.boost(id);
    boostToast(id, r);
  } catch (err) { toast(err.message, 'err'); }
  state.boosting.delete(id);
  await refreshTier();
  if (inspector.id === id && ['mods', 'fps'].includes(inspector.tab)) renderInspector();
});
function boostToast(id, r) {
  const inst = state.instances.find((i) => i.id === id);
  if (r.error) return toast(`FPS pack for ${inst?.name || 'the new instance'}: ${r.error}`, 'err');
  const done = [...r.installed, ...r.updated, ...r.enabled];
  const parts = [];
  if (r.installed.length) parts.push(`installed ${r.installed.join(', ')}`);
  if (r.updated.length) parts.push(`updated ${r.updated.join(', ')}`);
  if (r.enabled.length) parts.push(`switched on ${r.enabled.join(', ')}`);
  if (!done.length && r.current.length) parts.push('everything was already up to date');
  const skipped = r.skipped.map((s) => `${s.name} (${s.why})`).join('; ');
  toast(`⚡ ${inst?.name || 'FPS Boost'}: ${parts.join(', ') || 'nothing to do'}${skipped ? `. Skipped ${skipped}` : ''}.`, skipped ? '' : 'ok');
}
window.voidscar.fps.onProgress(({ instId, stage }) => {
  $$(`[data-boost="${CSS.escape(instId)}"]`).forEach((b) => { b.innerHTML = `<span class="spinner"></span>${esc(stage)}`; });
});
// the automatic pack for new Fabric instances (Settings › Auto-install FPS Pack)
window.voidscar.fps.onDone(async ({ instId, ...r }) => {
  boostToast(instId, r);
  await refreshTier();
  if (inspector.id === instId) renderInspector();
});
async function refreshTier() {
  state.tiers = (await window.voidscar.instances.tiers().catch(() => null)) || state.tiers;
  renderInstances();
}
