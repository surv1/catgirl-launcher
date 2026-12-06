// Live sync on the cosmetics service: passes, and the room that relays emotes and looks.
const assert = require('assert');

(async () => {
  const w = await import('../cosmetics-worker/worker.js');
  let passed = 0;
  const ok = (name) => { passed++; console.log(`ok - ${name}`); };
  const SECRET = 'test-secret-that-is-long-enough';
  const uuid = '0123456789abcdef0123456789abcdef', T0 = 1_790_000_000_000;

  const { token, expires } = await w.makeLiveToken(SECRET, uuid, T0);
  assert.strictEqual(await w.checkLiveToken(SECRET, token, T0 + 1), uuid);
  assert.strictEqual(await w.checkLiveToken('other', token, T0 + 1), null);
  assert.strictEqual(await w.checkLiveToken(SECRET, token, expires + 1), null, 'expired');
  assert.strictEqual(await w.checkLiveToken(SECRET, token.replace(uuid, 'f'.repeat(32)), T0 + 1), null, 'someone else\'s uuid');
  ok('live passes: made, checked, expire, can\'t be moved to another player');

  // a room with fake sockets
  class Sock {
    constructor(u) { this.u = u; this.got = []; this.att = { uuid: u, look: null, emotes: [] }; }
    send(t) { this.got.push(JSON.parse(t)); }
    serializeAttachment(a) { this.att = a; }
    deserializeAttachment() { return this.att; }
  }
  const a = new Sock('a'.repeat(32)), b = new Sock('b'.repeat(32));
  const room = new w.LiveRoom({ getWebSockets: () => [a, b] });
  await room.webSocketMessage(a, JSON.stringify({ t: 'emote', id: 'backflip' }));
  assert.strictEqual(b.got[0].t, 'emote'); assert.strictEqual(b.got[0].id, 'backflip'); assert.strictEqual(b.got[0].u, a.u);
  assert.strictEqual(a.got.length, 0, 'not echoed to the sender');
  await room.webSocketMessage(a, JSON.stringify({ t: 'emote', id: 'moonwalk' }));
  assert.strictEqual(b.got.length, 1, 'unknown emotes are dropped');
  ok('emotes reach everyone else in the room');

  await room.webSocketMessage(a, JSON.stringify({ t: 'look', look: { walk: { style: 'phantom-glide' }, scarf: { on: true }, evil: 1 } }));
  const look = b.got[1];
  assert.strictEqual(look.t, 'look'); assert.strictEqual(look.look.walk.style, 'phantom-glide'); assert.strictEqual(look.look.evil, undefined);
  assert.strictEqual(a.att.look.scarf.on, true, 'kept for players who join later');
  ok('looks are cleaned, shared and remembered');

  for (let i = 0; i < 40; i++) await room.webSocketMessage(a, JSON.stringify({ t: 'emote', id: 'wave' }));
  const waves = b.got.filter((m) => m.id === 'wave').length;
  assert.ok(waves <= 20 && waves >= 15, `rate limited (${waves})`);
  ok('emote spam is rate limited');

  await room.webSocketMessage(b, JSON.stringify({ t: 'ping' }));
  assert.strictEqual(b.got.at(-1).t, 'pong');
  await room.webSocketClose(a);
  assert.deepStrictEqual(b.got.at(-1), { t: 'leave', u: a.u, n: '' });
  ok('ping and leave');
  // cracked servers know players only by name: every message carries it
  const c = new Sock('c'.repeat(32)), d = new Sock('d'.repeat(32));
  c.att.name = 'Jerrix';
  const room2 = new w.LiveRoom({ getWebSockets: () => [c, d] });
  await room2.webSocketMessage(c, JSON.stringify({ t: 'emote', id: 'wave' }));
  await room2.webSocketMessage(c, JSON.stringify({ t: 'look', look: { scarf: { on: true } } }));
  await room2.webSocketMessage(c, JSON.stringify({ t: 'stop' }));
  await room2.webSocketClose(c);
  assert.deepStrictEqual(d.got.map((m) => [m.t, m.u, m.n]), [['emote', c.u, 'Jerrix'], ['look', c.u, 'Jerrix'], ['stop', c.u, 'Jerrix'], ['leave', c.u, 'Jerrix']]);
  ok('emote, look, stop and leave messages carry the player\'s name');
  console.log(`\n${passed} tests passed`);
})().catch((e) => { console.error(e); process.exit(1); });
