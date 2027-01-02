// The inside of the cathedral: how big it is, and what stands in it. A nave between two rows of pillars, an aisle on each side, and
// over the aisles and the western end the tribune: a second floor behind a railing, reached by a spiral stair at the eastern end of
// each aisle. The server uses this file, and hands the same one to browsers (as /hall.js), so that both always agree.
const WEST = -35, EAST = 15, SIDE = 17;           // where the walls are, inside. The tower stands behind the eastern one
const NAVE = 12.5, BAY = 5, UP = 5.6;             // the two lines of pillars (z), how far from one to the next, the floor of the tribune
const LOFT = -27.5;                               // the western tribune reaches this far into the nave
const PILLARS = Array.from({ length: 10 }, (_, i) => -32.5 + i * BAY); // along each line (x)
const FRONTS = [-7.5, -2.5, 2.5, 7.5];            // the pillars under the front of the western tribune (z)
const LINE = { north: SIDE, south: SIDE, west: -WEST, east: EAST }; // how far each wall is from the middle of the world
const PANES = { north: [-30, -20, -10, 0, 10], south: [-30, -20, -10, 0, 10], east: [-10, 0, 10], west: [-10, 10] }; // the middle of each window that comes down to the floor
const STANDS = [{ x: 13.5, z: -5.35 }, { x: 13.5, z: -1.05 }]; // the candles, on both sides of the gallery door
const BODY = 0.4;

// The pews look east, toward the door with the candles: nine rows, and two in each row with a way between them.
const PEW = { rows: Array.from({ length: 9 }, (_, i) => +(6.2 - i * 2.3).toFixed(1)), blocks: [[-6.7, -1.7], [1.7, 6.7]], deep: 0.46 }; // x; from z to z; half as deep
const PEWS = PEW.rows.flatMap((x) => PEW.blocks.map(([a, b]) => ({ x, a, b })));
const PEW_SEATS = PEWS.flatMap(({ x, a }) => [0.7, 1.9, 3.1, 4.3].map((k) => ({ wall: 'pew', pew: true, up: -0.03, ry: -Math.PI / 2, x: x + 0.98, z: a + k, sx: x + 0.02, sz: a + k })));

// The two spiral stairs. You step on from the west and go around the post. The last piece of the circle is no stair any more but a
// landing, as high as the tribune and joined to it: there you walk off to the west again, one floor higher.
const TURN = Math.PI * 2, GATE = 0.85, R = 1.7;   // how much of the circle is open at the foot and at the top; how wide it is
const SPIRALS = [{ name: 'north', x: 12.9, z: -14.95, s: 1 }, { name: 'south', x: 12.9, z: 14.95, s: -1 }]; // s: which way it turns
const RUN = TURN - GATE, STEPS = 26;              // the steps are done here, and the landing begins; how many there are
const lift = (a) => UP * Math.min(1, a / RUN);    // how high it is there
const around = (p, x, z) => { const a = Math.atan2(p.s * (z - p.z), p.x - x); return a < 0 ? a + TURN : a; }; // 0 in the west
const onSpiral = (p, a, r) => [p.x - Math.cos(a) * r, p.z + p.s * Math.sin(a) * r];
const spiralAt = (x, z) => SPIRALS.find((p) => Math.hypot(x - p.x, z - p.z) < R) || null;

const box = (x0, x1, z0, z1) => ({ x: [x0, x1], z: [z0, z1] });
const GROUND = [box(WEST + BODY, EAST - BODY, -SIDE + BODY, SIDE - BODY)];
const EDGE = 11.0; // the floor of the tribune ends here: behind it is the stair
const RAIL = 0.3; // nobody stands closer to the railing of the landing
const TRIBUNE = [box(WEST + BODY, EDGE - 0.1, -SIDE + BODY, -NAVE - 0.75), box(WEST + BODY, EDGE - 0.1, NAVE + 0.75, SIDE - BODY), box(WEST + BODY, LOFT - 0.75, -SIDE + BODY, SIDE - BODY),
  ...SPIRALS.map(({ z }) => (z < 0 ? box(EDGE - 0.6, EDGE + 0.5, -SIDE + BODY, z - RAIL) : box(EDGE - 0.6, EDGE + 0.5, z + RAIL, SIDE - BODY)))]; // the last two: the landings
const ROUND = { // what is in the way: round things on each floor
  low: [...PILLARS.flatMap((x) => [-NAVE, NAVE].map((z) => ({ x, z, r: 0.6 }))), ...FRONTS.map((z) => ({ x: LOFT, z, r: 0.6 })), ...STANDS.map((p) => ({ ...p, r: 0.65 }))],
  high: PILLARS.slice(0, 1).flatMap((x) => [-NAVE, NAVE].map((z) => ({ x, z, r: 0.5 }))),
};
const FURNITURE = [box(EAST - 0.47, EAST + 1, 5.6, 8.1), box(EAST - 0.7, EAST + 1, 2.35, 3.85), box(13, EAST + 1, 13.5, SIDE + 1), box(13, EAST + 1, -SIDE - 1, -13.5), ...PEWS.map(({ x, a, b }) => box(x - PEW.deep, x + PEW.deep, a, b))]; // the bookshelf, the desk, the corners behind the stairs, the pews

const hold = (v, [a, b]) => Math.min(b, Math.max(a, v));
const upstairs = (y) => (y || 0) > UP / 2;
function clear(x, z, high) { // out of everything that stands there, and inside the walls
  const floors = high ? TRIBUNE : GROUND;
  for (let i = 0; i < 3; i++) {
    for (const o of high ? ROUND.high : ROUND.low) {
      const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), least = o.r + BODY;
      if (d < least) [x, z] = d > 1e-4 ? [o.x + (dx * least) / d, o.z + (dz * least) / d] : [o.x, o.z + least];
    }
    for (const f of high ? [] : FURNITURE) {
      const a = f.x[0] - BODY, b = f.x[1] + BODY, c = f.z[0] - BODY, e = f.z[1] + BODY;
      if (x <= a || x >= b || z <= c || z >= e) continue;
      const out = [[x - a, a, z], [b < EAST ? b - x : 99, b, z], [z - c, x, c], [e - z, x, e]].sort((m, n) => m[0] - n[0])[0];
      [x, z] = [out[1], out[2]];
    }
    if (!floors.some((f) => x >= f.x[0] && x <= f.x[1] && z >= f.z[0] && z <= f.z[1])) [x, z] = floors.map((f) => [hold(x, f.x), hold(z, f.z)]).sort((p, q) => Math.hypot(p[0] - x, p[1] - z) - Math.hypot(q[0] - x, q[1] - z))[0];
  }
  return [x, z];
}

// Someone at `was` (x, z and y, how high their floor is) wants to be at x, z: where they end up, and how high the floor is there.
function step(x, z, was) {
  const y = was.y || 0;
  const inward = (p, a) => { if (a > RUN) z = p.s > 0 ? Math.min(z, p.z - RAIL) : Math.max(z, p.z + RAIL); }; // on the landing, behind its railing
  for (const p of SPIRALS) {
    const r = Math.hypot(x - p.x, z - p.z), before = Math.hypot(was.x - p.x, was.z - p.z), a = around(p, x, z);
    const on = before < R && (y > 0.001 || around(p, was.x, was.z) < GATE) && (y < UP - 0.001 || around(p, was.x, was.z) > RUN); // on its steps already, or on the landing
    if (on) {
      if (r >= R - 0.3 && (y < UP / 2 ? a < GATE : a > TURN - GATE)) {
        if (r < R) { inward(p, a); return { x, z, y: Math.min(UP - 0.002, lift(a)) }; }
        const [cx, cz] = clear(x, z, y > UP / 2);
        return { x: cx, z: cz, y: y > UP / 2 ? UP : 0 };
      }
      const k = Math.min(R - 0.3, Math.max(0.5, r)), far = Math.abs(lift(a) - y) > UP * 0.45; // never from the foot to the top at once
      const turn = far ? around(p, was.x, was.z) : a;
      [x, z] = onSpiral(p, turn, k); inward(p, turn);
      return { x, z, y: Math.min(UP - 0.002, lift(turn)) };
    }
    if (r >= R + 0.3) continue;
    const high = upstairs(y);
    if (high ? a > TURN - GATE : a < GATE) {
      if (r < R) { inward(p, a); return { x, z, y: Math.min(UP - 0.002, Math.max(0.002, lift(a))) }; }
      if (high) break; // on the landing, outside the circle
      return { x, z, y: 0 };
    }
    [x, z] = onSpiral(p, a, R + 0.3);
  }
  const high = upstairs(y), [cx, cz] = clear(x, z, high);
  return { x: cx, z: cz, y: high ? UP : 0 };
}
// Can someone's floor be this high there?
const fits = (x, z, y) => { const p = spiralAt(x, z); return Math.abs(y) < 0.1 || (p ? Math.abs(lift(around(p, x, z)) - y) < 0.9 || Math.abs(y - UP) < 0.1 : Math.abs(y - UP) < 0.1 && TRIBUNE.some((f) => x > f.x[0] - 0.3 && x < f.x[1] + 1.3 && z > f.z[0] - 0.3 && z < f.z[1] + 0.3)); };

// ---- finding the way: over a grid of half steps, and then as straight as it goes
const GRID = 0.4, W = Math.round((EAST - WEST) / GRID) + 1, D = Math.round((2 * SIDE) / GRID) + 1, maps = {};
const inBox = (f, x, z, more = 0) => x > f.x[0] - more && x < f.x[1] + more && z > f.z[0] - more && z < f.z[1] + more;
const free = (x, z, high) => (high ? TRIBUNE : GROUND).some((f) => inBox(f, x, z, 0.001)) && !(high ? ROUND.high : ROUND.low).some((o) => (x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + BODY - 0.005) ** 2)
  && !(!high && FURNITURE.some((f) => inBox(f, x, z, BODY - 0.005))) && !SPIRALS.some((p) => { const d = Math.hypot(x - p.x, z - p.z), a = d < R + 0.3 && around(p, x, z); return d < R || (d < R + 0.295 && !(high ? a > TURN - GATE : a < GATE)); });
function map(high) {
  return maps[high] ||= Uint8Array.from({ length: W * D }, (_, i) => +free(WEST + (i % W) * GRID, -SIDE + Math.floor(i / W) * GRID, high));
}
function open(a, b, high) { // is the straight line between them free?
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / 0.15);
  for (let i = 1; i < n; i++) if (!free(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, high)) return false;
  return true;
}
function over(a, b, high) { // from a to b on one floor: the points to pass, the last one included
  if (open(a, b, high)) return [b];
  const m = map(high), near = ([x, z]) => { // the free place of the grid closest to it
    const i = Math.round((x - WEST) / GRID), k = Math.round((z + SIDE) / GRID);
    for (let r = 0; r < 8; r++) { let best = -1, least = 1e9; for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const p = i + dx, q = k + dz; if (p < 0 || q < 0 || p >= W || q >= D || !m[q * W + p]) continue; const d = Math.hypot(WEST + p * GRID - x, -SIDE + q * GRID - z); if (d < least) [best, least] = [q * W + p, d]; } if (best >= 0) return best; }
    return -1;
  };
  const from = near(a), to = near(b), point = (i) => [WEST + (i % W) * GRID, -SIDE + Math.floor(i / W) * GRID];
  if (from < 0 || to < 0) return [b];
  const cost = new Float64Array(W * D).fill(1e9), done = new Uint8Array(W * D), back = new Int32Array(W * D).fill(-1), heap = [[0, from]], guess = (i) => Math.hypot((i % W) - (to % W), Math.floor(i / W) - Math.floor(to / W));
  const push = (e) => { let i = heap.push(e) - 1; while (i && heap[(i - 1) >> 1][0] > heap[i][0]) { const p = (i - 1) >> 1; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let i = 0; ;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= heap[i][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return top; };
  cost[from] = 0;
  while (heap.length) {
    const [, i] = pop();
    if (i === to) break;
    if (done[i]) continue;
    done[i] = 1;
    for (const [dx, dz, l] of [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.415], [1, -1, 1.415], [-1, 1, 1.415], [-1, -1, 1.415]]) {
      const p = (i % W) + dx, q = Math.floor(i / W) + dz, j = q * W + p;
      if (p < 0 || q < 0 || p >= W || q >= D || !m[j] || done[j] || cost[i] + l >= cost[j] - 1e-9) continue;
      cost[j] = cost[i] + l; back[j] = i; push([cost[j] + guess(j), j]);
    }
  }
  if (back[to] < 0) return [b];
  const all = [b]; for (let i = to; i >= 0; i = back[i]) all.unshift(point(i));
  const out = []; let here = a, i = 0;
  while (i < all.length) { let k = i; for (let n = i + 1; n < all.length && n < k + 6; n++) if (open(here, all[n], high)) k = n; out.push(here = all[k]); i = k + 1; }
  return out;
}
const long = (a, points) => points.reduce((n, p, i) => n + Math.hypot(p[0] - (i ? points[i - 1] : a)[0], p[1] - (i ? points[i - 1] : a)[1]), 0);
const climb = (p, up) => { const all = []; for (let a = 0.3; a < TURN - 0.2; a += 0.35) all.push(onSpiral(p, a, 1.1)); all.push(onSpiral(p, TURN - 0.3, 1.1)); return up ? all : all.reverse(); };
// The points to pass from `a` (x, z, y) to `b`, over the stairs if they are on different floors.
function route(a, b) {
  const q = { ...b, y: upstairs(b.y) ? UP : 0 }, end = clear(q.x, q.z, upstairs(q.y)), to = spiralAt(...end) ? [q.x, q.z] : (({ x, z }) => [x, z])(step(...end, { x: end[0], z: end[1], y: q.y })), at = [a.x, a.z], p0 = spiralAt(a.x, a.z), y = a.y || 0;
  const foot = (p) => onSpiral(p, 0.3, R + 0.5), top = (p) => onSpiral(p, TURN - 0.3, R + 0.5), high = upstairs(q.y);
  if (p0 && y > 0.001 && y < UP - 0.001) { // on the steps: on, up or down from where they are
    const mine = around(p0, a.x, a.z), rest = climb(p0, high).filter(([x, z]) => (high ? around(p0, x, z) > mine : around(p0, x, z) < mine)), gate = high ? top(p0) : foot(p0);
    return [...rest, gate, ...over(gate, to, high)];
  }
  if (upstairs(y) === high) return over(at, to, high);
  return SPIRALS.map((p) => { const [g0, g1] = high ? [foot(p), top(p)] : [top(p), foot(p)], all = [...over(at, g0, !high), ...climb(p, high), g1, ...over(g1, to, high)]; return [long(at, all), all]; }).sort((m, n) => m[0] - n[0])[0][1];
}

const hall = { WEST, EAST, SIDE, NAVE, BAY, UP, LOFT, EDGE, PILLARS, FRONTS, LINE, PANES, STANDS, PEW, PEWS, PEW_SEATS, SPIRALS, R, GATE, TURN, RUN, STEPS, lift, TRIBUNE, around, onSpiral, spiralAt, step, fits, route, upstairs };
module.exports = hall;
