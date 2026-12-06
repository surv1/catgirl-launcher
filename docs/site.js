/* Voidscar website: the 3D stage (emotes with their sounds, walk styles, cosmetics) and the download links.
   The stage is the launcher's studio (studio.js), so shapes, animations and sound timing match the game. */
import { Studio, EMOTES, WALKS } from './studio.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ top bar gets a line once you scroll */
const top = $('#top');
const onScroll = () => top.classList.toggle('scrolled', scrollY > 8);
addEventListener('scroll', onScroll, { passive: true }); onScroll();

/* ------------------------------------------------------------------ downloads: point at the newest release */
fetch('https://api.github.com/repos/surv1/catgirl-launcher/releases/latest')
  .then((r) => (r.ok ? r.json() : null))
  .then((rel) => {
    if (!rel?.assets) return;
    const ver = String(rel.tag_name || '').replace(/^v/, '');
    const mb = (a) => `${(a.size / 1048576).toFixed(a.size > 20 * 1048576 ? 0 : 1)} MB`;
    const find = {
      exe: (n) => /Setup.*\.exe$/i.test(n),
      appimage: (n) => /\.AppImage$/i.test(n),
      client: (n) => /^voidscar-client-.*\.jar$/i.test(n),
      cosmetics: (n) => /^voidscar-cosmetics-.*\.jar$/i.test(n),
    };
    for (const [kind, test] of Object.entries(find)) {
      const a = rel.assets.find((x) => test(x.name));
      if (!a) { document.querySelectorAll(`[data-file="${kind}"]`).forEach((el) => el.closest('li')?.remove()); continue; }
      document.querySelectorAll(`[data-dl="${kind}"]`).forEach((el) => { el.href = a.browser_download_url; });
      document.querySelectorAll(`[data-file="${kind}"]`).forEach((el) => { const f = document.createElement('small'); f.className = 'fn'; f.textContent = `${a.name}, ${mb(a)}`; el.after(f); });
    }
    if (ver) {
      $('#verLine').textContent = `Voidscar ${ver}`;
      $('#heroNote').textContent = `Version ${ver}, free for Windows 10, 11 and Linux. You need Minecraft: Java Edition.`;
    }
  })
  .catch(() => {});

/* ------------------------------------------------------------------ the stage */
const canvas = $('#cvStudio');
const studio = new Studio(canvas);
const loadImg = (src, cors) => new Promise((res, rej) => { const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = src; });
const slim = (img) => { try { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(54, 20, 1, 12).data.every((v, i) => i % 4 !== 3 || v === 0); } catch { return false; } };
const useSkin = (img) => studio.setSkin(img, slim(img) ? 'slim' : 'classic');
loadImg('img/skin.png').then(useSkin).catch(() => {});

/* --- sound: the studio says when an emote's sound starts (and when a looping one should stop) */
let soundOn = true, audio = null;
const soundBtn = $('#soundToggle');
soundBtn.addEventListener('click', () => {
  soundOn = !soundOn;
  soundBtn.setAttribute('aria-pressed', String(soundOn));
  $('#soundLabel').textContent = soundOn ? 'Sound on' : 'Sound off';
  if (!soundOn && audio) { audio.pause(); audio = null; }
});
const canOgg = !!document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"');
studio.onSound = (id, sound) => {
  if (audio) { audio.pause(); audio = null; }
  if (!sound || !soundOn) return;
  audio = new Audio(`sounds/${id}.${canOgg ? 'ogg' : 'mp3'}`);
  audio.volume = Math.min(1, sound.volume * 0.85);
  audio.play().catch(() => {});
};

/* --- emotes: one row each, with the sound's waveform; a playhead runs over it while the emote plays */
const PEAKS = await fetch('sounds/peaks.json').then((r) => r.json()).catch(() => ({}));
const emoteList = $('#list-emotes');
function waveSvg(peaks) {
  if (!peaks?.length) return '';
  const n = peaks.length, w = 2, gap = 1.2, W = n * (w + gap);
  const bars = peaks.map((p, i) => { const h = Math.max(1.5, Math.sqrt(p) * 26); return `<rect x="${(i * (w + gap)).toFixed(1)}" y="${((26 - h) / 2).toFixed(1)}" width="${w}" height="${h.toFixed(1)}" rx="1"/>`; }).join('');
  return `<svg class="base" viewBox="0 0 ${W} 26" preserveAspectRatio="none" aria-hidden="true">${bars}</svg><svg class="lit" viewBox="0 0 ${W} 26" preserveAspectRatio="none" aria-hidden="true">${bars}</svg>`;
}
const secs = (s) => `${s.toFixed(s % 1 ? 1 : 0)} s`;
emoteList.innerHTML = Object.values(EMOTES).map((e) => `
  <button type="button" class="row" data-emote="${e.id}" aria-pressed="false">
    <b>${esc(e.name)}</b><span class="len">${e.clip.loop ? 'loops' : secs(e.clip.length)}</span>
    <small>${esc(e.about)}</small>
    <span class="wave">${waveSvg(PEAKS[e.id])}</span>
  </button>`).join('');
emoteList.addEventListener('click', (ev) => {
  const row = ev.target.closest('[data-emote]');
  if (!row) return;
  const id = row.dataset.emote;
  if (row.getAttribute('aria-pressed') === 'true' && EMOTES[id].clip.loop) { studio.stopEmote(); mark(null); return; }
  studio.setAnim('idle');
  studio.playEmote(id);
  mark(id);
  ensureRunning();
});
function mark(id) {
  emoteList.querySelectorAll('[data-emote]').forEach((r) => {
    r.setAttribute('aria-pressed', String(r.dataset.emote === id));
    $('.lit', r)?.style.setProperty('clip-path', 'inset(0 100% 0 0)');
  });
}
studio.onEmote = (id) => { if (!id) mark(null); };
// the playhead: where the emote is in its clip (the sound is cut to the clip, so they line up)
function playhead() {
  const em = studio.emote;
  if (em && em.end === null) {
    const clip = EMOTES[em.id].clip;
    let u = (studio.clock - em.start) / clip.length;
    u = clip.loop ? u % 1 : Math.min(1, u);
    const lit = $(`[data-emote="${em.id}"] .lit`, emoteList);
    if (lit) lit.style.clipPath = `inset(0 ${((1 - u) * 100).toFixed(2)}% 0 0)`;
  }
  requestAnimationFrame(playhead);
}
requestAnimationFrame(playhead);

/* --- walk styles */
const walkList = $('#list-walks');
walkList.innerHTML = Object.values(WALKS).map((w) => `
  <button type="button" class="row" data-walk="${w.id}" aria-pressed="false"><b>${esc(w.name)}</b><small>${esc(w.about)}</small></button>`).join('');
walkList.addEventListener('click', (ev) => {
  const row = ev.target.closest('[data-walk]');
  if (!row) return;
  walkList.querySelectorAll('[data-walk]').forEach((r) => r.setAttribute('aria-pressed', String(r === row)));
  studio.stopEmote(); mark(null);
  studio.setWalkStyle(row.dataset.walk);
  studio.setAnim('walk');
  ensureRunning();
});

/* --- cosmetics */
const ITEMS = [
  { id: 'scarf', name: 'Scarf', colors: [['color', 'Cloth'], ['trim', 'Trim']], styles: [['void', 'Void Scarf'], ['tattered', 'Tattered Rift'], ['crimson', 'Crimson Wrap']] },
  { id: 'aura', name: 'Effect', colors: [['color', 'Colour'], ['accent', 'Accent']], styles: [['embers', 'Void Embers'], ['rift', 'Shadow Rift'], ['sparks', 'Crimson Sparks'], ['runes', 'Amethyst Runes']] },
  { id: 'wings', name: 'Abyssal Wings', colors: [['color', 'Colour']], styles: [['seraph', 'Seraph'], ['fallen', 'Fallen']] },
  { id: 'cloak', name: 'Rift Cloak', colors: [['color', 'Cloth'], ['trim', 'Rift']], styles: [['rift', 'Rift seam'], ['sigil', 'Sigil'], ['scar', 'Scar'], ['plain', 'Plain']] },
  { id: 'horns', name: 'Void Horns', colors: [['color', 'Horn'], ['tip', 'Glow']], styles: [['swept', 'Swept'], ['ram', 'Ram']] },
  { id: 'crown', name: 'Floating Crown', colors: [['color', 'Colour']], styles: [['crown', 'Crown'], ['halo', 'Halo']] },
  { id: 'ears', name: 'Ears', colors: [['color', 'Fur'], ['inner', 'Inner ear']], styles: [['fox', 'Fox'], ['lynx', 'Lynx'], ['wolf', 'Wolf']], glowless: true,
    presets: ['#e8833a', '#b8956a', '#6b6f7a', '#f8fafc', '#1f1a2b', '#f6c9b3', '#f9a8d4', '#9333ea'] },
  { id: 'tail', name: 'Tail', colors: [['color', 'Fur'], ['tip', 'Tip']], styles: [['fluffy', 'Fluffy'], ['sleek', 'Sleek'], ['twin', 'Twin'], ['nine', 'Nine-Tail']], glowless: true,
    presets: ['#e8833a', '#f2d7a8', '#f8fafc', '#2a2236', '#6b6f7a', '#fdf4e7', '#c4b5fd', '#9333ea'] },
  { id: 'headwear', name: 'Headwear', colors: [['color', 'Colour'], ['second', 'Detail']], styles: [['top-hat', 'Top Hat'], ['headphones', 'Headphones']] },
];
const items = {
  horns: { on: false, color: '#1a1524', style: 'ram', tip: '#c026d3', glow: 80 },
  cloak: { on: false, color: '#12101a', style: 'rift', trim: '#9333ea', glow: 70 },
  scarf: { on: true, color: '#120e1f', style: 'tattered', trim: '#c026d3', glow: 85 },
  crown: { on: false, color: '#c4b5fd', style: 'halo', glow: 70 },
  wings: { on: false, color: '#2e2442', style: 'fallen', glow: 75 },
  aura: { on: false, color: '#a855f7', style: 'runes', accent: '#c084fc', glow: 80 },
  ears: { on: false, color: '#e8833a', style: 'fox', inner: '#f6c9b3', glow: 70 },
  tail: { on: false, color: '#e8833a', style: 'fluffy', tip: '#fdf4e7', glow: 70 },
  headwear: { on: false, color: '#2a2236', style: 'top-hat', second: '#f9a8d4', glow: 80 },
};
const PRESETS = ['#9333ea', '#c026d3', '#f43f5e', '#a855f7', '#22d3ee', '#f8fafc', '#12101a', '#5b0f1f'];
studio.setItems(items);
const itemsEl = $('#items');
itemsEl.innerHTML = ITEMS.map((d) => {
  const v = items[d.id];
  return `<div class="item ${v.on ? 'on' : ''}" data-item="${d.id}">
    <header><b>${esc(d.name)}</b><label class="switch"><input type="checkbox" data-on="${d.id}" ${v.on ? 'checked' : ''} aria-label="Wear ${esc(d.name)}" /><i></i></label></header>
    <div class="opts">
      <div class="chips">${d.styles.map(([k, l]) => `<button type="button" data-style="${d.id}" data-v="${k}" class="${v.style === k ? 'on' : ''}" aria-pressed="${v.style === k}">${esc(l)}</button>`).join('')}</div>
      ${d.colors.map(([key, label]) => `<div class="tone"><span>${esc(label)}</span><div class="dots">${(d.presets || PRESETS).map((c) => `<button type="button" style="background:${c}" data-color="${d.id}.${key}" data-c="${c}" class="${v[key] === c ? 'on' : ''}" aria-label="${esc(label)} ${c}"></button>`).join('')}</div></div>`).join('')}
      ${d.glowless ? '' : `<div class="tone"><span>Glow</span><input type="range" min="0" max="100" step="5" value="${v.glow}" data-glow="${d.id}" aria-label="${esc(d.name)} glow" /></div>`}
    </div></div>`;
}).join('');
itemsEl.addEventListener('change', (e) => { const on = e.target.closest('[data-on]'); if (on) { items[on.dataset.on].on = on.checked; on.closest('.item').classList.toggle('on', on.checked); ensureRunning(); } });
itemsEl.addEventListener('input', (e) => { const g = e.target.closest('[data-glow]'); if (g) { items[g.dataset.glow].glow = +g.value; ensureRunning(); } });
itemsEl.addEventListener('click', (e) => {
  const st = e.target.closest('[data-style]');
  if (st) { items[st.dataset.style].style = st.dataset.v; itemsEl.querySelectorAll(`[data-style="${st.dataset.style}"]`).forEach((b) => { b.classList.toggle('on', b === st); b.setAttribute('aria-pressed', String(b === st)); }); }
  const c = e.target.closest('[data-color]');
  if (c) { const [i, k] = c.dataset.color.split('.'); items[i][k] = c.dataset.c; itemsEl.querySelectorAll(`[data-color="${c.dataset.color}"]`).forEach((b) => b.classList.toggle('on', b === c)); }
  if (st || c) ensureRunning();
});
const skinMsg = $('#skinMsg');
const SKIN_API = 'https://api.catgirlclient.lol/api/skin?q=';
const LAST_SKIN = 'voidscar.trySkin';
// Your own skin, straight from Mojang through our service (it also takes a NameMC player or skin
// link). If that can't be reached, a plain username still works through mc-heads.net.
async function findSkin(text) {
  try {
    const r = await fetch(SKIN_API + encodeURIComponent(text));
    if (r.status === 404 || r.status === 400) return { error: (await r.json().catch(() => ({}))).error || 'No skin found.' };
    if (r.ok) {
      const url = URL.createObjectURL(await r.blob());
      const img = await loadImg(url); URL.revokeObjectURL(url);
      return { img, model: r.headers.get('x-skin-model') };
    }
  } catch { /* fall back below */ }
  if (!/^[A-Za-z0-9_]{2,16}$/.test(text)) return { error: "Couldn't load that link right now. Try a username." };
  try { return { img: await loadImg(`https://mc-heads.net/skin/${encodeURIComponent(text)}`, true), model: null }; } catch { return { error: 'No skin found.' }; }
}
async function trySkin(text, quiet = false) {
  const label = /namemc\.com/i.test(text) ? 'that skin' : `${text}'s skin`;
  if (!quiet) skinMsg.textContent = `Looking for ${label}…`;
  const got = await findSkin(text);
  if (got.error) { if (!quiet) skinMsg.textContent = `${got.error} Check the spelling and try again.`; return; }
  studio.setSkin(got.img, got.model || (slim(got.img) ? 'slim' : 'classic'));
  skinMsg.textContent = `Showing ${label}.`;
  try { localStorage.setItem(LAST_SKIN, text); } catch { /* private window */ }
  ensureRunning();
}
$('#skinForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('#skinName').value.trim();
  if (!text) { skinMsg.textContent = 'Type your Minecraft username, or paste a NameMC link.'; return; }
  trySkin(text);
});
// came back: you again, not the sample skin
try { const last = localStorage.getItem(LAST_SKIN); if (last) { $('#skinName').value = last; trySkin(last, true); } } catch { /* storage off */ }

/* --- tabs (arrow keys move between them, as tabs should) */
const tabs = [...document.querySelectorAll('.tabs [role="tab"]')];
function select(tab) {
  tabs.forEach((t) => { const on = t === tab; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; $('#' + t.getAttribute('aria-controls')).hidden = !on; });
  if (tab.id === 'tab-wear') studio.setFocus('full');
  if (tab.id !== 'tab-walks') { studio.setAnim('idle'); walkList.querySelectorAll('[data-walk]').forEach((r) => r.setAttribute('aria-pressed', 'false')); }
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => select(t));
  t.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); select(n);
  });
});

/* --- render only while the stage is on screen; with reduced motion, only when something changes */
let visible = false, idleTimer = 0;
studio.render(40, 0); // never blank
function ensureRunning() {
  if (!visible) return;
  studio.start();
  if (reduce) { clearTimeout(idleTimer); idleTimer = setTimeout(() => studio.stop(), 6000); }
}
new IntersectionObserver(([e]) => {
  visible = e.isIntersecting;
  if (!visible) { studio.stop(); if (audio) { audio.pause(); audio = null; } }
  else if (!reduce) studio.start();
}, { threshold: 0.15 }).observe(canvas);
canvas.addEventListener('pointerdown', ensureRunning);

