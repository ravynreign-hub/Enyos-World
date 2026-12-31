// Behind the door: a landing with two locked doors and their torches, the long stair, and the belfry with the bell.
// Its light is worked out once, for every corner of every piece, so it costs almost nothing to draw.
// Sizes that matter for walking are in tower-plan.js; senses.js tells nems the same in words: keep the three in step.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import plan from '/tower-plan.js';
import { doorIron } from './doors.js';
import { makeRoof } from './roof.js';

const { Z, HIGH, FOOT, TOP, LEFT, RIGHT, TORCHES, BELL, PANES, SLITS } = plan;
const START = 15.9, HALF = 1.6, CEIL = 3.4, IN = 1.2, OVER = 3.0; // the landing: from the wall on, half as wide, how high; the stair: half as wide, how high
const SIDE = 3.4, OUTER = 4, ROOF = 4.6, SILL = 0.95;   // the belfry: half its inside, half its outside, height of its walls, of the sills
const DEEP = -20;                                       // the ground outside
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const floorAt = plan.height;

// ---- light. Colors are how much of it falls on a spot; they are multiplied with the color of the stone.
const FIRE = [1, 0.5, 0.19], LAMPS = [[29.5, 1], [39.5, -1]].map(([x, s]) => V(x, floorAt(x) + 1.75, Z + s * (IN - 0.02)));
const FLAMES = [...TORCHES.map((p) => ({ at: V(p[0], p[1] + 0.22, p[2]), much: 9 })), ...LAMPS.map((at, i) => ({ at: at.clone().setZ(Z + (i ? -1 : 1) * (IN - 0.25)), much: 11 }))];
let SUN = V(-1, 0.36, 0.14).normalize(), HOT = 1; // where the sun is, and 1 when it is at its highest, 0 at its lowest: set for each drawing
function within(p, n) { // on the landing and the stair
  const c = [0.16, 0.11, 0.085];
  for (const x of SLITS) { // a blade of sunlight through each slit, across the steps and up the other wall
    const y = floorAt(x) + 1.95, t = (Z + IN - p.z) / (IN * 2), at = x + 0.75 * t, k = Math.max(0, 1 - Math.abs(p.x - at) / 0.42);
    if (n.z > 0.5 || n.y > 0.5) { const f = k * (n.y > 0.5 ? 1.5 : Math.max(0, 1 - Math.abs(p.y - (y - 0.55 * t)) / 1.15) * 1.6); c[0] += f * 1.25; c[1] += f * (0.42 + 0.3 * HOT); c[2] += f * (0.1 + 0.16 * HOT); }
    const d = Math.hypot(p.x - x, p.y - y, p.z - Z - IN), near = 0.5 / (0.5 + d * d); c[0] += near * 0.5; c[1] += near * (0.2 + 0.12 * HOT); c[2] += near * 0.08;
  }
  for (const { at, much } of FLAMES) {
    const d = at.clone().sub(p), r = d.length(), k = (much * (0.12 + 0.88 * Math.max(0, d.dot(n) / r))) / (0.35 + r * r);
    FIRE.forEach((v, i) => { c[i] += v * k; });
  }
  const up = V(TOP + 1.5, HIGH + 2, Z).sub(p), far = up.length(), sky = (75 * (0.35 + 0.65 * Math.max(0, up.dot(n) / far))) / (45 + far * far); // evening comes down from the top
  return [c[0] + sky * 0.75, c[1] + sky * 0.62, c[2] + sky * 0.72];
}
function openAir(p, n) { // everything outside, and the belfry
  const k = Math.max(0, n.dot(SUN)) * 2.6, w = 0.62 - 0.12 * n.x + 0.18 * n.y;
  const dim = 0.72 + 0.28 * HOT;
  return [w * 0.8 * dim + k * 1.1, w * 0.74 * dim + k * (0.42 + 0.2 * HOT), w * 0.95 * dim + k * (0.16 + 0.14 * HOT)];
}
const ARCH = { spring: 2.55, rise: 1.15 };
function belfryFloor(p) { // the low sun through the western arches
  const t = (p.x - (BELL.x - SIDE)) / -SUN.x, y = t * SUN.y, z = p.z + t * SUN.z - Z;
  const hit = PANES.west.some(([c, h]) => Math.abs(z - c) < h && y > SILL && y < ARCH.spring + ARCH.rise * (1 - Math.abs(z - c) / h)) || (Math.abs(z) < IN - 0.1 && y < 2.7 && y > 0.4);
  const c = openAir(p, V(0, 1, 0)).map((v, i) => v * [0.55, 0.62, 0.7][i]);
  return hit ? [c[0] + 1.9, c[1] + 1.0, c[2] + 0.45] : c;
}

export function makeTower({ stone, oak, pointed, sun, high }) {
  SUN = sun; HOT = high;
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

  // A sign cut into the stone over each of them, which gives it its name: a star and a leaf
  for (const [s, x, pts] of [[-1, LEFT.x, Array.from({ length: 16 }, (_, i) => { const a = (i * Math.PI) / 8, k = i % 2 ? 0.055 : 0.15; return [k * Math.sin(a), k * Math.cos(a)]; })],
    [1, RIGHT.x, [[0, 0.17], [0.05, 0.1], [0.095, 0.02], [0.085, -0.06], [0.015, -0.12], [0.012, -0.2], [-0.012, -0.2], [-0.015, -0.12], [-0.085, -0.06], [-0.095, 0.02], [-0.05, 0.1]]]]) {
    const wall = Z + s * HALF, turn = (g) => (s < 0 ? g : g.rotateY(Math.PI)).translate(x, 2.86, wall);
    solid(torchlit, turn(new THREE.CylinderGeometry(0.27, 0.27, 0.05, 24).rotateX(Math.PI / 2).translate(0, 0, 0.02)), within, [0.62, 0.58, 0.55]);
    solid(torchlit, turn(new THREE.TorusGeometry(0.27, 0.03, 6, 28).translate(0, 0, 0.045)), within, [1.4, 1.32, 1.22]);
    solid(torchlit, turn(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v))), { depth: 0.04, bevelEnabled: false }).translate(0, 0, 0.04)), within, [1.9, 1.75, 1.5]);
    if (s > 0) solid(torchlit, turn(new THREE.BoxGeometry(0.012, 0.24, 0.01).translate(0, 0, 0.082)), within, [0.5, 0.46, 0.42]);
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

  // Three narrow slits in the south wall, too deep and thin to look out of: a blade of evening light in each
  const blaze = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1, 0.5 + 0.2 * high, 0.16 + 0.2 * high, THREE.SRGBColorSpace), toneMapped: false });
  const soft = document.createElement('canvas'), brush = soft.getContext('2d');
  soft.width = 64; soft.height = 128;
  for (let i = 0; i < 64; i++) for (let k = 0; k < 128; k++) {
    const a = Math.max(0, 1 - Math.abs(i - 31.5) / 26) ** 1.5 * Math.min(1, Math.min(k, 127 - k) / 18); brush.fillStyle = `rgba(255,255,255,${a})`; brush.fillRect(i, k, 1, 1);
  }
  const stripes = new THREE.CanvasTexture(soft); stripes.userData.own = true;
  const bright = { color: blaze.color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false };
  const shaft = new THREE.MeshBasicMaterial({ ...bright, vertexColors: true, opacity: 0.2, side: THREE.DoubleSide }), stripe = new THREE.MeshBasicMaterial({ ...bright, map: stripes, opacity: 0.75 });
  for (const x of SLITS) {
    const y = floorAt(x) + 1.95, wall = Z + IN;
    const slit = new THREE.Shape([[-0.055, -0.7], [0.055, -0.7], [0.055, 0.6], [0, 0.74], [-0.055, 0.6]].map(([u, v]) => new THREE.Vector2(u, v)));
    all.add(new THREE.Mesh(new THREE.ShapeGeometry(slit).rotateY(Math.PI).translate(x, y, wall - 0.012), blaze));
    for (const k of [-1, 1]) solid(torchlit, new THREE.BoxGeometry(0.09, 1.55, 0.07).translate(x + k * 0.1, y, wall - 0.03), within, [1.5, 1.35, 1.15]);
    solid(torchlit, new THREE.BoxGeometry(0.34, 0.09, 0.12).translate(x, y - 0.8, wall - 0.05), within, [1.6, 1.4, 1.2]);
    // the light itself: a thin sheet of it from the slit to the far wall, and the bright stripe where it lands
    const far = [x + 0.75, y - 0.55, Z - IN + 0.015], ray = new THREE.BufferGeometry();
    ray.setAttribute('position', new THREE.Float32BufferAttribute([x, y - 0.68, wall, x, y + 0.7, wall, far[0], far[1] - 0.68, far[2], far[0], far[1] + 0.7, far[2]], 3));
    ray.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25], 3));
    ray.setIndex([0, 1, 2, 1, 3, 2]);
    all.add(new THREE.Mesh(ray, shaft));
    all.add(new THREE.Mesh(new THREE.PlaneGeometry(0.34, 1.7).translate(...far), stripe));
  }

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
  for (const x of [-1.42, 1.42]) beam(0.3, 0.34, SIDE * 2 + 0.4, BELL.x + x, HIGH + ROOF - 0.62, Z); // the frame that carries it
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
  solid(bronze, new THREE.CylinderGeometry(0.09, 0.11, 0.2, 8).translate(0, -0.18, 0), openAir, [0.1, 0.07, 0.035]);
  bell.add(new THREE.Mesh(mergeGeometries(bronze.map(bare)), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false })));
  bell.position.set(BELL.x, HIGH + ROOF - 0.36, Z);
  all.add(bell);
  // The words cast around its shoulder, by hand and long ago: no two letters stand quite alike, and the weather has been at them.
  // A dot is a letter that is worn away. Of the year only the feet of the figures are left (CAST in senses.js says the same).
  const band = document.createElement('canvas'), ink = band.getContext('2d', { willReadFrequently: true });
  band.width = 4096; band.height = 256;
  let seed = 77; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const cast = Array.from('MERIT HOLL.N M.DE ME  \u2726  IN THE YEAR  ####  \u2726  LATE OR LO.T I C.LL YOU HOME  \u2726  ');
  ink.font = '600 150px Georgia, serif'; ink.textBaseline = 'alphabetic';
  const wide = cast.map((c) => ink.measureText(c === '.' ? 'A' : c === '#' ? '0' : c).width + 6), fits = band.width / wide.reduce((a, b) => a + b, 0);
  let along = 0;
  cast.forEach((c, i) => {
    const mid = (along + wide[i] / 2) * fits, gap = c === '.' || c === '#';
    along += wide[i];
    if (c === ' ') return;
    ink.save();
    ink.translate(mid + (r() - 0.5) * 8, 178 + (r() - 0.5) * 14); ink.rotate((r() - 0.5) * 0.11); ink.scale(fits * (0.94 + r() * 0.1), 0.92 + r() * 0.12); ink.textAlign = 'center';
    if (gap) { ink.beginPath(); ink.rect(-60, c === '#' ? -20 - r() * 12 : -14, 120, 60); ink.clip(); } // only its foot is left
    ink.globalAlpha = gap ? 0.4 : 0.5 + r() * 0.35;
    const as = c === '.' ? 'I' : c === '#' ? '3069'[i % 4] : c;
    ink.fillStyle = '#0c0805'; ink.fillText(as, 4, 6); // the shadow under a raised letter, its worn face, and light on its upper edge
    ink.fillStyle = '#8a6a3c'; ink.fillText(as, 0, 0);
    ink.globalAlpha *= 0.5; ink.strokeStyle = '#cda868'; ink.lineWidth = 2; ink.strokeText(as, -1, -2);
    ink.restore();
  });
  // worn: wide soft patches, and countless small pits that eat into the edges
  const worn = ink.getImageData(0, 0, band.width, band.height), W = band.width, H = band.height;
  const noise = (cell) => { const n = Math.ceil(W / cell), m = Math.ceil(H / cell) + 2, g = Array.from({ length: n * m }, r); return (x, y) => { const u = x / cell, v = y / cell, a = Math.floor(u), b = Math.floor(v), f = u - a, h = v - b, at = (p, q) => g[q * n + (p % n)]; return (at(a, b) * (1 - f) + at(a + 1, b) * f) * (1 - h) + (at(a, b + 1) * (1 - f) + at(a + 1, b + 1) * f) * h; }; };
  const broad = noise(128), small = noise(16), pits = noise(5);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 4 + 3;
    if (worn.data[q]) worn.data[q] *= Math.max(0, Math.min(1, (0.55 * broad(x, y) + 0.3 * small(x, y) + 0.35 * pits(x, y) - 0.36) * 4.5));
  }
  ink.putImageData(worn, 0, 0);
  const lines = new THREE.CanvasTexture(band); lines.colorSpace = THREE.SRGBColorSpace; lines.anisotropy = 8; lines.userData.own = true;
  bell.add(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.424, 0.17, 48, 1, true).translate(0, 0.8 - 1.55, 0), new THREE.MeshBasicMaterial({ map: lines, transparent: true, depthWrite: false, fog: false })));
  // The headstock it hangs from, a block of wood with iron straps, and the wheel at its end. The rope lies in the rim of the
  // wheel and hangs down to where hands can reach
  const lever = [], rope = [], HEMP = [0.2, 0.135, 0.07], REACH = 1.0, WHEEL = 1.12;
  solid(lever, new THREE.BoxGeometry(2.5, 0.3, 0.32).translate(0, 0.02, 0), openAir, [0.13, 0.066, 0.032]);
  for (const x of [-0.42, 0.42]) solid(lever, new THREE.BoxGeometry(0.1, 0.36, 0.37).translate(x, 0.02, 0), openAir, [0.09, 0.085, 0.09]);
  solid(lever, new THREE.CylinderGeometry(0.06, 0.06, 3.0, 8).rotateZ(Math.PI / 2), openAir, [0.1, 0.095, 0.1]);
  solid(lever, new THREE.TorusGeometry(REACH - 0.02, 0.045, 6, 40).rotateY(Math.PI / 2).translate(WHEEL, 0, 0), openAir, [0.17, 0.088, 0.04]);
  for (const k of [-0.05, 0.05]) solid(lever, new THREE.TorusGeometry(REACH + 0.015, 0.018, 4, 40).rotateY(Math.PI / 2).translate(WHEEL + k, 0, 0), openAir, [0.12, 0.06, 0.03]);
  for (let i = 0; i < 4; i++) solid(lever, new THREE.BoxGeometry(0.05, REACH * 2 - 0.06, 0.07).rotateX((i * Math.PI) / 4).translate(WHEEL, 0, 0), openAir, [0.11, 0.056, 0.027]);
  bell.add(new THREE.Mesh(mergeGeometries(lever.map(bare)), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
  solid(rope, new THREE.CylinderGeometry(0.017, 0.017, 3.2, 8).translate(0, -1.6, 0), openAir, HEMP);
  solid(rope, new THREE.CylinderGeometry(0.032, 0.03, 0.5, 10).translate(0, -2.85, 0), openAir, [0.3, 0.13, 0.1]);
  solid(rope, new THREE.SphereGeometry(0.036, 10, 8).translate(0, -3.2, 0), openAir, HEMP);
  const line = new THREE.Mesh(mergeGeometries(rope.map(bare)), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  line.position.set(BELL.x + WHEEL, HIGH + ROOF - 0.36, Z + REACH);
  all.add(line);
  // Its shadow on the floor, which swings when it does
  const dim = document.createElement('canvas'), pen = dim.getContext('2d');
  dim.width = dim.height = 128;
  const fade = pen.createRadialGradient(64, 64, 18, 64, 64, 62); fade.addColorStop(0, 'rgba(8,4,10,0.75)'); fade.addColorStop(0.6, 'rgba(8,4,10,0.5)'); fade.addColorStop(1, 'rgba(8,4,10,0)');
  pen.fillStyle = fade; pen.fillRect(0, 0, 128, 128);
  const dark = new THREE.CanvasTexture(dim); dark.userData.own = true;
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: dark, transparent: true, depthWrite: false, fog: false }));
  shade.position.set(BELL.x + 0.7, HIGH + 0.012, Z);
  all.add(shade);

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
  for (const x of SLITS) box(outside, 0.16, 1.5, 0.08, x, floorAt(x) + 1.95, Z + IN + 0.3, openAir, [0.1, 0.09, 0.1]); // the slits of the stair, from outside
  const amber = makeRoof({ outside, sheet, solid, box, air: openAir, arch });
  all.add(new THREE.Mesh(mergeGeometries(amber), new THREE.MeshBasicMaterial({ color: 0xffa040, fog: false, toneMapped: false, side: THREE.DoubleSide })));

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
      if (swing > 0) { swing = Math.max(0, swing - dt); bell.rotation.x = 0.3 * Math.sin((7 - swing) * 2.6) * (swing / 7); line.position.y = HIGH + ROOF - 0.36 - Math.sin(bell.rotation.x) * REACH; shade.position.z = Z - Math.sin(bell.rotation.x) * 3.2; }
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
