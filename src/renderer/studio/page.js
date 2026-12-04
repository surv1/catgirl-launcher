/* Voidscar Launcher – the Cosmetics studio page: tabs of cosmetics on the right, your player in 3D on
   the left. Hover a card to try it on, click to wear it, then Save to share it with everyone. */
import { Studio, THUMB_FOCUS } from './studio.js';

const q = (s, r = document) => r.querySelector(s);
const qa = (s, r = document) => [...r.querySelectorAll(s)];
const api = () => window.voidscar;
const say = (msg, kind) => (typeof window.toast === 'function' ? window.toast(msg, kind) : console.log(msg));
const escape = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

/* ======================================================================= what can be worn */
const DEFAULTS = {
  horns: { on: false, color: '#1a1524', style: 'swept', tip: '#c026d3', glow: 70 },
  cloak: { on: false, color: '#12101a', style: 'rift', trim: '#9333ea', glow: 70 },
  scarf: { on: false, color: '#171226', style: 'void', trim: '#a855f7', glow: 70 },
  crown: { on: false, color: '#c4b5fd', style: 'crown', glow: 70 },
  wings: { on: false, color: '#2e2442', style: 'seraph', glow: 70 },
  aura: { on: false, color: '#9333ea', style: 'embers', accent: '#f43f5e', glow: 70 },
};
const SLOTS = {
  scarf: { label: 'Scarf', second: ['trim', 'Trim'] },
  aura: { label: 'Effect', second: ['accent', 'Accent'] },
  wings: { label: 'Wings' },
  cloak: { label: 'Cape', second: ['trim', 'Rift'] },
  horns: { label: 'Horns', second: ['tip', 'Glow tip'] },
  crown: { label: 'Crown' },
};
// [style, name, one line, colours it starts with]
const STYLES = {
  scarf: [
    ['void', 'Void Scarf', 'Layered wrap with a glowing trim', { color: '#171226', trim: '#a855f7' }],
    ['tattered', 'Tattered Rift Scarf', 'Torn tails split by rift light', { color: '#120e1f', trim: '#c026d3' }],
    ['crimson', 'Crimson Wrap', 'Wrapped across the chest, long tails', { color: '#5b0f1f', trim: '#f43f5e' }],
  ],
  aura: [
    ['embers', 'Void Embers', 'Sparks spiral up and fade', { color: '#9333ea', accent: '#f43f5e' }],
    ['rift', 'Shadow Rift Aura', 'Dark smoke over a turning rift', { color: '#7c3aed', accent: '#c026d3' }],
    ['sparks', 'Crimson Sparks', 'Bursts thrown out from your chest', { color: '#f43f5e', accent: '#fb7185' }],
    ['runes', 'Orbiting Amethyst Runes', 'Four runes circle your waist', { color: '#a855f7', accent: '#c084fc' }],
  ],
  wings: [
    ['seraph', 'Seraph Wings', 'Layered feathers, a bright edge', { color: '#e9e4f5' }],
    ['fallen', 'Fallen Wings', 'Torn membrane, crimson veins', { color: '#2e2442' }],
  ],
  cloak: [
    ['rift', 'Rift Cloak', 'A glowing rift seam down the back'],
    ['sigil', 'Sigil Cloak', 'The Voidscar sigil'],
    ['scar', 'Scar Cloak', 'One clean scar'],
    ['plain', 'Plain Cloak', 'Just the cloth'],
  ],
  horns: [
    ['swept', 'Swept Horns', 'Back over the head'],
    ['ram', 'Ram Horns', 'Curled out to the sides'],
  ],
  crown: [
    ['crown', 'Floating Crown', 'Spikes and a crimson gem'],
    ['halo', 'Halo', 'A slow-turning ring of light'],
  ],
};
const TABS = {
  scarves: [['scarf', 'Scarves']],
  effects: [['aura', 'Effects']],
  wings: [['wings', 'Wings'], ['cloak', 'Capes']],
  head: [['horns', 'Horns'], ['crown', 'Crown']],
};
const PRESETS = {
  'scarf.color': ['#171226', '#120e1f', '#5b0f1f', '#2e2442', '#0f172a', '#f8fafc'],
  'scarf.trim': ['#a855f7', '#c026d3', '#f43f5e', '#22d3ee', '#fbbf24', '#f8fafc'],
  'aura.color': ['#9333ea', '#7c3aed', '#f43f5e', '#a855f7', '#22d3ee', '#34d399'],
  'aura.accent': ['#f43f5e', '#c026d3', '#fb7185', '#c084fc', '#f8fafc', '#fbbf24'],
  'wings.color': ['#2e2442', '#e9e4f5', '#09080d', '#4c1d95', '#7f1d1d', '#c4b5fd'],
  'cloak.color': ['#12101a', '#09080d', '#2e2442', '#4c1d95', '#7f1d1d', '#f8fafc'],
  'cloak.trim': ['#9333ea', '#c026d3', '#f43f5e', '#22d3ee', '#f8fafc', '#fbbf24'],
  'horns.color': ['#1a1524', '#09080d', '#2e2442', '#f8fafc', '#7f1d1d', '#4c1d95'],
  'horns.tip': ['#c026d3', '#9333ea', '#f43f5e', '#22d3ee', '#f8fafc', '#fbbf24'],
  'crown.color': ['#c4b5fd', '#f8fafc', '#fbbf24', '#f43f5e', '#9333ea', '#22d3ee'],
};

/* ======================================================================= state */
const st = {
  items: clone(DEFAULTS), saved: null, skin: null, savedSkin: null, history: [], outfits: [],
  tab: 'scarves', slot: 'scarf', loaded: false, saving: false, account: null, capeImg: null, renaming: null,
};
let studio = null, thumbs = null;
const skinImgs = new Map(); // dataUrl → Image

function normalise(items) {
  const out = clone(DEFAULTS);
  for (const k of Object.keys(DEFAULTS)) Object.assign(out[k], items?.[k] || {});
  if (items?.cloak?.custom) out.cloak.custom = items.cloak.custom;
  return out;
}
const dirty = () => JSON.stringify(st.items) !== JSON.stringify(st.saved) || (st.skin?.dataUrl || null) !== (st.savedSkin?.dataUrl || null);
function setStatus(text) { q('#cosStatus').textContent = text; }

async function skinImage(dataUrl) {
  if (!dataUrl) return null;
  if (!skinImgs.has(dataUrl)) skinImgs.set(dataUrl, loadImg(dataUrl).catch(() => null));
  return skinImgs.get(dataUrl);
}
function detectSlim(img) {
  try {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    return x.getImageData(54, 20, 1, 12).data.every((v, i) => i % 4 !== 3 || v === 0);
  } catch { return false; }
}

/* ======================================================================= the 3D stage */
function ensureStudio() {
  if (studio) return;
  studio = new Studio(q('#studioCanvas'));
  studio.setQuality(document.body.classList.contains('perf') ? 'performance' : 'ultra');
  studio.setItems(st.items);
  const c = document.createElement('canvas'); c.width = 280; c.height = 240;
  thumbs = new Studio(c, { still: true });
  thumbs.renderer.setPixelRatio(1);
  thumbs.resize();
  new ResizeObserver(() => studio.resize()).observe(q('#stage'));
  if (queue.length) pump();
}
async function showSkin(skin) {
  const img = await skinImage(skin?.dataUrl);
  studio?.setSkin(img, skin?.variant || (img && detectSlim(img) ? 'slim' : 'classic'));
}
function previewItems(items) { studio?.setItems(items); }

qa('#focusSeg button').forEach((b) => b.addEventListener('click', () => {
  qa('#focusSeg button').forEach((x) => x.classList.toggle('on', x === b));
  studio?.setFocus(b.dataset.v);
}));
qa('#animSeg button').forEach((b) => b.addEventListener('click', () => {
  qa('#animSeg button').forEach((x) => x.classList.toggle('on', x === b));
  studio?.setAnim(b.dataset.v);
}));

/* ======================================================================= card pictures, made one at a time */
const thumbCache = new Map();
const queue = [];
let pumping = false;
function thumbFor(key, items, skin, focus) {
  const id = `${key}|${skin?.dataUrl?.length || 0}:${(skin?.dataUrl || '').slice(-40)}|${JSON.stringify(items)}`;
  if (thumbCache.has(id)) return { id, url: thumbCache.get(id) };
  queue.push({ id, items, skin, focus });
  if (!pumping) pump();
  return { id, url: null };
}
async function pump() {
  if (!thumbs) return; // the studio starts when the page is first opened
  pumping = true;
  while (queue.length) {
    const job = queue.shift();
    if (thumbCache.has(job.id)) continue;
    const img = await skinImage(job.skin?.dataUrl);
    thumbs.setSkin(img, job.skin?.variant || 'classic');
    const url = thumbs.snapshot(job.items, job.focus);
    thumbCache.set(job.id, url);
    qa(`img[data-thumb="${CSS.escape(job.id)}"]`).forEach((el) => { el.src = url; el.classList.add('ready'); });
    await new Promise((r) => setTimeout(r, 0)); // let the page breathe between pictures
  }
  pumping = false;
}
function thumbImg(key, items, skin, focus) {
  const t = thumbFor(key, items, skin, focus);
  return `<img alt="" data-thumb="${escape(t.id)}" ${t.url ? `src="${t.url}" class="ready"` : ''} />`;
}

/* ======================================================================= wearing things */
function styleInfo(slot, style) { return STYLES[slot].find((s) => s[0] === style); }
function matchesStyleDefaults(slot, it) {
  return STYLES[slot].some(([, , , d]) => d && Object.entries(d).every(([k, v]) => it[k] === v));
}
/** The item as it would be with this style: style colours too, unless you've picked your own. */
function withStyle(slot, style) {
  const it = { ...st.items[slot] };
  if (style === null) { it.on = false; return it; }
  const d = styleInfo(slot, style)?.[3];
  if (d && (!it.on || matchesStyleDefaults(slot, it) || JSON.stringify(it) === JSON.stringify({ ...DEFAULTS[slot], custom: it.custom }))) Object.assign(it, d);
  return { ...it, on: true, style };
}
function equip(slot, style) {
  const cur = st.items[slot];
  st.items[slot] = cur.on && cur.style === style ? { ...cur, on: false } : withStyle(slot, style);
  st.slot = slot;
  changed();
}
function changed() {
  previewItems(st.items);
  setStatus(dirty() ? 'Not saved yet' : st.synced ? 'Saved' : '');
  renderGrid();
  renderCustomise();
}

/* ======================================================================= the grid */
function card({ key, on, thumb, glyph, name, sub, badge, action, none, tools = '', attrs = '' }) {
  // a div acting as a button, so cards can hold their own small buttons (rename, delete…)
  return `<div role="button" tabindex="0" aria-pressed="${on ? 'true' : 'false'}" class="item-card${on ? ' on' : ''}${none ? ' none' : ''}${action ? ' action' : ''}" ${attrs}>
    ${badge ? `<span class="badge">${escape(badge)}</span>` : ''}${tools}
    <span class="thumb">${thumb || `<span class="glyph" aria-hidden="true">${glyph || ''}</span>`}</span>
    <span class="meta"><b>${escape(name)}</b>${sub ? `<small>${escape(sub)}</small>` : ''}</span>
  </div>`;
}

function renderGrid() {
  const grid = q('#studioGrid');
  qa('#studioTabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === st.tab));
  if (st.tab === 'outfits') { grid.innerHTML = outfitsGrid(); return; }
  if (st.tab === 'skins') { grid.innerHTML = skinsGrid(); return; }
  let html = '';
  for (const [slot, title] of TABS[st.tab]) {
    const it = st.items[slot];
    html += `<div class="grid-head"><b>${escape(title)}</b><small>${it.on ? `Wearing ${escape(styleInfo(slot, it.style)?.[1] || '')}` : 'Nothing on'}</small></div>`;
    html += card({ key: `${slot}:none`, on: !it.on, none: true, glyph: '∅', name: `No ${SLOTS[slot].label.toLowerCase()}`, sub: 'Take it off', attrs: `data-slot="${slot}" data-style=""` });
    for (const [style, name, line] of STYLES[slot]) {
      const items = { [slot]: withStyle(slot, style) };
      const picture = slot === 'cloak' && it.custom && st.capeImg;
      html += card({
        on: it.on && it.style === style, name, sub: line, badge: it.on && it.style === style ? 'Wearing' : '',
        thumb: picture ? null : thumbImg(`${slot}:${style}`, items, st.skin, THUMB_FOCUS[slot]), glyph: '◆',
        attrs: `data-slot="${slot}" data-style="${style}"`,
      });
    }
    if (slot === 'cloak') {
      html += card({ action: true, glyph: '＋', name: it.custom ? 'Change picture' : 'Your own picture', sub: it.custom ? `On the back${it.custom.frames > 1 ? ` · ${it.custom.frames}-frame GIF` : ''}` : 'PNG, JPG, GIF or WebP', attrs: 'data-act="cape-pick"' });
      if (it.custom) html += card({ action: true, glyph: '✕', name: 'Remove picture', sub: 'Back to the rift seam', attrs: 'data-act="cape-clear"' });
    }
  }
  grid.innerHTML = html;
}

function skinsGrid() {
  const seen = new Set(), list = [];
  if (st.savedSkin?.dataUrl) { list.push({ ...st.savedSkin, current: true }); seen.add(st.savedSkin.dataUrl); }
  for (const h of st.history) if (h.dataUrl && !seen.has(h.dataUrl)) { seen.add(h.dataUrl); list.push(h); }
  let html = `<div class="grid-head"><b>Skins</b><small>Click one to try it on. Save puts it on in Minecraft.</small></div>`;
  html += card({ action: true, glyph: '⌕', name: 'Find skins', sub: 'Open the Wardrobe', attrs: 'data-act="wardrobe"' });
  html += card({ action: true, glyph: '＋', name: 'From a file', sub: 'A 64×64 skin PNG', attrs: 'data-act="skin-file"' });
  list.forEach((s, i) => {
    const on = st.skin?.dataUrl === s.dataUrl;
    html += card({
      on, name: s.current ? 'Wearing now' : s.name || 'Old skin', sub: s.current ? 'Your Minecraft skin' : s.variant === 'slim' ? 'Slim arms' : 'Classic arms',
      badge: on ? 'Selected' : '', thumb: thumbImg(`skin:${i}`, {}, s, 'full'), attrs: `data-skin="${i}"`,
    });
  });
  st.skinList = list;
  if (!list.length) html += '<div class="studio-empty">No skins yet. Find one in the Wardrobe and it will show up here.</div>';
  return html;
}

function outfitsGrid() {
  let html = `<div class="grid-head"><b>Outfits</b><small>Your skin and cosmetics together. Click one to switch to it.</small></div>`;
  html += card({ action: true, glyph: '＋', name: 'Save current look', sub: 'Skin, scarf, effect, wings and more', attrs: 'data-act="outfit-save"' });
  for (const o of st.outfits) {
    const worn = Object.entries(o.items).filter(([, v]) => v.on).length;
    const renaming = st.renaming === o.id;
    const tools = `<span class="tools"><button type="button" data-oact="rename" data-id="${o.id}" title="Rename" aria-label="Rename ${escape(o.name)}">✎</button><button type="button" data-oact="update" data-id="${o.id}" title="Replace with your current look" aria-label="Update ${escape(o.name)}">⟳</button><button type="button" class="del" data-oact="delete" data-id="${o.id}" title="Delete" aria-label="Delete ${escape(o.name)}">✕</button></span>`;
    const current = o.skin?.dataUrl === (st.skin?.dataUrl || null) && JSON.stringify(normalise(o.items)) === JSON.stringify(st.items);
    if (renaming) {
      html += `<div class="item-card on"><span class="thumb">${thumbImg(`outfit:${o.id}`, o.items, o.skin || st.skin, 'full')}</span>
        <span class="meta"><input class="rename" id="renameInput" data-id="${o.id}" value="${escape(o.name)}" maxlength="32" aria-label="Outfit name" /><small>Enter to save, Esc to cancel</small></span></div>`;
    } else {
      html += card({ on: current, badge: current ? 'Wearing' : '', name: o.name, sub: `${o.skin ? 'Skin + ' : ''}${worn} cosmetic${worn === 1 ? '' : 's'}`, tools, thumb: thumbImg(`outfit:${o.id}`, o.items, o.skin || st.skin, 'full'), attrs: `data-outfit="${o.id}"` });
    }
  }
  if (!st.outfits.length) html += '<div class="studio-empty">Dress up, then save the look here to switch back to it in one click.</div>';
  return html;
}

/* hover to try on, click to wear */
const grid = q('#studioGrid');
grid.addEventListener('pointerover', (e) => {
  const c = e.target.closest('.item-card');
  if (!c || c.contains(e.relatedTarget)) return;
  if (c.dataset.slot) previewItems({ ...st.items, [c.dataset.slot]: withStyle(c.dataset.slot, c.dataset.style || null) });
  else if (c.dataset.outfit) { const o = st.outfits.find((x) => x.id === c.dataset.outfit); if (o) { previewItems(normalise(o.items)); if (o.skin) showSkin(o.skin); } }
  else if (c.dataset.skin) showSkin(st.skinList[+c.dataset.skin]);
});
grid.addEventListener('pointerout', (e) => {
  const c = e.target.closest('.item-card');
  if (!c || c.contains(e.relatedTarget)) return;
  previewItems(st.items);
  if (c.dataset.outfit || c.dataset.skin) showSkin(st.skin);
});
grid.addEventListener('click', async (e) => {
  const tool = e.target.closest('[data-oact]');
  if (tool) { e.stopPropagation(); return outfitTool(tool.dataset.oact, tool.dataset.id); }
  const c = e.target.closest('.item-card');
  if (!c) return;
  if (c.dataset.slot) return equip(c.dataset.slot, c.dataset.style || null);
  if (c.dataset.skin) { st.skin = { ...st.skinList[+c.dataset.skin] }; delete st.skin.current; showSkin(st.skin); return changed(); }
  if (c.dataset.outfit) return applyOutfit(c.dataset.outfit);
  const act = c.dataset.act;
  if (act === 'cape-pick') pickCapePicture();
  if (act === 'cape-clear') { delete st.items.cloak.custom; st.capeImg = null; studio?.setCapePicture(null); changed(); }
  if (act === 'wardrobe') api().wardrobe.open().catch((err) => say(err.message, 'err'));
  if (act === 'skin-file') {
    try {
      const r = await api().skins.pickFile();
      if (!r) return;
      const img = await skinImage(r.dataUrl);
      st.skin = { dataUrl: r.dataUrl, variant: img && detectSlim(img) ? 'slim' : 'classic', name: r.name };
      st.history = [{ ...st.skin }, ...st.history];
      showSkin(st.skin); changed();
    } catch (err) { say(err.message, 'err'); }
  }
  if (act === 'outfit-save') saveOutfit();
});
grid.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('item-card')) { e.preventDefault(); e.target.click(); return; }
  if (e.target.id !== 'renameInput') return;
  if (e.key === 'Enter') { e.preventDefault(); finishRename(e.target.dataset.id, e.target.value); }
  if (e.key === 'Escape') { st.renaming = null; renderGrid(); }
});
grid.addEventListener('focusout', (e) => { if (e.target.id === 'renameInput' && st.renaming) finishRename(e.target.dataset.id, e.target.value); });

q('#studioTabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tab]');
  if (!b) return;
  st.tab = b.dataset.tab;
  const slots = TABS[st.tab];
  if (slots && !slots.some(([s]) => s === st.slot)) st.slot = (slots.find(([s]) => st.items[s].on) || slots[0])[0];
  // point the camera where the tab's things are
  const focus = { scarves: 'upper', head: 'upper', wings: 'back', effects: 'full', outfits: 'full', skins: 'full' }[st.tab];
  qa('#focusSeg button').forEach((x) => x.classList.toggle('on', x.dataset.v === focus));
  studio?.setFocus(focus);
  q('.studio-grid-wrap').scrollTop = 0;
  renderGrid(); renderCustomise();
});

/* ======================================================================= the customise bar */
function colourRow(el, slot, key) {
  const it = st.items[slot], cur = it[key];
  const presets = PRESETS[`${slot}.${key}`] || [];
  el.innerHTML = presets.map((c) => `<button type="button" style="background:${c}" data-c="${c}" class="${c === cur ? 'on' : ''}" aria-label="${c}"></button>`).join('')
    + `<input type="color" value="${escape(cur)}" aria-label="Pick any colour" />`;
  el.dataset.slot = slot; el.dataset.field = key;
}
function renderCustomise() {
  const slot = st.slot, meta = SLOTS[slot], it = st.items[slot];
  q('#customise').classList.toggle('off', !it.on);
  q('#czSlot').textContent = meta.label;
  q('#czName').textContent = it.on ? styleInfo(slot, it.style)?.[1] || meta.label : `Pick a ${meta.label.toLowerCase()} to customise it`;
  colourRow(q('.cz-colors[data-key="color"]'), slot, 'color');
  q('#czSecondField').classList.toggle('hidden', !meta.second);
  if (meta.second) { q('#czSecondLabel').textContent = meta.second[1]; colourRow(q('.cz-colors[data-key="second"]'), slot, meta.second[0]); }
  q('#czGlow').value = it.glow ?? 70;
  q('#czGlowVal').textContent = `${it.glow ?? 70}%`;
  q('#cosSave').disabled = st.saving || !st.loaded;
}
function setField(slot, field, value, rerender = true) {
  st.items[slot] = { ...st.items[slot], [field]: value };
  previewItems(st.items);
  setStatus(dirty() ? 'Not saved yet' : '');
  if (rerender) { renderCustomise(); renderGrid(); }
}
q('#customise').addEventListener('click', (e) => {
  const b = e.target.closest('.cz-colors button');
  if (b) { const row = b.parentElement; setField(row.dataset.slot, row.dataset.field, b.dataset.c); }
});
q('#customise').addEventListener('input', (e) => {
  if (e.target.type === 'color') { const row = e.target.parentElement; setField(row.dataset.slot, row.dataset.field, e.target.value, false); qa('button', row).forEach((x) => x.classList.toggle('on', x.dataset.c === e.target.value)); }
  if (e.target.id === 'czGlow') { const v = +e.target.value; q('#czGlowVal').textContent = `${v}%`; setField(st.slot, 'glow', v, false); }
});
q('#customise').addEventListener('change', (e) => { if (e.target.type === 'color' || e.target.id === 'czGlow') renderGrid(); });

/* ======================================================================= saving */
async function save({ quiet = false } = {}) {
  if (st.saving || !st.loaded) return false;
  st.saving = true; q('#cosSave').disabled = true;
  setStatus('Saving…');
  try {
    if ((st.skin?.dataUrl || null) !== (st.savedSkin?.dataUrl || null) && st.skin?.dataUrl) {
      setStatus('Putting your skin on…');
      const hist = await api().skins.wear(st.skin.id ? { historyId: st.skin.id, variant: st.skin.variant, name: st.skin.name } : { dataUrl: st.skin.dataUrl, variant: st.skin.variant, name: st.skin.name || 'Studio skin', source: 'studio' });
      if (Array.isArray(hist)) st.history = hist;
      st.savedSkin = { dataUrl: st.skin.dataUrl, variant: st.skin.variant };
    }
    const r = await api().cosmetics.save(st.items);
    st.saved = clone(st.items); st.synced = !!r?.synced;
    setStatus(r?.synced ? 'Saved · everyone can see it' : 'Saved on this PC');
    if (!quiet) say(r?.synced ? 'Saved. Everyone playing with Voidscar Client sees it on you in game.' : `Saved. You'll see it in game. Others will once it can be shared online${r?.error ? `: ${r.error}` : '.'}`, r?.synced ? 'ok' : 'err');
    return true;
  } catch (e) {
    setStatus('');
    say(e.message, 'err');
    return false;
  } finally {
    st.saving = false; q('#cosSave').disabled = false;
    renderGrid();
  }
}
q('#cosSave').addEventListener('click', () => save());

/* ======================================================================= outfits */
async function saveOutfit() {
  try {
    const n = st.outfits.length + 1;
    st.outfits = await api().outfits.save({ name: `Outfit ${n}`, skin: st.skin?.dataUrl ? { dataUrl: st.skin.dataUrl, variant: st.skin.variant } : null, items: st.items });
    st.renaming = st.outfits[0]?.id || null;
    renderGrid();
    const input = q('#renameInput'); input?.focus(); input?.select();
  } catch (e) { say(e.message, 'err'); }
}
async function finishRename(id, name) {
  st.renaming = null;
  try { st.outfits = await api().outfits.rename(id, name); } catch (e) { say(e.message, 'err'); }
  renderGrid();
}
async function outfitTool(act, id) {
  const o = st.outfits.find((x) => x.id === id);
  if (!o) return;
  try {
    if (act === 'rename') { st.renaming = id; renderGrid(); const i = q('#renameInput'); i?.focus(); i?.select(); }
    if (act === 'update') { st.outfits = await api().outfits.update(id, { skin: st.skin?.dataUrl ? { dataUrl: st.skin.dataUrl, variant: st.skin.variant } : null, items: st.items }); say(`${o.name} now has your current look.`, 'ok'); renderGrid(); }
    if (act === 'delete' && confirm(`Delete the outfit "${o.name}"?`)) { st.outfits = await api().outfits.remove(id); renderGrid(); }
  } catch (e) { say(e.message, 'err'); }
}
async function applyOutfit(id) {
  const o = st.outfits.find((x) => x.id === id);
  if (!o) return;
  const custom = st.items.cloak.custom;
  st.items = normalise(o.items);
  if (!st.items.cloak.custom && custom && o.items.cloak?.on) st.items.cloak.custom = custom;
  if (o.skin?.dataUrl) { st.skin = { dataUrl: o.skin.dataUrl, variant: o.skin.variant }; showSkin(st.skin); }
  changed();
  if (await save({ quiet: true })) say(`Switched to ${o.name}.`, 'ok');
}

/* ======================================================================= your own cape picture or GIF */
const CAPE_W = 60, CAPE_H = 96, CAPE_MAX_FRAMES = 32, CAPE_MAX_PNG = 1536 * 1024;
async function decodeFrames(bytes, type, base64) {
  if (type === 'image/gif' && typeof window.decodeGif === 'function') {
    const g = window.decodeGif(bytes);
    return g.frames.map((f) => { const c = document.createElement('canvas'); c.width = g.width; c.height = g.height; c.getContext('2d').putImageData(new ImageData(f.rgba, g.width, g.height), 0, 0); return { img: c, ms: f.ms }; });
  }
  if ('ImageDecoder' in window && (await ImageDecoder.isTypeSupported(type))) {
    const dec = new ImageDecoder({ data: bytes, type }); await dec.completed;
    const count = dec.tracks.selectedTrack?.frameCount || 1, out = [];
    for (let i = 0; i < count; i++) { const { image } = await dec.decode({ frameIndex: i }); out.push({ img: image, ms: (image.duration || 100000) / 1000 }); }
    dec.close();
    return out;
  }
  return [{ img: await loadImg(`data:${type};base64,${base64}`), ms: 100 }];
}
function buildStrip(frames, maxFrames) {
  const step = Math.max(1, frames.length / maxFrames), picked = [];
  for (let i = 0; i < frames.length && picked.length < maxFrames; i += step) picked.push(Math.floor(i));
  const delay = Math.max(20, Math.min(2000, Math.round(frames.reduce((a, f) => a + f.ms, 0) / picked.length)));
  const cv = document.createElement('canvas'); cv.width = CAPE_W; cv.height = CAPE_H * picked.length;
  const ctx = cv.getContext('2d'); ctx.imageSmoothingQuality = 'high';
  picked.forEach((idx, n) => {
    const im = frames[idx].img, w = im.displayWidth || im.naturalWidth || im.width, h = im.displayHeight || im.naturalHeight || im.height;
    const scale = Math.max(CAPE_W / w, CAPE_H / h), sw = CAPE_W / scale, sh = CAPE_H / scale;
    ctx.drawImage(im, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, n * CAPE_H, CAPE_W, CAPE_H);
  });
  return { dataUrl: cv.toDataURL('image/png'), frames: picked.length, delay };
}
async function pickCapePicture() {
  let file;
  try { file = await api().cosmetics.pickCapeFile(); } catch (e) { say(e.message, 'err'); return; }
  if (!file) return;
  setStatus('Making your cape…');
  try {
    const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
    const frames = await decodeFrames(bytes, file.type, file.base64);
    let strip, max = CAPE_MAX_FRAMES;
    for (;;) { strip = buildStrip(frames, max); if ((strip.dataUrl.length * 3) / 4 <= CAPE_MAX_PNG || max <= 1) break; max = Math.max(1, Math.floor(max / 2)); }
    frames.forEach((f) => f.img.close?.());
    const meta = await api().cosmetics.saveCapePicture({ png: strip.dataUrl.split(',')[1], frames: strip.frames, delay: strip.delay });
    st.capeImg = await loadImg(strip.dataUrl);
    studio?.setCapePicture(st.capeImg, meta.frames, meta.delay);
    st.items.cloak = { ...withStyle('cloak', st.items.cloak.style || 'rift'), custom: meta };
    st.slot = 'cloak';
    qa('#focusSeg button').forEach((x) => x.classList.toggle('on', x.dataset.v === 'back'));
    studio?.setFocus('back');
    changed();
    say(meta.frames > 1 ? `Cape GIF ready (${meta.frames} frames). Click Save to wear it.` : 'Cape picture ready. Click Save to wear it.', 'ok');
  } catch (e) { setStatus(''); say(`Couldn't use that picture: ${e.message}`, 'err'); }
}

/* ======================================================================= loading */
async function load() {
  let data;
  try { data = await api().cosmetics.get(); } catch {
    q('#cosSignin').classList.remove('hidden');
    st.loaded = false; renderCustomise();
    return;
  }
  q('#cosSignin').classList.add('hidden');
  st.account = data.account;
  q('#studioWho').textContent = data.account?.name ? `${data.account.name}'s look` : 'Your look';
  st.items = normalise(data.items); st.saved = clone(st.items); st.synced = !!data.synced;
  st.skin = data.skin ? { dataUrl: data.skin.dataUrl, variant: data.skin.variant } : null;
  st.savedSkin = st.skin ? { ...st.skin } : null;
  st.capeImg = data.capePicture ? await loadImg(data.capePicture).catch(() => null) : null;
  const custom = st.items.cloak.custom;
  studio.setCapePicture(st.capeImg, custom?.frames || 1, custom?.delay || 100);
  await showSkin(st.skin);
  const [hist, outfits] = await Promise.all([api().skins.history().catch(() => null), api().outfits.list().catch(() => [])]);
  st.history = hist?.items || [];
  st.outfits = outfits || [];
  st.loaded = true;
  setStatus(data.synced ? 'Saved' : Object.values(st.items).some((v) => v.on) ? 'Saved on this PC (not shared online yet)' : '');
  previewItems(st.items);
  renderGrid(); renderCustomise();
}

/* app.js calls this when the Cosmetics page opens */
window.renderCosmetics = async () => {
  ensureStudio();
  if (!document.body.classList.contains('eco')) studio.start();
  if (!st.loaded || !dirty()) await load();
  else { renderGrid(); renderCustomise(); }
};
// stop drawing while the page is hidden
new MutationObserver(() => { if (!q('#page-cosmetics').classList.contains('active')) studio?.stop(); })
  .observe(q('#page-cosmetics'), { attributes: true, attributeFilter: ['class'] });
// Eco Mode: while Minecraft runs the stage stops drawing; it picks up again when the game closes
window.addEventListener('voidscar:eco', (e) => {
  if (e.detail) studio?.stop();
  else if (studio && q('#page-cosmetics').classList.contains('active')) studio.start();
});
window.addEventListener('voidscar:quality', (e) => studio?.setQuality(e.detail));
// changed in the game's Voidscar menu: show it here too, unless you're in the middle of something
api()?.cosmetics?.onChanged?.(() => { if (q('#page-cosmetics').classList.contains('active') && !dirty()) load(); });
// the Wardrobe put a skin on: show it
renderGrid(); renderCustomise();
if (q('#page-cosmetics').classList.contains('active')) window.renderCosmetics();
