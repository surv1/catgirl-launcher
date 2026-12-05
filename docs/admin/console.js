// Voidscar Admin Console: the same file runs on the website (/admin) and in the launcher (Ctrl+Shift+A).
// The page hands it an `api` with login(password), call(method, path, body) and logout(); the website
// talks to the API directly, the launcher goes through its main process (the token never reaches the
// page there). Everything a player sent us (names, servers, reasons) is set as text, never as HTML.
(function () {
  'use strict';

  /** h('div.cls', { onclick }, child, 'text') → element. Strings become text nodes. */
  function h(spec, props, ...kids) {
    const [tag, ...cls] = spec.split('.');
    const el = document.createElement(tag || 'div');
    if (cls.length) el.className = cls.join(' ');
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    return el;
  }

  const ago = (ms, now = Date.now()) => {
    if (!ms) return 'never';
    const s = Math.max(0, Math.round((now - ms) / 1000));
    if (s < 45) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return `${Math.round(s / 86400)} d ago`;
  };
  const until = (ms) => (!ms ? 'Permanent' : ms - Date.now() < 86400000 ? `${Math.max(1, Math.round((ms - Date.now()) / 3600000))} h left` : `${Math.round((ms - Date.now()) / 86400000)} d left`);
  const dashed = (u) => (u && u.length === 32 ? `${u.slice(0, 8)}-${u.slice(8, 12)}-${u.slice(12, 16)}-${u.slice(16, 20)}-${u.slice(20)}` : u || '');
  const shortId = (u) => (u && u.length === 32 ? `${u.slice(0, 8)}…${u.slice(-4)}` : u || '');
  const online = (since, now) => {
    const m = since ? Math.round((now - since) / 60000) : 0;
    return m < 1 ? 'Online now' : m < 60 ? `Online ${m} min` : `Online ${Math.round(m / 60)} h`;
  };
  const COSMETIC_NAMES = { horns: 'Horns', cloak: 'Cloak', scarf: 'Scarf', crown: 'Crown', wings: 'Wings', aura: 'Aura', visor: 'Visor', walk: 'Walk' };

  function mount(root, api, opts = {}) {
    root.textContent = '';
    root.classList.add('vsa');
    const state = { tab: 'players', status: 'online', q: '', players: [], bans: [], log: [], online: 0, total: 0, timer: null, busy: false, closed: false };
    const toasts = h('div.vsa-toasts');

    function toast(text, kind = 'ok') {
      const t = h(`div.vsa-toast.vsa-${kind}`, { role: 'status' }, text);
      toasts.append(t);
      setTimeout(() => { t.classList.add('vsa-out'); setTimeout(() => t.remove(), 300); }, 3200);
    }

    async function call(method, path, body) {
      const r = await api.call(method, path, body);
      if (r.status === 401) { stop(); showLogin('Your session ended. Log in again.'); throw new Error('session'); }
      if (r.status >= 400) throw new Error(r.data?.error || `The server said no (${r.status}).`);
      return r.data;
    }

    // ------------------------------------------------------------------ login
    function showLogin(message) {
      root.textContent = '';
      const pw = h('input.vsa-input', { type: 'password', placeholder: 'Admin password', autocomplete: 'current-password', 'aria-label': 'Admin password' });
      const err = h('p.vsa-error', { role: 'alert' }, message || '');
      const btn = h('button.vsa-btn.vsa-primary', { type: 'submit' }, 'Log in');
      const form = h('form.vsa-login.vsa-glass', {
        onsubmit: async (e) => {
          e.preventDefault();
          if (!pw.value) return;
          btn.disabled = true; btn.textContent = 'Checking…'; err.textContent = '';
          try {
            const r = await api.login(pw.value);
            pw.value = '';
            if (r.status !== 200) { err.textContent = r.data?.error || "Couldn't log in."; return; }
            showConsole();
          } catch (ex) { err.textContent = ex.message || "Couldn't reach the server."; }
          finally { btn.disabled = false; btn.textContent = 'Log in'; }
        },
      },
      h('div.vsa-mark', { 'aria-hidden': 'true' }),
      h('h1.vsa-title', {}, 'Voidscar Admin'),
      h('p.vsa-sub', {}, 'Moderator console. Sessions last 8 hours.'),
      pw, err, btn,
      opts.onClose ? h('button.vsa-btn.vsa-ghost', { type: 'button', onclick: opts.onClose }, 'Close') : null);
      root.append(form, toasts);
      setTimeout(() => pw.focus(), 30);
    }

    // ------------------------------------------------------------------ the console
    let body, statOnline, statTotal, statBans, search, tabsEl, filterEl;
    function showConsole() {
      root.textContent = '';
      statOnline = h('b', {}, '–'); statTotal = h('b', {}, '–'); statBans = h('b', {}, '–');
      const tabs = [['players', 'Players'], ['bans', 'Bans'], ['log', 'Log']];
      tabsEl = h('nav.vsa-tabs', { role: 'tablist' }, tabs.map(([id, label]) => h('button.vsa-tab', {
        role: 'tab', 'data-tab': id, 'aria-selected': String(state.tab === id),
        onclick: () => { state.tab = id; render(); refresh(); },
      }, label)));
      search = h('input.vsa-input.vsa-search', { type: 'search', placeholder: 'Search name, UUID, server or IP hash', 'aria-label': 'Search players',
        oninput: () => { state.q = search.value.trim(); clearTimeout(search._t); search._t = setTimeout(refresh, 250); } });
      filterEl = h('div.vsa-seg', { role: 'group', 'aria-label': 'Show' }, [['online', 'Online'], ['all', 'Everyone']].map(([id, label]) =>
        h('button.vsa-segbtn', { 'data-status': id, 'aria-pressed': String(state.status === id), onclick: () => { state.status = id; render(); refresh(); } }, label)));
      body = h('div.vsa-body');
      const header = h('header.vsa-head.vsa-glass', {},
        h('div.vsa-brand', {}, h('div.vsa-mark.vsa-small', { 'aria-hidden': 'true' }), h('span', {}, 'Voidscar ', h('b', {}, 'Admin'))),
        h('div.vsa-stats', {},
          h('span.vsa-stat', {}, h('i.vsa-dot.vsa-live', { 'aria-hidden': 'true' }), statOnline, ' online'),
          h('span.vsa-stat', {}, statTotal, ' known players'),
          h('span.vsa-stat', {}, statBans, ' active bans')),
        h('div.vsa-headbtns', {},
          h('button.vsa-btn.vsa-ghost', { onclick: logout }, 'Log out'),
          opts.onClose ? h('button.vsa-btn.vsa-ghost', { onclick: opts.onClose, 'aria-label': 'Close' }, 'Close') : null));
      const bar = h('div.vsa-bar', {}, tabsEl, h('div.vsa-tools', {}, filterEl, search));
      root.append(header, h('section.vsa-panel.vsa-glass', {}, bar, body), toasts);
      render();
      refresh();
      stop();
      state.timer = setInterval(() => { if (!document.hidden && !state.busy) refresh(); }, 5000);
    }

    function stop() { if (state.timer) clearInterval(state.timer); state.timer = null; }

    async function refresh() {
      if (state.closed) return;
      state.busy = true;
      try {
        const qs = new URLSearchParams({ status: state.status, q: state.q, limit: '500' });
        const [p, b] = await Promise.all([call('GET', `/api/admin/players?${qs}`), call('GET', '/api/admin/bans')]);
        state.players = p.players; state.online = p.online; state.total = p.total; state.bans = b.bans;
        if (state.tab === 'log') state.log = (await call('GET', '/api/admin/log?limit=200')).entries;
        render();
      } catch (e) { if (e.message !== 'session') toast(e.message, 'bad'); }
      finally { state.busy = false; }
    }

    function render() {
      if (!body) return;
      statOnline.textContent = state.online; statTotal.textContent = state.total; statBans.textContent = state.bans.length;
      for (const b of tabsEl.children) b.setAttribute('aria-selected', String(b.dataset.tab === state.tab));
      for (const b of filterEl.children) b.setAttribute('aria-pressed', String(b.dataset.status === state.status));
      filterEl.hidden = search.hidden = state.tab !== 'players';
      body.textContent = '';
      if (state.tab === 'players') body.append(playersTable());
      if (state.tab === 'bans') body.append(bansTable());
      if (state.tab === 'log') body.append(logTable());
    }

    function empty(text) { return h('div.vsa-empty', {}, text); }

    function playersTable() {
      if (!state.players.length) return empty(state.q ? 'Nobody matches that search.' : state.status === 'online' ? 'Nobody is in game right now.' : 'No players yet.');
      const now = Date.now();
      return h('table.vsa-table', {},
        h('thead', {}, h('tr', {}, ['Player', 'Version', 'Server', 'Cosmetics', 'IP hash', 'Last seen', ''].map((c) => h('th', {}, c)))),
        h('tbody', {}, state.players.map((p) => h(`tr${p.banned ? '.vsa-banned' : ''}`, {},
          h('td', {}, h('div.vsa-player', {},
            h('span.vsa-avatar', { 'aria-hidden': 'true' }, (p.name || '?').slice(0, 1).toUpperCase()),
            h('div', {}, h('div.vsa-name', {}, p.name || 'Unknown name', p.banned ? h('span.vsa-pill.vsa-pill-bad', {}, 'Banned') : null),
              h('button.vsa-uuid', { title: `${dashed(p.uuid)} (click to copy)`, onclick: () => copy(dashed(p.uuid)) }, shortId(p.uuid))))),
          h('td.vsa-nowrap', {}, h('div', {}, p.mc || '–'), p.mod ? h('div.vsa-dim', {}, `Voidscar ${p.mod}`) : null),
          h('td', {}, h('div.vsa-server', {}, h(`i.vsa-dot${p.status === 'online' ? '.vsa-on' : ''}`, { 'aria-hidden': 'true' }),
            p.status === 'online' ? (p.server || 'In game') : (p.via === 'launcher' ? 'Launcher only' : 'Offline'))),
          h('td', {}, cosmeticsChips(p.cosmetics)),
          h('td.vsa-mono', {}, p.ip || '–'),
          h('td.vsa-nowrap', { title: p.lastSeen ? new Date(p.lastSeen).toLocaleString() : '' }, p.status === 'online' ? online(p.since, now) : ago(p.lastSeen, now)),
          h('td.vsa-actions', {},
            p.status === 'online' ? h('button.vsa-btn.vsa-small', { onclick: () => kick(p) }, 'Kick') : null,
            h('button.vsa-btn.vsa-small', { onclick: () => reset(p) }, 'Reset cosmetics'),
            p.banned ? h('button.vsa-btn.vsa-small', { onclick: () => unban(p.uuid, p.name) }, 'Unban')
              : h('button.vsa-btn.vsa-small.vsa-danger', { onclick: (e) => banPopover(e.currentTarget, p) }, 'Ban'))))));
    }

    function cosmeticsChips(c) {
      const entries = Object.entries(c || {});
      if (!entries.length) return h('span.vsa-dim', {}, 'None');
      return h('div.vsa-chips', {}, entries.map(([k, v]) => h('span.vsa-chip', { title: `${COSMETIC_NAMES[k] || k}: ${v}` }, COSMETIC_NAMES[k] || k)));
    }

    function bansTable() {
      if (!state.bans.length) return empty('No active bans.');
      return h('table.vsa-table', {},
        h('thead', {}, h('tr', {}, ['Player', 'Reason', 'Banned', 'Ends', ''].map((c) => h('th', {}, c)))),
        h('tbody', {}, state.bans.map((b) => h('tr', {},
          h('td', {}, h('div.vsa-name', {}, b.name || 'Unknown name'), h('button.vsa-uuid', { title: `${dashed(b.uuid)} (click to copy)`, onclick: () => copy(dashed(b.uuid)) }, shortId(b.uuid))),
          h('td', {}, b.reason),
          h('td', { title: new Date(b.at).toLocaleString() }, ago(b.at)),
          h('td', {}, until(b.until)),
          h('td.vsa-actions', {}, h('button.vsa-btn.vsa-small', { onclick: () => unban(b.uuid, b.name) }, 'Unban'))))));
    }

    function logTable() {
      if (!state.log.length) return empty('Nothing logged yet.');
      const LABEL = { login: 'Logged in', 'login-failed': 'Failed login', logout: 'Logged out', ban: 'Ban', unban: 'Unban', kick: 'Kick', reset: 'Reset cosmetics' };
      return h('table.vsa-table', {},
        h('thead', {}, h('tr', {}, ['When', 'Action', 'Player', 'Detail', 'From'].map((c) => h('th', {}, c)))),
        h('tbody', {}, state.log.map((e) => h(`tr${e.action === 'login-failed' ? '.vsa-warn' : ''}`, {},
          h('td', { title: new Date(e.at).toLocaleString() }, ago(e.at)),
          h('td', {}, LABEL[e.action] || e.action),
          h('td', {}, e.name || (e.uuid ? dashed(e.uuid) : '–')),
          h('td', {}, e.detail || ''),
          h('td.vsa-mono', {}, e.ip || '–')))));
    }

    // ------------------------------------------------------------------ actions
    async function act(path, body, done) {
      try { const r = await call('POST', path, body); toast(done(r)); refresh(); }
      catch (e) { if (e.message !== 'session') toast(e.message, 'bad'); }
    }
    const who = (p) => p.name || dashed(p.uuid).slice(0, 8);
    const kick = (p) => act('/api/admin/kick', { uuid: p.uuid, reason: 'Disconnected by a moderator' },
      (r) => (r.disconnected ? `${who(p)} was disconnected.` : `${who(p)} wasn't connected.`));
    const reset = (p) => act('/api/admin/cosmetics/reset', { uuid: p.uuid, lockHours: 0 }, () => `${who(p)}'s cosmetics were cleared.`);
    const unban = (uuid, name) => act('/api/admin/unban', { uuid }, () => `${name || 'Player'} was unbanned.`);

    /** Ban: a small popover with a reason and length (Enter bans with the defaults). */
    function banPopover(anchor, p) {
      document.querySelectorAll('.vsa-pop').forEach((x) => x.remove());
      const reason = h('input.vsa-input', { value: 'Breaking the rules', 'aria-label': 'Reason', maxlength: '200' });
      const length = h('select.vsa-input', { 'aria-label': 'How long' }, [['1', '1 hour'], ['24', '1 day'], ['168', '7 days'], ['720', '30 days'], ['0', 'Permanent']]
        .map(([v, label]) => h('option', { value: v, selected: v === '24' }, label)));
      const go = h('button.vsa-btn.vsa-danger', { type: 'submit' }, `Ban ${who(p)}`);
      const pop = h('form.vsa-pop.vsa-glass', {
        onsubmit: (e) => { e.preventDefault(); pop.remove(); act('/api/admin/ban', { uuid: p.uuid, reason: reason.value, hours: Number(length.value) }, (r) => `${who(p)} is banned${r.disconnected ? ' and was disconnected' : ''}.`); },
        onkeydown: (e) => { if (e.key === 'Escape') pop.remove(); },
      }, h('label.vsa-label', {}, 'Reason'), reason, h('label.vsa-label', {}, 'For'), length,
      h('div.vsa-popbtns', {}, h('button.vsa-btn.vsa-ghost', { type: 'button', onclick: () => pop.remove() }, 'Cancel'), go));
      const r = anchor.getBoundingClientRect(), base = root.getBoundingClientRect();
      pop.style.top = `${r.bottom - base.top + root.scrollTop + 6}px`;
      pop.style.right = `${Math.max(8, base.right - r.right)}px`;
      root.append(pop);
      go.focus();
    }

    async function logout() {
      stop();
      try { await api.logout(); } catch { /* ends anyway */ }
      showLogin('Logged out.');
    }

    function copy(text) {
      try { navigator.clipboard.writeText(text); toast('UUID copied.'); } catch { /* no clipboard */ }
    }

    if (opts.signedIn) showConsole(); else showLogin();
    return { destroy() { state.closed = true; stop(); root.textContent = ''; } };
  }

  window.VoidscarAdmin = { mount };
})();
