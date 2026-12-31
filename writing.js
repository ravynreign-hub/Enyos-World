// What people write in the room: chalk on the bare floor and walls, and lines in the book on the desk.
// It is kept in one small file, so it lasts as long as the host keeps its disk. On a free host a restart wipes it.
const fs = require('fs');
const s = require('./senses');

const MOST_CHALK = 80, MOST_LINES = 200; // after that, the oldest goes
const CHALK_MAX = 120, LINE_MAX = 300;   // letters
const FAR = 3.4;                         // how far away you can write
const WIDE = 22;                         // letters in a row of chalk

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

module.exports = function writing({ file, logError }) {
  const { room } = s;
  let next = 1, saving = null;
  try {
    const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
    room.chalk = Array.isArray(kept.chalk) ? kept.chalk.slice(-MOST_CHALK) : [];
    room.desk = Array.isArray(kept.desk) ? kept.desk.slice(-MOST_LINES) : [];
    next = room.chalk.reduce((most, m) => Math.max(most, Number(m.id) || 0), 0) + 1;
  } catch (err) {
    if (err.code !== 'ENOENT') logError('WRITING_READ_FAILED', err.message);
  }
  function save() {
    if (saving) return;
    saving = setTimeout(() => {
      saving = null;
      fs.writeFile(file, JSON.stringify({ chalk: room.chalk, desk: room.desk }), (err) => { if (err) logError('WRITING_SAVE_FAILED', err.message); });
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
      const mark = { id: String(next++), ...m, lines, text };
      room.chalk.push(mark);
      const gone = room.chalk.splice(0, Math.max(0, room.chalk.length - MOST_CHALK)).map((o) => o.id);
      save();
      return { mark, gone, cut: Array.from(String(words).trim()).length > CHALK_MAX };
    }
    return first || { error: 'There is no bare spot here.' };
  }

  function wipe(mark) {
    const i = room.chalk.indexOf(mark);
    if (i < 0) return false;
    room.chalk.splice(i, 1);
    save();
    return true;
  }

  function write(name, words) {
    const text = clean(words, LINE_MAX);
    if (!text) return { error: 'Write what?' };
    room.desk.push({ name, text });
    if (room.desk.length > MOST_LINES) room.desk.shift();
    save();
    return { text };
  }

  return { chalk, wipe, write, FAR };
};
