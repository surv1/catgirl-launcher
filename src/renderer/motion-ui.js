/* Voidscar Launcher – motion. Uses Motion (motion.dev, the library behind Framer Motion; its
   standalone build, since the launcher is plain JavaScript rather than React) for:
   - the dock's active pill, gliding between pages on a spring (like a shared layoutId)
   - page changes: the old page fades up and out, the new one rises in (like AnimatePresence, mode "wait")
   - cards entering in a stagger when a page, tab or section opens
   - sliding indicators under/behind the active tab of every tab bar
   - cards that lift on hover (scale 1.02, y -3), press in on click (scale 0.97), and have a glow
     round their edge that follows the cursor
   Eco Mode (a game is running) and reduced-motion skip all of it. */
(() => {
  const M = window.Motion;
  if (!M?.animate) return;
  const { animate, stagger } = M;
  const SPRING = { type: 'spring', stiffness: 520, damping: 40, mass: 0.9 };
  const LIFT = { type: 'spring', stiffness: 420, damping: 26 };
  const PRESS = { type: 'spring', stiffness: 900, damping: 30 };
  const EASE = [0.22, 1, 0.36, 1];
  const calm = () => document.body.classList.contains('eco') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------- the dock: active pill + tooltips ---------------- */
  const dock = document.querySelector('.sidebar.dock');
  const pill = dock?.querySelector('.dock-pill');
  let pillShown = false;
  function placePill() {
    if (!dock || !pill) return;
    const a = dock.querySelector('.nav.active');
    if (!a) { animate(pill, { opacity: 0 }, { duration: 0.15 }); pillShown = false; return; }
    const horiz = document.body.classList.contains('nav-bottom') || document.body.classList.contains('nav-top');
    const to = horiz ? { x: a.offsetLeft, y: 0 } : { x: 0, y: a.offsetTop };
    animate(pill, { ...to, opacity: 1 }, !pillShown || calm() ? { duration: 0 } : SPRING);
    pillShown = true;
  }
  if (dock) {
    new MutationObserver(placePill).observe(dock, { attributes: true, subtree: true, attributeFilter: ['class'] });
    new MutationObserver(() => { pillShown = false; requestAnimationFrame(placePill); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', () => { pillShown = false; placePill(); });
    requestAnimationFrame(placePill);

    const tip = document.createElement('div');
    tip.className = 'dock-tip';
    document.body.append(tip);
    dock.addEventListener('pointerover', (e) => {
      const el = e.target.closest('[data-tip]');
      if (!el || el.contains(e.relatedTarget)) return;
      const name = el.id === 'accountChip' ? (document.querySelector('#accountName')?.textContent || 'Accounts') : el.dataset.tip;
      tip.textContent = name;
      const r = el.getBoundingClientRect(), b = document.body.classList;
      const horiz = b.contains('nav-bottom') || b.contains('nav-top'), right = b.contains('nav-right');
      tip.style.left = `${horiz ? r.left + r.width / 2 - tip.offsetWidth / 2 : right ? r.left - tip.offsetWidth - 14 : r.right + 14}px`;
      tip.style.top = `${horiz ? (b.contains('nav-top') ? r.bottom + 10 : r.top - tip.offsetHeight - 10) : r.top + r.height / 2 - tip.offsetHeight / 2}px`;
      animate(tip, { opacity: [0, 1], x: horiz ? 0 : [right ? 6 : -6, 0], y: horiz ? [4, 0] : 0 }, { duration: 0.18, ease: EASE });
    });
    dock.addEventListener('pointerout', (e) => {
      const el = e.target.closest('[data-tip]');
      if (!el || el.contains(e.relatedTarget)) return;
      animate(tip, { opacity: 0 }, { duration: 0.12 });
    });
  }

  /* ---------------- cards coming in ---------------- */
  const CARDS = '.icard, .item-card, .card, .preset, .game-theme, .set-group, .ibox, .stats-row .stat, .world, .hero, .account, .mod, .java-row, .wheel-config, .boost, .set-shell, .insp-head';
  function enter(root) {
    if (calm() || !root) return;
    const list = [...root.querySelectorAll(CARDS)].filter((el) => el.offsetParent !== null && !el.parentElement.closest(CARDS)).slice(0, 36);
    if (!list.length) return;
    animate(list, { opacity: [0, 1], y: [12, 0] }, { delay: stagger(0.028), duration: 0.38, ease: EASE });
  }
  window.enterCards = enter;

  // content that's swapped right after a tab, section or page click comes in with a stagger
  let intent = 0;
  document.addEventListener('pointerdown', (e) => {
    if (e.target.closest('[data-tab], [data-sec], [data-itab], [data-page], [data-edit], #inspBack, .tab, #newInstanceBtn, [data-walk], [data-act="wheel-reset"]')) intent = performance.now();
  }, true);
  const watch = ['#studioGrid', '#setContent', '#inspBody', '#instanceGrid', '#modsInstalled', '#modResults', '#accountList'];
  for (const sel of watch) {
    const el = document.querySelector(sel);
    if (!el) continue;
    let queued = false;
    new MutationObserver(() => {
      if (performance.now() - intent > 700 || queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; enter(el); });
    }).observe(el, { childList: true });
  }

  /* ---------------- pages: out, then in ---------------- */
  const go0 = window.go;
  let turn = 0;
  if (typeof go0 === 'function') {
    window.go = function go(page) {
      const next = document.getElementById(`page-${page}`);
      const prev = document.querySelector('.page.active');
      if (!next || !prev || prev === next || calm()) { go0(page); if (next && prev !== next) enter(next); return; }
      const my = ++turn;
      animate(prev, { opacity: 0, y: -8 }, { duration: 0.13, ease: 'easeIn' }).then(() => {
        prev.style.opacity = ''; prev.style.transform = '';
        if (my !== turn) return;
        go0(page);
        animate(next, { opacity: [0, 1], y: [14, 0] }, { duration: 0.34, ease: EASE }).then(() => { next.style.transform = ''; });
        enter(next);
      });
      // the dock's pill moves straight away
      document.querySelectorAll('.dock .nav').forEach((n) => n.classList.toggle('active', n.dataset.page === page));
    };
  }

  /* ---------------- tab bars: a sliding indicator ---------------- */
  function indicator(bar, activeSel, kind) {
    if (!bar) return;
    bar.classList.add('has-ind');
    let ind = null, shown = false;
    const place = () => {
      if (!ind || !ind.isConnected) { ind = document.createElement('span'); ind.className = 'tab-ind'; bar.prepend(ind); shown = false; }
      const a = bar.querySelector(activeSel);
      if (!a || !a.offsetParent) { ind.style.opacity = '0'; shown = false; return; }
      const box = kind === 'line'
        ? { x: a.offsetLeft + 10, y: a.offsetTop + a.offsetHeight - 2, width: Math.max(8, a.offsetWidth - 20), height: 2 }
        : { x: a.offsetLeft, y: a.offsetTop, width: a.offsetWidth, height: a.offsetHeight };
      if (!shown || calm()) {
        Object.assign(ind.style, { width: `${box.width}px`, height: `${box.height}px`, left: '0px', top: '0px' });
        animate(ind, { x: box.x, y: box.y, opacity: 1 }, { duration: 0 });
        shown = true;
      } else {
        animate(ind, { x: box.x, y: box.y, width: `${box.width}px`, height: `${box.height}px`, opacity: 1 }, SPRING);
      }
    };
    let raf = 0;
    const soon = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place); };
    new MutationObserver(soon).observe(bar, { attributes: true, subtree: true, attributeFilter: ['class'], childList: true });
    window.addEventListener('resize', () => { shown = false; soon(); });
    // tab bars on hidden pages measure 0 until shown
    new MutationObserver(() => { shown = false; soon(); }).observe(bar.closest('.page') || document.body, { attributes: true, attributeFilter: ['class'] });
    soon();
  }
  indicator(document.querySelector('#studioTabs'), 'button.on', 'line');
  indicator(document.querySelector('#inspTabs'), 'button.on', 'fill');
  indicator(document.querySelector('#setNav'), '[data-sec].on', 'fill');
  indicator(document.querySelector('#page-mods .tabs'), '.tab.active', 'line');

  /* ---------------- cards: lift, press, and a glow that follows the cursor ---------------- */
  const LIFTING = '.icard, .item-card, .preset, .game-theme, .art-tile, .bg-tile, .theme-swatch, .world, .wheel-slot';
  const GLOWING = `${LIFTING}, .ibox, .card, .set-row, .boost`;
  let hovered = null, glowEl = null, mx = 0, my = 0, raf = 0;
  document.addEventListener('pointerover', (e) => {
    const g = e.target.closest(GLOWING);
    if (g !== glowEl) {
      glowEl?.classList.remove('glowing');
      glowEl = g;
      if (g) g.classList.add('glow-edge', 'glowing');
    }
    const c = e.target.closest(LIFTING);
    if (c === hovered) return;
    if (hovered && !calm()) animate(hovered, { scale: 1, y: 0 }, LIFT);
    hovered = c;
    if (c && !calm()) animate(c, { scale: 1.02, y: -3 }, LIFT);
  });
  document.addEventListener('pointerleave', () => {
    if (hovered) animate(hovered, { scale: 1, y: 0 }, LIFT);
    glowEl?.classList.remove('glowing');
    hovered = glowEl = null;
  });
  document.addEventListener('pointermove', (e) => {
    if (!glowEl) return;
    mx = e.clientX; my = e.clientY;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!glowEl) return;
      const r = glowEl.getBoundingClientRect();
      glowEl.style.setProperty('--mx', `${mx - r.left}px`);
      glowEl.style.setProperty('--my', `${my - r.top}px`);
    });
  }, { passive: true });
  document.addEventListener('pointerdown', (e) => {
    const c = e.target.closest(LIFTING);
    if (c && !calm() && !e.target.closest('input, textarea, select')) animate(c, { scale: 0.97, y: -1 }, PRESS);
  });
  document.addEventListener('pointerup', (e) => {
    const c = e.target.closest(LIFTING);
    if (c && !calm()) animate(c, c === hovered ? { scale: 1.02, y: -3 } : { scale: 1, y: 0 }, LIFT);
  });
  // buttons get a smaller spring press
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button.primary, button.ghost, .dock .nav, .wheel-slot');
    if (b && !calm() && !b.closest(LIFTING)) animate(b, { scale: [1, 0.96, 1] }, { duration: 0.28, ease: EASE });
  });

  // the first page
  requestAnimationFrame(() => enter(document.querySelector('.page.active')));
})();
