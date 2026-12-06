/* Voidscar Launcher – the Cosmetics studio page: tabs of cosmetics on the right, your player in 3D on
   the left. Hover a card to try it on, click to wear it, then Save to share it with everyone. */
import { Studio, THUMB_FOCUS, WALKS, EMOTES } from './studio.js';
import { SCHEMA } from './schema.js';

const q = (s, r = document) => r.querySelector(s);
const qa = (s, r = document) => [...r.querySelectorAll(s)];
const api = () => window.voidscar;
const say = (msg, kind) => (typeof window.toast === 'function' ? window.toast(msg, kind) : console.log(msg));
const escape = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

/* ======================================================================= what can be worn */
// Everything comes from shared/cosmetics-schema.ts, the same data the game and the service use.
const DEFAULTS = {}, SLOTS = {}, STYLES = {}, PRESETS = {}, TABS = { scarves: [], effects: [], wings: [], head: [] };
for (const it of SCHEMA.items) {
  const [skey, slabel, sdef] = it.second || [];
  DEFAULTS[it.id] = { on: false, color: it.color, style: it.styles[0].id, ...(skey ? { [skey]: sdef } : {}), glow: 70 };
  SLOTS[it.id] = { label: it.label, second: skey ? [skey, slabel] : null };
  STYLES[it.id] = it.styles.map((st) => [st.id, st.name, st.about, st.colors ? { color: st.colors.color, ...(skey && st.colors.second ? { [skey]: st.colors.second } : {}) } : undefined]);
  PRESETS[`${it.id}.color`] = it.presets.color;
  if (skey && it.presets.second) PRESETS[`${it.id}.${skey}`] = it.presets.second;
  TABS[it.tab].push([it.id, { scarf: 'Scarves', aura: 'Effects', cloak: 'Capes' }[it.id] || it.label]);
}
// how you walk, and your emotes' colours and wheel (not "worn", so never off)
DEFAULTS.walk = { style: 'default', color: '#9333ea', accent: '#c026d3', glow: 60 };
DEFAULTS.emotes = { color: '#9333ea', accent: '#c026d3', glow: 75, wheel: [...SCHEMA.wheel.defaults] };
SLOTS.walk = { label: 'Walk style', second: ['accent', 'Accent'] };
SLOTS.emotes = { label: 'Emotes', second: ['accent', 'Accent'] };
PRESETS['walk.color'] = PRESETS['emotes.color'] = ['#9333ea', '#a855f7', '#c026d3', '#f43f5e', '#22d3ee', '#1a1524'];
PRESETS['walk.accent'] = PRESETS['emotes.accent'] = ['#c026d3', '#e9d5ff', '#f43f5e', '#fb7185', '#34d399', '#fbbf24'];
const isOn = (slot) => (slot === 'walk' ? st.items.walk.style !== 'default' : slot === 'emotes' ? true : st.items[slot].on);

/* ======================================================================= state */
const st = {
  items: clone(DEFAULTS), saved: null, skin: null, savedSkin: null, history: [], outfits: [],
  tab: 'scarves', slot: 'scarf', wheelSlot: null, loaded: false, saving: false, account: null, capeImg: null, renaming: null,
};
let studio = null, thumbs = null;
const skinImgs = new Map(); // dataUrl → Image

function normalise(items) {
  const out = clone(DEFAULTS);
  for (const k of Object.keys(DEFAULTS)) Object.assign(out[k], items?.[k] || {});
  if (items?.cloak?.custom) out.cloak.custom = items.cloak.custom;
  if (!WALKS[out.walk.style]) out.walk.style = 'default';
  const wheel = Array.isArray(items?.emotes?.wheel) ? items.emotes.wheel : SCHEMA.wheel.defaults;
  out.emotes.wheel = Array.from({ length: SCHEMA.wheel.slots }, (_, i) => (EMOTES[wheel[i]] ? wheel[i] : null));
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

/* ======================================================================= emote sounds
   The same sounds the game plays; quiet when "Emote sounds" is off in Settings. */
let playingSound = null, soundTurn = 0;
async function emoteSound(id, sound) {
  const turn = ++soundTurn;
  if (playingSound) { playingSound.pause(); playingSound = null; }
  if (!sound) return;
  const set = await api()?.settings?.get?.().catch(() => null);
  if (set?.game?.emoteSounds === false || turn !== soundTurn) return;
  const a = new Audio(`assets/sounds/${id}.ogg`);
  a.volume = Math.min(1, sound.volume * 0.8);
  a.play().catch(() => {});
  playingSound = a;
}

/* ======================================================================= the 3D stage */
function ensureStudio() {
  if (studio) return;
  studio = new Studio(q('#studioCanvas'));
  studio.onSound = emoteSound;
  studio.setQuality(document.body.classList.contains('perf') ? 'performance' : 'ultra');
  studio.setItems(st.items);
  const c = document.createElement('canvas'); c.width = 280; c.height = 240;
  thumbs = new Studio(c, { still: true });
  thumbs.renderer.setPixelRatio(1);
  thumbs.resize();
  // the drawer floats over the right of the stage: centre the player in what's left
  const shift = () => {
    const pane = q('.wardrobe-pane'), stage = q('#stage');
    const covered = pane && stage ? stage.getBoundingClientRect().right - pane.getBoundingClientRect().left : 0;
    const dock = document.body.classList.contains('nav-right') ? -70 : document.body.classList.contains('nav-left') ? 70 : 0;
    studio.setViewShift(Math.max(0, covered) / 2 - dock / 2);
  };
  new ResizeObserver(shift).observe(q('#stage'));
  shift();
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
function thumbFor(key, items, skin, focus, anim = null) {
  const id = `${key}|${skin?.dataUrl?.length || 0}:${(skin?.dataUrl || '').slice(-40)}|${JSON.stringify(items)}|${JSON.stringify(anim)}`;
  if (thumbCache.has(id)) return { id, url: thumbCache.get(id) };
  queue.push({ id, items, skin, focus, anim });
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
    const url = thumbs.snapshot(job.items, job.focus, 40, job.anim);
    thumbCache.set(job.id, url);
    qa(`img[data-thumb="${CSS.escape(job.id)}"]`).forEach((el) => { el.src = url; el.classList.add('ready'); });
    await new Promise((r) => setTimeout(r, 0)); // let the page breathe between pictures
  }
  pumping = false;
}
function thumbImg(key, items, skin, focus, anim = null) {
  const t = thumbFor(key, items, skin, focus, anim);
  return `<img alt="" data-thumb="${escape(t.id)}" ${t.url ? `src="${t.url}" class="ready"` : ''} />`;
}

/* ======================================================================= wearing things */
function styleInfo(slot, style) { return STYLES[slot].find((s) => s[0] === style); }
function matchesStyleDefaults(slot, it) {
  return STYLES[slot].some(([, , , d]) => d && Object.entries(d).every(([k, v]) => it[k] === v));
}
/** Colours you picked yourself: anything that isn't the item's default or one of its styles' own colours. */
function ownColours(slot, it) {
  const keys = ['color', ...(SLOTS[slot].second ? [SLOTS[slot].second[0]] : [])];
  const isDefault = keys.every((k) => it[k] === DEFAULTS[slot][k]);
  return !isDefault && !matchesStyleDefaults(slot, it);
}
/**
 * The item as it would be with this style: it brings the style's own colours, unless you've picked
 * your own (then they stay, whether the item was on or off, so taking it off and on never loses them).
 */
function withStyle(slot, style) {
  const it = { ...st.items[slot] };
  if (style === null) { it.on = false; return it; }
  const d = styleInfo(slot, style)?.[3];
  if (d && !ownColours(slot, it)) Object.assign(it, d);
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
  if (st.tab === 'walk') { grid.innerHTML = walkGrid(); return; }
  if (st.tab === 'emotes') { grid.innerHTML = emotesGrid(); return; }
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

// Wearing your cosmetics while you show off a walk or an emote, so the scarf and wings move with it.
const showItems = () => Object.fromEntries(Object.entries(st.items).filter(([k, v]) => !v || v.on !== false || k === 'walk' || k === 'emotes'));
const SIDE = { target: 1.05, dist: 5.8, yaw: 1.2 };
const EMOTE_VIEW = { target: 1.15, dist: 5.6, yaw: 0.5 };
function walkGrid() {
  const cur = st.items.walk.style;
  let html = `<div class="grid-head"><b>Walk style</b><small>Hover to see it, click to walk that way. Everyone with Voidscar sees it in game.</small></div>`;
  for (const w of SCHEMA.walks) {
    const on = cur === w.id;
    const thumb = thumbImg(`walk:${w.id}`, { ...showItems(), walk: { ...st.items.walk, style: w.id } }, st.skin, SIDE, { walk: w.id, stride: 0.12 });
    html += card({ on, name: w.name, sub: w.about, badge: on ? 'Walking' : '', thumb, glyph: '⟿', attrs: `data-walk="${w.id}"` });
  }
  return html;
}
function emotesGrid() {
  const wheel = st.items.emotes.wheel, sel = st.wheelSlot;
  let html = `<div class="grid-head"><b>Emotes</b><small>${sel === null ? 'Hover to play one. Pick a wheel slot below, then an emote to put it there.' : `Pick an emote for slot ${sel + 1}.`}</small></div>`;
  for (const e of SCHEMA.emotes) {
    const slots = wheel.map((id, i) => (id === e.id ? i + 1 : 0)).filter(Boolean);
    html += card({
      on: sel !== null && wheel[sel] === e.id, name: `${e.icon}  ${e.name}`, sub: e.about, badge: slots.length ? `Slot ${slots.join(', ')}` : '',
      thumb: thumbImg(`emote:${e.id}`, showItems(), st.skin, EMOTE_VIEW, { emote: e.id, u: e.id === 'backflip' ? 0.42 : e.id === 'wave' ? 0.33 : 0.5 }), attrs: `data-emote="${e.id}"`,
    });
  }
  // the wheel you get on B in game: six slots round a ring
  const R = 150;
  const slots = wheel.map((id, i) => {
    const a = (i / SCHEMA.wheel.slots) * Math.PI * 2 - Math.PI / 2, e = EMOTES[id];
    return `<button type="button" class="wheel-slot${sel === i ? ' sel' : ''}${e ? '' : ' empty'}" data-wslot="${i}" style="left:calc(50% + ${Math.round(Math.cos(a) * R)}px);top:calc(50% + ${Math.round(Math.sin(a) * R)}px)" aria-label="Slot ${i + 1}: ${e ? escape(e.name) : 'empty'}">
      <i aria-hidden="true">${e ? e.icon : '+'}</i><small>${e ? escape(e.name) : `Slot ${i + 1}`}</small>${e ? `<span class="clear" data-wclear="${i}" title="Empty this slot">✕</span>` : ''}</button>`;
  }).join('');
  html += `<div class="wheel-config"><div class="wheel-head"><b>Emote wheel</b><small>Hold <kbd>${SCHEMA.wheel.key}</kbd> in game, point at an emote, let go. Players near you with Voidscar see it.</small><button type="button" class="ghost small" data-act="wheel-reset">Reset wheel</button></div>
    <div class="wheel"><div class="wheel-ring"></div><div class="wheel-core"><kbd>${SCHEMA.wheel.key}</kbd></div>${slots}</div></div>`;
  return html;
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
  else if (c.dataset.walk) { studio?.setWalkStyle(c.dataset.walk); studio?.setAnim('walk'); }
  else if (c.dataset.emote && studio?.emoteId !== c.dataset.emote) studio?.playEmote(c.dataset.emote);
});
grid.addEventListener('pointerout', (e) => {
  const c = e.target.closest('.item-card');
  if (!c || c.contains(e.relatedTarget)) return;
  previewItems(st.items);
  if (c.dataset.outfit || c.dataset.skin) showSkin(st.skin);
  if (c.dataset.walk) { studio?.setWalkStyle(null); studio?.setAnim(q('#animSeg .on')?.dataset.v || 'idle'); }
  if (c.dataset.emote && EMOTES[c.dataset.emote].clip.loop) studio?.stopEmote();
});
grid.addEventListener('click', async (e) => {
  const wc = e.target.closest('[data-wclear]');
  if (wc) { e.stopPropagation(); const wheel = [...st.items.emotes.wheel]; wheel[+wc.dataset.wclear] = null; st.items.emotes = { ...st.items.emotes, wheel }; return changed(); }
  const ws = e.target.closest('[data-wslot]');
  if (ws) { st.wheelSlot = st.wheelSlot === +ws.dataset.wslot ? null : +ws.dataset.wslot; st.slot = 'emotes'; return renderGrid(); }
  const tool = e.target.closest('[data-oact]');
  if (tool) { e.stopPropagation(); return outfitTool(tool.dataset.oact, tool.dataset.id); }
  const c = e.target.closest('.item-card');
  if (!c) return;
  if (c.dataset.slot) return equip(c.dataset.slot, c.dataset.style || null);
  if (c.dataset.walk) {
    const w = WALKS[c.dataset.walk], cur = st.items.walk, prev = WALKS[cur.style];
    // a new style brings its own colours, unless you picked your own
    const own = prev && (cur.color !== prev.defaults.primary || cur.accent !== prev.defaults.accent);
    st.items.walk = { ...cur, style: w.id, ...(own ? {} : { color: w.defaults.primary, accent: w.defaults.accent, glow: w.defaults.bloom || cur.glow }) };
    st.slot = 'walk';
    studio?.setWalkStyle(null);
    return changed();
  }
  if (c.dataset.emote) {
    studio?.playEmote(c.dataset.emote);
    st.slot = 'emotes';
    if (st.wheelSlot !== null) {
      const wheel = st.items.emotes.wheel.map((id) => (id === c.dataset.emote ? null : id));
      wheel[st.wheelSlot] = c.dataset.emote;
      st.items.emotes = { ...st.items.emotes, wheel };
      st.wheelSlot = null;
      return changed();
    }
    return renderCustomise();
  }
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
  if (act === 'wheel-reset') { st.items.emotes = { ...st.items.emotes, wheel: [...SCHEMA.wheel.defaults] }; st.wheelSlot = null; changed(); }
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
  if (st.tab === 'walk') st.slot = 'walk';
  if (st.tab === 'emotes') st.slot = 'emotes';
  if (st.tab !== 'emotes') st.wheelSlot = null;
  // point the camera where the tab's things are
  const focus = { scarves: 'upper', head: 'head', wings: 'back', effects: 'wide', outfits: 'full', skins: 'full', walk: 'side', emotes: 'emote' }[st.tab];
  qa('#focusSeg button').forEach((x) => x.classList.toggle('on', x.dataset.v === focus));
  studio?.setFocus(focus);
  // the Walk Style tab shows you walking, side on
  const anim = st.tab === 'walk' ? 'walk' : (st.animBefore || q('#animSeg .on')?.dataset.v || 'idle');
  if (st.tab === 'walk' && !st.animBefore) st.animBefore = q('#animSeg .on')?.dataset.v || 'idle';
  if (st.tab !== 'walk') st.animBefore = null;
  qa('#animSeg button').forEach((x) => x.classList.toggle('on', x.dataset.v === anim));
  studio?.setAnim(anim);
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
  const slot = st.slot, meta = SLOTS[slot], it = st.items[slot], on = isOn(slot);
  q('#customise').classList.toggle('off', !on);
  q('#czSlot').textContent = meta.label;
  q('#czName').textContent = slot === 'walk' ? (on ? `${WALKS[it.style].name} trail` : 'Pick a walk style to colour its trail')
    : slot === 'emotes' ? 'Emote colours' : on ? styleInfo(slot, it.style)?.[1] || meta.label : `Pick a ${meta.label.toLowerCase()} to customise it`;
  colourRow(q('.cz-colors[data-key="color"]'), slot, 'color');
  q('#czSecondField').classList.toggle('hidden', !meta.second);
  if (meta.second) { q('#czSecondLabel').textContent = meta.second[1]; colourRow(q('.cz-colors[data-key="second"]'), slot, meta.second[0]); }
  q('.cz-glow').classList.toggle('hidden', slot === 'ears' || slot === 'tail'); // fur doesn't glow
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
  try { data = await api().cosmetics.get(); } catch (e) {
    const again = /needs refreshing/.test(e?.message || '');
    q('#cosSignin p').textContent = again ? 'Your Microsoft sign-in needs refreshing before you can pick cosmetics.' : 'Sign in with your Microsoft account to pick your cosmetics.';
    q('#cosSignin button').textContent = again ? 'Sign in again' : 'Sign in';
    q('#cosSignin').classList.remove('hidden');
    st.loaded = false; renderCustomise();
    return;
  }
  q('#cosSignin').classList.add('hidden');
  st.account = data.account;
  q('#studioWho').textContent = data.account?.name ? `${data.account.name}'s look` : 'Voidscar Studio';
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
  stageRun();
  if (!st.loaded || !dirty()) await load();
  else { renderGrid(); renderCustomise(); }
};
// The stage draws only while this page is open. While Minecraft runs it stops, so the game has the
// GPU to itself, except while you're actually looking at the launcher (its window focused): then you
// can see what you're picking, and Save shows it in game straight away.
function stageRun() {
  if (!studio) return;
  const page = q('#page-cosmetics').classList.contains('active');
  const gameOn = document.body.classList.contains('eco') || document.body.classList.contains('playing');
  if (page && (!gameOn || document.hasFocus())) studio.start(); else studio.stop();
}
new MutationObserver(stageRun).observe(q('#page-cosmetics'), { attributes: true, attributeFilter: ['class'] });
window.addEventListener('voidscar:eco', stageRun);
window.addEventListener('focus', stageRun);
window.addEventListener('blur', stageRun);
window.addEventListener('voidscar:quality', (e) => studio?.setQuality(e.detail));
// changed in the game's Voidscar menu: show it here too, unless you're in the middle of something
api()?.cosmetics?.onChanged?.(() => { if (q('#page-cosmetics').classList.contains('active') && !dirty()) load(); });
// the Wardrobe put a skin on: show it
renderGrid(); renderCustomise();
if (q('#page-cosmetics').classList.contains('active')) window.renderCosmetics();
