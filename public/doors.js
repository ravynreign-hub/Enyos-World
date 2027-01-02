// The ironwork that every door here has: hinge straps with a curl at the end, nails, a ring to turn, and a keyhole under it.
// The hinges are on the left and the ring on the right, as seen from the front. x = 0 is the middle of the door, z = 0 its front.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const HOLE = new THREE.MeshBasicMaterial({ color: 0x050302 });
let metal;

// hw: half as wide as the door; straps, nails: how high; ring: how high it hangs; size: of the ring and the lock.
export function doorIron({ hw, straps, nails, ring: up, size = 1 }) {
  metal ||= new THREE.MeshStandardMaterial({ color: 0x3a3632, metalness: 0.55, roughness: 0.5 });
  const all = new THREE.Group(), iron = [], put = (g, x, y, z = 0.02) => iron.push((g.index ? g.toNonIndexed() : g).translate(x, y, z));
  for (const y of straps) {
    put(new THREE.BoxGeometry(hw * 1.53, 0.09 * size, 0.035), -hw * 0.235, y);
    put(new THREE.TorusGeometry(0.075 * size, 0.02 * size, 6, 14), hw * 0.61, y);
    put(new THREE.CylinderGeometry(0.035, 0.035, 0.22 * size, 8), -hw + 0.04, y, 0.03);
  }
  for (const y of nails) for (let i = 0; i < 6; i++) put(new THREE.SphereGeometry(0.02 * size, 6, 4), hw * (-0.835 + i * 0.334), y, 0.01);
  const x = hw * 0.67, lock = up - 0.29 * size;
  put(new THREE.CylinderGeometry(0.06 * size, 0.06 * size, 0.04, 12).rotateX(Math.PI / 2), x, up);
  put(new THREE.BoxGeometry(0.1 * size, 0.17 * size, 0.02), x, lock, 0.01);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1 * size, 0.017 * size, 8, 20).translate(0, -0.1 * size, 0), metal);
  ring.position.set(x, up, 0.06);
  all.add(new THREE.Mesh(mergeGeometries(iron), metal), ring);
  for (const g of [new THREE.CircleGeometry(0.018 * size, 10).translate(0, 0.025 * size, 0), new THREE.PlaneGeometry(0.016 * size, 0.06 * size)]) all.add(new THREE.Mesh(g.translate(x, lock, 0.022), HOLE));
  return { all, ring };
}

// The great front door of the cathedral, in the west wall of the gallery, under the middle window: two leaves of oak in a deep
// portal, with a gilded sun going down in the stone over them. x = 0 is its middle, z = 0 the outer face of the wall, and the
// room is at z = deep. PORTAL is the opening in the wall: half its width, where the arch begins, and how high it rises.
export const PORTAL = { hw: 1.5, spring: 3.55, rise: 1.6 };
export const portalOutline = (pointed, more = 0, base = 0, { hw, spring, rise } = PORTAL) => {
  const w = hw + more, pts = [new THREE.Vector2(-w, base), new THREE.Vector2(w, base)];
  for (let i = 0; i <= 20; i++) { const t = 1 - i / 10; pts.push(new THREE.Vector2(t * w, spring + ((rise * w) / hw) * pointed(t))); }
  return pts;
};
export function makeFront({ pointed, oak, stone, deep, glow }) {
  const all = new THREE.Group(), leaves = new THREE.Group(), stones = [], gold = [], put = (list, g, x = 0, y = 0, z = 0) => list.push((g.index ? g.toNonIndexed() : g).translate(x, y, z));
  const slab = (outer, inner, depth, z) => { const f = new THREE.Shape(outer); if (inner) f.holes.push(new THREE.Path(inner)); put(stones, new THREE.ExtrudeGeometry(f, { depth, bevelEnabled: false }), 0, 0, z); };
  const line = (more, y0) => portalOutline(pointed, more, y0), STEP = 0.12, IN = 0.15, ORDERS = 3, TOP = 3.3;
  slab(line(0.24), line(0, 0.01), 0.12, deep);          // around it, on the wall
  for (let k = 0; k < ORDERS; k++) {                     // the stone goes back in steps, and each step has a thin column and a round rib
    const z = deep - IN * (k + 1), edge = -STEP * k - 0.055, side = PORTAL.hw + edge;
    slab(line(0.02), line(-STEP * (k + 1), 0.01), IN, z);
    for (const s of [-1, 1]) {
      put(stones, new THREE.CylinderGeometry(0.05, 0.05, PORTAL.spring - 0.3, 12), s * side, PORTAL.spring / 2, z + IN + 0.01);
      put(stones, new THREE.CylinderGeometry(0.085, 0.052, 0.15, 12), s * side, PORTAL.spring - 0.09, z + IN + 0.01);
      put(stones, new THREE.BoxGeometry(0.17, 0.05, 0.15), s * side, PORTAL.spring, z + IN + 0.01);
      put(stones, new THREE.CylinderGeometry(0.055, 0.085, 0.14, 12), s * side, 0.2, z + IN + 0.01);
      put(stones, new THREE.BoxGeometry(0.18, 0.13, 0.16), s * side, 0.065, z + IN + 0.01);
    }
    const arc = line(edge).slice(2).map((p) => new THREE.Vector3(p.x, p.y, 0)), half = Math.floor(arc.length / 2); // in two halves, so that its point stays sharp
    for (const part of [arc.slice(0, half + 1), arc.slice(half)]) put(stones, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(part), 20, 0.05, 8), 0, 0, z + IN + 0.01);
  }
  const back = deep - IN * ORDERS, hw = PORTAL.hw - STEP * ORDERS, reach = (x) => PORTAL.spring + ((PORTAL.rise * hw) / PORTAL.hw) * pointed(x / hw);
  const field = new THREE.Shape([new THREE.Vector2(-hw - 0.05, TOP), new THREE.Vector2(hw + 0.05, TOP), ...portalOutline(pointed, -STEP * ORDERS + 0.05).slice(2)]);
  put(stones, new THREE.ExtrudeGeometry(field, { depth: 0.1, bevelEnabled: false }), 0, 0, back - 0.14); // the stone over the leaves
  put(stones, new THREE.BoxGeometry(hw * 2 + 0.1, 0.16, 0.2), 0, TOP + 0.03, back - 0.06);
  put(stones, new THREE.BoxGeometry(PORTAL.hw * 2, 0.06, deep), 0, 0.03, deep / 2);                      // the threshold
  const low = TOP + 0.11, face = back - 0.045;
  put(gold, new THREE.SphereGeometry(0.27, 24, 8, 0, Math.PI, 0, Math.PI / 2).scale(1, 1, 0.28), 0, low, face);
  for (let i = 0; i <= 12; i++) {                        // its rays, long and short in turn, as far as the arch lets them
    const a = (Math.PI * i) / 12, c = Math.cos(a), s = Math.sin(a), wide = i % 2 ? 0.022 : 0.042; let far = 0.34;
    while (far < 2 && Math.abs(c * far) < hw - 0.07 && low + s * far < reach(c * far) - 0.1) far += 0.02;
    if (i % 2) far = 0.34 + (far - 0.34) * 0.62;
    const ray = new THREE.Shape([new THREE.Vector2(0.33, -wide), new THREE.Vector2(far, 0), new THREE.Vector2(0.33, wide)]);
    put(gold, new THREE.ExtrudeGeometry(ray, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.004, bevelSegments: 1 }).rotateZ(a), 0, low + (i % 12 ? 0 : 0.045), face);
  }
  const plank = hw - 0.012;
  let ring = [];
  for (const s of [-1, 1]) {                             // two leaves, the one a mirror of the other
    const leaf = new THREE.Group(), g = new THREE.BoxGeometry(plank, TOP, 0.1), { uv, position: p } = g.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / plank + 0.5, p.getY(i) / TOP + 0.5);
    const iron = doorIron({ hw: plank / 2, straps: [0.45, 1.65, 2.85], nails: [0.2, 0.75, 1.05, 1.95, 2.25, 2.55, 3.1], ring: 1.36, size: 1.25 });
    iron.all.position.z = 0.05;
    const wood = new THREE.Mesh(g.translate(0, TOP / 2, 0), oak);
    leaf.add(wood, iron.all);
    for (const x of [-plank / 2 + 0.035, plank / 2 - 0.035]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(0.07, TOP - 0.06, 0.03).translate(x, TOP / 2, 0.06), oak); leaf.add(bar); }
    leaf.position.set((s * hw) / 2, 0.03, back - 0.1); leaf.scale.x = -s;
    ring.push(iron.ring); leaves.add(leaf);
  }
  const shut = new THREE.Mesh(new THREE.BoxGeometry(PORTAL.hw * 2 + 0.3, PORTAL.spring + PORTAL.rise + 0.2, 0.05).translate(0, (PORTAL.spring + PORTAL.rise) / 2, 0.06), new THREE.MeshBasicMaterial({ color: 0x050302 })); // no light comes through anywhere
  all.add(new THREE.Mesh(mergeGeometries(stones.map((g) => g.deleteAttribute('uv') && g)), stone), new THREE.Mesh(mergeGeometries(gold.map((g) => g.deleteAttribute('uv') && g)), new THREE.MeshStandardMaterial({ color: 0xc08c3a, metalness: 0.55, roughness: 0.42, emissive: 0x3a2206, emissiveIntensity: 0.5 })), leaves, shut);
  all.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  // A lantern on an iron arm on each side of it, and the light they throw on the stone and the oak
  const black = [], flames = [], bar = (a, b, r = 0.016) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); const m = a.clone().add(b).multiplyScalar(0.5); put(black, g, m.x, m.y, m.z); };
  const P = (x, y, z) => new THREE.Vector3(x, y, z), UP = 2.62, OFF = 2.06, FAR = deep + 0.42;
  for (const s of [-1, 1]) {
    const x = s * OFF;
    put(black, new THREE.BoxGeometry(0.11, 0.5, 0.03), x, UP + 0.33, deep + 0.015);
    bar(P(x, UP + 0.5, deep), P(x, UP + 0.5, FAR + 0.03), 0.02); bar(P(x, UP + 0.16, deep), P(x, UP + 0.5, FAR - 0.1)); bar(P(x, UP + 0.5, FAR), P(x, UP + 0.37, FAR), 0.008);
    put(black, new THREE.TorusGeometry(0.035, 0.012, 6, 12).rotateY(Math.PI / 2), x, UP + 0.54, FAR + 0.03);
    put(black, new THREE.ConeGeometry(0.15, 0.13, 6), x, UP + 0.31, FAR); put(black, new THREE.CylinderGeometry(0.12, 0.10, 0.035, 6), x, UP - 0.05, FAR); put(black, new THREE.CylinderGeometry(0.125, 0.125, 0.02, 6), x, UP + 0.245, FAR);
    for (let i = 0; i < 6; i++) { const a = (Math.PI * (i + 0.5)) / 3, q = (r, y) => P(x + Math.sin(a) * r, y, FAR + Math.cos(a) * r); bar(q(0.1, UP - 0.04), q(0.115, UP + 0.24), 0.007); }
    const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.12, 10).translate(x, UP + 0.025, FAR), new THREE.MeshStandardMaterial({ color: 0xe8d8b0, emissive: 0x8a4a16, roughness: 0.6 }));
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8).scale(1, 2.1, 1), new THREE.MeshBasicMaterial({ color: 0xffd58a, toneMapped: false }));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xff9a3c, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    flame.position.set(x, UP + 0.13, FAR); halo.position.copy(flame.position); halo.scale.setScalar(1.1);
    all.add(wax, flame, halo); flames.push({ flame, halo });
  }
  all.add(new THREE.Mesh(mergeGeometries(black.map((g) => g.deleteAttribute('uv') && g)), new THREE.MeshStandardMaterial({ color: 0x2a2624, metalness: 0.5, roughness: 0.55 })));
  const light = new THREE.PointLight(0xffa04a, 9, 0, 1.7);
  light.position.set(0, UP + 0.35, deep + 1.5);
  all.add(light);
  let left = 0;
  return { all, rattle() { left = 0.8; }, update(dt, time) { // somebody tries it: the rings turn, and the leaves hardly stir
    const f = 1 + 0.035 * Math.sin(time * 7.3) + 0.025 * Math.sin(time * 17.1);
    light.intensity = 9 * f;
    flames.forEach(({ flame, halo }, i) => { const k = 1 + 0.1 * Math.sin(time * (8.1 + i) + i * 2); flame.scale.set(1, k, 1); halo.material.opacity = 0.5 * f; });
    if (left <= 0) return;
    left = Math.max(0, left - dt);
    leaves.position.z = 0.006 * left * Math.sin(left * 60);
    for (const r of ring) r.rotation.z = 0.7 * left * Math.sin(left * 9);
  } };
}

// The back of the gallery door, as seen from the landing. Here the work shows: bars of oak hold the planks together, the nails come
// through, and beside the ring are the latch and the box of the lock. Same x as the front; z goes away from the planks, below 0.
export function doorBack({ hw, oak, ring: up }) {
  const all = new THREE.Group(), wood = [], iron = [], put = (g, x, y, z) => iron.push((g.index ? g.toNonIndexed() : g).translate(x, y, z));
  const bar = (a, b, tall, deep, n) => { // one board, with the grain along it: a strip of one plank of the picture
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]), g = new THREE.BoxGeometry(long, tall, deep), { uv, position: p } = g.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (n + 0.1 + 0.8 * (p.getY(i) / tall + 0.5)) / 6, p.getX(i) / 2.6 + 0.5);
    wood.push(g.rotateZ(Math.atan2(b[1] - a[1], b[0] - a[0])).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -deep / 2));
  };
  const side = hw - 0.05, rows = [0.38, 1.56, 2.26];
  bar([-side + 0.06, 0.44], [side * 0.42, 1.5], 0.15, 0.036, 2);  // from the hinge upward: it keeps the door from sagging
  rows.forEach((y, i) => bar([-side, y], [side, y], 0.17, 0.045, i * 2));
  for (const y of rows) for (let i = 0; i < 6; i++) for (const k of [-0.042, 0.042]) put(new THREE.CylinderGeometry(0.014, 0.018, 0.012, 6).rotateX(-Math.PI / 2), hw * (-0.835 + i * 0.334) + k * 0.6, y + k, -0.05);
  for (const t of [0.2, 0.5, 0.8]) put(new THREE.CylinderGeometry(0.014, 0.018, 0.012, 6).rotateX(-Math.PI / 2), (-side + 0.06) * (1 - t) + side * 0.42 * t, 0.44 + 1.06 * t, -0.041);
  for (const y of [0.55, 1.95]) put(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 10), -hw - 0.02, y, -0.02); // the knuckles of the hinges
  const x = hw * 0.67, lock = up - 0.33;
  put(new THREE.CylinderGeometry(0.06, 0.066, 0.03, 14).rotateX(Math.PI / 2), x, up, -0.015);
  put(new THREE.BoxGeometry(0.3, 0.2, 0.05), x + 0.02, lock, -0.025);
  put(new THREE.BoxGeometry(0.34, 0.022, 0.056), x + 0.02, lock + 0.09, -0.026); put(new THREE.BoxGeometry(0.34, 0.022, 0.056), x + 0.02, lock - 0.09, -0.026);
  for (const sx of [-0.12, 0.16]) for (const sy of [-0.05, 0.05]) put(new THREE.SphereGeometry(0.012, 6, 4), x + sx, lock + sy, -0.052);
  put(new THREE.BoxGeometry(0.46, 0.042, 0.018), hw - 0.19, up + 0.13, -0.03);  // the latch, in its two staples
  for (const sx of [0.34, 0.07]) { put(new THREE.BoxGeometry(0.026, 0.1, 0.014), hw - sx, up + 0.13, -0.046); for (const s of [-1, 1]) put(new THREE.BoxGeometry(0.026, 0.018, 0.045), hw - sx, up + 0.13 + s * 0.041, -0.023); }
  put(new THREE.BoxGeometry(0.022, 0.13, 0.014), x, up + 0.07, -0.036);         // what the ring lifts it with
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.017, 8, 20).translate(0, -0.1, 0), metal);
  ring.position.set(x, up, -0.055);
  all.add(new THREE.Mesh(mergeGeometries(wood), oak), new THREE.Mesh(mergeGeometries(iron), metal), ring);
  for (const g of [new THREE.CircleGeometry(0.016, 10).translate(0, 0.022, 0), new THREE.PlaneGeometry(0.014, 0.055)]) all.add(new THREE.Mesh(g.rotateY(Math.PI).translate(x, lock, -0.0515), HOLE));
  return { all, ring };
}
