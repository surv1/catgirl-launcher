#!/usr/bin/env node
// Makes the ADMIN_PASSWORD_HASH secret for the Voidscar admin console, and a fresh ADMIN_JWT_SECRET.
//
//   node tools/admin-password.js                 (asks for the password; nothing is echoed or saved)
//   node tools/admin-password.js --iterations 20000
//
// The password itself goes nowhere: only its salted PBKDF2-SHA256 hash is printed, for
//   cd cosmetics-worker && npx wrangler secret put ADMIN_PASSWORD_HASH
//
// Iterations: 100,000 (the most Cloudflare Workers allow) takes ~25 ms of CPU per login, fine on the
// Workers Paid plan. The Free plan allows 10 ms per request; there use --iterations 20000.
'use strict';
const crypto = require('crypto');
const readline = require('readline');

const argIter = process.argv.indexOf('--iterations');
const iterations = argIter > 0 ? Number(process.argv[argIter + 1]) : 100000;
if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 100000) {
  console.error('--iterations must be a whole number from 1000 to 100000 (the Workers limit).');
  process.exit(1);
}

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); else if (s.trim()) rl.output.write('*'.repeat(s.length)); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

function hash(password) {
  const salt = crypto.randomBytes(16);
  const bits = crypto.pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  return `pbkdf2_sha256$${iterations}$${salt.toString('base64')}$${bits.toString('base64')}`;
}

(async () => {
  const pw = process.env.VOIDSCAR_ADMIN_PASSWORD ?? await ask('Admin password: ');
  if (pw.length < 12) { console.error('Use at least 12 characters (a few random words is good).'); process.exit(1); }
  if (process.env.VOIDSCAR_ADMIN_PASSWORD === undefined) {
    const again = await ask('Same again: ');
    if (again !== pw) { console.error("Those didn't match."); process.exit(1); }
  }
  console.log('\nADMIN_PASSWORD_HASH (paste when wrangler asks):\n');
  console.log(hash(pw));
  console.log('\nA new ADMIN_JWT_SECRET, if you need one:\n');
  console.log(crypto.randomBytes(48).toString('base64url'));
  console.log('\nThen, in cosmetics-worker:\n  npx wrangler secret put ADMIN_PASSWORD_HASH\n  npx wrangler secret put ADMIN_JWT_SECRET\n  npx wrangler deploy\n');
})();

module.exports = { hash };
