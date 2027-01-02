// Behind the door in the east wall: a landing, a long stair straight ahead, and the belfry at its top.
// Where people can stand there, how high the floor is, and who can see whom. The server uses this file, and hands the same
// one to browsers (as /tower-plan.js), so that both always agree.
const hall = require('./hall');
const Z = -3.2;      // the middle of the door, the landing, the stair and the belfry
const HIGH = 21;     // the belfry floor. The cathedral's roof is at 19
const FOOT = 20.4, TOP = 48.4; // where the stair begins and ends (x)
const WALL = 15.45;  // the door leaf
const LEFT = { x: 18.5, z: Z - 1.6 }, RIGHT = { x: 18.5, z: Z + 1.6 }; // the two locked doors, as you come in
const FRONT = { x: hall.WEST, z: 0 }; // the great front door in the west wall of the gallery, under the middle window. Locked too
const TORCHES = [[19.6, 1.95, Z - 1.42], [19.6, 1.95, Z + 1.42]];     // one beside each of them
const BELL = { x: 52.4, z: Z };
const ROPE = { x: 53.52, z: Z + 1 }; // it hangs from the wheel beside the bell
const SACK = { x: 55.33, z: Z + 2.93, r: 0.32 }; // a sack of seeds, in the south-eastern corner of the belfry
const SLITS = [26, 34.5, 43]; // narrow openings in the south wall of the stair (x)
// Where people have written in chalk for so long that it never quite came off the floor of the gallery: x, z, how it is turned, how wide
const SMUDGES = [[-6.2, 5.4, 0.3, 2.2], [4.6, -7.4, -0.5, 2.6], [8.2, 9.3, 0.9, 1.9], [-9.4, -9.8, -0.2, 2.4], [-3.4, 10.2, 0.1, 2.0]];
// The open arches of the belfry on each side: their middle, and half their width. In the west the head of the stair is between them.
const PANES = { side: [[-1.6, 1.05], [1.6, 1.05]], west: [[-2.55, 0.68], [2.55, 0.68]] };
// Places to sit in them, legs over the edge, looking out: two to an arch, or one in the narrow ones.
const SEATS = Object.entries({ north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] }).flatMap(([wall, [nx, nz]]) => (nx < 0 ? [-2.55, 2.55] : [-2.08, -1.12, 1.12, 2.08]).map((k) => ({
  wall, open: true, up: HIGH + 0.46, ry: Math.atan2(-nx, -nz),
  x: BELL.x + (nx ? nx * 3 : k), z: Z + (nz ? nz * 3 : k),        // where they get up again
  sx: BELL.x + (nx ? nx * 3.96 : k), sz: Z + (nz ? nz * 3.96 : k), // where their body is drawn
})));

// Where the middle of a body can be. Neighbors overlap a little. On the landing the open door takes up a corner.
const ROOM = { x: [hall.WEST + 0.4, 14.6], z: [0.4 - hall.SIDE, hall.SIDE - 0.4] }, WAY = { x: [14.4, 16.6], z: [Z - 0.42, Z + 0.42] };
const FLOORS = [ROOM, WAY, { x: [16.3, 20.6], z: [Z - 0.7, Z + 1.2] }, { x: [17.5, 20.6], z: [Z - 1.2, Z + 1.2] }, { x: [20.3, 49.6], z: [Z - 0.8, Z + 0.8] }, { x: [49.4, 55.4], z: [Z - 3, Z + 3] }];
const hold = (v, [a, b]) => Math.min(b, Math.max(a, v));
const on = (f, x, z) => x >= f.x[0] && x <= f.x[1] && z >= f.z[0] && z <= f.z[1];

const zone = ({ x, z }) => (x < WALL ? 'room' : x < FOOT ? 'landing' : x < TOP + 0.6 && !(Math.abs(z - Z) > 1.6) ? 'stair' : 'belfry'); // the western arches are beside the head of the stair
const height = (x) => HIGH * Math.min(1, Math.max(0, (x - FOOT) / (TOP - FOOT)));

// Someone at `was` (x, z, y: how high their floor is) wants to be at x, z: where they end up, and how high the floor is there.
function step(x, z, was, open) {
  const high = was.x < WALL && hall.upstairs(was.y), [a, b] = inside(x, z, was, open && !high);
  if (!on(ROOM, a, b) || was.x >= WALL) return { x: a, z: b, y: on(ROOM, a, b) ? 0 : height(a) };
  return hall.step(a, b, was);
}
function inside(x, z, was, open) {
  const [a, b] = within(x, z, was, open), dx = a - SACK.x, dz = b - SACK.z, d = Math.hypot(dx, dz), least = SACK.r + 0.3;
  return d >= least ? [a, b] : d < 0.05 || dx > 0 || dz > 0 ? [SACK.x - least * 0.71, SACK.z - least * 0.71] : [SACK.x + (dx * least) / d, SACK.z + (dz * least) / d];
}
function within(x, z, was, open) {
  const mine = (f) => open || (f !== WAY && (f === ROOM) === (was.x < WALL)); // a closed door parts the two sides
  if (FLOORS.some((f) => mine(f) && on(f, x, z))) return [x, z];
  let from = FLOORS.filter((f) => mine(f) && on(f, was.x, was.z));
  if (!from.length) from = FLOORS.filter(mine);
  return from.map((f) => [hold(x, f.x), hold(z, f.z)]).sort((a, b) => Math.hypot(a[0] - x, a[1] - z) - Math.hypot(b[0] - x, b[1] - z))[0];
}

// Is there stone between two people, whichever way they look?
function apart(a, b, open) {
  const za = zone(a), zb = zone(b);
  if (za === zb) return false;
  if (za === 'room' || zb === 'room') { // only through the open door
    const t = (WALL - a.x) / (b.x - a.x);
    return !open || Math.max(height(a.x), height(b.x)) > 1.5 || Math.abs(a.z + (b.z - a.z) * t - Z) > 0.75;
  }
  if (za === 'belfry' || zb === 'belfry') return Math.abs(height(a.x) - height(b.x)) > 2.5 || Math.max(Math.abs(a.z - Z), Math.abs(b.z - Z)) > 1.8;
  return false; // the stair is one straight flight: from the landing you see all the way up
}

// The points to pass on the way from one place to another.
const ORDER = ['room', 'landing', 'stair', 'belfry'], GATES = [[[14.2, Z], [16.8, Z]], [[20.2, Z]], [[50, Z]]];
function way(a, b) {
  const i = ORDER.indexOf(zone(a)), k = ORDER.indexOf(zone(b));
  return i <= k ? GATES.slice(i, k).flat() : GATES.slice(k, i).flat().reverse();
}

const plan = { FRONT, Z, HIGH, FOOT, TOP, WALL, LEFT, RIGHT, TORCHES, BELL, ROPE, SACK, SLITS, SMUDGES, PANES, SEATS, hall, zone, height, step, inside, apart, way };
module.exports = plan;
