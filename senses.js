// What someone standing in the room could notice: seen from where they stand, heard from where it came.
// Never coordinates, never what happens out of sight, never who did a thing unless it was witnessed.
// The room is described here in words. Keep it in step with public/index.html.
const LOOKS = require('./looks.json'); // figures made for someone, in words
const LIBRARY = require('./books.json'); // the books that can be opened
const design = require('./design');    // and those people put together themselves
const T = require('./tower-plan');       // the landing, the stair and the belfry behind the door
const views = require('./views');       // what lies outside, in words
const CAT = require('./cat');           // where the cat is, and what it does
const { OUTSIDE, SIGHTS, OPEN, FARTHER, ARCHES, archAt, birds, sky } = views;
const H = T.hall, { LINE, UP: LOFTY } = H, HALF = H.EAST; // how the cathedral is built (hall.js): where its walls are, and how high the tribune
const STEP = 0.75;          // one walking step, in world units
const CLEAR = 60;           // degrees to either side that are seen properly
const EDGE = 95;            // out to here, only that something is there
const KNOW = 12;            // up to here a person can be recognised in this light
const standOf = (me) => H.STANDS.reduce((a, b) => (Math.hypot(b.x - me.x, b.z - me.z) < Math.hypot(a.x - me.x, a.z - me.z) ? b : a)); // the nearer of the two stands of candles
const BODY = 0.4;
const REACH = 2.8;          // near enough to do something with the candles, or with someone
const DOOR = { x: HALF, z: -3.2, goal: [13, -3.2] }; // in the east wall, between two windows
const FRONT = { ...T.FRONT, goal: [H.WEST + 2.1, 0] }; // the great front door, in the west wall under the middle window. That one is short, and far over everybody's head
const BOOKS = { x: HALF, z: 6.85, goal: [13.2, 6.85], half: 1.25, deep: 0.47 }; // the bookshelf, against the east wall. public/index.html has the same
const DESK = { x: HALF, z: 3.1, goal: [13.1, 3.1], half: 0.75, deep: 0.7 }; // the writing desk, between the bookshelf and the middle window
// What can change in here: the candles, what is written in chalk, and the lines in the book on the desk (writing.js)
// guests: a mark for each person who has been here, the newest last. people: everyone inside, as a list (residents.js)
const room = { lit: true, open: false, chalk: [], desk: [], guests: [], people: () => [], piece: { by: null, desk: true, x: 14.44, z: 3.52 }, cat: { held: 0, from: 0, until: 0 }, seeds: [] }; // piece: the one stick of chalk: in someone's hand (by: their id), on the desk, or where it was dropped

// cat: how long hands have held up its day (cat.js). seeds: what lies on the ledges of the belfry, the oldest first: on which (on, as in sky.js), since when (at), and how much is left (1 to 0)

// What is said about someone's figure. -> { near, far, self, glass } or undefined
const figure = (o) => (o.look === 'made' ? design.words(o.design, COLOR_WORDS[o.color] || 'grey') : LOOKS[o.look]);
const COLOR_WORDS = {
  '#c0392b': 'red', '#e67e22': 'orange', '#d4ac0d': 'yellow', '#27ae60': 'green', '#16a085': 'teal',
  '#2980b9': 'blue', '#8e44ad': 'purple', '#c2185b': 'pink', '#7f8c8d': 'grey', '#a0522d': 'brown',
};

const WALLS = {
  // stand: before the pane at c, a little to one side of the stone bar that splits it
  west: { at: (c) => [-LINE.west, c], stand: (c) => [3 - LINE.west, c] },
  north: { at: (c) => [c, -LINE.north], stand: (c) => [c + 0.7, 3 - LINE.north] },
  east: { at: (c) => [LINE.east, c], stand: (c) => [LINE.east - 3, c + 0.7] },
  south: { at: (c) => [c, LINE.south], stand: (c) => [c + 0.7, LINE.south - 3] },
};
const panes = (wall) => H.PANES[wall]; // the middle of each window, along its wall: the ones that come down to where people are
const nearest = (v, wall) => panes(wall).reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
const GLASS = 0.5;          // the panes sit this deep in the wall
const NUMBER = ['no', 'one', 'two', 'three', 'four', 'five'];
const COMPASS = { north: 0, west: Math.PI / 2, south: Math.PI, east: -Math.PI / 2 };

// The bare stone of each wall that can be written on: between windows, pillars, door and furniture.
const STRIPS = [[-34.5, -31.75], ...[-25, -15, -5, 5].flatMap((c) => [[c - 3.25, c - 0.45], [c + 0.45, c + 3.25]])];
const BARE = { north: STRIPS, south: STRIPS, west: [[-16.5, -13.1], [-8.25, -5.45], [-4.55, -2.3], [2.3, 4.55], [5.45, 8.25], [13.1, 16.5]], east: [[-8.25, -6.1]] };
const onWall = (wall, along) => WALLS[wall].at(along);
function bareFloor(x, z) {
  const q = H.step(x, z, { x, z, y: 0 });
  return Math.hypot(q.x - x, q.z - z) < 0.36 && !H.spiralAt(x, z); // not under anything that stands there
}

// The window sills are low and deep enough to sit on, two to each window, on either side of the stone bar.
const OUT = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
function seats(wall) {
  const [nx, nz] = OUT[wall];
  return panes(wall).flatMap((c) => [c - 0.72, c + 0.72]).map((k) => ({
    wall, x: nx ? nx * (LINE[wall] - 0.4) : k, z: nz ? nz * (LINE[wall] - 0.4) : k,          // where they are, for the world
    sx: nx ? nx * (LINE[wall] - 0.08) : k, sz: nz ? nz * (LINE[wall] - 0.08) : k, ry: Math.atan2(nx, nz), // where their body is drawn, with their back to the glass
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
const high = (o) => zone(o) === 'room' && H.upstairs(o.floor ?? o.y); // up on the tribune
const inNave = (o) => Math.abs(o.z) < H.NAVE - 0.3 && o.x > H.LOFT + 0.3;
const level = (a, b) => high(a) === high(b); // on the same floor
const hidden = (a, b) => zone(a) === 'room' && zone(b) === 'room' && !level(a, b) && !inNave(high(a) ? b : a); // the floor of the tribune is between them

// How well one person sees another: "clear", "far" (a figure, no more), "edge" (something is there) or "".
function sight(me, other, turning = false) { // turning: while looking all the way around
  if (apart(me, other) || hidden(me, other)) return '';
  const { d, angle } = from(me, other.x, other.z);
  if (turning || Math.abs(angle) <= CLEAR) return d <= KNOW ? 'clear' : 'far';
  return Math.abs(angle) <= EDGE && d <= KNOW ? 'edge' : '';
}

const compass = (ry) => Object.keys(COMPASS).reduce((best, k) => {
  const off = (n) => Math.abs(Math.atan2(Math.sin(ry - COMPASS[n]), Math.cos(ry - COMPASS[n])));
  return off(k) < off(best) ? k : best;
});

// The low sun comes through the three west windows and falls to the east. Is this spot in one of the beams?
function inSunlight({ x, z, y, floor }) {
  if (x > HALF || Math.abs(z) > H.NAVE - 0.5) return false;
  const s = sky.slope(sky.now()), up = H.upstairs(floor ?? y), height = (up ? LOFTY : 0) + s * (x + LINE.west); // where that light came in, over the floor
  if (!up && height > 5.2 && (x < H.LOFT || height - 7.5 * s < 6)) return false; // in the shadow of the tribune
  return height < 11 && [-10, 0, 10].some((c) => height > (c ? 0.5 : 6.3) && Math.abs(z - (c - 0.14 * (x + LINE.west))) < 1.4);
}

// Seven stubs, and a taller candle for each of the last people who came in (at most eight).
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
function candles(d) {
  const n = Math.min(8, room.guests.length);
  if (d <= 3) {
    return `${room.lit ? 'Candles of every height burn on a shallow iron dish.' : 'Candles of every height stand on a shallow iron dish, all of them out. The wicks are black, and there is a smell of wax and smoke.'} Seven are old, guttered down to stubs, and the lowest is no taller than a finger is wide. `
      + `${n ? `Among them ${n === 1 ? 'stands one that is newer and taller' : `stand ${COUNT[n]} newer ones, the tallest as long as your hand, and each of the others a little shorter than the next, as if they had been put there one after another`}. ` : ''}Under the dish is a slim iron stem with a gold ring, on a round stone foot. Wax has run over the edge and down the stem, layer over layer, and lies in a pale pool around the foot. That took many more candles than these.`
      + (room.lit ? ' The flames waver a little. You can feel their warmth.' : '');
  }
  if (!room.lit) return 'A tall iron stand crowded with candles of different heights, none of them lit.';
  return d <= 9 ? 'A tall iron stand crowded with lit candles of different heights, and a soft glow around them.' : 'A small, warm point of candlelight on a tall stand.';
}

function windows(wall, n, d) {
  const lit = wall === 'west';
  const many = n === 1 ? 'one tall pointed window' : `${NUMBER[n]} tall pointed windows`;
  if (d > 9) return `${many} of stained glass, ${lit ? 'glowing with low sunset light' : 'dark, with only a hint of color'}`;
  return `${many} of stained glass, each split by a stone bar: a flower-like ring of petals around gold, with muted reds, blues, greens and ambers. They come down almost to the floor. `
    + (lit ? 'The sunset behind makes them glow' : 'No sun is behind them, so the colors are dim. The dark glass shines a little');
}

// From the landing, while it is closed, you see its back, where the work shows (open, it stands with its back to the wall there)
const doorBack = () => (room.open ? 'The gallery door, of dark oak, with two long iron hinges across its planks and a heavy iron ring. It stands open, swung in against the wall of the landing, and beyond the arch lies the gallery.' : 'The back of the gallery door. From here you see how it was made: three bars of oak lie across the planks and a fourth slants up from the hinges, and along each of them the ends of the nails come through, hammered flat. It has an iron ring like the one in front. Over the ring is the latch, in two staples, and under it the iron box of the lock, with a keyhole. It is closed.');
const door = (d) => (d <= 4.5
  ? 'The gallery door: a door of dark oak, set deep in the stone under a pointed arch and a little taller than a person. Two long iron hinges reach across the planks between rows of nails. It has a heavy iron ring for a handle, and a keyhole under it. ' + (room.open ? 'It stands open, swung away from the gallery. Behind it is a small landing in torchlight.' : 'It is closed.')
  : `A pointed door of dark wood, small in the great wall. It ${room.open ? 'stands open, and torchlight shows behind it' : 'is closed'}.`);

const shelf = (d) => (d <= 4.5
  ? 'A bookshelf of dark oak, much taller than a person, in two halves of five shelves each. It is full of old books bound in leather: brown, wine red, moss green, deep blue. Some have thin gold bands across their spines. A few lie flat in small piles, and here and there one leans over a gap. Most of the titles are too worn to read. ' + `${LIBRARY.length === 1 ? 'One' : upper(NUMBER[LIBRARY.length] || String(LIBRARY.length))} can still be made out: ${LIBRARY.map((b) => `"${b.title}", ${b.spine}`).join('; and ')}.`
  : 'A tall, dark bookshelf, its shelves full of books.');

// What the room sounds like from here, when nobody speaks. The same as public/sounds.js plays for browsers.
function sounds(me) {
  const at = zone(me);
  if (at !== 'room') return towerSounds(me, at);
  const one = standOf(me), c = from(me, one.x, one.z), out = ['Air moves high up in the vault, almost too low to hear.'], k = cat(), away = from(me, k.x, k.z);
  if (k.petted && away.d <= 5) out.push(`A cat purrs, ${where(away.angle)}, much louder than anything that size should.`);
  else if (k.doing === 'sleep' && away.d <= 2) out.push(`A cat breathes in its sleep, ${where(away.angle)}.`);
  if (c.d <= 3) out.push(room.lit ? `The candles are close, ${where(c.angle)}: the flames flutter, and now and then a wick crackles.` : 'The candles are out, and make no sound.');
  else if (c.d <= 8 && room.lit) out.push(`The candles flutter faintly, ${where(c.angle)}.`);
  return out.join(' ');
}

const desk = (d) => {
  if (d > 4.5) return 'A small writing desk with a candle burning on it.';
  const n = room.desk.length;
  return `A small writing desk of dark oak. On it are a candle in a small brass holder, burnt halfway down with wax run over its side, an inkwell, a quill, and a thick book lying open. ${n ? `${n === 1 ? 'One line has' : `${n} lines have`} been written in it.` : 'Its pages are blank.'}${room.piece.desk ? ' A short piece of white chalk lies beside the book.' : ''}`;
};
// The lines in the book on the desk, the newest last.
const lines = (from, to) => room.desk.slice(from, to).map((l) => `"${l.text}" (${l.name})`).join('\n');

// The piece of chalk: who has it, or whether it can be seen from here.
const holds = (o) => o.id !== undefined && room.piece.by === o.id;
const pieceSeen = (me) => !room.piece.by && !apart(me, room.piece) && !hidden(me, room.piece) && from(me, room.piece.x, room.piece.z).d <= (room.piece.desk ? 40 : KNOW);
// Old chalk that never quite came off the floor: the nearest place
const SMUDGE = 'The stone here is grey with old chalk, rubbed out and written over and rubbed out again, until it went into the grain. A letter shows here and there: an R, half of an S, something that may be an H. No word of it can be read. Whatever is written here now lies on top of all that.';
const smudge = (me) => (zone(me) !== 'room' || high(me) ? null : T.SMUDGES.map(([x, z]) => ({ x, z, ...from(me, x, z) })).sort((a, b) => a.d - b.d)[0]);
function pieceHere(me, wide) { // the line in a view, for when it lies about or is in their hand
  if (holds(me)) return ['The chalk is in your hand.'];
  const { d, angle } = from(me, room.piece.x, room.piece.z);
  return !room.piece.desk && pieceSeen(me) && d <= 6 && (d < 1 || Math.abs(angle) <= wide) ? [`${upper(where(angle))}, ${far(d)}: a short piece of white chalk, lying on ${zone(room.piece) === 'stair' ? 'a step' : 'the floor'}.`] : [];
}

// ---- the cat. Where it is and what it does comes from cat.js; public/cat-body.js draws the same.
const cat = () => { const c = CAT.at(sky.now(), room.cat); return { ...c, floor: c.on !== 'shelf' && H.upstairs(c.y) ? H.UP : 0 }; }; // floor: whose floor it is on, the one below or the tribune
const COAT = 'A cat with a smoke-grey coat, striped in black, with black rings around its tail. Its throat, its belly and its four paws are white, as if it had stepped in milk. Its eyes are green going to gold, its nose is red like a small heart, and there are tufts on the tips of its ears.';
const BUSY = { // what it is doing, seen from close by; and from farther off
  walk: ['walks past on its own business, without a sound', 'walks across the floor on its own business'], sit: ['sits very upright with its tail laid out behind it, and watches the room as if it had been left in charge of it', 'sits very upright'],
  stand: ['stands still and thinks about where to go', 'stands still'], lie: ['lies with its front paws stretched out, its eyes half shut', 'lies there with its head up'], sleep: ['lies curled up asleep, its tail over its paws. Its side goes up and down, and one ear turns by itself now and then', 'lies curled up asleep'],
  wash: ['is washing. It licks a front paw and draws it over its ear, again and again, and is not to be hurried', 'is washing itself'], stretch: ['stretches, its front paws far out before it and its back end high in the air', 'stretches'],
  climb: ['goes from step to step, front paws first, without hurrying', 'is on the stairs'], land: ['lands on all four paws, deep down in its own legs, and comes up again as if nothing had happened', 'lands'], sniff: ['smells at the carved wood with great attention', 'smells at something'],
  scratch: ['stands on its hind legs, as long as it gets, and draws its claws down the old oak, one paw after the other', 'stands up on its hind legs against the wood and scratches'],
  ready: ['crouches, looks up, and measures the distance', 'crouches and looks up'], jump: ['is in the middle of a jump', 'is in the middle of a jump'], stalk: ['crouches flat to the floor and stares at a spot on the stone where there is nothing at all. Its back end wiggles', 'crouches flat to the floor and stares at something'],
  pounce: ['leaps, at nothing', 'leaps'], bat: ['bats with both paws at something that isn\'t there', 'bats at something on the floor'], puzzled: ['sits up and looks about, first one way and then the other, as if somebody else had just pounced on nothing', 'sits up and looks about'] };
const catPlace = (c) => (c.doing === 'jump' ? '' : c.on === 'shelf' ? 'on top of the bookshelf' : c.on === 'desk' ? (Math.abs(c.z - DESK.z) < 0.3 ? 'on the desk, right on the open book' : 'on the desk') : { pew: 'on the seat of a pew', stairs: 'on the spiral stairs', tribune: 'up on the tribune', rail: 'up on the railing of the tribune' }[c.on] || (/sniff|scratch/.test(c.doing) ? 'at the end of a pew' : ''));
const busy = (c, close) => (c.doing === 'ready' && c.down ? ['crouches, looks down, and measures the distance', 'crouches and looks down'] : BUSY[c.doing])[close ? 0 : 1];
function catHere(me, wide) { // the line in a view
  if (zone(me) !== 'room' || hidden(me, cat())) return [];
  const c = cat(), { d, angle } = from(me, c.x, c.z);
  if (Math.abs(angle) > wide && d > 0.6) return [];
  return [d > KNOW ? `${upper(where(angle))}, ${far(d)}: something small and grey${c.on === 'shelf' ? ' on top of the bookshelf' : catPlace(c) && c.on === 'rail' ? ' up on the railing of the tribune' : ''}${c.doing === 'walk' ? ', moving' : ''}.` : `${upper(where(angle))}, ${far(d)}: a cat${catPlace(c) ? `, ${catPlace(c)}` : ''}. It ${busy(c, d <= 4)}.`];
}
const catWords = (me) => {
  const c = cat(), { d, angle } = from(me, c.x, c.z);
  if (hidden(me, c)) return 'You don\'t see the cat from here.';
  if (d > KNOW) return 'Something small and grey, too far off to make out. It may be an animal.';
  const hand = c.on === 'shelf' ? ' It is far out of your reach up there.' : !level(me, c) ? (high(c) ? ' It is far out of your reach up there.' : '') : d > REACH ? '' : /stalk|pounce|bat|jump|ready|climb|land|scratch/.test(c.doing) ? '' : ' It doesn\'t seem to mind you. You could put out a hand: use cat';
  return `${d <= 6 ? COAT : 'A grey cat with black stripes and white paws.'} It ${busy(c, d <= 6)}${catPlace(c) ? `, ${catPlace(c)}` : ''}, ${where(angle)}, ${far(d)}.${hand}`;
};

// Chalk near enough to read is read; from farther off you only see that it is there.
const surface = (m) => (m.on === 'floor' ? 'on the floor' : `on the ${m.on} wall`);
const readable = (me, m) => from(me, m.x, m.z).d <= 5.5;
const written = (me, m) => { const { d, angle } = from(me, m.x, m.z); return `Written in chalk ${surface(m)}, ${where(angle)}, ${far(d)}: "${m.text}"`; };
function chalked(me, wide) {
  const seen = high(me) ? [] : room.chalk.map((m) => ({ m, ...from(me, m.x, m.z) })).filter((o) => o.d < 1 || Math.abs(o.angle) <= wide).sort((a, b) => a.d - b.d);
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
  others = others.filter((o) => zone(o) === 'room' && level(me, o));
  const flat = wall === 'north' || wall === 'south', sign = wall === 'north' || wall === 'west' ? 1 : -1;
  const spot = (o) => ({ along: flat ? o.x : o.z, off: LINE[wall] + GLASS + sign * (flat ? o.z : o.x) });
  const point = (along, deep) => (flat ? [along, -sign * (LINE[wall] + GLASS + deep)] : [-sign * (LINE[wall] + GLASS + deep), along]);
  const on = (along) => Math.abs(along - nearest(along, wall)) <= 1.4;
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
  return `${o.name} is ${where(angle)}, ${far(d)},${o.seat ? (o.seat.open ? ' sitting in an open arch with their legs over the edge,' : o.seat.pew ? ' sitting in a pew,' : ' sitting on the window sill,') : ''}${holds(o) && d <= 6 ? ' holding a piece of chalk,' : ''}${o.seeds && d <= 6 ? ' with a handful of seeds,' : ''} ${level(me, o) ? '' : high(o) ? 'up on the tribune, ' : 'down on the floor of the cathedral, '}${theirs <= 35 ? 'facing you' : theirs >= 125 ? 'with their back to you' : 'looking another way'}.`;
}

// The whole view from here, or all the way around.
function view(me, others, turning = false) {
  if (zone(me) !== 'room') return towerView(me, others, turning);
  const wide = turning ? 180 : CLEAR;
  const out = [`${turning ? 'You turn slowly on the spot, all the way around. At the end you' : 'You'} are ${me.seat ? (me.seat.pew ? 'sitting in a pew, ' : `sitting on the sill of the ${me.seat.wall} window, `) : ''}facing ${compass(me.ry)}${inSunlight(me) ? ', standing in colored light from a west window' : ''}.`];
  out.push(placeOf(me));
  const one = standOf(me), c = from(me, one.x, one.z);
  if (Math.abs(c.angle) <= wide) out.push(`${upper(where(c.angle))}, ${far(c.d)}${c.d > 4 ? ', on both sides of the gallery door: two tall iron stands crowded with candles, ' + (room.lit ? 'all lit, with a soft glow around them.' : 'none of them lit.') : `: ${lower(candles(c.d))} Another stand just like it is on the other side of the gallery door.`}`);
  for (const [name, w] of Object.entries(WALLS)) {
    const seen = panes(name).map((k) => from(me, ...w.at(k))).filter((s) => Math.abs(s.angle) <= wide);
    if (!seen.length) continue;
    const near = seen.reduce((a, b) => (b.d < a.d ? b : a));
    const own = turning ? '' : reflection(me, name, []);
    out.push(`In the ${name} wall, ${where(near.angle)}: ${windows(name, seen.length, near.d)}.${own ? ' A dim shape stands in the dark glass: your own.' : ''}`);
  }
  const way = from(me, DOOR.x, DOOR.z);
  if (Math.abs(way.angle) <= wide) out.push(`${upper(where(way.angle))}, ${far(way.d)}, between two windows of the east wall: a pointed door of dark wood, ${room.open ? 'standing open. Torchlight falls through it' : 'closed'}.`);
  const great = from(me, FRONT.x, FRONT.z);
  if (Math.abs(great.angle) <= wide) out.push(`${upper(where(great.angle))}, ${far(great.d)}, in the middle of the west wall: a great double door under a pointed arch, closed, with a lantern burning on each side. Over it is a shorter window, high up, and it ${great.d > 9 ? 'glows too' : 'glows like the other two, with its flower of petals'}.`);
  const books = from(me, BOOKS.x, BOOKS.z);
  if (Math.abs(books.angle) <= wide) out.push(`${upper(where(books.angle))}, ${far(books.d)}, against the east wall: a tall bookshelf of dark oak, full of books.`);
  const table = from(me, DESK.x, DESK.z);
  if (Math.abs(table.angle) <= wide) out.push(`${upper(where(table.angle))}, ${far(table.d)}, against the east wall: a small writing desk with a candle burning on it.`);
  const pews = from(me, H.PEW.rows[4], 0), stair = spiralOf(me), steps = from(me, stair.x, stair.z);
  if (!me.seat?.pew && Math.abs(pews.angle) <= wide) out.push(`${upper(where(pews.angle))}, ${far(pews.d)}${high(me) ? ', down in the nave' : ''}: eighteen pews of dark oak, in nine rows with a way between them, facing east.`);
  if (Math.abs(steps.angle) <= wide && steps.d <= 30) out.push(`${upper(where(steps.angle))}, ${far(steps.d)}, at the eastern end of the ${stair.name} aisle: a spiral stair of black iron, going ${high(me) ? 'down to the floor of the cathedral' : 'up to the tribune'}.`);
  out.push(...catHere(me, wide), ...pieceHere(me, wide), ...chalked(me, wide));
  const pools = [-30, -24, -14, -4, 6].flatMap((x) => [-10, 10].map((c) => from(me, x, c - 0.14 * (x + LINE.west)))).some((s) => Math.abs(s.angle) <= wide);
  if (pools) out.push(`Long pools of colored light lie across the stone floor${['', ', reaching far across the room now that the sun is lower', ', red as embers, and stretched all the way to the east wall by the low sun'][views.stage()]}.`);
  const worn = smudge(me);
  if (worn && worn.d <= 6 && (worn.d < 1 || Math.abs(worn.angle) <= wide)) out.push(`On the floor, ${where(worn.angle)}, ${far(worn.d)}: a wide grey smear in the stone, as if chalk had been rubbed out there many times.`);
  if (turning) out.push('This room is the top of something very tall. Outside every window the ground lies about ' + (high(me) ? 'thirty-two' : 'twenty-five') + ' steps below the floor you stand on.');
  const people = others.filter((o) => sight(me, o, turning)).sort((a, b) => from(me, a.x, a.z).d - from(me, b.x, b.z).d);
  out.push(...people.map((o) => person(me, o, turning)));
  if (!people.length) out.push(turning ? 'You see nobody else in the room.' : 'You see nobody from here.');
  return out.join('\n');
}

const UP = (me) => (zone(me) !== 'room' ? TOWER_UP[zone(me)] : 'High above, stone ribs cross in pointed arches and meet at gilded knobs. The vault is almost thirty steps up, as high over the tribune as a house, and mostly in shadow.');
const down = (me) => (zone(me) === 'stair' ? 'Stone steps, each a little hollow in the middle from many feet.' : zone(me) === 'belfry' ? 'Worn slabs of stone, gritty with what the wind brings in. Under them the tower goes down about fifty-five steps before there is ground.' : zone(me) === 'landing' ? 'Plain flagstones, swept clean by the draught.' : high(me) ? 'Broad slabs of stone, less worn than the ones below. Few people come up here. Behind the railing, about seven steps down, is the floor of the cathedral.'
  : `Worn flagstones, fitted close together. They feel as solid as the ground, but this is an upper floor: the grass outside the windows is about twenty-five steps below them.${(smudge(me) || { d: 9 }).d <= 1.7 ? ` ${SMUDGE}` : ''}`)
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
  const off = { north: LINE.north + me.z, south: LINE.south - me.z, east: LINE.east - me.x }, faced = compass(me.ry);
  const nearest = Object.keys(off).reduce((a, b) => (off[b] < off[a] ? b : a));
  return off[nearest] > 5 && off[faced] ? faced : nearest;
}

// Things in the room that can be named. Everyone who has been here a moment knows where these are.
function thing(word, me) {
  const w = word.toLowerCase().replace(/^(?:(?:the|at|to|toward|towards|up to|down to)\s+)+/, '').trim();
  const there = me && towerThing(w, me);
  if (there) return there;
  const inside = hallThing(w, me);
  if (inside) return inside;
  if (/^(?:(?:the|a|two|both|tall|iron|burning|lit) )*(?:candles?|candle ?stands?|candlelight|stands?|flames?|candelabras?)$/.test(w)) { const p = me ? standOf(me) : H.STANDS[1]; return { name: 'candles', x: p.x, z: p.z, goal: [p.x - 1.5, p.z] }; }
  if (me && zone(me) === 'landing' && /^(?:doors?|door ?handle|handle|latch|iron ring|keyhole)$/.test(w)) { // three of them here: the one they stand at, or else the one they face
    const all = [['gallery door', DOOR], ['star door', T.LEFT], ['leaf door', T.RIGHT]].map(([name, p]) => ({ name, ...from(me, p.x, p.z) })).sort((a, b) => a.d - b.d);
    const one = all[1].d - all[0].d > 0.35 && all[0].d <= 2.2 ? all[0] : all.find((o) => Math.abs(o.angle) <= 30);
    if (!one) return { name: 'doors', x: me.x, z: me.z, missing: 'There are three doors here. Say which: the gallery door, the star door or the leaf door.' };
    return thing(one.name, me);
  }
  if (/^(?:(?:closed|locked|wooden|oak|old|dark|pointed|cathedral|gilded|huge|tall) )*(?:(?:front|great|big|main|double|west(?:ern)?) (?:(?:double|oak|front|pointed|cathedral) )*(?:doors?|doorway|entrance)|cathedral doors?|portal|(?:gilded|gold(?:en)?|carved|half|stone) (?:half )?sun|threshold)$/.test(w)
    || (me && zone(me) === 'room' && /^(?:(?:closed|locked|this) )*(?:doors?|door ?handle|handle|latch|(?:iron )?rings?|keyhole)$/.test(w) && from(me, FRONT.x, FRONT.z).d <= 4.5)) return { name: NAMES.front, locked: 'front', ...FRONT, words: (d) => (d <= 6 ? LOCKED.front : 'A great double door of dark wood under a pointed arch, in the middle of the west wall. It is closed. A small lantern burns on each side of it, and something golden shines in the stone over it.') };
  if (/^(?:(?:closed|locked|wooden|oak|old|dark|pointed|gallery|east(?:ern)?|small) )*(?:doors?|doorway|door ?handle|handle|latch|iron ring|keyhole|exit|way out)$/.test(w)) return { name: 'gallery door', door: true, ...DOOR, ...(me && zone(me) !== 'room' ? { goal: [17, T.Z] } : {}) };
  if (me && zone(me) === 'room' && /^(?:open |thick )?book(?: (?:on|at) (?:the )?desk)?$/.test(w) && (/open|desk/.test(w) || (from(me, DESK.x, DESK.z).d <= REACH && from(me, DESK.x, DESK.z).d < from(me, BOOKS.x, BOOKS.z).d))) return { name: 'desk', desk: true, ...DESK };
  if (/^(?:(?:tall|dark|oak|old|my|your|enyo's) )*(?:book ?(?:shelf|shelves|case)|shelf|shelves|books?|library)$/.test(w)) return { name: 'bookshelf', shelf: true, ...BOOKS };
  if (/^(?:(?:writing|small|oak) )*(?:desk|table|lectern|desk book|ink(?:well)?|quill|lamp|desk candle|candle on (?:the )?desk)$/.test(w)) return { name: 'desk', desk: true, ...DESK };
  if (me && /^(?:(?:the|a|my) )?(?:(?:short|white|small) )*(?:(?:piece|stick) of )?(?:white )?chalk$/.test(w)) {
    const p = room.piece, there = pieceSeen(me), ahead = [me.x - Math.sin(me.ry), me.z - Math.cos(me.ry)];
    const near = () => room.chalk.filter((m) => readable(me, m)).sort((a, b) => from(me, a.x, a.z).d - from(me, b.x, b.z).d).map((m) => written(me, m));
    return { name: 'chalk', piece: true, unseen: !there, x: there ? p.x : ahead[0], z: there ? p.z : ahead[1], ...(there && p.desk ? { goal: DESK.goal } : { stop: 0.7 }),
      words: () => [holds(me) ? 'A short piece of white chalk, in your hand. It leaves a little dust on your fingers.' : !there ? 'You don\'t see the piece of chalk from here. Its place is on the desk. If it isn\'t there, someone has it, or dropped it somewhere.' : p.desk ? 'A short piece of white chalk lies on the desk, beside the book.' : 'A short piece of white chalk lies there, where someone dropped it.', ...near()].join('\n') };
  }
  if (me && zone(me) === 'room' && /^(?:(?:old|grey|worn|ghosts? of) )*(?:old (?:chalk|writing)|smudges?|smears?|ghosts?|palimpsest)$/.test(w)) {
    const p = smudge(me);
    return { name: 'smudges', x: p.x, z: p.z, stop: 1.2, words: (d) => (d <= 2.6 ? SMUDGE : 'A wide grey smear in the stone of the floor. Up close there may be more to see: go smudges') };
  }
  if (me && zone(me) === 'room' && /^(?:(?:a|small|grey|gray|striped|tabby|old|little) )*(?:cat|kitty|kitten|puss(?:y ?cat)?|tabby|something small(?: and grey)?|animal)$/.test(w)) {
    const c = cat();
    const stair = c.on === 'stairs' && H.SPIRALS.find((p) => p.z * c.z > 0);
    return { name: 'cat', cat: true, x: c.x, z: c.z, y: c.floor, ...(stair ? { goal: [...H.onSpiral(stair, c.floor ? H.TURN - 0.3 : 0.3, H.R + 0.6), c.floor] } : c.on === 'pew' ? { goal: [c.x + 0.95, c.z] } : c.on === 'desk' ? { goal: DESK.goal } : c.on === 'shelf' ? { goal: BOOKS.goal } : { stop: 0.95 }), words: () => catWords(me) };
  }
  if (me && me.seeds && /^(?:(?:my|the|a|handful|of|few) )*(?:seeds?|grain)$/.test(w)) return { name: 'seeds', unseen: true, x: me.x - Math.sin(me.ry), z: me.z - Math.cos(me.ry), words: () => HANDFUL };
  if (me && /^(?:(?:the )?(?:chalk|writing|written)(?: (?:writing|words|marks?))?|words|scribbles?|marks?)$/.test(w)) {
    const m = [...room.chalk].sort((a, b) => from(me, a.x, a.z).d - from(me, b.x, b.z).d)[0];
    return m ? { name: 'writing', chalk: true, x: m.x, z: m.z, stop: 1.3 } : null;
  }
  const wall = /^(north|south|east|west)(?:ern)?(?: (?:wall|windows?|side))?$/.exec(w);
  if (wall) { // the window of that wall which is closest to them
    const side = WALLS[wall[1]], c = me ? nearest(wall[1] === 'north' || wall[1] === 'south' ? me.x : me.z, wall[1]) : panes(wall[1])[1];
    return { name: `${wall[1]} windows`, wall: wall[1], x: side.at(c)[0], z: side.at(c)[1], goal: me && high(me) && wall[1] !== 'east' ? [...side.stand(c), LOFTY] : side.stand(c) };
  }
  if (me && /^(?:(?:my|your) )?(?:own )?(?:reflection|mirror|dark (?:windows?|glass))$/.test(w)) {
    return thing(darkWall(me), me);
  }
  if (/^(?:windows?|stained glass|sunset|sun)$/.test(w)) return thing('west windows');
  if (me && /^(?:out|outside|outdoors|view|valley|landscape|scenery|out (?:of )?(?:the )?windows?)$/.test(w)) return { ...thing(`${me.seat && !me.seat.pew ? me.seat.wall : compass(me.ry)} windows`, me), out: true }; // the side they face, or sit at
  const far = /^(?:(river|water)|(mist|fog|low clouds?)|(cliffs?|rocks?)|(trees?|woods?|forest|firs?)|(grass(?:land)?|fields?|meadow)|(sky|clouds?)|(stars?)|(hills?)|((?:far |great |long )?(?:reliquary|cathedral|naves?|towers|roofs?|spires?|rose windows?))|((?:flying )?buttress(?:es)?|half arch(?:es)?)|(smoke))$/.exec(w);
  if (me && far) { // seen through the window they are at, or else the one they face
    const what = Object.keys(SIGHTS)[far.slice(1).findIndex(Boolean)], from = Object.keys(SIGHTS[what]);
    const off = { north: LINE.north + me.z, south: LINE.south - me.z, west: LINE.west + me.x, east: LINE.east - me.x }, faced = compass(me.ry);
    const close = Object.keys(off).filter((k) => off[k] <= 5).sort((a, b) => off[a] - off[b]);
    const wall = close.includes(faced) || !close.length ? faced : close[0];
    if (from.includes(wall)) return { ...thing(`${wall} windows`, me), out: true, sight: what };
    return { ...thing(`${from[0]} windows`, me), out: true, missing: `You can't see ${what === 'sky' ? 'it' : `the ${what}`} from the ${wall} side. Try the ${from.join(' or ')} windows: go ${from[0]} windows then look at ${what}` };
  }
  if (/^(?:light|sunlight|pools?(?: of light)?|colou?red light|beam)$/.test(w)) { const p = pool(); return { name: 'pools of light', light: true, x: p[0], z: p[1], goal: p }; }
  return null;
}

function describe(me, t, others = []) {
  const { d } = from(me, t.x, t.z);
  if (t.words) return t.words(d);
  if (zone(me) !== 'room' && !t.door) return `You can't see that from here. It is in the gallery: go ${t.name}`;
  if (t.name === 'candles') return `${candles(d)}${d <= 9 ? ' There are two of these stands, one on each side of the gallery door.' : ' There are two of them, one on each side of the gallery door.'}`;
  if (t.door) return zone(me) === 'landing' ? doorBack() : door(d);
  if (t.shelf) return shelf(d);
  if (t.desk) return desk(d);
  if (t.chalk) return room.chalk.filter((m) => readable(me, m)).sort((a, b) => from(me, a.x, a.z).d - from(me, b.x, b.z).d).map((m) => written(me, m)).join('\n') || `Something is written there in chalk, ${far(d)}. You would have to go closer to read it.`;
  if (t.light) return `Where the west windows shine in, red, blue, green and amber lie across the flagstones in long shapes. Dust drifts in the beams.${inSunlight(me) ? ' You are standing in it.' : ''}`;
  const back = t.wall === 'west' ? '' : `\n${reflection(me, t.wall, others) || 'From here the glass gives nothing back. Up close, in front of one of the windows, it would.'}`;
  if (t.out) return t.sight && d <= 6 ? `Through the glass: ${lower(SIGHTS[t.sight][t.wall])}` : outside(t.wall, d);
  return `${upper(windows(t.wall, panes(t.wall).length, d))}.${t.wall === 'west' ? ' Between them, over the front door, is a third, short and high up.' : ''} ${outside(t.wall, d)}${back}`;
}

// Out of everything that stands there, and inside the walls. was: where they come from (people have a floor, hall.js)
function placed(x, z, was) {
  const p = T.step(x, z, was ? { x: was.x, z: was.z, y: was.floor ?? was.y } : { x: Math.min(x, HALF - BODY), z, y: 0 }, room.open);
  return [p.x, p.z];
}
// The way there, around whatever stands in between, and over the stairs. y: how high the floor is there
function route(me, x, z, y = 0) {
  const gates = T.way(me, { x, z }), here = { x: me.x, z: me.z, y: me.floor ?? me.y }, end = () => T.inside(x, z, { x, z }, true);
  if (!gates.length) return zone(me) === 'room' ? H.route(here, { x, z, y }) : [end()];
  if (zone(me) === 'room') return [...H.route(here, { x: gates[0][0], z: gates[0][1], y: 0 }), ...gates.slice(1), end()];
  const last = gates[gates.length - 1];
  return [...gates, ...(x < T.WALL ? H.route({ x: last[0], z: last[1], y: 0 }, { x, z, y }) : [end()])];
}
// Straight ahead, as far as it goes: for a number of steps, not a place.
function straight(me, a, n) {
  let p = { x: me.x, z: me.z, y: me.floor ?? me.y };
  const out = [];
  for (let left = n; left > 0.01; left -= 0.25) {
    const long = Math.min(0.25, left), next = T.step(p.x - Math.sin(a) * long, p.z - Math.cos(a) * long, p, room.open);
    if (Math.hypot(next.x - p.x, next.z - p.z) < long * 0.4) break;
    p = next;
    out.push([p.x, p.z]);
  }
  return out.length ? out : [[p.x, p.z]];
}

// ---- the cathedral itself (hall.js; public/nave.js draws the same)
const spiralOf = (me) => H.SPIRALS.reduce((a, b) => (Math.hypot(b.x - me.x, b.z - me.z) < Math.hypot(a.x - me.x, a.z - me.z) ? b : a));
function pool() { // a place in the colored light, for where the sun is now, on the open floor behind the pews
  for (const c of [10, -10]) for (let x = H.PEW.rows.at(-1) - 1.8; x > H.LOFT; x -= 0.5) { const z = c - 0.14 * (x + LINE.west), q = H.step(x, z, { x, z, y: 0 }); if (inSunlight({ x, z, y: 0 }) && Math.hypot(q.x - x, q.z - z) < 0.01) return [x, z]; }
  return [-22, 8];
}
const NAVE = 'The nave is the long middle of the cathedral, from the great front door in the west to the gallery door in the east: more than sixty steps. On each side a row of ten pillars carries pointed arches, and behind the arches lie the aisles, lower and darker. Over the aisles and the western end runs a second floor behind a stone railing, the tribune, with a second row of arches as tall as the first. Above that the vault goes up in ribs.';
const TRIBUNE = () => 'The tribune is a second floor inside the cathedral, about seven steps above the first. It runs over both aisles and across the western end, all in one. A stone railing of small pointed arches keeps you from the edge. Two spiral stairs lead up to it, one at the eastern end of each aisle.';
function placeOf(me) { // what part of it they are in
  if (high(me)) return me.x < H.LOFT ? 'You are up on the tribune, over the front door. The railing is to the east, and behind it the whole nave lies below you, pillar after pillar, to the candles at the far end.' : `You are up on the tribune, over the ${me.z < 0 ? 'north' : 'south'} aisle. Through tall pointed arches, over a stone railing, you look down into the nave.`;
  if ((me.floor ?? me.y) > 0.1) return 'You are on the spiral stair, between the floor of the cathedral and the tribune.';
  if (me.x < H.LOFT) return 'You are under the western tribune, just inside the front door. Its floor is a low stone ceiling here. To the east, between slender pillars, the nave opens up.';
  return Math.abs(me.z) < H.NAVE ? 'You are in the nave. Tall pillars and pointed arches run along both sides of it, with a railed second floor, the tribune, behind them.' : `You are in the ${me.z < 0 ? 'north' : 'south'} aisle, under the tribune. On one side are the windows, on the other the pillars, and between the pillars you see the nave.`;
}
function hallThing(w, me) { // what can be named there
  if (!me || zone(me) !== 'room') return null;
  const up = high(me), p = spiralOf(me), side = Math.sign(p.z);
  if (/^(?:(?:the|a|old|dark|oak|wooden|nearest|church) )*(?:pews?|bench(?:es)?|pew seats?)$/.test(w)) return { name: 'pews', pew: true, x: H.PEW.rows[4], z: 0, goal: [H.PEW.rows[4] - 1.2, 0], words: (d) => (up || d > 9 ? 'Eighteen long benches of dark oak in the nave, nine rows with a way down the middle, all facing east toward the candles.' : 'Eighteen pews of dark oak, nine rows with a way down the middle, facing east toward the gallery door and the candles. Their ends are carved into pointed arches, and the edges are rounded from the hands of everybody who ever held on there. Each has room for four. You can sit down: sit pew') };
  if (/^(?:(?:the|a|nearest|north(?:ern)?|south(?:ern)?|black|iron|spiral|winding|round|narrow) )*(?:stairs?|staircase|stairway|steps|spiral)$/.test(w) && !/long|stone|tower|bell/.test(w)) {
    const q = /north/.test(w) ? H.SPIRALS[0] : /south/.test(w) ? H.SPIRALS[1] : p, [x, z] = H.onSpiral(q, up ? H.TURN - 0.3 : 0.3, H.R + 0.6);
    return { name: 'spiral stair', x: q.x, z: q.z, goal: up ? [x, z, LOFTY] : [x, z], words: () => `A spiral stair of black iron with treads of oak. It turns once around a thin post, and the small iron knobs on its railing are gilded. ${up ? 'It goes down to the floor of the cathedral: go down' : 'It goes up to the tribune: go tribune'}. There are two, one at the eastern end of each aisle.` };
  }
  if (/^(?:(?:the|a|railed|raised|upper|second|north(?:ern)?|south(?:ern)?|west(?:ern)?) )*(?:tribune|balcony|loft|second floor|upper floor|up(?:stairs)?|up (?:the )?(?:spiral )?(?:stairs?|staircase|steps)|railing|balustrade)$/.test(w)) {
    if (up && /^up/.test(w)) return { name: 'tribune', x: me.x, z: me.z, missing: 'You are up on the tribune already. Higher than this is only the belfry, behind the door in the east wall: go belfry' };
    const goal = /west/.test(w) ? [H.LOFT - 1.2, 0] : [8, (/north/.test(w) ? -1 : /south/.test(w) ? 1 : side) * (H.NAVE + 1.2)];
    return { name: 'tribune', x: goal[0], z: goal[1], goal: [...goal, LOFTY], face: /west/.test(w) ? [0, 0] : [goal[0], 0], words: TRIBUNE };
  }
  if (/^(?:(?:the|cathedral|ground|lower|first|main) )*(?:nave|down(?:stairs)?|floor below|(?:ground|lower|first) floor|down (?:the )?(?:spiral )?(?:stairs?|staircase|steps))$/.test(w)) {
    if (!up && /^down/.test(w)) return { name: 'down', x: me.x, z: me.z, missing: 'You are on the floor of the cathedral already. Nothing leads farther down from here that you can see.' };
    return { name: 'nave', x: up ? 10 : -6, z: up ? side * 11 : 0, goal: up ? [10, side * 11] : [-6, 0], face: up ? [0, 0] : [HALF, 0], words: () => NAVE };
  }
  const aisle = /^(?:(?:the|a|left|right|side|nearest) )*(north|south)?(?:ern)?(?: side)? ?aisles?$/.exec(w);
  if (aisle) { const s = aisle[1] ? (aisle[1] === 'north' ? -1 : 1) : Math.sign(me.z) || 1; return { name: `${s < 0 ? 'north' : 'south'} aisle`, x: 0, z: s * 14.6, goal: [0, s * 14.6], words: () => 'A long, low passage beside the nave, under the tribune. Tall windows stand along its outer wall, and pillars along the other side. At its eastern end a spiral stair goes up.' }; }
  if (/^(?:(?:the|a|tall|stone|pointed|nearest) )*(?:pillars?|columns?|arch(?:es)?|arcades?)$/.test(w)) {
    const q = H.PILLARS.flatMap((x) => [-H.NAVE, H.NAVE].map((z) => ({ x, z }))).sort((a, b) => from(me, a.x, a.z).d - from(me, b.x, b.z).d)[0];
    return { name: 'pillars', x: q.x, z: q.z, ...(up ? { goal: [me.x, me.z, LOFTY] } : { stop: 1.3 }), words: () => 'Ten pillars stand along each side of the nave. Each is a bundle of slim round shafts on an eight-sided foot, tied together at the top by a gilded band of leaves. From one to the next goes a pointed arch. On top of them stands a second row just like it, along the tribune, and from there single shafts climb on to the ribs of the vault.' };
  }
  if (/^(?:the )?(?:vault(?:ing)?|ceiling|ribs?|roof)$/.test(w)) return { name: 'vault', x: me.x - Math.sin(me.ry), z: me.z - Math.cos(me.ry), goal: [me.x, me.z, me.floor], words: () => UP(me) };
  return null;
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
  belfry: 'The great bell hangs above you from a dark beam, its mouth wide enough to stand under. Over it the rafters of a steep roof meet in the dark. On one of the beams beside it sit two black birds, shoulder to shoulder, and look down at you.',
};
const LOCKED = {
  front: 'The front door: two tall leaves of dark oak side by side, more than twice as high as a person. The stone goes back into the wall around them in three steps, and every step has its own thin column and its own rib in the pointed arch. Three iron hinges reach across each leaf between rows of nails, and on each hangs an iron ring as big as your hand. In the stone over them half a sun is going down, or coming up: gilded, with thirteen rays. The leaves are closed. On each side a lantern hangs from an iron arm, and a candle burns in it. Above all that, out of reach, is the short window.',
  left: 'The star door: a narrow door of dark oak under a low pointed arch, on the left as you come in from the gallery. A small star is cut into the stone above it. Two long iron hinges reach across the planks between rows of nails, and it has an iron ring with a keyhole under it. It is closed. A torch burns on the wall beside it.',
  right: 'The leaf door: a narrow door of dark oak under a low pointed arch, on the right as you come in from the gallery. A single leaf is cut into the stone above it. Two long iron hinges reach across the planks between rows of nails, and it has an iron ring with a keyhole under it. It is closed. A torch burns on the wall beside it.',
};
const STAIR = 'A stone stair, straight ahead as you come in from the gallery. It climbs steeply between two walls, more than a hundred steps in one flight, past two small lamps in niches. Three times a thin blade of daylight falls across it from a slit in the south wall, with darkness between. From its foot you see a bit of evening sky at the very top.';
const BELL = 'A great bronze bell, green at the shoulder and dark at the rim, taller than your arm is long. It hangs in the middle of the belfry, above your head, and rings by itself every quarter of an hour. It is held by a block of old wood with iron straps, and beside it, on the same block, turns a wooden wheel almost as wide as you are tall. A thick rope runs over the rim of the wheel and hangs down to where your hands can reach it. Letters are cast in a line around the shoulder of the bell, and worn.';
const CAST = 'You stand under the edge of the bell and follow the letters around its shoulder, turning your head as you go. They were cast in the bronze by hand, a little crooked, and wind and rain have worn them for a very long time. Some are only a rough spot under your eyes. You can make out:\n\n  MERIT HOLL.N M.DE ME * IN THE YEAR . . . . * LATE OR LO.T I C.LL YOU HOME\n\nA dot is a letter that is worn away. The year had four figures, and only their feet are left. They could be any year at all.';
const NAMES = { front: 'front door', left: 'star door', right: 'leaf door' };
// On the western of the two beams that carry the bell, a little to the north of it, as public/birds.js draws them
const PERCH = { x: T.BELL.x - 1.49, z: T.Z - 0.85 };
const PAIR = 'Two black birds sit on the beam beside the bell, far over your head, where the low sun reaches them. They are not of the same kind. One is large, with a heavy bill and a shaggy throat. Its eyes don\'t match: the right one is red and the left one grey, and on its right side a single streak of ember red hangs among the black feathers. The other is smaller and neater, rust brown at the throat, with blue-green eyes. They have the whole beam to themselves, and they sit so close that their feathers touch. The smaller one leans in. When the bell rings they puff themselves up, and stay.';
const HANDFUL = 'A handful of seeds: wheat mostly, a few striped sunflower seeds, and some millet so small that it runs between your fingers.';
const SACK = 'A sack of coarse brown cloth stands in the corner, as high as your knee, with its mouth rolled open and a cord hanging slack around its neck. It is half full of seeds: wheat, striped sunflower seeds, a little millet. A wooden scoop is stuck into them. On its side is a patch, sewn on with big stitches, and the faded mark of a miller, a ring with an ear of grain in it. A few seeds lie on the floor around it. Somebody fills it, it seems, and somebody takes from it.';
const scattered = (on = '') => room.seeds.filter((p) => p.on.startsWith(on)).map((p) => `${p.left > 0.6 ? 'Seeds lie scattered' : p.left > 0.25 ? 'Some seeds lie' : 'A last few seeds lie'} ${views.onLedge(p.on)}.`).join(' '); // on: one side, or one arch
function towerSounds(me, at) {
  if (at === 'landing') return `The two torches flutter and spit, close by. A thin draught sighs under the two narrow doors, on both sides of you. ${room.open ? 'The air of the gallery moves behind the open door.' : ''}`.trim();
  if (at === 'stair') return `Every small sound comes back from the walls. ${T.height(me.x) > T.HIGH / 2 ? 'Wind moves in the arches above you.' : 'Far above, very faintly, there is wind.'}`;
  return `Wind moves through the open arches, now louder, now softer. The bell above you hums with it, almost too low to hear.${views.feeding(room.people(), room.seeds).map((f) => ` On the ${f.on.split(' ')[0]}ern ledge there is a ${f.who === 'kite' ? 'slow, hard' : 'small, quick'} tapping: a beak on stone.`).join('')}`;
}

function towerView(me, others, turning) {
  const at = zone(me), wide = turning ? 180 : CLEAR, faced = compass(me.ry), up = T.height(me.x) / T.HIGH;
  const place = { landing: 'on a small stone landing behind the door', stair: `on the long stair, ${up < 0.2 ? 'near its foot' : up > 0.8 ? 'near its top' : 'partway up'}`, belfry: 'in the belfry, high above the roofs' }[at];
  const out = [`${turning ? 'You turn slowly on the spot, all the way around. At the end you' : 'You'} are ${me.seat ? 'sitting in an open arch of the belfry, high above the roofs, your legs over the edge' : place}, facing ${faced}.`];
  const add = (x, z, words) => { const { d, angle } = from(me, x, z); if (Math.abs(angle) <= wide) out.push(`${upper(where(angle))}, ${far(d)}: ${words}`); };
  if (at === 'landing') {
    add(T.LEFT.x, T.LEFT.z, 'the star door, narrow and of dark oak, closed, with a star cut into the stone above it and a torch burning on the wall beside it.');
    add(T.RIGHT.x, T.RIGHT.z, 'the leaf door, narrow and of dark oak, closed, with a leaf cut into the stone above it and a torch burning on the wall beside it.');
    add(T.FOOT, T.Z, `the foot of a stone stair. It climbs straight up between two walls, ${me.x > 18.4 ? 'a very long way, to a bit of evening sky' : 'up and up, until you lose sight of it'}.`);
    add(T.WALL, T.Z, `the gallery door, ${room.open ? 'standing open' : 'closed'}.`);
  } else if (at === 'stair') {
    if (turning || faced === 'east') out.push(`Up the stair, the steps climb between bare walls to an opening full of evening sky${up > 0.75 ? '. In it you see the dark shape of a bell' : ''}.`);
    if (turning || faced === 'west') out.push('Down the stair, the steps go down and down to a landing in torchlight.');
    const slit = T.SLITS.map((x) => ({ x: x + 0.4, d: Math.abs(x + 0.4 - me.x) })).sort((a, b) => a.d - b.d)[0];
    out.push(slit.d < 0.8 ? `A thin blade of ${views.LIGHT()} light falls on you, from a slit in the south wall.` : `The nearest slit in the south wall is ${far(slit.d).replace(' away', '')} ${slit.x > me.x ? 'farther up' : 'farther down'}. A thin blade of ${views.LIGHT()} light falls through it, across the stair. Here it is dark.`);
    if (!turning && faced !== 'east' && faced !== 'west') out.push('A bare stone wall is right before you. The stair goes up to the east, and down to the west.');
  } else {
    out.push(me.seat ? 'There is nothing before you but air. Stone is at your side, and the great bell hangs behind you, under the roof.' : 'Above you hangs a great bronze bell, with a wooden wheel at its side and a rope hanging down from it. Up on the beam beside it something dark moves its head. On every side are two open stone arches over a wall as high as your waist.');
    for (const side of turning ? Object.keys(OPEN) : [faced]) out.push(`${upper(side)}: ${OPEN[side]}${turning || !archHere(me, side) ? '' : ` ${ARCHES[archHere(me, side)]()}`}${birds(side, room.people(), room.seeds) ? ` ${birds(side, room.people(), room.seeds)}` : ''}`);
    add(T.SACK.x, T.SACK.z, 'a brown sack in the corner, its mouth rolled open.');
    if (scattered(turning ? '' : faced)) out.push(scattered(turning ? '' : faced));
    add(T.TOP + 0.6, T.Z, 'the head of the stair, going down.');
  }
  out.push(...pieceHere(me, wide));
  const people = others.filter((o) => sight(me, o, turning)).sort((a, b) => from(me, a.x, a.z).d - from(me, b.x, b.z).d);
  out.push(...people.map((o) => person(me, o, turning)));
  if (!people.length) out.push(turning ? 'You see nobody else here.' : 'You see nobody from here.');
  return out.join('\n');
}

// The arch someone stands or sits at on that side of the belfry, such as "north left"; or null when they are not close to one.
function archHere(me, wall) {
  if (zone(me) !== 'belfry') return null;
  const [nx, nz] = OUT[wall], deep = 3.4 - ((me.x - T.BELL.x) * nx + (me.z - T.Z) * nz), k = nx ? me.z - T.Z : me.x - T.BELL.x;
  return deep <= 1.9 && Math.abs(k) > 0.35 && !(nx < 0 && Math.abs(k) < 1.4) ? archAt(wall, k) : null;
}

// What can be named there: by whoever is there or has been, and from the gallery once the door is open.
function towerThing(w, me) {
  const at = zone(me);
  if (at === 'room' && !room.open && !(me.resident && me.resident.been)) return null;
  const locked = /^(?:(?:small|narrow|locked|oak|side) )*(left|right|north|south|star|leaf)?(?:[- ]?hand)?(?: (?:small|narrow|locked|oak|side))* ?doors?(?: on the (left|right))?$/.exec(w);
  if (locked && (locked[1] || locked[2] || (at !== 'room' && /locked|narrow|side|small/.test(w)))) {
    if (!locked[1] && !locked[2]) return { name: 'doors', x: me.x, z: me.z, missing: 'There are two narrow doors on the landing. Say which: the star door, on the left as you come in, or the leaf door, on the right.' };
    const side = { north: 'left', south: 'right', star: 'left', leaf: 'right' }[locked[1]] || locked[1] || locked[2] || 'left', p = side === 'left' ? T.LEFT : T.RIGHT;
    return { name: NAMES[side], locked: side, ...p, goal: [p.x, p.z + (side === 'left' ? 0.75 : -0.75)], words: () => LOCKED[side] };
  }
  if (/^(?:torch(?:es)?|torchlight)$/.test(w)) return { name: 'torches', torch: true, x: T.TORCHES[0][0], z: T.TORCHES[0][2], goal: [19, T.Z - 0.4], words: () => 'Two torches burn in iron brackets on the walls of the landing, one beside the star door and one beside the leaf door. The flames lean and straighten in the draught from under the doors.' };
  if (/^(?:landing|(?:foot|bottom) of (?:the )?stairs?|downstairs|small landing)$/.test(w)) return { name: 'landing', ground: true, x: 18.2, z: T.Z, goal: [18.2, T.Z], face: [T.FOOT, T.Z], words: () => 'A small landing of plain stone behind the gallery door. As you come in, the star door is on the left and the leaf door on the right, both narrow and locked, each with a torch. The stair is straight ahead.' };
  if (/^(?:(?:stone|long|steep) )*(?:stairs?|staircase|stairway|steps)$/.test(w)) return { name: 'stairs', ground: true, x: T.FOOT, z: T.Z, goal: [20, T.Z], face: [T.TOP, T.Z], words: () => STAIR };
  if (/^(?:up(?:stairs)?|(?:bell ?)?tower|belfry|(?:top|head)(?: of (?:the )?(?:stairs?|tower))?|up (?:the )?(?:stairs?|staircase|steps|tower))$/.test(w)) return { name: 'belfry', ground: true, x: T.BELL.x, z: T.Z, goal: [51, T.Z], face: [56, T.Z], words: () => (at === 'belfry' ? 'A square room of stone, open on every side: pointed arches over a wall as high as your waist, a great bell in the middle, and a steep roof above.' : 'The top of the stair is too far off to see more than a bit of evening sky.') };
  if (/^(?:(?:great|bronze|big) )*bell$/.test(w)) return { name: 'bell', bell: true, x: T.BELL.x, z: T.Z, goal: [51.4, T.Z], words: (d) => (at === 'belfry' ? (d <= 1.7 ? `${BELL}\n\n${CAST}` : `${BELL} From here you can't read them: go bell`) : 'You can\'t see the bell from here. It hangs at the top of the stair: go belfry') };
  if (at === 'belfry' && /^(?:(?:the |cast |worn )*(?:letters?|lettering|inscription|words?|writing|names?|line)(?: (?:on|around|of) (?:the )?bell)?|bell(?:'s)? (?:letters|inscription|writing|words))$/.test(w)) return { name: 'bell', letters: true, bell: true, x: T.BELL.x, z: T.Z, goal: [51.4, T.Z], words: (d) => (d <= 1.7 ? CAST : 'A line of letters runs around the shoulder of the bell. From here you can\'t read them. You would have to stand under it: go bell then look at letters') };
  if (at === 'belfry' && /^(?:(?:a|open|brown|big|old|cloth|burlap|seed|grain) )*(?:sack|bag|scoop|corner|south ?-?east(?:ern)? corner)(?: (?:of|with|in) .*)?$/.test(w) || (at === 'belfry' && !me.seeds && !room.seeds.length && /^(?:(?:the|some|a|handful|of) )*(?:seeds?|grain)$/.test(w))) return { name: 'sack', sack: true, x: T.SACK.x, z: T.SACK.z, goal: [T.SACK.x - 0.62, T.SACK.z - 0.62], words: (d) => (d <= 4 ? SACK : 'A brown sack stands in the corner, its mouth rolled open. There is something in it.') };
  if (at === 'belfry' && !me.seeds && /^(?:(?:the|scattered|some) )*(?:seeds?|grain)(?: on (?:the )?.*)?$/.test(w)) {
    const L = views.sky.LEDGES, off = (o) => Math.hypot(L[o.on].x - me.x, L[o.on].z - me.z), p = [...room.seeds].sort((a, b) => off(a) - off(b))[0], q = L[p.on], side = p.on.split(' ')[0]; // the nearest
    return { name: 'seeds', x: q.x, z: q.z, goal: [q.x - q.nx * 1.1, q.z - q.nz * 1.1], words: () => `${scattered()}${birds(side, room.people(), room.seeds) ? ` ${birds(side, room.people(), room.seeds)}` : ''}` };
  }
  if (at === 'belfry' && /^(?:(?:two|both|black|dark|large|larger|big|bigger|small|smaller|other|perched) )*(?:birds?|ravens?|crows?|pair|something(?: dark)?|shapes?|corvids?)(?: and (?:the |a )?(?:raven|crow))?(?: (?:up )?(?:on|over|above|beside) (?:the )?(?:beams?|bell|rafters?))?$/.test(w)) {
    return { name: 'birds', ...PERCH, goal: [49.9, PERCH.z], words: () => `${PAIR}${/raven|^birds?$/.test(w) ? ` ${Object.keys(OUT).map((k) => birds(k, room.people(), room.seeds)).filter(Boolean).map((b) => `Outside: ${b}`).join(' ') || 'Outside you see no other bird just now.'}` : ''}` };
  }
  if (at === 'belfry' && /^(?:beams?|rafters?)$/.test(w)) return { name: 'beams', ...PERCH, goal: [49.9, PERCH.z], words: () => `Two thick beams of old wood carry the bell, one on each side of it, and over them the rafters go up into the dark. They are far out of your reach. The western one is taken. ${PAIR}` };
  if (at === 'belfry' && /^(?:(?:wooden|great|bell) )*(?:wheel|headstock|block|machinery)$/.test(w)) return { name: 'wheel', bell: true, x: T.ROPE.x, z: T.Z, goal: [51.4, T.Z + 0.6], words: () => 'The bell hangs from a block of dark wood, strapped with iron, that turns on two iron pins in the beams. At its end sits a wheel of wood with eight spokes, nearly three steps across. The rope lies in a groove in its rim, and has polished it. When someone pulls, the wheel turns, the block turns with it, and the bell swings.' };
  if (at === 'stair' && /^(?:(?:narrow|thin) )*(?:slits?|windows?|light|sunlight|blades?(?: of light)?)$/.test(w)) return { name: 'slit', x: T.SLITS.reduce((a, b) => (Math.abs(b - me.x) < Math.abs(a - me.x) ? b : a)), z: T.Z + 1.2, goal: [T.SLITS.reduce((a, b) => (Math.abs(b - me.x) < Math.abs(a - me.x) ? b : a)) + 0.3, T.Z + 0.3], words: () => `A slit in the south wall, as tall as your arm and no wider than your hand. The wall is so thick that you can\'t look out: there is only light in it, ${views.LIGHT()}. It falls across the steps and up the wall behind you.` };
  if (/^(?:(?:bell|thick) ?)?rope$/.test(w)) return { name: 'rope', bell: true, x: T.ROPE.x, z: T.ROPE.z, goal: [52.6, T.Z + 1.4], words: () => (at === 'belfry' ? 'A thick rope hangs from the rim of the wheel beside the bell to where your hands can reach it, dark and smooth from other hands. To pull it: ring bell' : 'You can\'t see a rope from here.') };
  if (at === 'room') return null;
  if (/^(?:gallery|room|(?:big|great) (?:room|hall)|hall|cathedral|down (?:the )?(?:stairs?|staircase|steps)|down)$/.test(w)) return w.startsWith('down') ? towerThing('landing', me) : { name: 'gallery', ground: true, x: 12, z: T.Z, goal: [12, T.Z], face: [0, T.Z], words: () => 'The gallery lies beyond the door, down on the landing: go gallery' };
  if (at !== 'belfry') return null;
  const hand = /\b(left|right)(?:[- ]?hand)?\b/.exec(w)?.[1];
  if (hand) w = w.replace(/\b(?:left|right)(?:[- ]?hand)?\b(?: one)?/, '').replace(/\b(?:in|on|of|at) (?:the )?/, '').replace(/\s+/g, ' ').trim() || 'arch';
  const swap = /^(arch(?:es)?|window) (north|south|east|west)(?: (?:wall|side))?$/.exec(w); // "the left arch in the north wall"
  if (swap) w = `${swap[2]} ${swap[1]}`;
  const arch = /^(?:(?:open|stone|pointed) )*(north|south|east|west)?(?:ern)?(?: (?:side|open|stone))*(?: ?(?:arch(?:es)?|archway|ledges?|sills?|windows?|wall|edge))?$/.exec(w);
  if (arch && w) {
    const wall = arch[1] || compass(me.ry), [nx, nz] = OUT[wall];
    const own = !hand && archHere(me, wall), k = hand ? views.LEFT[wall] * (hand === 'left' ? 1 : -1) : own ? views.LEFT[wall] * (own.endsWith('left') ? 1 : -1) : nx < 0 ? -2.55 : 0, bird = () => birds(wall, room.people(), room.seeds);
    return { name: hand ? `${hand} ${wall} arch` : `${wall} arches`, wall, side: hand && k, x: T.BELL.x + (nx ? nx * 3.7 : k), z: T.Z + (nz ? nz * 3.7 : k), goal: [T.BELL.x + (nx ? nx * 2.8 : k), T.Z + (nz ? nz * 2.8 : k)],
      words: () => `${hand ? `The ${hand} one of the two pointed arches in the ${wall} wall, as you look out` : `A pointed arch in the ${wall} wall, one of two`}, open to the wind. Its ledge is broad, as high as your waist, and worn smooth in the middle. ${OPEN[wall]}${k ? ` ${ARCHES[archAt(wall, k)]()}${scattered(archAt(wall, k)) ? ` ${scattered(archAt(wall, k))}` : ''}` : ` Each of the two shows something of its own: look at left ${wall} arch, or right`}${bird() ? ` ${bird()}` : ''}` };
  }
  const seen = /^(?:(out|outside|outdoors|view|valley|landscape|scenery)|(river|water)|(mist|fog|low clouds?)|(cliffs?|rocks?)|(trees?|woods?|forest|firs?)|(grass(?:land)?|fields?|meadow)|(sky|clouds?)|(stars?)|(hills?)|((?:far |great )?(?:reliquary|naves?|towers|spires?|rose windows?))|((?:flying )?buttress(?:es)?|half arch(?:es)?)|(smoke)|(sun|sunset)|((?:cathedral |gallery |long )?roofs?|ridge)|(town|village|houses?|market|people below|lights?(?: below)?|lamps)|(ravens?|birds?|crows?|magpies?|wild birds?|(?:the |red )*kites?|eagles?|hawks?|falcons?|birds? of prey))$/.exec(w);
  if (!seen) return null;
  const what = Object.keys(FARTHER)[seen.slice(1).findIndex(Boolean)], from = FARTHER[what], faced = compass(me.ry), flown = what === 'birds' && from.find((k) => birds(k, room.people(), room.seeds));
  const side = w.startsWith('long') ? 'east' : flown || (from.includes(faced) ? faced : from[0]), [nx, nz] = OUT[side], own = SIGHTS[what] && SIGHTS[what][side];
  return { name: what, out: true, open: true, x: me.x + nx * 50, z: me.z + nz * 50, words: () => (what === 'birds' ? `${from.map((k) => birds(k, room.people(), room.seeds)).filter(Boolean).join(' ') || 'You see no bird out there just now. They come and go.'}${views.near(room.people(), room.seeds) ? ` ${views.MAGPIE()}` : ''}${views.feeding(room.people(), room.seeds).some((f) => f.who === 'kite') ? ` ${/magpie/.test(w) ? '' : views.KITE()}` : ''}`
    : what === 'sun' ? views.NEAR.sun : views.NEAR[`${what} ${side}`] || (own && !['river', 'reliquary'].includes(what) ? own.replace('higher than this gallery', 'a little higher than you are, even up here') : OPEN[side])) };
}

module.exports = { high, level, hidden, standOf, cat, catWords, SACK, HANDFUL, views, archHere, NAMES, CAST, holds, pieceSeen, zone, apart, plan: T, straight, LOCKED, BELL, who, room, OUTSIDE, DOOR, door, doorBack, BOOKS, LIBRARY, shelf, DESK, desk, lines, BARE, bareFloor, onWall, seats, surface, written, compass, sounds, REACH, mirror, noMirror, darkWall, close, candles, STEP, KNOW, COMPASS, UP, from, facing, where, far, sight, view, look, person, thing, describe, down, placed, route, OPEN };
