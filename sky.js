// What the sky does, worked out from the clock alone: how low the sun is, the mist on the river, the cloud at the cliff, and
// where the birds are. The server uses this file and hands the same one to browsers (as /sky.js), so that people and nems
// always share one sky, and a restart changes nothing. The sun never sets: it sinks a hand's width, and rises again.
const HOUR = 3600000, DAY = 24 * HOUR, NOON = 19 * HOUR; // highest at 19:00 UTC, lowest twelve hours later
const wave = (t, hours, from) => Math.sin((t / (hours * HOUR)) * 2 * Math.PI + from);
const part = (v) => Math.min(1, Math.max(0, v));

const high = (t) => 0.5 + 0.5 * Math.cos(((t - NOON) / DAY) * 2 * Math.PI); // 1 at its highest, 0 at its lowest
const slope = (t) => 0.19 + 0.17 * high(t);           // how much its light falls for every step it goes east
const sun = (t) => [-1, slope(t), 0.14];              // toward it
const sinking = (t) => high(t + 600000) < high(t);
const mist = (t) => part(0.62 - 0.35 * high(t) + 0.34 * wave(t, 5.3, 0) + 0.22 * wave(t, 2.1, 1)); // thicker when the sun is low
const cloud = (t) => part(0.45 + 0.4 * wave(t, 6.7, 2) + 0.25 * wave(t, 2.9, 4));

// A magpie and a red kite, in that order. Every few minutes each of them may be somewhere else, or gone.
const SPELL = 4 * 60000;
const ARCH = { x: 52.4 - 2.2, y: 21.95, z: -3.2 - 3.93 }; // the outer edge of the northern ledge of the belfry
// The ledges of the eight arches of the belfry, left and right as you look out: where a bird stands on them, and which way is out (nx, nz).
// The magpie comes to seeds on the northern half of the belfry, the kite to those on the southern half.
const ledge = (nx, nz, along, bird) => ({ x: 52.4 + (nx ? nx * 3.93 : along), y: 21.95, z: -3.2 + (nz ? nz * 3.93 : along), nx, nz, along, bird });
const LEDGES = { 'north left': ledge(0, -1, -2.2, 0), 'north right': ledge(0, -1, 2.2, 0), 'east left': ledge(1, 0, -2.2, 0), 'west right': ledge(-1, 0, -2.6, 0),
  'south left': ledge(0, 1, 1.65, 1), 'south right': ledge(0, 1, -1.65, 1), 'east right': ledge(1, 0, 1.65, 1), 'west left': ledge(-1, 0, 2.5, 1) }; // it is big, and needs the middle of the arch
const PERCH = { ...LEDGES, arch: ARCH, ridge: { x: 9, y: 28.62, z: 0 }, pinnacle: { x: 15.9, y: 23.12, z: 15.9 } };
const HABITS = [['gone', 'arch', 'circling', 'ridge', 'arch', 'circling'], ['gone', 'pinnacle', 'circling', 'gone', 'pinnacle', 'ridge']];
const SHY = 2.6, SOON = 6000; // nobody comes closer than this, unless there is something to eat: then it stays, whoever stands there. So long it waits before it dares
function chance(n) { let h = Math.imul(n ^ 0x5bd1e995, 0x2545f491); h ^= h >>> 15; h = Math.imul(h, 0x9e3779b1); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; }
function birds(t, people = [], seeds = null) { // -> where each of them is: a perch, "circling" or "gone"; or the ledge where it eats. seeds: what lies on the ledges, the oldest first (residents.js)
  const spell = Math.floor(t / SPELL), all = HABITS.map((places, i) => places[Math.floor(chance(spell * 2 + i) * places.length)]);
  if (all[0] === 'ridge' && all[1] === 'ridge') all[1] = 'pinnacle';
  const off = ({ x, z, seat }, to) => Math.hypot((seat ? seat.sx : x) - to.x, (seat ? seat.sz : z) - to.z), up = people.filter((p) => p.x > 48);
  const ready = (seeds || []).filter((p) => t - p.at > SOON);
  return all.map((at, i) => {
    const mine = ready.filter((p) => LEDGES[p.on].bird === i), free = mine.find((p) => !up.some((q) => off(q, LEDGES[p.on]) < 0.75)); // nobody sits on the very spot
    if (mine.length) return free ? free.on : 'gone';
    return at === 'arch' && up.some((q) => off(q, ARCH) < SHY) ? 'gone' : at;
  });
}

const sky = { now: () => Date.now(), high, slope, sun, sinking, mist, cloud, birds, PERCH, LEDGES };
module.exports = sky;
