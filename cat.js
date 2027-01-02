// The cat of the gallery, worked out from the clock alone, like the sky: where it is, and what it is doing there. The server
// uses this file and hands the same one to browsers (as /cat.js), so that people and nems always share one cat.
// Only a hand that strokes it can hold up its day: `held` tells how much (residents.js).
const hall = require('./hall');
const SPELL = 50000, ROUND = 20; // a walk and whatever comes after it; and in every round it goes up onto the bookshelf once
const CALM = 0.8, BRISK = 1.7, TROT = 2.5; // how fast it walks, in units a second
function chance(n) { let h = Math.imul(n ^ 0x3c6ef372, 0x2545f491); h ^= h >>> 15; h = Math.imul(h, 0x9e3779b1); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; }

// Where it likes to be on the floor, what it looks at from there, and what it does.
const SPOTS = [
  { x: -8.6, z: -4.2, look: [-35, 0], acts: ['lie', 'sleep', 'wash', 'sleep'] },       // pools of colored light
  { x: -4.4, z: 5.6, look: [-35, 10], acts: ['sleep', 'lie', 'wash'] },
  { x: -12.4, z: -10.6, look: [-35, -10], acts: ['lie', 'pounce', 'sleep'] },
  { x: 12.2, z: -4.7, look: [13.5, -5.35], acts: ['lie', 'wash', 'sit'] },                   // by the candles
  { x: 12.1, z: -0.6, look: [13.5, -1.05], acts: ['sit', 'lie', 'wash'] },
  { x: 13.5, z: -2.3, look: [15, -3.2], acts: ['sit', 'wash'] },                      // at the door, waiting for somebody to open it
  { x: 13.6, z: 8.6, look: [0, 4], acts: ['wash', 'pounce', 'sit'] },                 // by the bookshelf
  { x: -32.9, z: 1.4, look: [-35, 0], acts: ['sit', 'sit', 'lie'] },                   // before the front door, which is shut
  { x: -6.5, z: -14.6, look: [-6.5, 0], acts: ['pounce', 'wash', 'lie'] },
  { x: 5.5, z: 14.4, look: [5, 0], acts: ['pounce', 'sit', 'wash'] },
  { x: 8.3, z: -8.2, look: [2, -4], acts: ['pounce', 'pounce', 'lie'] },
  { x: -7.5, z: 6.2, look: [0, 2], acts: ['pounce', 'wash', 'sit'] },
];
// Onto the desk, over the open book, and from there onto the top of the bookshelf.
const UNDER = { x: 13.45, z: 3.1 }, BOOK = { x: 14.56, y: 0.875, z: 3.1 }, EDGE = { x: 14.72, y: 2.95, z: 5.95 }, TOP = { x: 14.66, y: 2.95, z: 6.75 };
const INTO = Math.PI / 2; // it looks into the room from up there

const facing = (a, b) => Math.atan2(a.x - b.x, a.z - b.z);
const climb = (k) => 3 + Math.floor(chance(Math.floor(k / ROUND) * 31 + 5) * 11); // when in this round it goes up
function spot(k) {
  const j = k - Math.floor(k / ROUND) * ROUND, up = climb(k);
  if (j === up) return { high: 'desk', act: 'sit' };
  if (j > up && j <= up + 4) return { high: 'shelf', act: ['sit', 'wash', 'sleep', 'lie'][j - up - 1] };
  const raw = (n) => Math.floor(chance(n) * SPOTS.length), i = raw(k) === raw(k - 1) ? (raw(k) + 1) % SPOTS.length : raw(k), p = SPOTS[i];
  return { x: p.x, z: p.z, ry: facing(p, { x: p.look[0], z: p.look[1] }), act: p.acts[Math.floor(chance(k * 7 + 3) * p.acts.length)] };
}
const LEAP = 1.35;
function end(k) { // where that spell leaves it
  const p = spot(k);
  if (p.high) return p;
  return p.act === 'pounce' ? { ...p, x: p.x - Math.sin(p.ry) * LEAP, z: p.z - Math.cos(p.ry) * LEAP } : p;
}

const days = new Map(); // spell -> what it does then, one thing after the other
function day(k) {
  if (days.has(k)) return days.get(k);
  const was = end(k - 1), p = spot(k), out = [];
  let here = was.high === 'shelf' ? { ...TOP, ry: INTO } : was.high === 'desk' ? { ...BOOK, ry: INTO } : { x: was.x, y: 0, z: was.z, ry: was.ry };
  const add = (doing, s, to = here, more = {}) => { out.push({ doing, ms: s * 1000, a: here, b: { ...here, ...to }, on: here.y > 2 ? 'shelf' : here.y > 0.5 ? 'desk' : 'floor', ...more }); here = { ...here, ...to }; };
  const walk = (x, z, all = 0) => { // all: how long the whole way is
    const d = Math.hypot(x - here.x, z - here.z);
    if (d < 0.05) return;
    const speed = Math.max(d, all) > 24 ? TROT : Math.max(d, all) > 9 ? BRISK : CALM, ry = facing(here, { x, z });
    here = { ...here, ry };
    add('walk', d / speed, { x, z, ry }, { speed });
  };
  const go = (x, z) => { // over the floor, around the pews, the pillars and the candles
    const points = hall.route({ x: here.x, z: here.z, y: 0 }, { x, z, y: 0 }), all = points.reduce((n, p, i) => n + Math.hypot(p[0] - (i ? points[i - 1][0] : here.x), p[1] - (i ? points[i - 1][1] : here.z)), 0);
    for (const p of points) walk(...p, all);
  };
  const jump = (to, high, s) => { here = { ...here, ry: facing(here, to) }; add('ready', 1.1); add('jump', s, { ...to, ry: here.ry }, { high }); add('stand', 0.5); };
  const moves = !(p.high && p.high === was.high);
  if (moves && /lie|sleep/.test(was.act)) add('stretch', 3.2);
  if (was.high === 'shelf' && !p.high) { walk(EDGE.x, EDGE.z); jump(BOOK, 0.25, 0.62); jump({ ...UNDER, y: 0 }, 0.16, 0.42); }
  if (was.high === 'desk' && !p.high) jump({ ...UNDER, y: 0 }, 0.16, 0.42);
  if (p.high && !was.high) { go(UNDER.x, UNDER.z); here = { ...here, ry: -Math.PI / 2 }; add('sit', 2.5); jump(BOOK, 0.28, 0.5); }
  if (p.high === 'shelf' && was.high !== 'shelf') { jump(EDGE, 0.62, 0.7); walk(TOP.x, TOP.z); }
  if (!p.high) go(p.x, p.z);
  here = { ...here, ry: p.high ? INTO : p.ry };
  if (p.act === 'pounce') {
    add('stalk', 4.5 + 3 * chance(k + 9));
    add('pounce', 0.5, { x: here.x - Math.sin(here.ry) * LEAP, z: here.z - Math.cos(here.ry) * LEAP }, { high: 0.3 });
    add('bat', 1.8);
    add('puzzled', 4);
    add('wash', 9);
  } else if (p.act === 'wash') { add('sit', 3); add('wash', 14); } else if (p.act === 'sleep') { add('lie', 7); } else if (p.act === 'sit' && chance(k + 77) < 0.4) { add('sit', 9); add('wash', 7); }
  const left = SPELL - out.reduce((n, o) => n + o.ms, 0);
  add(p.act === 'wash' || p.act === 'pounce' ? 'sit' : p.act, Math.max(1, left / 1000));
  if (days.size > 8) days.clear();
  days.set(k, out);
  return out;
}

// Its own time: it stands still as long as a hand is on it.
const time = (now, h) => (!h || !h.until || now < h.from ? now - (h ? h.held : 0) : now < h.until ? h.from - h.held : now - h.held - (h.until - h.from));
// -> { x, y, z, ry, doing, u: for how many seconds, of: how many in all, on: "floor", "desk" or "shelf", from, to: how high it was and will be, speed, petted: for how many seconds }
function at(now, h) {
  const t = time(now, h), k = Math.floor(t / SPELL), all = day(k);
  let u = t - k * SPELL, i = 0;
  while (i < all.length - 1 && u >= all[i].ms) u -= all[i++].ms;
  const o = all[i], f = Math.min(1, Math.max(0, u / o.ms)), mix = (a, b) => a + (b - a) * f;
  const up = o.high ? 4 * o.high * f * (1 - f) : 0;
  return { x: mix(o.a.x, o.b.x), y: mix(o.a.y, o.b.y) + up, z: mix(o.a.z, o.b.z), ry: o.a.ry, doing: o.doing, u: u / 1000, of: o.ms / 1000, on: o.on, from: o.a.y, to: o.b.y, speed: o.speed || 0, n: k * 100 + i, petted: h && h.until && now >= h.from && now < h.until ? (now - h.from) / 1000 : 0 };
}

const cat = { at, time, SPOTS, SPELL, ROUND };
module.exports = cat;
