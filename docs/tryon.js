/* Voidscar website: try the cosmetics on in 3D. Uses the launcher's studio (studio.js), so the shapes
   and animations are the same as in the launcher and in game. */
import { Studio } from './studio.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

const ITEMS = [
  { id: 'scarf', name: 'Scarf', icon: '≋', colors: [['color', 'Cloth'], ['trim', 'Trim']], styles: [['void', 'Void Scarf'], ['tattered', 'Tattered Rift'], ['crimson', 'Crimson Wrap']] },
  { id: 'aura', name: 'Effect', icon: '✦', colors: [['color', 'Colour'], ['accent', 'Accent']], styles: [['embers', 'Void Embers'], ['rift', 'Shadow Rift'], ['sparks', 'Crimson Sparks'], ['runes', 'Amethyst Runes']] },
  { id: 'wings', name: 'Abyssal Wings', icon: '⟁', colors: [['color', 'Colour']], styles: [['seraph', 'Seraph'], ['fallen', 'Fallen']] },
  { id: 'cloak', name: 'Rift Cloak', icon: '▼', colors: [['color', 'Cloth'], ['trim', 'Rift']], styles: [['rift', 'Rift seam'], ['sigil', 'Sigil'], ['scar', 'Scar'], ['plain', 'Plain']] },
  { id: 'horns', name: 'Void Horns', icon: '◆', colors: [['color', 'Horn'], ['tip', 'Glow']], styles: [['swept', 'Swept'], ['ram', 'Ram']] },
  { id: 'crown', name: 'Floating Crown', icon: '♛', colors: [['color', 'Colour']], styles: [['crown', 'Crown'], ['halo', 'Halo']] },
];
const DEFAULTS = {
  horns: { on: true, color: '#1a1524', style: 'ram', tip: '#c026d3', glow: 80 },
  cloak: { on: false, color: '#12101a', style: 'rift', trim: '#9333ea', glow: 70 },
  scarf: { on: true, color: '#120e1f', style: 'tattered', trim: '#c026d3', glow: 85 },
  crown: { on: false, color: '#c4b5fd', style: 'crown', glow: 70 },
  wings: { on: false, color: '#2e2442', style: 'fallen', glow: 75 },
  aura: { on: true, color: '#a855f7', style: 'runes', accent: '#c084fc', glow: 80 },
};
const PRESETS = ['#9333ea', '#c026d3', '#f43f5e', '#a855f7', '#22d3ee', '#f8fafc', '#12101a', '#5b0f1f'];
const items = structuredClone(DEFAULTS);

const canvas = $('#cvStudio');
if (canvas) {
  const studio = new Studio(canvas);
  studio.setItems(items);
  const itemsEl = $('#items'), skinMsg = $('#skinMsg');

  function render() {
    itemsEl.innerHTML = ITEMS.map((d) => {
      const v = items[d.id];
      return `<div class="item ${v.on ? 'on' : ''}" data-item="${d.id}">
        <header><span class="glyph" aria-hidden="true">${d.icon}</span><b>${esc(d.name)}</b>
          <label class="switch"><input type="checkbox" data-on="${d.id}" ${v.on ? 'checked' : ''} aria-label="Wear ${esc(d.name)}" /><i></i></label></header>
        <div class="opts">
          <div class="styles">${d.styles.map(([k, l]) => `<button type="button" data-style="${d.id}" data-v="${k}" class="${v.style === k ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>
          ${d.colors.map(([key, label]) => `<div class="row"><span>${esc(label)}</span><div class="dots">${PRESETS.map((c) => `<button type="button" style="background:${c}" data-color="${d.id}.${key}" data-c="${c}" class="${v[key] === c ? 'on' : ''}" aria-label="${esc(label)} ${c}"></button>`).join('')}</div></div>`).join('')}
          <div class="row"><span>Glow</span><input type="range" min="0" max="100" step="5" value="${v.glow}" data-glow="${d.id}" aria-label="${esc(d.name)} glow" /></div>
        </div></div>`;
    }).join('');
  }
  itemsEl.addEventListener('change', (e) => { const on = e.target.closest('[data-on]'); if (on) { items[on.dataset.on].on = on.checked; on.closest('.item').classList.toggle('on', on.checked); } });
  itemsEl.addEventListener('input', (e) => { const g = e.target.closest('[data-glow]'); if (g) items[g.dataset.glow].glow = +g.value; });
  itemsEl.addEventListener('click', (e) => {
    const st = e.target.closest('[data-style]');
    if (st) { items[st.dataset.style].style = st.dataset.v; itemsEl.querySelectorAll(`[data-style="${st.dataset.style}"]`).forEach((b) => b.classList.toggle('on', b === st)); }
    const c = e.target.closest('[data-color]');
    if (c) { const [i, k] = c.dataset.color.split('.'); items[i][k] = c.dataset.c; itemsEl.querySelectorAll(`[data-color="${c.dataset.color}"]`).forEach((b) => b.classList.toggle('on', b === c)); }
  });
  document.querySelectorAll('#camSeg button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('#camSeg button').forEach((x) => x.classList.toggle('on', x === b));
    studio.setFocus(b.dataset.v);
  }));
  document.querySelectorAll('#animSeg button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('#animSeg button').forEach((x) => x.classList.toggle('on', x === b));
    studio.setAnim(b.dataset.v);
  }));

  const loadImg = (src, cors) => new Promise((res, rej) => { const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const slim = (img) => { try { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(54, 20, 1, 12).data.every((v, i) => i % 4 !== 3 || v === 0); } catch { return false; } };
  const useSkin = (img) => studio.setSkin(img, slim(img) ? 'slim' : 'classic');
  loadImg('img/skin.png').then(useSkin).catch(() => {});
  $('#skinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#skinName').value.trim();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) { skinMsg.textContent = 'Usernames are 3 to 16 letters, numbers or underscores.'; return; }
    skinMsg.textContent = `Looking for ${name}'s skin…`;
    try { useSkin(await loadImg(`https://mc-heads.net/skin/${encodeURIComponent(name)}`, true)); skinMsg.textContent = `Showing ${name}'s skin.`; }
    catch { skinMsg.textContent = `Couldn't find a skin for ${name}. Check the spelling and try again.`; }
  });
  render();
  studio.render(40, 0); // never blank, even before it scrolls into view
  if (reduce) setInterval(() => studio.render(40, 0.1), 200);
  else new IntersectionObserver((es) => { if (es[0].isIntersecting) studio.start(); else studio.stop(); }).observe(canvas);
}
