// The launcher's side of the Voidscar admin console. The password goes straight to the API's
// /api/admin/login over HTTPS and is never stored; the session token stays in this process's memory
// (never on disk, never in the page) and is gone when the launcher closes.
'use strict';

let session = null; // { token, expires }
const UA = 'VoidscarLauncher-Admin';

function live() { return session && session.expires > Date.now() ? session : (session = null); }

async function request(base, method, path, body, token) {
  if (!base) throw new Error('No Voidscar API is set up.');
  if (!/^\/api\/admin\/[a-z/]+(\?[^#]*)?$/.test(path) || !['GET', 'POST'].includes(method)) throw new Error('Not an admin request.');
  const headers = { 'User-Agent': UA };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(base.replace(/\/+$/, '') + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  } catch {
    throw new Error("Couldn't reach the Voidscar API.");
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  return { status: res.status, data };
}

async function login(base, password) {
  const r = await request(base, 'POST', '/api/admin/login', { password: String(password || '').slice(0, 256) });
  if (r.status === 200 && r.data?.token) {
    session = { token: r.data.token, expires: r.data.expires };
    return { status: 200, data: { ok: true } };
  }
  return r;
}

async function call(base, method, path, body) {
  const s = live();
  if (!s) return { status: 401, data: { error: 'Please log in again' } };
  const r = await request(base, method, path, body, s.token);
  if (r.status === 401) session = null;
  return r;
}

async function logout(base) {
  const s = live();
  session = null;
  if (s) await request(base, 'POST', '/api/admin/logout', undefined, s.token).catch(() => {});
}

const signedIn = () => !!live();

module.exports = { login, call, logout, signedIn };
