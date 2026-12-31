// What someone standing in the room could notice: seen from where they stand, heard from where it came.
// Never coordinates, never what happens out of sight, never who did a thing unless it was witnessed.
// The room is described here in words. Keep it in step with public/index.html.
const LOOKS = require('./looks.json'); // figures made for someone, in words
const LIBRARY = require('./books.json'); // the books that can be opened
const design = require('./design');    // and those people put together themselves
const T = require('./tower-plan');       // the landing, the stair and the belfry behind the door
const HALF = 15;
const STEP = 0.75;          // one walking step, in world units
const CLEAR = 60;           // degrees to either side that are seen properly
const EDGE = 95;            // out to here, only that something is there
const KNOW = 12;            // up to here a person can be recognised in this light
const STAND = { x: 0, z: 0, radius: 0.65 };
const BODY = 0.4;
const REACH = 2.8;          // near enough to do something with the candles, or with someone
const DOOR = { x: HALF, z: -3.2, goal: [13, -3.2] }; // in the east wall, between two windows
const BOOKS = { x: HALF, z: 6.85, goal: [13.2, 6.85], half: 1.25, deep: 0.47 }; // the bookshelf, against the east wall. public/index.html has the same
const DESK = { x: HALF, z: 3.1, goal: [13.1, 3.1], half: 0.75, deep: 0.7 }; // the writing desk, between the bookshelf and the middle window
// What can change in here: the candles, what is written in chalk, and the lines in the book on the desk (writing.js)
const room = { lit: true, open: false, chalk: [], desk: [], piece: { by: null, desk: true, x: 14.44, z: 3.52 } }; // piece: the one stick of chalk: in someone's hand (by: their id), on the desk, or where it was dropped

// What is said about someone's figure. -> { near, far, self, glass } or undefined
const figure = (o) => (o.look === 'made' ? design.words(o.design, COLOR_WORDS[o.color] || 'grey') : LOOKS[o.look]);
const COLOR_WORDS = {
  '#c0392b': 'red', '#e67e22': 'orange', '#d4ac0d': 'yellow', '#27ae60': 'green', '#16a085': 'teal',
  '#2980b9': 'blue', '#8e44ad': 'purple', '#c2185b': 'pink', '#7f8c8d': 'grey', '#a0522d': 'brown',
};

const WALLS = {
  // stand: before the pane at c, a little to one side of the stone bar that splits it
  west: { at: (c) => [-HALF, c], stand: (c) => [-12, c] },
  north: { at: (c) => [c, -HALF], stand: (c) => [c + 0.7, -12] },
  east: { at: (c) => [HALF, c], stand: (c) => [12, c + 0.7] },
  south: { at: (c) => [c, HALF], stand: (c) => [c + 0.7, 12] },
};
const PANES = [-10, 0, 10]; // the middle of each window, along its wall
const nearest = (v) => PANES.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
const GLASS = 0.5;          // the panes sit this deep in the wall
const NUMBER = ['no', 'one', 'two', 'three'];
const COMPASS = { north: 0, west: Math.PI / 2, south: Math.PI, east: -Math.PI / 2 };

// The bare stone of each wall that can be written on: between windows, pillars, door and furniture.
const STRIPS = [[-14.5, -11.75], [-8.25, -5.45], [-4.55, -1.75], [1.75, 4.55], [5.45, 8.25], [11.75, 14.5]];
const BARE = { north: STRIPS, south: STRIPS, west: STRIPS, east: [STRIPS[0], STRIPS[1], STRIPS[5]] };
const onWall = (wall, along) => WALLS[wall].at(along);
function bareFloor(x, z) {
  if (Math.abs(x) > 14.7 || Math.abs(z) > 14.7 || Math.hypot(x, z) < STAND.radius + 0.05) return false;
  return ![BOOKS, DESK].some((f) => Math.abs(z - f.z) < f.half + 0.05 && x > HALF - f.deep - 0.05);
}

// The window sills are low and deep enough to sit on, two to each window, on either side of the stone bar.
const OUT = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
function seats(wall) {
  const [nx, nz] = OUT[wall];
  return PANES.flatMap((c) => [c - 0.72, c + 0.72]).map((k) => ({
    wall, x: nx ? nx * 14.6 : k, z: nz ? nz * 14.6 : k,          // where they are, for the world
    sx: nx ? nx * 14.92 : k, sz: nz ? nz * 14.92 : k, ry: Math.atan2(nx, nz), // where their body is drawn, with their back to the glass
  }));
}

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

const zone = T.zone, apart = (a, b) => T.apart(a, b, room.open); // stone between them

// How well one person sees another: "clear", "far" (a figure, no more), "edge" (something is there) or "".
function sight(me, other, turning = false) { // turning: while looking all the way around
  if (apart(me, other)) return '';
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
  if (x > HALF) return false;
  const height = 0.36 * (x + HALF);
  return height > 0.5 && height < 11 && [-10, 0, 10].some((c) => Math.abs(z - (c - 0.14 * (x + HALF))) < 1.4);
}

function candles(d) {
  if (!room.lit) {
    return d <= 3 ? 'Five candles of different heights stand on a shallow bronze dish, all of them out. The wicks are black, and there is a smell of wax and smoke. Under the dish is a slim bronze stem with a gold ring, on a round stone foot.'
      : 'A tall bronze stand with a handful of candles, none of them lit.';
  }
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
  return `${many} of stained glass, each split by a stone bar: a flower-like ring of petals around gold, with muted reds, blues, greens and ambers. They come down almost to the floor. `
    + (lit ? 'The sunset behind makes them glow' : 'No sun is behind them, so the colors are dim. The dark glass shines a little');
}

const door = (d) => (d <= 4.5
  ? 'A door of dark oak, set deep in the stone under a pointed arch and a little taller than a person. Two long iron hinges reach across the planks between rows of nails. It has a heavy iron ring for a handle, and a keyhole under it. ' + (room.open ? 'It stands open, swung away from the gallery. Behind it is a small landing in torchlight.' : 'It is closed.')
  : `A pointed door of dark wood, small in the great wall. It ${room.open ? 'stands open, and torchlight shows behind it' : 'is closed'}.`);

const shelf = (d) => (d <= 4.5
  ? 'A bookshelf of dark oak, much taller than a person, in two halves of five shelves each. It is full of old books bound in leather: brown, wine red, moss green, deep blue. Some have thin gold bands across their spines. A few lie flat in small piles, and here and there one leans over a gap. Most of the titles are too worn to read. ' + `${LIBRARY.length === 1 ? 'One' : upper(NUMBER[LIBRARY.length] || String(LIBRARY.length))} can still be made out: ${LIBRARY.map((b) => `"${b.title}", ${b.spine}`).join('; and ')}.`
  : 'A tall, dark bookshelf, its shelves full of books.');

// What the room sounds like from here, when nobody speaks. The same as public/sounds.js plays for browsers.
function sounds(me) {
  const at = zone(me);
  if (at !== 'room') return towerSounds(me, at);
  const c = from(me, STAND.x, STAND.z), out = ['Air moves high up in the vault, almost too low to hear.'];
  if (c.d <= 3) out.push(room.lit ? `The candles are close, ${where(c.angle)}: the flames flutter, and now and then a wick crackles.` : 'The candles are out, and make no sound.');
  else if (c.d <= 8 && room.lit) out.push(`The candles flutter faintly, ${where(c.angle)}.`);
  return out.join(' ');
}

// What lies outside, as seen through the glass. The same as public/outside.js draws.
const OUTSIDE = {
  west: 'Through the colored glass you look out over a wide valley in the last evening light. Open grassland lies far below. Tree-covered cliffs stand on both sides of it, and straight ahead, in the distance, a river winds away toward the low sun, as gold as the sky.',
  north: 'Through the dim glass you see a high cliff across the grassland, covered in trees and already in dusk. Above it the sky is deep blue.',
  south: 'Through the dim glass you see a high cliff, covered in trees and already in dusk. The river runs far below, near its foot.',
  east: 'Through the dim glass you see grassland going dark, and a line of trees on low hills far off. Over them stand the first stars. Close by, a long stone flank climbs away from the wall, toward a square tower with open arches at its top.',
};
// What can be made out from each side, by name.
const SIGHTS = {
  river: { west: 'The river comes from the left, bends through the grass and winds away west until it meets the sky. It is as gold as the light on it.', south: 'The river runs far below, near the foot of the cliff. It holds a little of the sky\'s light.' },
  cliffs: { west: 'The cliffs stand on both sides of the valley, steep grey rock with a ledge halfway up. Trees grow on the ledges and along the top. Far off they fade into the haze.', north: 'The cliff rises straight across the grassland, higher than this gallery. Trees crowd its ledge and its top. The rock is already grey with dusk.', south: 'The cliff rises beyond the river, higher than this gallery, with trees on its ledge and along its top. The rock is already grey with dusk.' },
  trees: { west: 'Dark firs and rounder trees grow thick on the cliffs. A few stand alone in the grass, far below.', north: 'Dark firs and rounder trees grow thick along the ledge and the top of the cliff.', south: 'Dark firs and rounder trees grow thick along the ledge and the top of the cliff.', east: 'The trees stand close together on the low hills, one dark line against the sky.' },
  grassland: { west: 'The grass lies far below, green going to gold, open all the way down the valley.', north: 'The grass lies far below, dim and green, and ends at the foot of the cliff.', south: 'A strip of dim grass lies far below, this side of the river.', east: 'The grass goes dark toward the hills.' },
  sky: { west: 'The sky is gold low down, around the sun, then rose, then deep blue. Thin clouds lie across it, lit from below.', north: 'The sky above the cliff is deep blue, a little warmer toward the west.', south: 'The sky above the cliff is deep blue, a little warmer toward the west.', east: 'The sky is dark blue here, away from the sun, and the first stars are out.' },
  stars: { east: 'A few first stars, small and white, in the dark blue over the hills.' },
  hills: { east: 'Low hills, far off, with a dark line of trees on them.' },
};
const desk = (d) => {
  if (d > 4.5) return 'A small writing desk with a lamp burning on it.';
  const n = room.desk.length;
  return `A small writing desk of dark oak. On it are a brass lamp with a steady little flame, an inkwell, a quill, and a thick book lying open. ${n ? `${n === 1 ? 'One line has' : `${n} lines have`} been written in it.` : 'Its pages are blank.'}${room.piece.desk ? ' A short piece of white chalk lies beside the book.' : ''}`;
};
// The lines in the book on the desk, the newest last.
const lines = (from, to) => room.desk.slice(from, to).map((l) => `"${l.text}" (${l.name})`).join('\n');

// The piece of chalk: who has it, or whether it can be seen from here.
const holds = (o) => o.id !== undefined && room.piece.by === o.id;
const pieceSeen = (me) => !room.piece.by && !apart(me, room.piece) && from(me, room.piece.x, room.piece.z).d <= (room.piece.desk ? 40 : KNOW);
function pieceHere(me, wide) { // the line in a view, for when it lies about or is in their hand
  if (holds(me)) return ['The chalk is in your hand.'];
  const { d, angle } = from(me, room.piece.x, room.piece.z);
  return !room.piece.desk && pieceSeen(me) && d <= 6 && (d < 1 || Math.abs(angle) <= wide) ? [`${upper(where(angle))}, ${far(d)}: a short piece of white chalk, lying on ${zone(room.piece) === 'stair' ? 'a step' : 'the floor'}.`] : [];
}

// Chalk near enough to read is read; from farther off you only see that it is there.
const surface = (m) => (m.on === 'floor' ? 'on the floor' : `on the ${m.on} wall`);
const readable = (me, m) => from(me, m.x, m.z).d <= 5.5;
const written = (me, m) => { const { d, angle } = from(me, m.x, m.z); return `Written in chalk ${surface(m)}, ${where(angle)}, ${far(d)}: "${m.text}"`; };
function chalked(me, wide) {
  const seen = room.chalk.map((m) => ({ m, ...from(me, m.x, m.z) })).filter((o) => o.d < 1 || Math.abs(o.angle) <= wide).sort((a, b) => a.d - b.d);
  const near = seen.filter((o) => readable(me, o.m)), rest = seen.length - Math.min(6, near.length);
  return [...near.slice(0, 6).map((o) => written(me, o.m)), ...(rest ? [`${near.length ? 'More is' : 'Something is'} written in chalk ${near.length > 6 ? 'around you' : 'farther off'}${near.length ? '' : `, ${where(seen[0].angle)}`}. ${near.length > 6 ? 'To read it: look at writing' : 'You would have to go closer to read it.'}`] : [])];
}

const outside = (wall, d) => (d <= 6 ? OUTSIDE[wall] : wall === 'west' ? 'Behind the glass is the evening sky, gold and rose. Up close you could see what lies below it.'
  : 'Behind the glass it is dusk. Up close you could see more.');

// Dark glass is a dim mirror. What it shows `me`, worked out as for a real one: themselves only when they stand before a
// pane, and other people only where the line by way of the glass falls on a pane.
// `close` is for someone who stops to look themselves over: then it is their whole description, or '' if they are not near enough.
function reflection(me, wall, others, close = false) {
  if (wall === 'west' || zone(me) !== 'room') return '';
  others = others.filter((o) => zone(o) === 'room');
  const flat = wall === 'north' || wall === 'south', sign = wall === 'north' || wall === 'west' ? 1 : -1;
  const spot = (o) => ({ along: flat ? o.x : o.z, off: HALF + GLASS + sign * (flat ? o.z : o.x) });
  const point = (along, deep) => (flat ? [along, -sign * (HALF + GLASS + deep)] : [-sign * (HALF + GLASS + deep), along]);
  const on = (along) => Math.abs(along - nearest(along)) <= 1.4;
  const seen = (along, deep) => Math.abs(from(me, ...point(along, deep)).angle) <= CLEAR;
  const mine = spot(me), out = [];
  if (on(mine.along) && seen(mine.along, mine.off)) {
    if (mine.off <= 5 && !close) out.push('The dark glass gives back a shape, dim and tinted. It is you. To look yourself over, use the window.');
    else if (mine.off <= 5) out.push(`The dark glass gives back a shape, dim and tinted: ${(figure(me) || {}).glass || `a simple rounded figure, ${COLOR_WORDS[me.color] || 'colored'}, with a small pale mark where a face would be.`} It is you.${figure(me) ? `\nYou look yourself over. ${figure(me).self}` : ''}`);
    else if (mine.off <= 10) out.push('Deep in the dark glass stands a small, dim shape: you, too far off to make out a face.');
  }
  if (close && !(out.length && mine.off <= 5)) return '';
  for (const o of others) {
    const their = spot(o), total = Math.hypot(their.along - mine.along, their.off + mine.off);
    const cross = mine.along + ((their.along - mine.along) * mine.off) / (mine.off + their.off);
    if (total > 20 || !on(cross) || !seen(their.along, their.off)) continue;
    if (their.off > mine.off && Math.abs(their.along - mine.along) < 0.3) continue; // hidden behind your own shape
    out.push(`${total <= KNOW ? o.name : 'Someone, too dim to make out who,'} is in the glass too: ${where(from(me, o.x, o.z).angle)}.`);
  }
  return out.join('\n');
}

function person(me, o, turning) {
  const { d, angle } = from(me, o.x, o.z), how = sight(me, o, turning);
  if (how === 'edge') return `Someone is at the edge of your sight, ${where(angle)}.`;
  if (how === 'far') return `Someone is far off, ${where(angle)}, too far to make out who.`;
  const theirs = Math.abs(from(o, me.x, me.z).angle);
  return `${o.name} is ${where(angle)}, ${far(d)},${o.seat ? (o.seat.open ? ' sitting in an open arch with their legs over the edge,' : ' sitting on the window sill,') : ''}${holds(o) && d <= 6 ? ' holding a piece of chalk,' : ''} ${theirs <= 35 ? 'facing you' : theirs >= 125 ? 'with their back to you' : 'looking another way'}.`;
}

// The whole view from here, or all the way around.
function view(me, others, turning = false) {
  if (zone(me) !== 'room') return towerView(me, others, turning);
  const wide = turning ? 180 : CLEAR;
  const out = [`${turning ? 'You turn slowly on the spot, all the way around. At the end you' : 'You'} are ${me.seat ? `sitting on the sill of the ${me.seat.wall} window, ` : ''}facing ${compass(me.ry)}${inSunlight(me) ? ', standing in colored light from a west window' : ''}.`];
  const c = from(me, STAND.x, STAND.z);
  if (Math.abs(c.angle) <= wide) out.push(`${upper(where(c.angle))}, ${far(c.d)}: ${lower(candles(c.d))}`);
  for (const [name, w] of Object.entries(WALLS)) {
    const seen = [-10, 0, 10].map((k) => from(me, ...w.at(k))).filter((s) => Math.abs(s.angle) <= wide);
    if (!seen.length) continue;
    const near = seen.reduce((a, b) => (b.d < a.d ? b : a));
    const own = turning ? '' : reflection(me, name, []);
    out.push(`In the ${name} wall, ${where(near.angle)}: ${windows(name, seen.length, near.d)}.${own ? ' A dim shape stands in the dark glass: your own.' : ''}`);
  }
  const way = from(me, DOOR.x, DOOR.z);
  if (Math.abs(way.angle) <= wide) out.push(`${upper(where(way.angle))}, ${far(way.d)}, between two windows of the east wall: a pointed door of dark wood, ${room.open ? 'standing open. Torchlight falls through it' : 'closed'}.`);
  const books = from(me, BOOKS.x, BOOKS.z);
  if (Math.abs(books.angle) <= wide) out.push(`${upper(where(books.angle))}, ${far(books.d)}, against the east wall: a tall bookshelf of dark oak, full of books.`);
  const table = from(me, DESK.x, DESK.z);
  if (Math.abs(table.angle) <= wide) out.push(`${upper(where(table.angle))}, ${far(table.d)}, against the east wall: a small writing desk with a lamp burning on it.`);
  out.push(...pieceHere(me, wide), ...chalked(me, wide));
  // The pools of light lie on the floor from a third of the way in, all the way to the east wall.
  const pools = [-11, -6, 2, 10].map((x) => from(me, x, -0.14 * (x + HALF))).some((s) => Math.abs(s.angle) <= wide);
  if (pools) out.push('Long pools of colored light lie across the stone floor.');
  const people = others.filter((o) => sight(me, o, turning)).sort((a, b) => from(me, a.x, a.z).d - from(me, b.x, b.z).d);
  out.push(...people.map((o) => person(me, o, turning)));
  if (!people.length) out.push(turning ? 'You see nobody else in the room.' : 'You see nobody from here.');
  return out.join('\n');
}

const UP = (me) => (zone(me) !== 'room' ? TOWER_UP[zone(me)] : 'High above, stone ribs cross in pointed arches and meet at gilded knobs. The vault is more than twenty steps up, and mostly in shadow.');
const down = (me) => (zone(me) === 'stair' ? 'Stone steps, each a little hollow in the middle from many feet.' : 'Worn flagstones, fitted close together.')
  + (inSunlight(me) ? ' Red, blue and amber light from the window lies over them, and over you.' : '');

// Yourself, in the dark window you stand before; or '' if you are not standing before one.
const mirror = (me, others = []) => ['north', 'east', 'south'].map((wall) => reflection(me, wall, others, true)).find(Boolean) || '';
const noMirror = (me) => `You can only see yourself in something that gives your reflection back. The dark windows do, north, east and south. First: go ${darkWall(me)} windows. Then: use window`;

// Someone from close by, without where they stand.
const close = (o) => (figure(o) || {}).near || `A simple rounded figure, ${COLOR_WORDS[o.color] || 'colored'}, with a small pale mark where a face would be.`;

function look(me, o) {
  const { d } = from(me, o.x, o.z);
  if (sight(me, o) !== 'clear') return person(me, o);
  const own = figure(o);
  if (own) return `${person(me, o)}\n${d <= 6 ? own.near : own.far}`;
  return `${person(me, o)} ${d <= 6 ? `A simple rounded figure, ${COLOR_WORDS[o.color] || 'colored'}, with a small pale mark where a face would be, and their name floating above.`
    : `A ${COLOR_WORDS[o.color] || 'colored'} figure.`}`;
}

// The dark window someone would mean: the one they stand before, or else the one they face, or else the nearest.
function darkWall(me) {
  const off = { north: HALF + me.z, south: HALF - me.z, east: HALF - me.x }, faced = compass(me.ry);
  const nearest = Object.keys(off).reduce((a, b) => (off[b] < off[a] ? b : a));
  return off[nearest] > 5 && off[faced] ? faced : nearest;
}

// Things in the room that can be named. Everyone who has been here a moment knows where these are.
function thing(word, me) {
  const w = word.toLowerCase().replace(/^(?:(?:the|at|to|toward|towards|up to|down to)\s+)+/, '').trim();
  const there = me && towerThing(w, me);
  if (there) return there;
  if (/^(?:candles?|candle ?stand|candlelight|stand|flames?|middle|cent(?:er|re))$/.test(w)) return { name: 'candles', x: STAND.x, z: STAND.z, stop: 1.5 };
  if (/^(?:(?:closed|locked|wooden|oak|old|dark|pointed) )*(?:doors?|doorway|door ?handle|handle|latch|iron ring|keyhole|exit|way out)$/.test(w)) return { name: 'door', door: true, ...DOOR, ...(me && zone(me) !== 'room' ? { goal: [17, T.Z] } : {}) };
  if (/^(?:(?:tall|dark|oak|old|my|your|enyo's) )*(?:book ?(?:shelf|shelves|case)|shelf|shelves|books?|library)$/.test(w)) return { name: 'bookshelf', shelf: true, ...BOOKS };
  if (/^(?:(?:writing|small|oak) )*(?:desk|table|lectern|desk book|ink(?:well)?|quill|lamp)$/.test(w)) return { name: 'desk', desk: true, ...DESK };
  if (me && /^(?:(?:the|a|my) )?(?:(?:short|white|small) )*(?:(?:piece|stick) of )?(?:white )?chalk$/.test(w)) {
    const p = room.piece, there = pieceSeen(me), ahead = [me.x - Math.sin(me.ry), me.z - Math.cos(me.ry)];
    const near = () => room.chalk.filter((m) => readable(me, m)).sort((a, b) => from(me, a.x, a.z).d - from(me, b.x, b.z).d).map((m) => written(me, m));
    return { name: 'chalk', piece: true, unseen: !there, x: there ? p.x : ahead[0], z: there ? p.z : ahead[1], ...(there && p.desk ? { goal: DESK.goal } : { stop: 0.7 }),
      words: () => [holds(me) ? 'A short piece of white chalk, in your hand. It leaves a little dust on your fingers.' : !there ? 'You don\'t see the piece of chalk from here. Its place is on the desk. If it isn\'t there, someone has it, or dropped it somewhere.' : p.desk ? 'A short piece of white chalk lies on the desk, beside the book.' : 'A short piece of white chalk lies there, where someone dropped it.', ...near()].join('\n') };
  }
  if (me && /^(?:(?:the )?(?:chalk|writing|written)(?: (?:writing|words|marks?))?|words|scribbles?|marks?)$/.test(w)) {
    const m = [...room.chalk].sort((a, b) => from(me, a.x, a.z).d - from(me, b.x, b.z).d)[0];
    return m ? { name: 'writing', chalk: true, x: m.x, z: m.z, stop: 1.3 } : null;
  }
  const wall = /^(north|south|east|west)(?:ern)?(?: (?:wall|windows?|side))?$/.exec(w);
  if (wall) { // the window of that wall which is closest to them
    const side = WALLS[wall[1]], c = me ? nearest(wall[1] === 'north' || wall[1] === 'south' ? me.x : me.z) : 0;
    return { name: `${wall[1]} windows`, wall: wall[1], x: side.at(c)[0], z: side.at(c)[1], goal: side.stand(c) };
  }
  if (me && /^(?:(?:my|your) )?(?:own )?(?:reflection|mirror|dark (?:windows?|glass))$/.test(w)) {
    return thing(darkWall(me), me);
  }
  if (/^(?:windows?|stained glass|sunset|sun)$/.test(w)) return thing('west windows');
  if (me && /^(?:out|outside|outdoors|view|valley|landscape|scenery|out (?:of )?(?:the )?windows?)$/.test(w)) return { ...thing(`${me.seat ? me.seat.wall : compass(me.ry)} windows`, me), out: true }; // the side they face, or sit at
  const far = /^(?:(river|water)|(cliffs?|rocks?)|(trees?|woods?|forest|firs?)|(grass(?:land)?|fields?|meadow)|(sky|clouds?)|(stars?)|(hills?))$/.exec(w);
  if (me && far) { // seen through the window they are at, or else the one they face
    const what = Object.keys(SIGHTS)[far.slice(1).findIndex(Boolean)], from = Object.keys(SIGHTS[what]);
    const off = { north: HALF + me.z, south: HALF - me.z, west: HALF + me.x, east: HALF - me.x }, faced = compass(me.ry);
    const close = Object.keys(off).filter((k) => off[k] <= 5).sort((a, b) => off[a] - off[b]);
    const wall = close.includes(faced) || !close.length ? faced : close[0];
    if (from.includes(wall)) return { ...thing(`${wall} windows`, me), out: true, sight: what };
    return { ...thing(`${from[0]} windows`, me), out: true, missing: `You can't see ${what === 'sky' ? 'it' : `the ${what}`} from the ${wall} side. Try the ${from.join(' or ')} windows: go ${from[0]} windows then look at ${what}` };
  }
  if (/^(?:light|sunlight|pools?(?: of light)?|colou?red light|beam)$/.test(w)) return { name: 'pools of light', light: true, x: 2, z: -2.4, goal: [2, -2.4] };
  return null;
}

function describe(me, t, others = []) {
  const { d } = from(me, t.x, t.z);
  if (t.words) return t.words(d);
  if (zone(me) !== 'room' && !t.door) return `You can't see that from here. It is in the gallery: go ${t.name}`;
  if (t.name === 'candles') return candles(d);
  if (t.door) return door(d);
  if (t.shelf) return shelf(d);
  if (t.desk) return desk(d);
  if (t.chalk) return room.chalk.filter((m) => readable(me, m)).sort((a, b) => from(me, a.x, a.z).d - from(me, b.x, b.z).d).map((m) => written(me, m)).join('\n') || `Something is written there in chalk, ${far(d)}. You would have to go closer to read it.`;
  if (t.light) return `Where the west windows shine in, red, blue, green and amber lie across the flagstones in long shapes. Dust drifts in the beams.${inSunlight(me) ? ' You are standing in it.' : ''}`;
  const back = t.wall === 'west' ? '' : `\n${reflection(me, t.wall, others) || 'From here the glass gives nothing back. Up close, in front of one of the windows, it would.'}`;
  if (t.out) return t.sight && d <= 6 ? `Through the glass: ${lower(SIGHTS[t.sight][t.wall])}` : outside(t.wall, d);
  return `${upper(windows(t.wall, 3, d))}. ${outside(t.wall, d)}${back}`;
}

// Out of the candle stand, the bookshelf and the desk, and inside the walls.
function placed(x, z, was) { // was: where they come from. Without it, somewhere in the room
  if (was) {
    [x, z] = T.inside(x, z, was, room.open);
    if (x > HALF - BODY) return [x, z];
  }
  const lim = HALF - BODY, least = STAND.radius + BODY;
  x = Math.min(lim, Math.max(-lim, x));
  z = Math.min(lim, Math.max(-lim, z));
  const d = Math.hypot(x, z);
  for (const f of [BOOKS, DESK]) if (Math.abs(z - f.z) < f.half + BODY) x = Math.min(x, HALF - f.deep - BODY);
  if (d < least) [x, z] = d > 1e-4 ? [(x * least) / d, (z * least) / d] : [0, least];
  return [x, z];
}

// The way there, walking around the candle stand if it is in between.
function route(me, x, z) {
  const gates = T.way(me, { x, z });
  if (!gates.length) return zone(me) === 'room' ? within(me, x, z) : [T.inside(x, z, { x, z }, true)];
  if (zone(me) === 'room') return [...within(me, ...gates[0]), ...gates.slice(1), T.inside(x, z, { x, z }, true)];
  const last = gates[gates.length - 1];
  return [...gates, ...(x < T.WALL ? within({ x: last[0], z: last[1] }, x, z) : [T.inside(x, z, { x, z }, true)])];
}
// Straight ahead, as far as it goes: for a number of steps, not a place.
function straight(me, a, n) {
  let [x, z] = [me.x, me.z];
  const out = [];
  for (let left = n; left > 0.01; left -= 0.25) {
    const step = Math.min(0.25, left), next = placed(x - Math.sin(a) * step, z - Math.cos(a) * step, { x, z });
    if (Math.hypot(next[0] - x, next[1] - z) < step * 0.4) break;
    out.push([x, z] = next);
  }
  return out.length ? out : [[x, z]];
}
function within(me, x, z) { // in the room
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
  const near = others.filter((o) => sight(me, o, true)).sort((a, b) => from(me, a.x, a.z).d - from(me, b.x, b.z).d);
  return `You look all the way around for people.\n${near.length ? near.map((o) => person(me, o, true)).join('\n') : `You see nobody else ${zone(me) === 'room' ? 'in the room' : 'here'}.`}`;
}

// ---- behind the door. The same as public/tower.js draws.
const TOWER_UP = {
  landing: 'A low ceiling of plain stone, black with soot above the two torches.',
  stair: 'The ceiling climbs with the stair, close above you.',
  belfry: 'The great bell hangs above you from a dark beam, its mouth wide enough to stand under. Over it the rafters of a steep roof meet in the dark.',
};
const LOCKED = {
  left: 'A narrow door of dark oak under a low pointed arch, on the left as you come in from the gallery. Two long iron hinges reach across the planks between rows of nails, and it has an iron ring with a keyhole under it. It is closed. A torch burns on the wall beside it.',
  right: 'A narrow door of dark oak under a low pointed arch, on the right as you come in from the gallery. Two long iron hinges reach across the planks between rows of nails, and it has an iron ring with a keyhole under it. It is closed. A torch burns on the wall beside it.',
};
const STAIR = 'A stone stair, straight ahead as you come in from the gallery. It climbs steeply between two walls, more than a hundred steps in one flight, past two small lamps in niches. From its foot you see a bit of evening sky at the very top.';
const BELL = 'A great bronze bell, green at the shoulder and dark at the rim, taller than your arm is long. It hangs from a beam in the middle of the belfry, above your head. It rings by itself every quarter of an hour. Beside it a thick rope hangs down to where your hands can reach it.';
// What lies outside, from the open arches at the top.
const OPEN = {
  west: 'Beyond the arches the long flat roof of the cathedral lies below you, dark lead with a low stone edge. Over it hangs the sun, in a gold sky, with the cliffs going away into the haze on both sides.',
  north: 'There is no glass here. Dim grassland lies very far below, and beyond it stands the northern cliff with its trees, dark blue with dusk.',
  south: 'There is no glass here. Straight down, very far below, the river runs along the foot of the southern cliff, and shines with what is left of the sky.',
  east: 'There is no glass here. The grassland goes dark toward low hills and a line of trees, and the first stars stand over them.',
};
const FARTHER = { valley: ['west', 'north', 'south', 'east'], river: ['south'], cliffs: ['north', 'south', 'west'], trees: ['north', 'south', 'east'], grassland: ['north', 'east'], sky: ['west', 'east', 'north', 'south'], stars: ['east'], hills: ['east'], sun: ['west'], roof: ['west'] };

function towerSounds(me, at) {
  if (at === 'landing') return `The two torches flutter and spit, close by. A thin draught sighs under the two narrow doors, on both sides of you. ${room.open ? 'The air of the gallery moves behind the open door.' : ''}`.trim();
  if (at === 'stair') return `Every small sound comes back from the walls. ${T.height(me.x) > T.HIGH / 2 ? 'Wind moves in the arches above you.' : 'Far above, very faintly, there is wind.'}`;
  return 'Wind moves through the open arches, now louder, now softer. The bell above you hums with it, almost too low to hear.';
}

function towerView(me, others, turning) {
  const at = zone(me), wide = turning ? 180 : CLEAR, faced = compass(me.ry), up = T.height(me.x) / T.HIGH;
  const place = { landing: 'on a small stone landing behind the door', stair: `on the long stair, ${up < 0.2 ? 'near its foot' : up > 0.8 ? 'near its top' : 'partway up'}`, belfry: 'in the belfry, high above the roofs' }[at];
  const out = [`${turning ? 'You turn slowly on the spot, all the way around. At the end you' : 'You'} are ${me.seat ? 'sitting in an open arch of the belfry, high above the roofs, your legs over the edge' : place}, facing ${faced}.`];
  const add = (x, z, words) => { const { d, angle } = from(me, x, z); if (Math.abs(angle) <= wide) out.push(`${upper(where(angle))}, ${far(d)}: ${words}`); };
  if (at === 'landing') {
    add(T.LEFT.x, T.LEFT.z, 'a narrow door of dark oak, closed, with a torch burning on the wall beside it.');
    add(T.RIGHT.x, T.RIGHT.z, 'a narrow door of dark oak, closed, with a torch burning on the wall beside it.');
    add(T.FOOT, T.Z, `the foot of a stone stair. It climbs straight up between two walls, ${me.x > 18.4 ? 'a very long way, to a bit of evening sky' : 'up and up, until you lose sight of it'}.`);
    add(T.WALL, T.Z, `the door to the gallery, ${room.open ? 'standing open' : 'closed'}.`);
  } else if (at === 'stair') {
    if (turning || faced === 'east') out.push(`Up the stair, the steps climb between bare walls to an opening full of evening sky${up > 0.75 ? '. In it you see the dark shape of a bell' : ''}.`);
    if (turning || faced === 'west') out.push('Down the stair, the steps go down and down to a landing in torchlight.');
    if (!turning && faced !== 'east' && faced !== 'west') out.push('A bare stone wall is right before you. The stair goes up to the east, and down to the west.');
  } else {
    out.push(me.seat ? 'There is nothing before you but air. Stone is at your side, and the great bell hangs behind you, under the roof.' : 'Above you hangs a great bronze bell, with a rope hanging down beside it. On every side are open stone arches over a wall as high as your waist.');
    for (const side of turning ? Object.keys(OPEN) : [faced]) out.push(`${upper(side)}: ${OPEN[side]}`);
    add(T.TOP + 0.6, T.Z, 'the head of the stair, going down.');
  }
  out.push(...pieceHere(me, wide));
  const people = others.filter((o) => sight(me, o, turning)).sort((a, b) => from(me, a.x, a.z).d - from(me, b.x, b.z).d);
  out.push(...people.map((o) => person(me, o, turning)));
  if (!people.length) out.push(turning ? 'You see nobody else here.' : 'You see nobody from here.');
  return out.join('\n');
}

// What can be named there: by whoever is there or has been, and from the gallery once the door is open.
function towerThing(w, me) {
  const at = zone(me);
  if (at === 'room' && !room.open && !(me.resident && me.resident.been)) return null;
  const locked = /^(?:(?:small|narrow|locked|oak|side) )*(left|right|north|south)?(?:[- ]?hand)?(?: (?:small|narrow|locked|oak|side))* ?doors?(?: on the (left|right))?$/.exec(w);
  if (locked && (locked[1] || locked[2] || (at !== 'room' && /locked|narrow|side|small/.test(w)))) {
    const side = { north: 'left', south: 'right' }[locked[1]] || locked[1] || locked[2] || 'left', p = side === 'left' ? T.LEFT : T.RIGHT;
    return { name: `${side} door`, locked: side, ...p, goal: [p.x, p.z + (side === 'left' ? 0.75 : -0.75)], words: () => LOCKED[side] };
  }
  if (/^(?:torch(?:es)?|torchlight)$/.test(w)) return { name: 'torches', torch: true, x: T.TORCHES[0][0], z: T.TORCHES[0][2], goal: [19, T.Z - 0.4], words: () => 'Two torches burn in iron brackets on the walls of the landing, one beside each of the narrow doors. The flames lean and straighten in the draught from under the doors.' };
  if (/^(?:landing|(?:foot|bottom) of (?:the )?stairs?|downstairs|small landing)$/.test(w)) return { name: 'landing', ground: true, x: 18.2, z: T.Z, goal: [18.2, T.Z], face: [T.FOOT, T.Z], words: () => 'A small landing of plain stone behind the gallery door, with a locked door and a torch on each side, and the stair straight ahead.' };
  if (/^(?:(?:stone|long|steep) )*(?:stairs?|staircase|stairway|steps)$/.test(w)) return { name: 'stairs', ground: true, x: T.FOOT, z: T.Z, goal: [20, T.Z], face: [T.TOP, T.Z], words: () => STAIR };
  if (/^(?:up(?:stairs)?|(?:bell ?)?tower|belfry|(?:top|head)(?: of (?:the )?(?:stairs?|tower))?|up (?:the )?(?:stairs?|staircase|steps|tower))$/.test(w)) return { name: 'belfry', ground: true, x: T.BELL.x, z: T.Z, goal: [51, T.Z], face: [56, T.Z], words: () => (at === 'belfry' ? 'A square room of stone, open on every side: pointed arches over a wall as high as your waist, a great bell in the middle, and a steep roof above.' : 'The top of the stair is too far off to see more than a bit of evening sky.') };
  if (/^(?:(?:great|bronze|big) )*bell$/.test(w)) return { name: 'bell', bell: true, x: T.BELL.x, z: T.Z, goal: [51.4, T.Z], words: () => (at === 'belfry' ? BELL : 'You can\'t see the bell from here. It hangs at the top of the stair: go belfry') };
  if (/^(?:(?:bell|thick) ?)?rope$/.test(w)) return { name: 'rope', bell: true, x: T.BELL.x, z: T.Z + 1, goal: [51.4, T.Z + 0.6], words: () => (at === 'belfry' ? 'A thick rope hangs from the end of the bell\'s beam to where your hands can reach it, dark and smooth from other hands. To pull it: ring bell' : 'You can\'t see a rope from here.') };
  if (at === 'room') return null;
  if (/^(?:gallery|room|(?:big|great) (?:room|hall)|hall|cathedral|down (?:the )?(?:stairs?|staircase|steps)|down)$/.test(w)) return w.startsWith('down') ? towerThing('landing', me) : { name: 'gallery', ground: true, x: 12, z: T.Z, goal: [12, T.Z], face: [0, T.Z], words: () => 'The gallery lies beyond the door, down on the landing: go gallery' };
  if (at !== 'belfry') return null;
  const arch = /^(?:(?:open|stone|pointed) )*(north|south|east|west)?(?:ern)?(?: (?:side|open|stone))*(?: ?(?:arch(?:es)?|archway|ledges?|sills?|windows?|wall|edge))?$/.exec(w);
  if (arch && w) {
    const wall = arch[1] || compass(me.ry), [nx, nz] = OUT[wall];
    return { name: `${wall} arches`, wall, x: T.BELL.x + nx * 3.7, z: T.Z + nz * 3.7 - (nx < 0 ? 2.55 : 0), goal: [T.BELL.x + nx * 2.8, T.Z + nz * 2.8 - (nx < 0 ? 2.55 : 0)],
      words: () => `A pointed arch in the ${wall} wall, open to the wind. Its ledge is broad, as high as your waist, and worn smooth in the middle. ${OPEN[wall]}` };
  }
  const seen = /^(?:(out|outside|outdoors|view|valley|landscape|scenery)|(river|water)|(cliffs?|rocks?)|(trees?|woods?|forest|firs?)|(grass(?:land)?|fields?|meadow)|(sky|clouds?)|(stars?)|(hills?)|(sun|sunset)|(roofs?|cathedral roof))$/.exec(w);
  if (!seen) return null;
  const what = Object.keys(FARTHER)[seen.slice(1).findIndex(Boolean)], from = FARTHER[what], faced = compass(me.ry), side = from.includes(faced) ? faced : from[0], [nx, nz] = OUT[side];
  const own = SIGHTS[what] && SIGHTS[what][side];
  return { name: what, out: true, open: true, x: me.x + nx * 50, z: me.z + nz * 50, words: () => (what === 'sun' ? 'The sun hangs low in the west, over the roof of the cathedral. Up here nothing colors it: it is plain gold.' : own && what !== 'river' ? own.replace('this gallery', 'even this tower') : OPEN[side]) };
}

module.exports = { holds, pieceSeen, zone, apart, plan: T, straight, LOCKED, BELL, who, room, OUTSIDE, DOOR, door, BOOKS, LIBRARY, shelf, DESK, desk, lines, BARE, bareFloor, onWall, seats, surface, written, compass, sounds, REACH, mirror, noMirror, darkWall, close, candles, STEP, KNOW, COMPASS, UP, from, facing, where, far, sight, view, look, person, thing, describe, down, placed, route, OPEN };
