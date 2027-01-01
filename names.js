// Who a name belongs to. A browser or nem makes a secret key and sends it when it joins; the first to use a name owns it.
// Only a fingerprint of the key is kept. It can't be turned back into the key, so it is safe to show and to store.
//   owners.json      permanent owners, in the repository: { "Crow": "fingerprint" } or { "Crow": { "owner": "fingerprint", "color": "#8e44ad" } }
//   data/names.json  everyone else. A free host wipes it at a restart, and those names are then free until used again.
const crypto = require('crypto');
const fs = require('fs');

const MOST = 5000;
const LOOKALIKE = { 0: 'o', 1: 'l', 3: 'e', 5: 's', i: 'l', а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', к: 'k', м: 'm', т: 't', н: 'h', в: 'b', і: 'l', ѕ: 's', ј: 'j', ԝ: 'w', ο: 'o', α: 'a', ρ: 'p', ν: 'v', ι: 'l', κ: 'k', τ: 't', ω: 'w', ı: 'l' };

// Names that look the same are the same: "Crow", "CROW", "Cr0w", "C r o w" and Crow with a Cyrillic letter.
const fold = (name) => Array.from(name.normalize('NFKD').toLowerCase()).filter((c) => /[\p{L}\p{N}]/u.test(c)).map((c) => LOOKALIKE[c] || c).join('');
const fingerprint = (key) => crypto.createHash('sha256').update(`enyos-world:${key}`).digest('hex').slice(0, 40);
const goodKey = (key) => typeof key === 'string' && /^[0-9a-f]{32,128}$/.test(key);

module.exports = function names({ permanentFile, file, logError }) {
  const read = (f) => {
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (err) {
      if (err.code !== 'ENOENT') logError('NAMES_READ_FAILED', `${f} ${err.message}`);
      return {};
    }
  };
  const kept = Object.entries(read(permanentFile)).map(([name, o]) => [fold(name), typeof o === 'string' ? { owner: o } : o]);
  const permanent = new Map(kept.map(([f, o]) => [f, o.owner]));
  const looks = new Map(kept.map(([f, o]) => [f, o.look || null])); // a figure of their own, in public/looks.js
  const colors = new Map(kept.map(([f, o]) => [f, o.color]));
  const roamers = new Set(kept.filter(([, o]) => o.roams === true).map(([f]) => f)); // who has the free camera, in a browser
  const claimed = new Map(Object.entries(read(file)));
  const save = () => {
    try {
      fs.writeFileSync(`${file}.new`, JSON.stringify(Object.fromEntries(claimed)));
      fs.renameSync(`${file}.new`, file);
    } catch (err) { logError('NAMES_WRITE_FAILED', err.message); }
  };
  const ownerOf = (name) => permanent.get(fold(name)) || claimed.get(fold(name)) || null;

  // May this key use this name? -> { owner } or { error }. With a key, a free name becomes theirs.
  function claim(name, key) {
    const f = fold(name);
    if (!f) return { error: 'a name needs at least one letter or number' };
    if (key !== undefined && !goodKey(key)) return { error: 'key must be 32 to 128 hexadecimal characters' };
    const owner = key === undefined ? null : fingerprint(key), holder = ownerOf(name);
    if (holder && holder !== owner) return { error: 'that name belongs to someone else' };
    if (owner && !holder) {
      for (const [k, o] of claimed) if (o === owner) claimed.delete(k); // one name each: the old one is free again
      if (claimed.size >= MOST) claimed.delete(claimed.keys().next().value);
      claimed.set(f, owner);
      save();
    }
    return { owner };
  }
  // The same name always has the same colour: the one in owners.json, or one worked out from the name.
  const color = (name, all) => (all.includes(colors.get(fold(name))) ? colors.get(fold(name)) : all[parseInt(fingerprint(fold(name)).slice(0, 8), 16) % all.length]);
  return { claim, fold, color, look: (name) => looks.get(fold(name)) || null, fingerprint: (key) => (goodKey(key) ? fingerprint(key) : null), roams: (name) => roamers.has(fold(name)), isPermanent: (name) => permanent.has(fold(name)) };
};
