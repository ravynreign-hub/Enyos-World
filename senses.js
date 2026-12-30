// What someone standing in the room could notice: seen from where they stand, heard from where it came.
// Never coordinates, never what happens out of sight, never who did a thing unless it was witnessed.
// The room is described here in words. Keep it in step with public/index.html.
const LOOKS = require('./looks.json'); // figures of their own, in words
const HALF = 15;
const STEP = 0.75;          // one walking step, in world units
const CLEAR = 60;           // degrees to either side that are seen properly
const EDGE = 95;            // out to here, only that something is there
const KNOW = 12;            // up to here a person can be recognised in this light
const STAND = { x: 0, z: 0, radius: 0.65 };
const BODY = 0.4;

const COLOR_WORDS = {
  '#c0392b': 'red', '#e67e22': 'orange', '#d4ac0d': 'yellow', '#27ae60': 'green', '#16a085': 'teal',
  '#2980b9': 'blue', '#8e44ad': 'purple', '#c2185b': 'pink', '#7f8c8d': 'grey', '#a0522d': 'brown',
};

const WALLS = {
  west: { at: (c) => [-HALF, c], stand: [-12, 0] },
  north: { at: (c) => [c, -HALF], stand: [0, -12] },
  east: { at: (c) => [HALF, c], stand: [12, 0] },
  south: { at: (c) => [c, HALF], stand: [0, 12] },
};
const NUMBER = ['no', 'one', 'two', 'three'];
const COMPASS = { north: 0, west: Math.PI / 2, south: Math.PI, east: -Math.PI / 2 };

// Where a point is, for someone at `me`: how far, and at what angle (0 ahead, positive to the right).
function from(me, x, z) {
  const dx = x - me.x, dz = z - me.z;
  const ahead = -dx * Math.sin(me.ry) - dz * Math.cos(me.ry);
  const right = dx * Math.cos(me.ry) - dz * Math.sin(me.ry);
  return { d: Math.hypot(dx, dz), angle: (Math.atan2(right, ahead) * 180) / Math.PI };
}
const facing = (me, x, z) => Math.atan2(-(x - me.x), -(z - me.z)); // the turn that puts a point straight ahead

function where(angle) {
  const a = Math.abs(angle), side = angle > 0 ? 'right' : 'left';
  if (a <= 12) return 'straight ahead';
  if (a <= 45) return `ahead and a little to the ${side}`;
  if (a <= 110) return `to your ${side}`;
  if (a <= 155) return `behind you, to the ${side}`;
  return 'behind you';
}

const upper = (t) => t[0].toUpperCase() + t.slice(1);
const lower = (t) => t[0].toLowerCase() + t.slice(1);

function far(d) {
  const n = d / STEP;
  if (n < 2) return 'close enough to touch';
  return `about ${n < 10 ? Math.round(n) : Math.round(n / 5) * 5} steps away`;
}

// How well one person sees another: "clear", "far" (a figure, no more), "edge" (something is there) or "".
function sight(me, other, turning = false) { // turning: while looking all the way around
  const { d, angle } = from(me, other.x, other.z);
  if (turning || Math.abs(angle) <= CLEAR) return d <= KNOW ? 'clear' : 'far';
  return Math.abs(angle) <= EDGE && d <= KNOW ? 'edge' : '';
}

const compass = (ry) => Object.keys(COMPASS).reduce((best, k) => {
  const off = (n) => Math.abs(Math.atan2(Math.sin(ry - COMPASS[n]), Math.cos(ry - COMPASS[n])));
  return off(k) < off(best) ? k : best;
});

// The low sun comes through the three west windows and falls to the east. Is this spot in one of the beams?
function inSunlight({ x, z }) {
  const height = 0.36 * (x + HALF);
  return height > 2.4 && height < 11 && [-10, 0, 10].some((c) => Math.abs(z - (c - 0.14 * (x + HALF))) < 1.4);
}

function candles(d) {
  if (d <= 3) {
    return 'Five candles of different heights burn on a shallow bronze dish. Under it is a slim bronze stem with a gold ring, on a round '
      + 'stone foot. The flames waver a little. You can feel their warmth.';
  }
  return d <= 9 ? 'A tall bronze stand with a handful of lit candles, and a soft glow around them.'
    : 'A small, warm point of candlelight on a tall stand.';
}

function windows(wall, n, d) {
  const lit = wall === 'west';
  const many = n === 1 ? 'one tall pointed window' : `${NUMBER[n]} tall pointed windows`;
  if (d > 9) return `${many} of stained glass, ${lit ? 'glowing with low sunset light' : 'dark, with only a hint of color'}`;
  return `${many} of stained glass, each split by a stone bar: a flower-like ring of petals around gold, with muted reds, blues, greens and ambers. `
    + (lit ? 'The sunset behind makes them glow' : 'No sun is behind them, so the colors are dim');
}

function person(me, o, turning) {
  const { d, angle } = from(me, o.x, o.z), how = sight(me, o, turning);
  if (how === 'edge') return `Someone is at the edge of your sight, ${where(angle)}.`;
  if (how === 'far') return `Someone is far off, ${where(angle)}, too far to make out who.`;
  const theirs = Math.abs(from(o, me.x, me.z).angle);
  return `${o.name} is ${where(angle)}, ${far(d)}, ${theirs <= 35 ? 'facing you' : theirs >= 125 ? 'with their back to you' : 'looking another way'}.`;
}

// The whole view from here, or all the way around.
function view(me, others, turning = false) {
  const wide = turning ? 180 : CLEAR;
  const out = [`${turning ? 'You turn slowly on the spot, all the way around. At the end you' : 'You'} are facing ${compass(me.ry)}${inSunlight(me) ? ', standing in colored light from a west window' : ''}.`];
  const c = from(me, STAND.x, STAND.z);
  if (Math.abs(c.angle) <= wide) out.push(`${upper(where(c.angle))}, ${far(c.d)}: ${lower(candles(c.d))}`);
  for (const [name, w] of Object.entries(WALLS)) {
    const seen = [-10, 0, 10].map((k) => from(me, ...w.at(k))).filter((s) => Math.abs(s.angle) <= wide);
    if (!seen.length) continue;
    const near = seen.reduce((a, b) => (b.d < a.d ? b : a));
    out.push(`In the ${name} wall, ${where(near.angle)}: ${windows(name, seen.length, near.d)}.`);
  }
  // The pools of light lie on the floor from a third of the way in, all the way to the east wall.
  const pools = [-6, 2, 10].map((x) => from(me, x, -0.14 * (x + HALF))).some((s) => Math.abs(s.angle) <= wide);
  if (pools) out.push('Long pools of colored light lie across the stone floor.');
  const people = others.filter((o) => sight(me, o, turning)).sort((a, b) => from(me, a.x, a.z).d - from(me, b.x, b.z).d);
  out.push(...people.map((o) => person(me, o, turning)));
  if (!people.length) out.push(turning ? 'You see nobody else in the room.' : 'You see nobody from here.');
  return out.join('\n');
}

const UP = 'High above, stone ribs cross in pointed arches and meet at gilded knobs. The vault is more than twenty steps up, and mostly in shadow.';
const down = (me) => 'Worn flagstones, fitted close together.'
  + (inSunlight(me) ? ' Red, blue and amber light from the window lies over them, and over you.' : '');

function self(me) {
  const own = LOOKS[me.look];
  return `You look down at yourself.${inSunlight(me) ? ' Colored light from a west window lies over you.' : ''}\n${own ? own.self
    : `You are a simple rounded figure, ${COLOR_WORDS[me.color] || 'colored'}, without arms or legs. You can't see your own face without a mirror, but you know there is only a small pale mark.`}\nYour name, ${me.name}, floats above you.`;
}

function look(me, o) {
  const { d } = from(me, o.x, o.z);
  if (sight(me, o) !== 'clear') return person(me, o);
  const own = LOOKS[o.look];
  if (own) return `${person(me, o)}\n${d <= 6 ? own.near : own.far}`;
  return `${person(me, o)} ${d <= 6 ? `A simple rounded figure, ${COLOR_WORDS[o.color] || 'colored'}, with a small pale mark where a face would be, and their name floating above.`
    : `A ${COLOR_WORDS[o.color] || 'colored'} figure.`}`;
}

// Things in the room that can be named. Everyone who has been here a moment knows where these are.
function thing(word) {
  const w = word.toLowerCase().replace(/^(?:the|at|to|toward|towards)\s+/, '').trim();
  if (/^(?:candles?|candle ?stand|candlelight|stand|flames?|middle|cent(?:er|re))$/.test(w)) return { name: 'candles', x: STAND.x, z: STAND.z, stop: 1.5 };
  const wall = /^(north|south|east|west)(?:ern)?(?: (?:wall|windows?|side))?$/.exec(w);
  if (wall) return { name: `${wall[1]} windows`, wall: wall[1], x: WALLS[wall[1]].at(0)[0], z: WALLS[wall[1]].at(0)[1], goal: WALLS[wall[1]].stand };
  if (/^(?:windows?|stained glass|sunset|sun)$/.test(w)) return thing('west windows');
  if (/^(?:light|sunlight|pools?(?: of light)?|colou?red light|beam)$/.test(w)) return { name: 'pools of light', light: true, x: 2, z: -2.4, goal: [2, -2.4] };
  return null;
}

function describe(me, t) {
  const { d } = from(me, t.x, t.z);
  if (t.name === 'candles') return candles(d);
  if (t.light) return `Where the west windows shine in, red, blue, green and amber lie across the flagstones in long shapes. Dust drifts in the beams.${inSunlight(me) ? ' You are standing in it.' : ''}`;
  const s = windows(t.wall, 3, d);
  return `${upper(s)}.`;
}

// Out of the candle stand and inside the walls.
function placed(x, z) {
  const lim = HALF - BODY, least = STAND.radius + BODY;
  x = Math.min(lim, Math.max(-lim, x));
  z = Math.min(lim, Math.max(-lim, z));
  const d = Math.hypot(x, z);
  if (d < least) [x, z] = d > 1e-4 ? [(x * least) / d, (z * least) / d] : [0, least];
  return [x, z];
}

// The way there, walking around the candle stand if it is in between.
function route(me, x, z) {
  const goal = placed(x, z), dx = goal[0] - me.x, dz = goal[1] - me.z, len = Math.hypot(dx, dz);
  if (len < 1e-6) return [goal];
  const t = Math.min(1, Math.max(0, -(me.x * dx + me.z * dz) / (len * len)));
  const near = [me.x + dx * t, me.z + dz * t], gap = Math.hypot(...near), least = STAND.radius + BODY + 0.05;
  if (gap >= least || t === 0 || t === 1) return [goal];
  const out = gap > 0.01 ? [near[0] / gap, near[1] / gap] : [-dz / len, dx / len];
  return [placed(out[0] * 3, out[1] * 3), goal];
}

// Only the people, after a look all the way around.
function who(me, others) {
  const near = [...others].sort((a, b) => from(me, a.x, a.z).d - from(me, b.x, b.z).d);
  return `You look all the way around for people.\n${near.length ? near.map((o) => person(me, o, true)).join('\n') : 'You see nobody else in the room.'}`;
}

module.exports = { who, self, STEP, KNOW, COMPASS, UP, from, facing, where, far, sight, view, look, person, thing, describe, down, placed, route };
