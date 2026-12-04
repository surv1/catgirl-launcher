// Reads text the launcher encrypted under its old name ("Catgirl Launcher").
//
// On Windows, Electron's safeStorage encrypts with a key kept in "<userData>/Local State", and that
// key is itself locked to your Windows account with DPAPI. When the app was renamed, Electron made a
// new userData folder with a new key, so sign-ins saved before the rename can no longer be read with
// safeStorage. The old key is still in the old folder: we unlock it with DPAPI (the same Windows call
// Electron uses, through PowerShell) and decrypt with it. Ciphertext: "v10" + 12-byte nonce + AES-256-GCM.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const OLD_NAMES = ['Catgirl Launcher', 'catgirl-launcher', 'Catgirl Client'];
let keys = null;

function dpapiUnprotect(blob) {
  const script = "Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String($env:VS_BLOB); " +
    "[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect($b,$null,'CurrentUser'))";
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    env: { ...process.env, VS_BLOB: blob.toString('base64') }, windowsHide: true, timeout: 15000, encoding: 'utf8',
  });
  return Buffer.from(out.trim(), 'base64');
}

/** The AES key from a "Local State" file, or null. */
function keyFromLocalState(file, unprotect = dpapiUnprotect) {
  try {
    const enc = JSON.parse(fs.readFileSync(file, 'utf8'))?.os_crypt?.encrypted_key;
    if (!enc) return null;
    const blob = Buffer.from(enc, 'base64');
    if (blob.subarray(0, 5).toString() !== 'DPAPI') return null;
    const key = unprotect(blob.subarray(5));
    return key.length === 32 ? key : null;
  } catch { return null; }
}

/** Decrypts one "v10" ciphertext with one key; null when it doesn't fit. */
function decryptWith(key, buf) {
  if (buf.length < 3 + 12 + 16 || buf.subarray(0, 3).toString() !== 'v10') return null;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(3, 15));
    d.setAuthTag(buf.subarray(buf.length - 16));
    return Buffer.concat([d.update(buf.subarray(15, buf.length - 16)), d.final()]).toString('utf8');
  } catch { return null; }
}

function oldKeys(appDataDir) {
  if (keys) return keys;
  keys = [];
  if (process.platform !== 'win32') return keys;
  for (const name of OLD_NAMES) {
    const k = keyFromLocalState(path.join(appDataDir, name, 'Local State'));
    if (k) keys.push(k);
  }
  return keys;
}

/** Tries the old app's keys. Returns the text, or null. */
function decryptOld(buf, appDataDir) {
  for (const k of oldKeys(appDataDir)) {
    const s = decryptWith(k, buf);
    if (s !== null) return s;
  }
  return null;
}

module.exports = { decryptOld, decryptWith, keyFromLocalState, _reset: () => { keys = null; } };
