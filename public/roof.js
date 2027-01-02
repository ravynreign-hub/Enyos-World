// The top of the gallery, as it is seen from the belfry: a steep ridge of lead with a spire, lower roofs on both sides, a stone
// railing with pinnacles, and outside the walls the pillars and half arches that hold the vault up. views.js has it in words.
import * as THREE from 'three';

const W = -35.9, E = 15.9, MID = (W + E) / 2, N = 17.9, TOP = 19, DEEP = -20; // from west to east, and half as wide (the walls of hall.js, and 0.9 of stone)
const MAIN = 8.2, EAVE = 20.9, RIDGE = 29.5; // the steep roof: half as wide, where it begins, its ridge
const LEAD = [0.55, 0.6, 0.72], PALE = [1.15, 1.1, 1.05];
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function makeRoof({ outside, sheet, solid, box, air, arch }) {
  const list = outside, lead = (p, n) => air(p, n).map((v, i) => v * LEAD[i]);
  const slab = (a, b, d, n, light = air) => sheet(list, a, b, d, n.normalize(), light, 3);
  slab(V(W, TOP + 0.02, -N), V(W, TOP + 0.02, N), V(E, TOP + 0.02, -N), V(0, 1, 0), lead);
  // the steep roof on its low walls, with strips of lead and iron spikes along the ridge
  for (const s of [-1, 1]) {
    slab(V(W, TOP, s * MAIN), V(E, TOP, s * MAIN), V(W, EAVE, s * MAIN), V(0, 0, s));
    slab(V(W - 0.3, EAVE - 0.35, s * (MAIN + 0.3)), V(E + 0.3, EAVE - 0.35, s * (MAIN + 0.3)), V(W - 0.3, RIDGE, 0), V(0, MAIN, s * (RIDGE - EAVE)), lead);
    const long = Math.hypot(MAIN + 0.3, RIDGE - EAVE + 0.35), lean = Math.atan2(RIDGE - EAVE + 0.35, MAIN + 0.3);
    for (let x = W + 0.7; x < E; x += 1.6) solid(list, new THREE.BoxGeometry(0.09, 0.09, long).rotateX(s * lean).translate(x, (RIDGE + EAVE - 0.35) / 2 + 0.03, (s * (MAIN + 0.3)) / 2), air, [0.75, 0.8, 0.92]);
    // the lower roofs beside it
    slab(V(W, TOP + 1.35, s * MAIN), V(E, TOP + 1.35, s * MAIN), V(W, TOP + 0.1, s * (N - 0.9)), V(0, 8, s * 1.2), lead);
    for (let x = W + 1; x < E; x += 2.4) solid(list, new THREE.BoxGeometry(0.08, 0.08, N - 0.9 - MAIN).rotateX(s * 0.141).translate(x, TOP + 0.76, (s * (MAIN + N - 0.9)) / 2), air, [0.75, 0.8, 0.92]);
  }
  for (let x = W + 0.6; x < E; x += 0.8) if (Math.abs(x - MID) > 1) solid(list, new THREE.ConeGeometry(0.05, 0.42, 4).translate(x, RIDGE + 0.2, 0), air, [0.22, 0.22, 0.26]);
  // its two ends: a gable with a round window, and a cross of stone
  const amber = [];
  for (const s of [-1, 1]) {
    const x = s < 0 ? W - 0.32 : E + 0.32, gable = new THREE.Shape([[-MAIN - 0.55, TOP], [MAIN + 0.55, TOP], [MAIN + 0.55, EAVE - 0.1], [0, RIDGE + 0.6], [-MAIN - 0.55, EAVE - 0.1]].map(([a, b]) => new THREE.Vector2(a, b)));
    gable.holes.push(new THREE.Path().absarc(0, 23.4, 1.45, 0, Math.PI * 2, true));
    solid(list, new THREE.ExtrudeGeometry(gable, { depth: 0.5, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -0.25).rotateY(Math.PI / 2).translate(x, 0, 0), air);
    amber.push(new THREE.CircleGeometry(1.5, 24).rotateY((s * Math.PI) / 2).translate(x, 23.4, 0).toNonIndexed());
    solid(list, new THREE.TorusGeometry(1.47, 0.13, 6, 28).rotateY(Math.PI / 2).translate(x + s * 0.26, 23.4, 0), air, PALE);
    solid(list, new THREE.TorusGeometry(0.42, 0.07, 6, 18).rotateY(Math.PI / 2).translate(x + s * 0.12, 23.4, 0), air, PALE);
    for (let i = 0; i < 8; i++) solid(list, new THREE.BoxGeometry(0.14, 1.02, 0.08).translate(0, 0.92, 0).rotateX((i * Math.PI) / 4).translate(x + s * 0.12, 23.4, 0), air, PALE);
    solid(list, new THREE.BoxGeometry(0.22, 1.5, 0.24).translate(x, RIDGE + 1.2, 0), air, PALE); solid(list, new THREE.BoxGeometry(0.22, 0.24, 0.95).translate(x, RIDGE + 1.4, 0), air, PALE);
  }
  // the spire on its middle
  solid(list, new THREE.CylinderGeometry(0.8, 1.0, 2.4, 8, 1).translate(MID, RIDGE + 0.4, 0), air, LEAD, true);
  for (let i = 0; i < 8; i++) { const a = ((i + 0.5) * Math.PI) / 4; solid(list, new THREE.CylinderGeometry(0.08, 0.08, 1.8, 5).translate(MID + 0.74 * Math.cos(a), RIDGE + 2.5, 0.74 * Math.sin(a)), air, [0.6, 0.6, 0.68]); }
  solid(list, new THREE.ConeGeometry(0.98, 9.5, 8, 1).translate(MID, RIDGE + 8.1, 0), air, LEAD, true);
  solid(list, new THREE.SphereGeometry(0.17, 8, 6).translate(MID, RIDGE + 12.9, 0), air, [1.3, 0.95, 0.4]);

  // the railing: a row of small pillars under a flat stone, and a pinnacle above every pillar of the wall
  const pinnacle = (x, z, y, k = 1) => {
    box(list, 0.75 * k, 1.9 * k, 0.75 * k, x, y + 0.95 * k, z, air);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) solid(list, new THREE.ConeGeometry(0.3 * k, 0.55 * k, 4).rotateY(Math.PI / 4).translate(x + dx * 0.27 * k, y + 2.1 * k, z + dz * 0.27 * k), air, PALE);
    solid(list, new THREE.ConeGeometry(0.42 * k, 2.2 * k, 4, 1).rotateY(Math.PI / 4).translate(x, y + 3.0 * k, z), air, PALE, true);
  };
  for (const s of [-1, 1]) {
    const end = s < 0 ? W : E;
    for (const [w, d, x, z] of [[E - W, 0.36, MID, s * N], [0.36, N * 2, end, 0]]) { box(list, w, 0.3, d, x, TOP + 0.15, z, air); box(list, w, 0.16, d + 0.06, x, TOP + 1.12, z, air, PALE); }
    for (let k = W + 0.6; k < E; k += 0.75) box(list, 0.2, 0.76, 0.2, k, TOP + 0.67, s * N, air);
    for (let k = -N + 0.6; k < N; k += 0.75) if (Math.abs(k) > MAIN + 0.6) box(list, 0.2, 0.76, 0.2, end, TOP + 0.67, k, air);
    for (const k of [-25, -15, -5, 5]) pinnacle(k, s * N, TOP);
    for (const z of [-N, N]) pinnacle(end, z, TOP);
  }
  // the pillars outside, north and south, and the half arch from each to the wall
  for (const s of [-1, 1]) for (const x of [-34.4, -25, -15, -5, 5, 14.4]) {
    const wall = s * N, pier = s * (N + 6);
    box(list, 1.5, 9 - DEEP, 2.2, x, (9 + DEEP) / 2, pier, air); box(list, 1.3, 4, 1.7, x, 11, pier, air); pinnacle(x, pier, 13, 1.15);
    const side = new THREE.Shape();
    for (let i = 0; i <= 10; i++) { const t = i / 10; side[i ? 'lineTo' : 'moveTo'](0.8 + 5.2 * (1 - t), 9.2 + 5.2 * Math.sin((t * Math.PI) / 2)); } // under it, from the pillar to the wall
    side.lineTo(0.8, 16.6); side.lineTo(6, 12.4);
    const g = new THREE.ExtrudeGeometry(side, { depth: 0.8, bevelEnabled: false }).translate(-0.8, 0, -0.4).rotateY(s < 0 ? Math.PI / 2 : -Math.PI / 2);
    solid(list, g.translate(x, 0, wall), air);
  }
  for (const z of [-16.6, -5, 5, 16.6]) { box(list, 1.4, 17 - DEEP, 1.4, W - 0.6, (17 + DEEP) / 2, z, air); solid(list, new THREE.ConeGeometry(0.95, 1.6, 4, 1).rotateY(Math.PI / 4).translate(W - 0.6, 17.8, z), air, PALE, true); } // the west front
  // (each wall is drawn from behind, so left and right are swapped: the way to the landing is at z -3.2)
  // the four walls, with their windows (the same openings as WIN in index.html); in the east also the way to the landing
  const sides = [
    { turn: 0, off: N, from: W, to: E, at: [-30, -20, -10, 0, 10] }, { turn: Math.PI, off: N, from: -E, to: -W, at: [30, 20, 10, 0, -10] },
    { turn: Math.PI / 2, off: -W, from: -N, to: N, at: [-10, 0, 10], west: true }, { turn: -Math.PI / 2, off: E, from: -N, to: N, at: [-10, 0, 10], east: true },
  ];
  for (const { turn, off, from, to, at, east, west } of sides) { // in the west the middle window is short: under it is the front door, which nobody sees from out there
    const sill = (c) => (west && c === 0 ? 6.3 : 0.5);
    const wall = new THREE.Shape([[-to, -0.2], [-from, -0.2], [-from, TOP], [-to, TOP]].map(([a, b]) => new THREE.Vector2(a, b)));
    for (const c of at) wall.holes.push(new THREE.Path(arch(1.5, 9.4, 3.2, -c, sill(c))));
    if (east) wall.holes.push(new THREE.Path([[1.56, 0], [4.84, 0], [4.84, 3.6], [1.56, 3.6]].map(([a, b]) => new THREE.Vector2(a, b))));
    solid(list, new THREE.ShapeGeometry(wall).rotateY(Math.PI).translate(0, 0, -off - 0.04).rotateY(turn), air);
    for (const c of at) { // a rim of paler stone around each window; the one beside the landing would reach into it
      if (east && c === 0) continue;
      const rim = new THREE.Shape(arch(1.8, 9.4, 3.55, c, sill(c) - 0.3)); rim.holes.push(new THREE.Path(arch(1.5, 9.4, 3.2, c, sill(c))));
      solid(list, new THREE.ExtrudeGeometry(rim, { depth: 0.14, bevelEnabled: false }).translate(0, 0, -off - 0.18).rotateY(turn), air, PALE);
    }
  }
  solid(list, new THREE.BoxGeometry(E - W, -DEEP - 0.1, N * 2).translate(MID, DEEP / 2 - 0.05, 0), air);
  return amber;
}
