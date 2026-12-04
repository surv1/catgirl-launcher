// Saved outfits: a name, a skin and a full set of cosmetics, kept on this PC per account so you can
// switch your whole look in one click.
const crypto = require('crypto');
const path = require('path');
const paths = require('./paths');
const cosmetics = require('./cosmetics');

const MAX = 48;
const file = () => path.join(paths.dirs().base, 'outfits.json');
const store = () => paths.readJson(file(), {});
const key = (uuid) => String(uuid || '').replace(/-/g, '').toLowerCase();

function cleanName(name) {
  const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 32);
  return n || 'Outfit';
}

function cleanSkin(skin) {
  if (!skin || typeof skin !== 'object') return null;
  const dataUrl = String(skin.dataUrl || '');
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(dataUrl) || dataUrl.length > 200000) return null;
  return { dataUrl, variant: skin.variant === 'slim' ? 'slim' : 'classic' };
}

function list(uuid) {
  return (store()[key(uuid)] || []).map((o) => ({ ...o, items: cosmetics.normalize(o.items) }));
}

function write(uuid, outfits) {
  const all = store();
  all[key(uuid)] = outfits;
  paths.writeJson(file(), all);
  return list(uuid);
}

function save(uuid, { name, skin, items }) {
  const outfits = store()[key(uuid)] || [];
  if (outfits.length >= MAX) throw new Error(`You can keep up to ${MAX} outfits. Delete one first.`);
  const o = { id: crypto.randomBytes(6).toString('hex'), name: cleanName(name), skin: cleanSkin(skin), items: cosmetics.normalize(items), at: Date.now() };
  return write(uuid, [o, ...outfits]);
}

function rename(uuid, id, name) {
  const outfits = store()[key(uuid)] || [];
  const o = outfits.find((x) => x.id === id);
  if (!o) throw new Error("That outfit doesn't exist any more.");
  o.name = cleanName(name);
  return write(uuid, outfits);
}

function update(uuid, id, { skin, items }) {
  const outfits = store()[key(uuid)] || [];
  const o = outfits.find((x) => x.id === id);
  if (!o) throw new Error("That outfit doesn't exist any more.");
  o.skin = cleanSkin(skin);
  o.items = cosmetics.normalize(items);
  o.at = Date.now();
  return write(uuid, outfits);
}

function remove(uuid, id) {
  return write(uuid, (store()[key(uuid)] || []).filter((x) => x.id !== id));
}

module.exports = { list, save, rename, update, remove, cleanName, MAX };
