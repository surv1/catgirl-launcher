// The website's side of the admin console: talks to the Voidscar API directly.
// The session token lives in sessionStorage only (gone when this tab closes); the password is sent
// once, over HTTPS, to /api/admin/login and never stored.
(function () {
  'use strict';
  const API = document.documentElement.dataset.api;
  const KEY = 'voidscar-admin-session';
  const saved = () => { try { const s = JSON.parse(sessionStorage.getItem(KEY)); return s && s.expires > Date.now() ? s : null; } catch { return null; } };

  async function request(method, path, body, token) {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'omit', cache: 'no-store' });
    let data = null;
    try { data = await res.json(); } catch { /* empty */ }
    return { status: res.status, data };
  }

  const api = {
    async login(password) {
      const r = await request('POST', '/api/admin/login', { password });
      if (r.status === 200 && r.data && r.data.token) sessionStorage.setItem(KEY, JSON.stringify({ token: r.data.token, expires: r.data.expires }));
      return { status: r.status, data: r.status === 200 ? { ok: true } : r.data };
    },
    async call(method, path, body) {
      const s = saved();
      if (!s) return { status: 401, data: { error: 'Please log in again' } };
      const r = await request(method, path, body, s.token);
      if (r.status === 401) sessionStorage.removeItem(KEY);
      return r;
    },
    async logout() {
      const s = saved();
      sessionStorage.removeItem(KEY);
      if (s) await request('POST', '/api/admin/logout', undefined, s.token).catch(() => {});
    },
  };

  window.VoidscarAdmin.mount(document.getElementById('admin'), api, { signedIn: !!saved() });
})();
