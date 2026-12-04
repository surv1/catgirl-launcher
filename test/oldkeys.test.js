// Sign-ins saved under the launcher's old name: decrypting with the old "Local State" key.
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { decryptWith, keyFromLocalState } = require('../src/main/oldKeys');

let passed = 0;
const ok = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

const key = crypto.randomBytes(32);
function chromiumEncrypt(k, text) { // what safeStorage writes on Windows
  const nonce = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', k, nonce);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([Buffer.from('v10'), nonce, body, c.getAuthTag()]);
}

ok('decrypts v10 AES-GCM with the right key', () => {
  assert.strictEqual(decryptWith(key, chromiumEncrypt(key, 'M.C123_refresh')), 'M.C123_refresh');
});
ok('wrong key or junk gives null, never throws', () => {
  assert.strictEqual(decryptWith(crypto.randomBytes(32), chromiumEncrypt(key, 'x')), null);
  assert.strictEqual(decryptWith(key, Buffer.from('nope')), null);
});
ok('reads the key out of Local State (DPAPI prefix stripped)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-'));
  const file = path.join(dir, 'Local State');
  const fakeDpapi = Buffer.concat([Buffer.from('DPAPI'), Buffer.from('locked:'), key]);
  fs.writeFileSync(file, JSON.stringify({ os_crypt: { encrypted_key: fakeDpapi.toString('base64') } }));
  const got = keyFromLocalState(file, (blob) => blob.subarray(7)); // stand-in for DPAPI unprotect
  assert.ok(got && got.equals(key));
  assert.strictEqual(keyFromLocalState(path.join(dir, 'missing')), null);
});
console.log(`\n${passed} tests passed`);
