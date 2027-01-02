// The cat of the gallery, worked out from the clock alone, like the sky: where it is, and what it is doing there. The server
// uses this file and hands the same one to browsers (as /cat.js), so that people and nems always share one cat. In every round of
// its day it goes up onto the bookshelf once, and once up the stairs to the tribune and onto the railing there.
// Only a hand that strokes it can hold up its day: `held` tells how much (residents.js).
const hall = require('./hall');
const SPELL = 50000, ROUND = 20; // a walk and whatever comes after it; so many make a round
const CALM = 0.8, BRISK = 1.7, TROT = 2.5; // how fast it walks, in units a second
function chance(n) { let h = Math.imul(n ^ 0x3c6ef372, 0x2545f491); h ^= h >>> 15; h = Math.imul(h, 0x9e3779b1); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; }

const SEAT = 0.455; // how high a pew is
function pew(row, block, along, acts) { return { x: hall.PEW.rows[row] + 0.02, z: +(hall.PEW.blocks[block][0] + along).toFixed(2), pew: true, acts }; }
// Where it likes to be on the floor, what it looks at from there, and what it does.
const SPOTS = [
  { x: -16.6, z: -4.2, look: [-35, 0], acts: ['lie', 'sleep', 'wash', 'sleep'] },       // pools of colored light
  { x: -15.4, z: 5.6, look: [-35, 10], acts: ['sleep', 'lie', 'wash'] },
  { x: -12.4, z: -10.6, look: [-35, -10], acts: ['lie', 'pounce', 'sleep'] },
  { x: 12.2, z: -4.7, look: [13.5, -5.35], acts: ['lie', 'wash', 'sit'] },                   // by the candles
  { x: 12.1, z: -0.6, look: [13.5, -1.05], acts: ['sit', 'lie', 'wash'] },
  { x: 13.5, z: -2.3, look: [15, -3.2], acts: ['sit', 'wash'] },                      // at the door, waiting for somebody to open it
  { x: 13.6, z: 8.6, look: [0, 4], acts: ['wash', 'pounce', 'sit'] },                 // by the bookshelf
  { x: -32.9, z: 1.4, look: [-35, 0], acts: ['sit', 'sit', 'lie'] },                   // before the front door, which is shut
  { x: -6.5, z: -14.6, look: [-6.5, 0], acts: ['pounce', 'wash', 'lie'] },
  { x: 5.5, z: 14.4, look: [5, 0], acts: ['pounce', 'sit', 'wash'] },
  { x: 8.3, z: -8.2, look: [2, -4], acts: ['pounce', 'pounce', 'lie'] },
  { x: -7.5, z: 8.6, look: [0, 9], acts: ['pounce', 'wash', 'sit'] },
  pew(0, 0, 1.3, ['sleep', 'lie', 'sleep']), pew(1, 1, 3.7, ['sit', 'wash', 'lie']), pew(4, 0, 3.7, ['sleep', 'wash', 'sit']), pew(5, 1, 1.3, ['lie', 'sleep', 'sit']), pew(8, 0, 3.7, ['sit', 'sleep', 'wash']), // on a pew, between two places to sit
  { x: hall.PEW.rows[2] - 0.08, z: -1.37, look: [hall.PEW.rows[2] - 0.08, -9], acts: ['scratch'] },   // the carved ends of two of them
  { x: hall.PEW.rows[6] - 0.08, z: 1.37, look: [hall.PEW.rows[6] - 0.08, 9], acts: ['scratch'] },
];
// On the tribune: where it lies, and where it jumps onto the railing from there. It comes down the short way, or by the stairs again.
const HIGH = [[3, 5], [-3.5, -5], [6.5, 5], [-6.5, -10]], RAIL = { y: hall.UP + 1.02, z: hall.NAVE - 0.2 };
// Onto the desk, over the open book, and from there onto the top of the bookshelf.
const UNDER = { x: 13.45, z: 3.1 }, BOOK = { x: 14.56, y: 0.875, z: 3.1 }, EDGE = { x: 14.72, y: 2.95, z: 5.95 }, TOP = { x: 14.66, y: 2.95, z: 6.75 };
const INTO = Math.PI / 2; // it looks into the room from up there

const facing = (a, b) => Math.atan2(a.x - b.x, a.z - b.z);
const climb = (k) => 1 + Math.floor(chance(Math.floor(k / ROUND) * 31 + 5) * 4); // when in this round it goes up onto the bookshelf
const rise = (k) => 10 + Math.floor(chance(Math.floor(k / ROUND) * 37 + 11) * 5); // and when up the stairs
function spot(k) {
  const j = k - Math.floor(k / ROUND) * ROUND, up = climb(k);
  if (j === up) return { high: 'desk', act: 'sit' };
  if (j > up && j <= up + 4) return { high: 'shelf', act: ['sit', 'wash', 'sleep', 'lie'][j - up - 1] };
  const go = rise(k), trip = Math.floor(k / ROUND);
  if (j >= go && j <= go + 3) {
    const s = chance(trip * 41 + 3) < 0.5 ? -1 : 1, [x, rx] = HIGH[Math.floor(chance(trip * 43 + 7) * HIGH.length)], back = chance(trip * 47 + 1) < 0.35, n = j - go;
    const floor = { high: 'tribune', x, y: hall.UP, z: s * 14.6, ry: s < 0 ? Math.PI : 0 }, rail = { high: 'rail', x: rx, y: RAIL.y, z: s * RAIL.z, ry: s < 0 ? Math.PI : 0 };
    if (n === 0) return { ...floor, act: 'lie' };
    if (n === 1) return { ...rail, act: 'sit' };
    if (n === 2) return { ...rail, ry: Math.PI / 2, act: 'lie' }; // along it
    if (back) return { ...floor, act: 'wash' };
  }
  const raw = (n) => Math.floor(chance(n) * SPOTS.length), i = raw(k) === raw(k - 1) ? (raw(k) + 1) % SPOTS.length : raw(k), p = SPOTS[i];
  if (p.pew) { const act = p.acts[Math.floor(chance(k * 7 + 3) * p.acts.length)]; return { high: 'pew', x: p.x, y: SEAT, z: p.z, ry: act === 'lie' ? (chance(k + 21) < 0.5 ? 0 : Math.PI) : -Math.PI / 2, act }; }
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
  let here = { tip: 0, ...(was.high === 'shelf' ? { ...TOP, ry: INTO, on: 'shelf' } : was.high === 'desk' ? { ...BOOK, ry: INTO, on: 'desk' } : { x: was.x, y: was.y || 0, z: was.z, ry: was.ry, on: was.high || 'floor' }) };
  const add = (doing, s, to = here, more = {}) => { out.push({ doing, ms: s * 1000, a: here, b: { ...here, ...to }, ...more }); here = { ...here, ...to }; };
  const walk = (x, z, all = 0) => { // all: how long the whole way is
    const d = Math.hypot(x - here.x, z - here.z);
    if (d < 0.05) return;
    const speed = Math.max(d, all) > 24 ? TROT : Math.max(d, all) > 9 ? BRISK : CALM, ry = facing(here, { x, z });
    here = { ...here, ry };
    add('walk', d / speed, { x, z, ry }, { speed });
  };
  const go = (x, z, y = 0) => { // over the floor, around the pews, the pillars and the candles, and over the stairs if it has to
    const points = hall.route({ x: here.x, z: here.z, y: here.y }, { x, z, y }), all = points.reduce((n, p, i) => n + Math.hypot(p[0] - (i ? points[i - 1][0] : here.x), p[1] - (i ? points[i - 1][1] : here.z)), 0);
    const first = points.findIndex((p) => hall.spiralAt(...p));
    if (first < 0 || (here.y > 1) === (y > 1)) { for (const p of points) walk(...p, all); return; }
    const p = hall.spiralAt(...points[first]), last = points.findLastIndex((q) => hall.spiralAt(...q));
    for (const q of points.slice(0, first)) walk(...q, all);
    stairs(p, y > 1);
    for (const q of points.slice(last + 1)) walk(...q, all);
  };
  const stairs = (p, up) => { // from tread to tread: its hind paws on one, its front paws on the next
    const n = hall.STEPS, turn = hall.RUN / n, r = 1.25, tall = hall.UP / n, tread = (i) => Math.min(n, Math.max(0, i + 1)) * tall;
    const rest = (i) => { const [x, z] = hall.onSpiral(p, i * turn, r), a = tread(i - 1), b = tread(i); return { x, z, y: (a + b) / 2, tip: (up ? 1 : -1) * Math.atan2(b - a, turn * r) }; };
    const all = Array.from({ length: n + 2 }, (_, i) => rest(i - 1)); if (!up) all.reverse();
    if (up) walk(...hall.onSpiral(p, 0, hall.R + 0.3)); // around the end of the handrail
    walk(all[0].x, all[0].z);
    here.on = 'stairs';
    for (const to of all.slice(1)) { here = { ...here, ry: facing(here, to) }; add('climb', up ? 0.3 : 0.27, { ...to, ry: here.ry, on: 'stairs' }); }
    here = { ...here, tip: 0, y: up ? hall.UP : 0, on: up ? 'tribune' : 'floor' };
  };
  const jump = (to, high, s) => { here = { ...here, ry: facing(here, to) }; add('ready', 1.1, here, { down: to.y < here.y }); add('jump', s, { ...to, ry: here.ry }, { high }); add('stand', 0.5); };
  const moves = !(p.high && p.high === was.high && p.x === was.x && p.z === was.z);
  if (moves && /lie|sleep/.test(was.act)) add('stretch', 3.2);
  if (was.high === 'shelf' && p.high !== 'shelf') { walk(EDGE.x, EDGE.z); jump({ ...BOOK, on: 'desk' }, 0.25, 0.62); jump({ ...UNDER, y: 0, on: 'floor' }, 0.16, 0.42); }
  if (was.high === 'desk' && p.high !== 'shelf') jump({ ...UNDER, y: 0, on: 'floor' }, 0.16, 0.42);
  if (was.high === 'pew' && moves) jump({ x: was.x + 0.95, y: 0, z: was.z, on: 'floor' }, 0.14, 0.4);
  if (was.high === 'rail' && p.high === 'tribune') jump({ x: was.x, y: hall.UP, z: Math.sign(was.z) * (hall.NAVE + 0.8), on: 'tribune' }, 0.2, 0.5);
  if (was.high === 'rail' && p.high !== 'rail' && p.high !== 'tribune') { // all the way down into the nave
    jump({ x: was.x, y: 0, z: Math.sign(was.z) * (hall.NAVE - 2.7), on: 'floor' }, RAIL.y / 4 + 0.12, 1.2);
    out.splice(-1, 0, { doing: 'land', ms: 700, a: here, b: here }); add('sit', 1.5); add('wash', 9); // as if it had been nothing
  }
  if (was.high === 'tribune' && !/rail|tribune/.test(p.high)) go(hall.PEW.rows[0] + 2.4, 0);
  if (p.high === 'tribune' && was.high !== 'rail') go(p.x, p.z, hall.UP);
  if (p.high === 'tribune' && was.high === 'rail') walk(p.x, p.z);
  if (p.high === 'rail' && was.high !== 'rail') { walk(p.x, Math.sign(p.z) * (hall.NAVE + 0.8)); jump({ x: p.x, y: p.y, z: p.z, on: 'rail' }, 0.45, 0.62); }
  if (p.high === 'pew' && moves) { go(p.x + 0.95, p.z); jump({ x: p.x, y: p.y, z: p.z, on: 'pew' }, 0.2, 0.42); }
  if (/desk|shelf/.test(p.high) && !/desk|shelf/.test(was.high)) { go(UNDER.x, UNDER.z); here = { ...here, ry: -Math.PI / 2 }; add('sit', 2.5); jump({ ...BOOK, on: 'desk' }, 0.28, 0.5); }
  if (p.high === 'shelf' && was.high !== 'shelf') { jump({ ...EDGE, on: 'shelf' }, 0.62, 0.7); walk(TOP.x, TOP.z); }
  if (!p.high) { go(p.x, p.z); walk(p.x, p.z); }
  here = { ...here, ry: p.ry ?? INTO };
  if (p.act === 'pounce') {
    add('stalk', 4.5 + 3 * chance(k + 9));
    add('pounce', 0.5, { x: here.x - Math.sin(here.ry) * LEAP, z: here.z - Math.cos(here.ry) * LEAP }, { high: 0.3 });
    add('bat', 1.8);
    add('puzzled', 4);
    add('wash', 9);
  } else if (p.act === 'scratch') {
    add('sniff', 1.6);
    add('scratch', 6.5);
    add('stand', 1);
  } else if (p.act === 'wash') { add('sit', 3); add('wash', 14); } else if (p.act === 'sleep') { add('lie', 7); } else if (p.act === 'sit' && chance(k + 77) < 0.4) { add('sit', 9); add('wash', 7); }
  const left = SPELL - out.reduce((n, o) => n + o.ms, 0);
  add(/wash|pounce|scratch/.test(p.act) ? 'sit' : p.act, Math.max(1, left / 1000));
  if (days.size > 8) days.clear();
  days.set(k, out);
  return out;
}

// Its own time: it stands still as long as a hand is on it.
const time = (now, h) => (!h || !h.until || now < h.from ? now - (h ? h.held : 0) : now < h.until ? h.from - h.held : now - h.held - (h.until - h.from));
// -> { x, y, z, ry, doing, u: for how many seconds, of: how many in all, on: "floor", "desk", "shelf", "pew", "stairs", "tribune" or "rail", into: where it lands, from, to: how high it was and will be, tip: how far its body is tipped up, down: it is about to jump down, stride: how far it is from here to there, speed, petted: for how many seconds }
function at(now, h) {
  const t = time(now, h), k = Math.floor(t / SPELL), all = day(k);
  let u = t - k * SPELL, i = 0;
  while (i < all.length - 1 && u >= all[i].ms) u -= all[i++].ms;
  const o = all[i], f = Math.min(1, Math.max(0, u / o.ms)), mix = (a, b) => a + (b - a) * f;
  const up = o.high ? 4 * o.high * f * (1 - f) : 0;
  return { x: mix(o.a.x, o.b.x), y: mix(o.a.y, o.b.y) + up, z: mix(o.a.z, o.b.z), ry: o.a.ry, doing: o.doing, u: u / 1000, of: o.ms / 1000, on: o.a.on, into: o.b.on, tip: mix(o.a.tip, o.b.tip), down: !!o.down, stride: Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y, o.b.z - o.a.z), from: o.a.y, to: o.b.y, speed: o.speed || 0, n: k * 100 + i, petted: h && h.until && now >= h.from && now < h.until ? (now - h.from) / 1000 : 0 };
}

const cat = { at, time, SPOTS, SPELL, ROUND };
module.exports = cat;
