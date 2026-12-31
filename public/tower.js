// Behind the door: a landing with two locked doors and their torches, the long stair, and the belfry with the bell.
// Its light is worked out once, for every corner of every piece, so it costs almost nothing to draw.
// Sizes that matter for walking are in tower-plan.js; senses.js tells nems the same in words: keep the three in step.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import plan from '/tower-plan.js';
import { doorIron } from './doors.js';

const { Z, HIGH, FOOT, TOP, LEFT, RIGHT, TORCHES, BELL, PANES } = plan;
const START = 15.9, HALF = 1.6, CEIL = 3.4, IN = 1.2, OVER = 3.0; // the landing: from the wall on, half as wide, how high; the stair: half as wide, how high
const SIDE = 3.4, OUTER = 4, ROOF = 4.6, SILL = 0.95;   // the belfry: half its inside, half its outside, height of its walls, of the sills
const DEEP = -20;                                       // the ground outside
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const floorAt = plan.height;

// ---- light. Colors are how much of it falls on a spot; they are multiplied with the color of the stone.
const FIRE = [1, 0.5, 0.19], LAMPS = [[29.5, 1], [39.5, -1]].map(([x, s]) => V(x, floorAt(x) + 1.75, Z + s * (IN - 0.02)));
const FLAMES = [...TORCHES.map((p) => ({ at: V(p[0], p[1] + 0.22, p[2]), much: 9 })), ...LAMPS.map((at, i) => ({ at: at.clone().setZ(Z + (i ? -1 : 1) * (IN - 0.25)), much: 11 }))];
function within(p, n) { // on the landing and the stair
  const c = [0.16, 0.11, 0.085];
  for (const { at, much } of FLAMES) {
    const d = at.clone().sub(p), r = d.length(), k = (much * (0.12 + 0.88 * Math.max(0, d.dot(n) / r))) / (0.35 + r * r);
    FIRE.forEach((v, i) => { c[i] += v * k; });
  }
  const up = V(TOP + 1.5, HIGH + 2, Z).sub(p), far = up.length(), sky = (75 * (0.35 + 0.65 * Math.max(0, up.dot(n) / far))) / (45 + far * far); // evening comes down from the top
  return [c[0] + sky * 0.75, c[1] + sky * 0.62, c[2] + sky * 0.72];
}
const SUN = V(-1, 0.36, 0.14).normalize();
function openAir(p, n) { // everything outside, and the belfry
  const k = Math.max(0, n.dot(SUN)) * 2.6, w = 0.62 - 0.12 * n.x + 0.18 * n.y;
  return [w * 0.8 + k * 1.1, w * 0.74 + k * 0.62, w * 0.95 + k * 0.3];
}
const ARCH = { spring: 2.55, rise: 1.15 };
function belfryFloor(p) { // the low sun through the western arches
  const t = (p.x - (BELL.x - SIDE)) / -SUN.x, y = t * SUN.y, z = p.z + t * SUN.z - Z;
  const hit = PANES.west.some(([c, h]) => Math.abs(z - c) < h && y > SILL && y < ARCH.spring + ARCH.rise * (1 - Math.abs(z - c) / h)) || (Math.abs(z) < IN - 0.1 && y < 2.7 && y > 0.4);
  const c = openAir(p, V(0, 1, 0)).map((v, i) => v * [0.55, 0.62, 0.7][i]);
  return hit ? [c[0] + 1.9, c[1] + 1.0, c[2] + 0.45] : c;
}

export function makeTower({ stone, slabs, oak, pointed }) {
  const all = new THREE.Group(), flicker = [];
  const mat = (map, more) => new THREE.MeshBasicMaterial({ map, vertexColors: true, ...more });
  const parts = { torchlit: [], slabs: [], outside: [], air: [] }; // geometries with the same material

  // A flat piece from a to b (across) and a to d (up), cut fine enough for the light on it. It faces `n`.
  function sheet(list, a, b, d, n, light, fine = 0.45, wide = 1) {
    const u = b.clone().sub(a), v = d.clone().sub(a), nu = Math.max(1, Math.ceil(u.length() / fine)), nv = Math.max(1, Math.ceil(v.length() / fine));
    const pos = [], uv = [], col = [], idx = [], flip = u.clone().cross(v).dot(n) < 0;
    for (let i = 0; i <= nu; i++) for (let k = 0; k <= nv; k++) {
      const p = a.clone().addScaledVector(u, i / nu).addScaledVector(v, k / nv);
      pos.push(p.x, p.y, p.z);
      uv.push((Math.abs(n.y) > 0.5 ? p.x : Math.abs(n.x) > 0.5 ? p.z : p.x) / wide, (Math.abs(n.y) > 0.5 ? p.z : p.y) / wide);
      col.push(...light(p, n));
      if (i < nu && k < nv) { const q = i * (nv + 1) + k, w = q + nv + 1; idx.push(...(flip ? [q, q + 1, w, w, q + 1, w + 1] : [q, w, q + 1, w, w + 1, q + 1])); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    list.push(g.toNonIndexed());
  }
  // Any other shape: lit corner by corner. `tint` is its own color, when it isn't stone.
  function solid(list, g, light, tint = [1, 1, 1], flat = false) {
    if (g.index) g = g.toNonIndexed();
    if (flat) g.computeVertexNormals();
    const { position: p, normal: n, uv } = g.attributes, col = [], uvs = [];
    for (let i = 0; i < p.count; i++) {
      const at = V(p.getX(i), p.getY(i), p.getZ(i)), dir = V(n.getX(i), n.getY(i), n.getZ(i));
      col.push(...light(at, dir).map((v, k) => v * tint[k]));
      uvs.push((Math.abs(dir.x) > 0.7 ? at.z : at.x), (Math.abs(dir.y) > 0.7 ? at.z : at.y));
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', p.clone());
    out.setAttribute('uv', list.planks ? uv.clone() : new THREE.Float32BufferAttribute(uvs, 2));
    out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    list.push(out);
  }
  const box = (list, w, h, d, x, y, z, light, tint) => solid(list, new THREE.BoxGeometry(w, h, d).translate(x, y, z), light, tint);
  const arch = (hw, spring, rise, cx = 0, base = 0) => { // a pointed opening
    const pts = [new THREE.Vector2(cx - hw, base), new THREE.Vector2(cx + hw, base)];
    for (let i = 0; i <= 12; i++) { const t = 1 - i / 6; pts.push(new THREE.Vector2(cx + t * hw, spring + rise * pointed(t))); }
    return pts;
  };
  const N = { up: V(0, 1, 0), down: V(0, -1, 0), east: V(1, 0, 0), west: V(-1, 0, 0), north: V(0, 0, -1), south: V(0, 0, 1) };
  const { torchlit } = parts, bareIron = [], iron = (g) => bareIron.push(g.index ? g.toNonIndexed() : g);

  // The landing
  sheet(parts.slabs, V(START - 0.02, 0, Z - HALF), V(START - 0.02, 0, Z + HALF), V(FOOT + 0.05, 0, Z - HALF), N.up, within, 0.25);
  sheet(torchlit, V(START, CEIL, Z - HALF), V(START, CEIL, Z + HALF), V(FOOT, CEIL, Z - HALF), N.down, within, 0.25);
  for (const s of [-1, 1]) {
    sheet(torchlit, V(START, 0, Z + s * HALF), V(FOOT, 0, Z + s * HALF), V(START, CEIL, Z + s * HALF), s < 0 ? N.south : N.north, within, 0.2);
    sheet(torchlit, V(FOOT, 0, Z + s * IN), V(FOOT, 0, Z + s * HALF), V(FOOT, CEIL, Z + s * IN), N.west, within, 0.2); // beside the stair
    box(torchlit, 0.18, CEIL, 0.18, FOOT - 0.03, CEIL / 2, Z + s * (IN + 0.05), within);
    sheet(torchlit, V(START + 0.01, 0, Z + s * 0.85), V(START + 0.01, 0, Z + s * HALF), V(START + 0.01, CEIL, Z + s * 0.85), N.east, within, 0.2); // beside the door to the gallery
  }
  // around the point of the big door's arch (the same arch as DOOR in index.html)
  const over = new THREE.Shape([...arch(0.85, 2.1, 0.95).slice(2).reverse(), new THREE.Vector2(0.85, 3.06), new THREE.Vector2(-0.85, 3.06)]);
  solid(torchlit, new THREE.ShapeGeometry(over).rotateY(Math.PI / 2).translate(START + 0.01, 0, Z), within);
  sheet(torchlit, V(START + 0.01, 3.05, Z - 0.85), V(START + 0.01, 3.05, Z + 0.85), V(START + 0.01, CEIL, Z - 0.85), N.east, within, 0.2);
  sheet(torchlit, V(FOOT, OVER, Z - IN), V(FOOT, OVER, Z + IN), V(FOOT, CEIL, Z - IN), N.west, within, 0.2);

  // The locked doors: each a leaf of oak in a stone arch, with the same ironwork as the big door. They shake when someone tries them.
  const oaken = mat(oak), shaking = {};
  for (const [name, door, s] of [['left', LEFT, -1], ['right', RIGHT, 1]]) {
    const hw = 0.55, spring = 1.75, rise = 0.65, wall = Z + s * HALF, place = (g) => (s < 0 ? g : g.rotateY(Math.PI)).translate(door.x, 0, wall);
    const frame = new THREE.Shape(arch(hw + 0.17, spring, rise + 0.17));
    frame.holes.push(new THREE.Path(arch(hw, spring, rise, 0, 0.005)));
    solid(torchlit, place(new THREE.ExtrudeGeometry(frame, { depth: 0.13, bevelEnabled: false })), within, [1.25, 1.2, 1.15]);
    const leaf = new THREE.ShapeGeometry(new THREE.Shape(arch(hw, spring, rise))), p = leaf.attributes.position;
    for (let i = 0; i < p.count; i++) leaf.attributes.uv.setXY(i, p.getX(i) / (hw * 2) + 0.5, p.getY(i) / (spring + rise));
    const planks = Object.assign([], { planks: true });
    solid(planks, place(leaf.translate(0, 0, 0.02)), (q, n) => within(q, n).map((v) => v * 1.4));
    const wood = new THREE.Mesh(planks[0].translate(-door.x, 0, -wall), oaken), work = doorIron({ hw, straps: [0.45, 1.65], nails: [0.2, 0.72, 1.0, 1.36, 1.92], ring: 1.18, size: 0.8 });
    const metal = new THREE.Group(), group = new THREE.Group();
    metal.add(work.all);
    metal.position.z = -s * 0.02;
    metal.rotation.y = s < 0 ? 0 : Math.PI;
    group.add(wood, metal);
    group.position.set(door.x, 0, wall);
    all.add(group);
    shaking[name] = { group, ring: work.ring, z: wall, s, left: 0 };
  }

  // The stair: every step, the two walls, and the ceiling that climbs with it
  const steps = 105, run = (TOP - FOOT) / steps, rise = HIGH / steps;
  for (let i = 0; i < steps; i++) {
    const x = FOOT + i * run, y = i * rise, worn = (p, n) => within(p, n).map((v) => v * (1 - 0.14 * Math.min(1, Math.abs(p.z - Z) / IN) + 0.1));
    sheet(parts.slabs, V(x, y, Z - IN), V(x, y, Z + IN), V(x, y + rise, Z - IN), N.west, (p, n) => within(p, n).map((v) => v * 0.8), 0.5);
    sheet(parts.slabs, V(x, y + rise, Z - IN), V(x, y + rise, Z + IN), V(x + run, y + rise, Z - IN), N.up, worn, 0.5);
  }
  const slope = V(HIGH, -(TOP - FOOT), 0).normalize();
  for (const s of [-1, 1]) sheet(torchlit, V(FOOT, -0.4, Z + s * IN), V(TOP + 0.6, HIGH - 0.4 + 0.45, Z + s * IN), V(FOOT, OVER, Z + s * IN), s < 0 ? N.south : N.north, within, 0.42);
  sheet(torchlit, V(FOOT, OVER, Z - IN), V(FOOT, OVER, Z + IN), V(TOP, HIGH + OVER, Z - IN), slope, within, 0.42);

  // Fire: the torches and the two small lamps
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffc070, toneMapped: false }), glowMat = new THREE.SpriteMaterial({ map: stone.glow, color: 0xff9a45, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const burn = (at, size) => {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.05 * size, 8, 8).scale(1, 2.1, 1).translate(0, 0.07 * size, 0), flameMat), glow = new THREE.Sprite(glowMat);
    f.position.copy(at);
    glow.position.copy(at).setY(at.y + 0.08 * size);
    glow.scale.setScalar(0.85 * size);
    all.add(f, glow);
    flicker.push({ f, glow, size, phase: at.x * 3 + at.z * 5 });
  };
  TORCHES.forEach(([x, y, z], i) => {
    const s = i ? 1 : -1;
    iron(new THREE.CylinderGeometry(0.045, 0.02, 0.5, 8).rotateX(-s * 0.3).translate(x, y - 0.12, z + s * 0.02));
    iron(new THREE.TorusGeometry(0.055, 0.012, 6, 14).rotateX(Math.PI / 2).translate(x, y - 0.02, z));
    iron(new THREE.BoxGeometry(0.09, 0.26, 0.03).translate(x, y - 0.2, Z + s * (HALF - 0.015)));
    burn(V(x, y + 0.13, z - s * 0.05), 1.5);
  });
  LAMPS.forEach((at, i) => {
    const s = i ? -1 : 1;
    iron(new THREE.CylinderGeometry(0.09, 0.05, 0.06, 10).translate(at.x, at.y - 0.12, at.z - s * 0.08));
    burn(V(at.x, at.y - 0.06, at.z - s * 0.09), 0.7);
  });

  // The belfry: four walls with pointed arches, open to the air
  const plate = (openings, half) => {
    const shape = new THREE.Shape([new THREE.Vector2(-half, 0), new THREE.Vector2(half, 0), new THREE.Vector2(half, ROOF), new THREE.Vector2(-half, ROOF)]);
    for (const o of openings) shape.holes.push(new THREE.Path(o));
    return new THREE.ExtrudeGeometry(shape, { depth: OUTER - SIDE, bevelEnabled: false });
  };
  const holes = (list) => list.map(([c, h]) => arch(h, ARCH.spring, ARCH.rise, c, SILL));
  for (const [turn, open, half] of [[0, holes(PANES.side), OUTER], [Math.PI, holes(PANES.side), OUTER], [-Math.PI / 2, holes(PANES.side), SIDE], [Math.PI / 2, [...holes(PANES.west), arch(IN + 0.02, 2.05, 0.85, 0, 0.004)], SIDE]]) {
    solid(parts.air, plate(open, half).translate(0, 0, -OUTER).rotateY(turn).translate(BELL.x, HIGH, Z), openAir);
  }
  for (const [turn, list] of [[0, PANES.side], [Math.PI, PANES.side], [-Math.PI / 2, PANES.side], [Math.PI / 2, PANES.west]]) for (const [c, h] of list) solid(parts.air, new THREE.BoxGeometry(h * 2 + 0.2, 0.1, OUTER - SIDE + 0.16).translate(c, SILL - 0.04, -(OUTER + SIDE) / 2).rotateY(turn).translate(BELL.x, HIGH, Z), openAir, [1.2, 1.15, 1.1]);
  sheet(parts.slabs, V(BELL.x - SIDE - 0.6, HIGH + 0.002, Z - SIDE), V(BELL.x - SIDE - 0.6, HIGH + 0.002, Z + SIDE), V(BELL.x + SIDE, HIGH + 0.002, Z - SIDE), N.up, belfryFloor, 0.11);
  // rafters, and the beam that carries the bell
  const DARK = [0.34, 0.24, 0.16], beam = (w, h, d, x, y, z) => box(parts.air, w, h, d, x, y, z, openAir, DARK);
  beam(SIDE * 2 + 0.4, 0.34, 0.34, BELL.x, HIGH + ROOF - 0.2, Z);
  for (const z of [-2.3, 2.3]) beam(SIDE * 2 + 0.4, 0.2, 0.2, BELL.x, HIGH + ROOF - 0.12, Z + z);
  const tip = 4.2, slate = new THREE.ConeGeometry((OUTER + 0.35) * Math.SQRT2, tip, 4, 1, true).rotateY(Math.PI / 4).translate(BELL.x, HIGH + ROOF + tip / 2 - 0.05, Z);
  solid(parts.outside, slate, openAir, [0.5, 0.55, 0.68], true);
  solid(parts.outside, slate.clone(), (p) => { const k = 0.5 - 0.09 * (p.y - HIGH - ROOF); return [k, k * 0.86, k * 0.85]; }, [0.75, 0.55, 0.42]);
  parts.outside[parts.outside.length - 1] = turned(parts.outside[parts.outside.length - 1]);

  // The bell, which can swing
  const bell = new THREE.Group(), curve = [[0, 1.32], [0.2, 1.3], [0.33, 1.2], [0.38, 1.0], [0.42, 0.7], [0.5, 0.42], [0.63, 0.18], [0.78, 0.02], [0.8, -0.04], [0.74, -0.04], [0.6, 0.16], [0.46, 0.42], [0.38, 0.7], [0.33, 1.0], [0, 1.18]].map(([x, y]) => new THREE.Vector2(x, y - 1.55));
  const bronze = [];
  solid(bronze, new THREE.LatheGeometry(curve, 36), (p, n) => { const c = openAir(p, n), g = Math.max(0, p.y + 0.75); return [c[0] * (0.105 - 0.05 * g), c[1] * (0.07 + 0.015 * g), c[2] * (0.035 + 0.045 * g)]; });
  for (const y of [0.1, 0.24, 1.08]) solid(bronze, new THREE.TorusGeometry(y > 1 ? 0.385 : y > 0.2 ? 0.61 : 0.72, 0.014, 6, 36).rotateX(Math.PI / 2).translate(0, y - 1.55, 0), openAir, [0.16, 0.11, 0.05]);
  solid(bronze, new THREE.SphereGeometry(0.11, 12, 8).translate(0, -1.6, 0), openAir, [0.05, 0.042, 0.04]);
  solid(bronze, new THREE.CylinderGeometry(0.025, 0.025, 1.3, 6).translate(0, -0.95, 0), openAir, [0.05, 0.042, 0.04]);
  solid(bronze, new THREE.BoxGeometry(0.22, 0.36, 0.5).translate(0, -0.08, 0), openAir, [0.08, 0.05, 0.035]);
  bell.add(new THREE.Mesh(mergeGeometries(bronze.map(bare)), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false })));
  bell.position.set(BELL.x, HIGH + ROOF - 0.36, Z);
  all.add(bell);
  // The arm at the bell's side, and the rope that hangs from it to where hands can reach
  const lever = [], rope = [], HEMP = [0.42, 0.33, 0.2], REACH = 1.0;
  solid(lever, new THREE.BoxGeometry(0.08, 0.1, REACH + 0.06).translate(0, 0, REACH / 2), openAir, DARK);
  bell.add(new THREE.Mesh(mergeGeometries(lever.map(bare)), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
  solid(rope, new THREE.CylinderGeometry(0.017, 0.017, 3.2, 8).translate(0, -1.6, 0), openAir, HEMP);
  solid(rope, new THREE.CylinderGeometry(0.032, 0.03, 0.5, 10).translate(0, -2.85, 0), openAir, [0.3, 0.13, 0.1]);
  solid(rope, new THREE.SphereGeometry(0.036, 10, 8).translate(0, -3.2, 0), openAir, HEMP);
  const line = new THREE.Mesh(mergeGeometries(rope.map(bare)), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  line.position.set(BELL.x, HIGH + ROOF - 0.36, Z + REACH);
  all.add(line);

  // Everything as it looks from outside: the flank of the stair, the shaft of the tower, and the roof and walls of the cathedral
  const { outside } = parts, coarse = (a, b, d, n, tint = 1) => sheet(outside, a, b, d, n, (p, q) => openAir(p, q).map((v) => v * tint), 6);
  for (const s of [-1, 1]) {
    const z = Z + s * (IN + 0.3), n = s < 0 ? N.north : N.south, wide = Z + s * (HALF + 0.3);
    coarse(V(START, DEEP, wide), V(FOOT, DEEP, wide), V(START, CEIL + 0.3, wide), n);
    const flank = new THREE.Shape([[FOOT, DEEP], [TOP + 0.05, DEEP], [TOP + 0.05, HIGH + OVER + 0.3], [FOOT, OVER + 0.3]].map(([x, y]) => new THREE.Vector2(x, y))), g = new THREE.ShapeGeometry(flank);
    solid(outside, (s < 0 ? turned(g) : g).translate(0, 0, z), (p) => openAir(p, n));
  }
  coarse(V(FOOT, OVER + 0.3, Z - IN - 0.3), V(FOOT, OVER + 0.3, Z + IN + 0.3), V(TOP + 0.05, HIGH + OVER + 0.3, Z - IN - 0.3), slope.clone().negate(), 0.8);
  coarse(V(START, CEIL + 0.3, Z - HALF - 0.3), V(START, CEIL + 0.3, Z + HALF + 0.3), V(FOOT + 0.3, CEIL + 0.3, Z - HALF - 0.3), N.up, 0.8);
  solid(outside, new THREE.BoxGeometry(OUTER * 2, HIGH - DEEP, OUTER * 2).translate(BELL.x, (HIGH + DEEP) / 2 - 0.01, Z), openAir);
  const E = 15.9;
  coarse(V(-E, 19.02, -E), V(-E, 19.02, E), V(E, 19.02, -E), N.up, 0.75);
  for (const [w, d, x, z] of [[0.5, E * 2 + 0.6, -E, 0], [0.5, E * 2 + 0.6, E, 0], [E * 2 + 0.6, 0.5, 0, -E], [E * 2 + 0.6, 0.5, 0, E]]) box(outside, w, 0.8, d, x, 19.3, z, openAir);
  for (let x = -12; x <= 12; x += 4) box(outside, 0.08, 0.07, E * 2 - 0.4, x, 19.05, 0, openAir, [0.7, 0.75, 0.85]); // seams in the lead
  solid(outside, new THREE.BoxGeometry(E * 2, -DEEP - 0.1, E * 2).translate(0, DEEP / 2 - 0.05, 0), openAir);

  for (const k of ['wall', 'floor']) { stone[k] = stone[k].clone(); stone[k].repeat.set(0.25, 0.25); } // a tile is 4 m, as in the gallery
  const lit = { torchlit: mat(stone.wall), slabs: mat(stone.floor), air: mat(stone.wall, { fog: false }), outside: mat(stone.wall, { fog: false }) };
  for (const [k, list] of Object.entries(parts)) all.add(new THREE.Mesh(mergeGeometries(list), lit[k]));
  const plain = [];
  for (const g of bareIron) solid(plain, g, within, [0.1, 0.09, 0.085]);
  all.add(new THREE.Mesh(mergeGeometries(plain.map(bare)), new THREE.MeshBasicMaterial({ vertexColors: true })));

  // Light for the people there: the walls have theirs already
  const lamp = new THREE.PointLight(0xff9a50, 0, 9, 1.4);
  all.add(lamp);

  let swing = 0;
  return {
    all,
    ring() { swing = 7; },
    rattle(side) { if (shaking[side]) shaking[side].left = 0.8; },
    update(time, dt, eye, open) {
      const at = plan.zone(eye), unsteady = 1 + 0.05 * Math.sin(time * 9.7) + 0.035 * Math.sin(time * 23.3) + 0.03 * Math.sin(time * 4.1);
      all.visible = true;
      for (const m of [lit.torchlit, oaken]) m.color.setScalar(unsteady);
      for (const d of Object.values(shaking)) if (d.left > 0) { // someone tries it
        d.left = Math.max(0, d.left - dt);
        d.group.position.z = d.z + d.s * 0.014 * d.left * Math.sin(d.left * 60);
        d.ring.rotation.z = 0.7 * d.left * Math.sin(d.left * 9);
      }
      for (const { f, glow, size, phase } of flicker) { f.scale.y = 1 + 0.18 * Math.sin(time * 13 + phase) + 0.08 * Math.sin(time * 31 + phase); glow.scale.setScalar(size * 0.85 * (1 + 0.06 * Math.sin(time * 11 + phase))); }
      if (at === 'belfry') { lamp.position.set(BELL.x - 3, HIGH + 3, Z); lamp.intensity = 16; lamp.distance = 14; }
      else if (at === 'stair') { lamp.position.set(eye.x, eye.y + 0.9, Z); lamp.intensity = 5 * unsteady; lamp.distance = 9; }
      else { lamp.position.set(18, 2.4, Z); lamp.distance = 5; lamp.intensity = at === 'landing' || open ? 9 * unsteady : 0; }
      if (swing > 0) { swing = Math.max(0, swing - dt); bell.rotation.x = 0.3 * Math.sin((7 - swing) * 2.6) * (swing / 7); line.position.y = HIGH + ROOF - 0.36 - Math.sin(bell.rotation.x) * REACH; }
    },
  };
}
const bare = (g) => { g.deleteAttribute('uv'); return g; };
function turned(g) { // the same piece, seen from its other side
  if (g.index) g = g.toNonIndexed();
  for (const a of Object.values(g.attributes)) for (let i = 0; i < a.count; i += 3) for (let k = 0; k < a.itemSize; k++) {
    const q = a.array, u = (i + 1) * a.itemSize + k, v = (i + 2) * a.itemSize + k;
    [q[u], q[v]] = [q[v], q[u]];
  }
  return g;
}
