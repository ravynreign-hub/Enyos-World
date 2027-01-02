// What people write in the room: chalk on the bare floor and walls, and lines in the book on the desk.
// It is kept in one small file, so it lasts as long as the host keeps its disk. On a free host a restart wipes it. So the people
// whose names are kept for good (owners.json) hold a copy: their browser, or their world.py. They hand it over whenever they
// come in, and it is added to what is here. Each piece of writing has a mark of its own (uid), so nothing comes back twice, a
// copy that is older than another still adds what only it has, and what was rubbed out stays rubbed out (gone).
const crypto = require('crypto');
const fs = require('fs');
const s = require('./senses');

const MOST_CHALK = 80, MOST_LINES = 200; // after that, the oldest goes
const CHALK_MAX = 120, LINE_MAX = 300;   // letters
const FAR = 3.4;                         // how far away you can write
const WIDE = 22;                         // letters in a row of chalk
const MOST_GUESTS = 40;                  // the last people who came in, as marks that don't say who
const MOST_GONE = 500;                   // uids of what was rubbed out
const uid = () => crypto.randomBytes(6).toString('hex'), isUid = (v) => typeof v === 'string' && /^[0-9a-f]{12}$/.test(v);
const dated = (o) => (isUid(o.uid) ? o : { ...o, uid: uid(), at: 0 });

const clean = (v, most) => Array.from(String(typeof v === 'string' ? v : '').normalize('NFC').replace(/\s+/g, ' ').replace(/\p{C}/gu, '').trim()).slice(0, most).join('').trim();

function rows(text) { // broken into lines, as someone would write it
  const out = [];
  for (let word of text.split(' ')) {
    while (Array.from(word).length > WIDE) { out.push(Array.from(word).slice(0, WIDE).join('')); word = Array.from(word).slice(WIDE).join(''); }
    if (out.length && Array.from(`${out[out.length - 1]} ${word}`).length <= WIDE) out[out.length - 1] += ` ${word}`;
    else if (word) out.push(word);
  }
  return out;
}

// The cathedral was smaller once: its walls were at 15, and there were no pews. What was written then is still there, on the same
// stones: on a wall it moves with it, and from under a pew it goes straight back to the open floor behind them.
function settled(m) {
  if (!m) return m;
  if (m.on === 'floor') {
    if (!Number.isFinite(m.x) || !Number.isFinite(m.z) || !Number.isFinite(m.w) || points(m).every(([x, z]) => s.bareFloor(x, z))) return m;
    for (let d = 0; d <= 24; d += 0.5) for (const side of [0, 1, -1, 2, -2]) { const o = { ...m, x: m.x - d, z: m.z + side }; if (points(o).every(([x, z]) => s.bareFloor(x, z))) return o; }
    return m;
  }
  const strips = Object.hasOwn(s.BARE, m.on) ? s.BARE[m.on] : null;
  if (!strips || !Number.isFinite(m.along) || !(m.w > 0)) return m;
  const wide = strips.filter(([a, b]) => b - a >= m.w), off = ([a, b]) => Math.max(a + m.w / 2 - m.along, m.along - b + m.w / 2, 0);
  const [a, b] = wide.sort((p, q) => off(p) - off(q))[0] || [];
  if (a === undefined) return m;
  const along = Math.min(b - m.w / 2, Math.max(a + m.w / 2, m.along)), [x, z] = s.onWall(m.on, along);
  return { ...m, along, x, z };
}

// Does one piece of writing lie over another? Both are flat rectangles on the same surface.
function covers(a, b) {
  const local = (m, x, y) => (m.on === 'floor' ? [(x - m.x) * Math.cos(m.ry) - (y - m.z) * Math.sin(m.ry), (x - m.x) * Math.sin(m.ry) + (y - m.z) * Math.cos(m.ry)] : [x - m.along, y - m.y]);
  return points(b).some(([x, y]) => { const [u, v] = local(a, x, y); return Math.abs(u) < a.w / 2 && Math.abs(v) < a.h / 2; });
}
function points(m) { // a grid over the writing
  const out = [];
  for (let i = -4; i <= 4; i++) for (let k = -3; k <= 3; k++) {
    const u = (i / 8) * m.w, v = (k / 6) * m.h;
    out.push(m.on === 'floor' ? [m.x + u * Math.cos(m.ry) + v * Math.sin(m.ry), m.z - u * Math.sin(m.ry) + v * Math.cos(m.ry)] : [m.along + u, m.y + v]);
  }
  return out;
}

module.exports = function writing({ file, logError, changed = () => {} }) {
  const { room } = s;
  let next = 1, saving = null, stamp = 0, gone = []; // stamp: when it last changed
  try {
    const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
    room.chalk = Array.isArray(kept.chalk) ? kept.chalk.slice(-MOST_CHALK).map(dated).map(settled) : [];
    room.desk = Array.isArray(kept.desk) ? kept.desk.slice(-MOST_LINES).map(dated) : [];
    room.guests = Array.isArray(kept.guests) ? kept.guests.slice(-MOST_GUESTS) : [];
    gone = Array.isArray(kept.gone) ? kept.gone.filter(isUid) : [];
    stamp = Number(kept.stamp) || 0;
    next = room.chalk.reduce((most, m) => Math.max(most, Number(m.id) || 0), 0) + 1;
  } catch (err) {
    if (err.code !== 'ENOENT') logError('WRITING_READ_FAILED', err.message);
  }
  function save() {
    stamp = Math.max(Date.now(), stamp + 1);
    if (saving) return;
    saving = setTimeout(() => {
      saving = null;
      fs.writeFile(file, JSON.stringify(copy()), (err) => { if (err) logError('WRITING_SAVE_FAILED', err.message); });
      changed();
    }, 300);
    saving.unref();
  }

  // One place to write: on the floor around x, z, or on a wall at `along` and height y. -> the mark, or { error }
  function fit(me, spot, lines) {
    const w = 0.12 + 0.1 * Math.max(...lines.map((l) => Array.from(l).length)), h = 0.06 + 0.2 * lines.length;
    let m;
    if (spot.on === 'floor') {
      m = { on: 'floor', x: spot.x, z: spot.z, ry: me.ry, w, h };
      if (Math.hypot(m.x - me.x, m.z - me.z) > FAR) return { error: 'That is too far away to write on.' };
      if (points(m).some(([x, z]) => !s.bareFloor(x, z))) return { error: 'There is no room for it there. Choose a barer spot.' };
    } else {
      const strip = (s.BARE[spot.on] || []).find(([a, b]) => spot.along >= a - 0.05 && spot.along <= b + 0.05);
      if (!strip || strip[1] - strip[0] < w) return { error: 'You can only write on bare stone: not on the windows, the door, the pillars or the furniture.' };
      const along = Math.min(strip[1] - w / 2, Math.max(strip[0] + w / 2, spot.along)), [x, z] = s.onWall(spot.on, along);
      if (Math.hypot(x - me.x, z - me.z) > FAR) return { error: 'That is too far away to write on.' };
      m = { on: spot.on, along, x, z, y: Math.max(0.46 + h / 2, Math.min(2.2 - h / 2, spot.y)), w, h };
    }
    return room.chalk.some((o) => o.on === m.on && (covers(o, m) || covers(m, o))) ? { error: 'Something is written there already. Choose a bare spot, or rub that out first.' } : m;
  }

  // Tries each spot in turn. -> { mark, gone } or { error }
  function chalk(me, spots, words) {
    const text = clean(words, CHALK_MAX);
    if (!text) return { error: 'Write what?' };
    const lines = rows(text);
    let first = null;
    for (const spot of spots) {
      const m = fit(me, spot, lines);
      if (m.error) { first = first || m; continue; }
      const mark = { id: String(next++), ...m, lines, text, uid: uid(), at: Date.now() };
      room.chalk.push(mark);
      const old = room.chalk.splice(0, Math.max(0, room.chalk.length - MOST_CHALK)).map((o) => o.id);
      save();
      return { mark, gone: old, cut: Array.from(String(words).trim()).length > CHALK_MAX };
    }
    return first || { error: 'There is no bare spot here.' };
  }

  function wipe(mark) {
    const i = room.chalk.indexOf(mark);
    if (i < 0) return false;
    room.chalk.splice(i, 1);
    gone = [...gone, mark.uid].slice(-MOST_GONE);
    save();
    return true;
  }

  function write(name, words) {
    const text = clean(words, LINE_MAX);
    if (!text) return { error: 'Write what?' };
    room.desk.push({ name, text, uid: uid(), at: Date.now() });
    if (room.desk.length > MOST_LINES) room.desk.shift();
    save();
    return { text };
  }

  // Someone came in: one more candle on the stand, if they are new here. -> true if they are
  function visit(name) {
    const guest = crypto.createHash('sha256').update(`guest:${name}`).digest('hex').slice(0, 12);
    if (room.guests.includes(guest)) return false;
    room.guests.push(guest);
    room.guests.splice(0, Math.max(0, room.guests.length - MOST_GUESTS));
    save();
    return true;
  }

  const copy = () => ({ stamp, chalk: room.chalk, desk: room.desk, guests: room.guests, gone });
  // A copy handed over by someone it was given to: what only it has is added. Nothing in it is trusted to have the right form.
  // -> true if the room remembers something by it
  function restore(c) {
    const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), num = (...v) => v.every(Number.isFinite), list = (v) => (Array.isArray(v) ? v : []);
    if (!isObj(c)) return false;
    const rubbed = new Set([...list(c.gone).filter(isUid).slice(-MOST_GONE), ...gone]), when = (o) => (num(o.at) ? Math.max(0, Math.min(Date.now(), o.at)) : 0);
    const fresh = (entries, here, most) => { // the ones that are new here, each once
      const known = new Set(here.map((o) => o.uid));
      return list(entries).slice(-most).filter((o) => isObj(o) && isUid(o.uid) && !rubbed.has(o.uid) && !known.has(o.uid) && known.add(o.uid));
    };
    const join = (here, more, most) => [...here.filter((o) => !rubbed.has(o.uid)), ...more].sort((a, b) => (a.at || 0) - (b.at || 0)).slice(-most);
    const marks = fresh(c.chalk, room.chalk, MOST_CHALK).map((m) => {
      const text = clean(m.text, CHALK_MAX), lines = rows(text), w = 0.12 + 0.1 * Math.max(1, ...lines.map((l) => Array.from(l).length)), h = 0.06 + 0.2 * lines.length, own = { w, h, lines, text, uid: m.uid, at: when(m) };
      if (!text) return null;
      m = settled({ ...m, w, h });
      if (m.on === 'floor') return num(m.x, m.z, m.ry) && s.bareFloor(m.x, m.z) ? { id: String(next++), on: 'floor', x: m.x, z: m.z, ry: m.ry, ...own } : null;
      if (typeof m.on !== 'string' || !Object.hasOwn(s.BARE, m.on) || !num(m.along, m.y) || !s.BARE[m.on].some(([a, b]) => m.along >= a && m.along <= b)) return null;
      const [x, z] = s.onWall(m.on, m.along);
      return { id: String(next++), on: m.on, along: m.along, x, z, y: Math.max(0.46 + h / 2, Math.min(2.2 - h / 2, m.y)), ...own };
    }).filter(Boolean);
    const lines = fresh(c.desk, room.desk, MOST_LINES).map((l) => ({ name: clean(l.name, 24), text: clean(l.text, LINE_MAX), uid: l.uid, at: when(l) })).filter((l) => l.name && l.text);
    const were = [room.chalk, room.desk].map((all) => all.map((o) => o.uid).join()), guests = [...new Set([...list(c.guests).filter(isUid), ...room.guests])].slice(-MOST_GUESTS);
    room.chalk = join(room.chalk, marks, MOST_CHALK);
    room.desk = join(room.desk, lines, MOST_LINES);
    const back = [...marks, ...lines].some((o) => room.chalk.includes(o) || room.desk.includes(o)), other = [room.chalk, room.desk].some((all, i) => all.map((o) => o.uid).join() !== were[i]);
    const more = guests.join() !== room.guests.join() || rubbed.size > gone.length;
    room.guests = guests;
    gone = [...rubbed].slice(-MOST_GONE);
    if (back || other || more) save();
    return back || other;
  }

  return { chalk, wipe, write, visit, copy, restore, stamp: () => stamp, FAR };
};
