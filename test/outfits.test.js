// Saved outfits: save, rename, update, delete, per account, with bad input cleaned up.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outfits-'));
require('../src/main/paths').init(tmp);
const outfits = require('../src/main/outfits');

const A = '0123456789abcdef0123456789abcdef', B = 'ffffffffffffffffffffffffffffffff';
const skin = { dataUrl: 'data:image/png;base64,iVBORw0KGgo=', variant: 'slim' };
let list = outfits.save(A, { name: '  Rift   walker  ', skin, items: { scarf: { on: true, style: 'crimson' }, aura: { on: true, style: 'orbit' } } });
assert.strictEqual(list.length, 1);
assert.strictEqual(list[0].name, 'Rift walker');
assert.deepStrictEqual(list[0].skin, skin);
assert.strictEqual(list[0].items.scarf.style, 'crimson');
assert.strictEqual(list[0].items.aura.style, 'runes', 'old effect names are upgraded');
assert.strictEqual(outfits.list(B).length, 0, 'outfits are per account');
console.log('ok - save');

list = outfits.save(A, { name: '', skin: { dataUrl: 'javascript:alert(1)' }, items: null });
assert.strictEqual(list[0].name, 'Outfit');
assert.strictEqual(list[0].skin, null, 'only PNG data is kept as a skin');
assert.strictEqual(list.length, 2);
const id = list[1].id;
list = outfits.rename(A, id, 'x'.repeat(80));
assert.strictEqual(list.find((o) => o.id === id).name.length, 32);
list = outfits.update(A, id, { skin: null, items: { horns: { on: true } } });
assert.strictEqual(list.find((o) => o.id === id).items.horns.on, true);
assert.throws(() => outfits.rename(A, 'nope', 'x'), /doesn't exist/);
list = outfits.remove(A, id);
assert.strictEqual(list.length, 1);
console.log('ok - rename, update and delete');

for (let i = outfits.list(A).length; i < outfits.MAX; i++) outfits.save(A, { name: `o${i}`, items: {} });
assert.throws(() => outfits.save(A, { name: 'one too many', items: {} }), /up to/);
console.log('ok - there is a limit\n\n3 tests passed');
