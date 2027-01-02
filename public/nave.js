// What stands inside the cathedral: pillars and pointed arches on both sides of the nave, the tribune with its railing, two spiral
// stairs, the pews, and the vault. Where everything is comes from hall.js, which the server uses too. senses.js has it in words.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import hall from '/hall.js';

const { WEST, EAST, SIDE, NAVE, UP, LOFT, EDGE, PILLARS, FRONTS, PEWS, SPIRALS, RUN, STEPS } = hall;
export const SPRING = 13, RISE = 8.5, CROWN = SPRING + RISE; // the vault of the nave: where it begins, and how much higher it goes
const LUNETTE = 3.6, AISLE = 12.5, AISLE_RISE = 1.7;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function makeNave({ wall, trim, rib, gold, oakTex, wallTex, floorTex, vault, pointed }) {
  const all = new THREE.Group();
  const lists = new Map(), put = (mat, g, shadow = true) => { // everything of one material becomes one mesh
    if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    const key = shadow ? mat : mat.uuid;
    if (!lists.has(key)) lists.set(key, { mat, shadow, parts: [] });
    lists.get(key).parts.push(g);
  };
  const metres = (g) => { // the picture of the stones, by how big the stone is
    if (g.index) g = g.toNonIndexed();
    const { position: p, normal: n, uv } = g.attributes;
    for (let i = 0; i < p.count; i++) { const a = Math.abs(n.getX(i)), b = Math.abs(n.getY(i)), c = Math.abs(n.getZ(i)); uv.setXY(i, a > b && a > c ? p.getZ(i) : p.getX(i), b >= a && b >= c ? p.getZ(i) : p.getY(i)); }
    return g;
  };
  const box = (x0, x1, y0, y1, z0, z1) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const ring = (r0, r1, h, x, y, z, n = 8) => new THREE.CylinderGeometry(r1, r0, h, n).rotateY(Math.PI / n).translate(x, y + h / 2, z);
  const tube = (points, r, mat, n = points.length * 2) => put(mat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), n, r, 6), false);

  // ---- a row of arches: the stone over the pillars, from one end to the other. along: x, or z for the front of the western tribune
  function arcade({ arches, from, to, spring, top, thick, along, at }) {
    const s = new THREE.Shape(), turn = (g) => (along === 'x' ? g.translate(0, 0, at - thick / 2) : g.rotateY(-Math.PI / 2).translate(at + thick / 2, 0, 0));
    s.moveTo(from, top); s.lineTo(from, spring);
    for (const { c, hw, rise } of arches) for (let i = 0; i <= 18; i++) { const t = -1 + i / 9; s.lineTo(c + t * hw, spring + rise * pointed(t)); }
    s.lineTo(to, spring); s.lineTo(to, top);
    put(wall, turn(new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false })));
    for (const { c, hw, rise } of arches) for (const side of [-1, 1]) for (const [more, r] of [[0.05, 0.075], [0.25, 0.05]]) { // two round mouldings along its edge
      const pts = Array.from({ length: 19 }, (_, i) => { const t = -1 + i / 9, a = c + t * (hw + more), y = spring + (rise + more * 1.1) * pointed(t), b = at + side * (thick / 2); return along === 'x' ? V(a, y, b) : V(b, y, a); });
      tube(pts, r, trim, 22);
    }
  }
  // ---- a pillar: a bundle of round shafts on an eight-sided foot, with a gilded band of leaves under the arch
  function pillar(x, z, base, spring, k = 1) {
    put(trim, ring(0.6 * k, 0.56 * k, 0.26, x, base, z)); put(trim, ring(0.52 * k, 0.43 * k, 0.16, x, base + 0.26, z));
    const low = base + 0.42, high = spring - 0.5;
    put(trim, new THREE.CylinderGeometry(0.27 * k, 0.27 * k, high - low, 12).translate(x, (low + high) / 2, z));
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, r = i % 2 ? 0.075 : 0.11; put(trim, new THREE.CylinderGeometry(r * k, r * k, high - low, 7).translate(x + 0.29 * k * Math.cos(a), (low + high) / 2, z + 0.29 * k * Math.sin(a))); }
    put(gold, new THREE.TorusGeometry(0.38 * k, 0.04, 6, 18).rotateX(Math.PI / 2).translate(x, high, z), false);
    put(trim, ring(0.34 * k, 0.56 * k, 0.36, x, high + 0.02, z));
    for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; put(gold, new THREE.SphereGeometry(0.07 * k, 6, 5).scale(1, 1.9, 0.6).rotateY(-a + Math.PI / 2).translate(x + 0.46 * k * Math.cos(a), high + 0.2, z + 0.46 * k * Math.sin(a)), false); }
    put(trim, ring(0.6 * k, 0.6 * k, 0.12, x, spring - 0.12, z));
  }
  const MID = PILLARS.slice(1).map((x) => x - 2.5), ends = [{ c: (WEST + PILLARS[0]) / 2, hw: 0.72, rise: 0.9 }, { c: (EAST + PILLARS[9]) / 2, hw: 0.72, rise: 0.9 }];
  for (const s of [-1, 1]) {
    const z = s * NAVE, row = (rise) => [ends[0], ...MID.map((c) => ({ c, hw: 2.02, rise })), ends[1]];
    arcade({ arches: row(1.9), from: WEST, to: EAST, spring: 3.1, top: UP - 0.3, thick: 0.72, along: 'x', at: z });
    arcade({ arches: row(2.3), from: WEST, to: EAST, spring: 9.6, top: SPRING + LUNETTE + 0.5, thick: 0.66, along: 'x', at: z });
    for (const x of PILLARS) {
      pillar(x, z, 0, 3.1); pillar(x, z, UP, 9.6, 0.86);
      // a slim shaft climbs on from there to the vault
      put(trim, new THREE.CylinderGeometry(0.13, 0.13, SPRING - 9.7, 8).translate(x, (SPRING + 9.7) / 2, z - s * 0.36));
      put(trim, new THREE.ConeGeometry(0.2, 0.5, 8).rotateX(Math.PI).translate(x, 9.5, z - s * 0.36)); put(gold, ring(0.14, 0.3, 0.34, x, SPRING - 0.3, z - s * 0.36), false);
    }
    for (const x of [WEST + 0.1, EAST - 0.1]) { put(trim, new THREE.CylinderGeometry(0.26, 0.26, 3.1, 10).translate(x, 1.55, z)); put(trim, new THREE.CylinderGeometry(0.24, 0.24, 4, 10).translate(x, UP + 2, z)); }
    put(trim, box(WEST, EAST, SPRING - 0.24, SPRING - 0.04, z - 0.36 - 0.06, z + 0.36 + 0.06));
  }
  arcade({ arches: [-10, -5, 0, 5, 10].map((c) => ({ c, hw: 2.02, rise: 1.9 })), from: -NAVE, to: NAVE, spring: 3.1, top: UP - 0.3, thick: 0.72, along: 'z', at: LOFT });
  for (const z of FRONTS) pillar(LOFT, z, 0, 3.1);

  // ---- the floor of the tribune, with a moulding along its edge and beams under it
  const slab = (x0, x1, z0, z1) => { put(wall, metres(box(x0, x1, UP - 0.34, UP - 0.02, z0, z1))); const top = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, UP, (z0 + z1) / 2); put(paving, metres(top)); };
  const paving = new THREE.MeshStandardMaterial({ map: Object.assign(floorTex.clone(), { needsUpdate: true }), roughness: 0.85 }); paving.map.repeat.set(0.25, 0.25); paving.color.setScalar(1.9);
  for (const s of [-1, 1]) {
    slab(WEST, EDGE, Math.min(s * (NAVE - 0.5), s * SIDE), Math.max(s * (NAVE - 0.5), s * SIDE));
    put(trim, box(LOFT, EAST, UP - 0.3, UP + 0.04, Math.min(s * (NAVE - 0.56), s * (NAVE - 0.3)), Math.max(s * (NAVE - 0.56), s * (NAVE - 0.3))));
    for (const x of PILLARS) if (x < EDGE) put(trim, box(x - 0.16, x + 0.16, UP - 0.62, UP - 0.34, Math.min(s * NAVE, s * SIDE), Math.max(s * NAVE, s * SIDE)));
    const p = SPIRALS.find((q) => q.z * s > 0), wide = SIDE - Math.abs(p.z), far = p.x - wide / Math.tan(hall.GATE);
    put(trim, box(EDGE - 0.1, EDGE + 0.08, UP - 0.4, UP + 0.03, Math.min(s * NAVE, p.z), Math.max(s * NAVE, p.z)));
    // the landing: from the post to the floor of the tribune and to the wall, where the steps end
    const plate = new THREE.Shape([[p.x, p.z], [EDGE - 0.02, p.z], [EDGE - 0.02, s * SIDE], [far, s * SIDE]].map(([x, z]) => new THREE.Vector2(x, -z)));
    put(wall, metres(new THREE.ExtrudeGeometry(plate, { depth: 0.24, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, UP - 0.26, 0)));
    put(paving, metres(new THREE.ShapeGeometry(plate).rotateX(-Math.PI / 2).translate(0, UP, 0)));
    put(trim, box(EDGE, p.x, UP - 0.34, UP + 0.03, p.z - 0.07, p.z + 0.07));
    { const l = Math.hypot(p.x - far, wide); put(trim, new THREE.BoxGeometry(l, 0.3, 0.1).rotateY(Math.atan2(s * wide, p.x - far)).translate((p.x + far) / 2, UP - 0.145, (p.z + s * SIDE) / 2)); }
    put(trim, box(WEST, EDGE, UP - 0.5, UP, s * SIDE - 0.14, s * SIDE + 0.5)); // where it crosses the windows
  }
  slab(WEST, LOFT + 0.5, 0.5 - NAVE, NAVE - 0.5);
  put(trim, box(LOFT + 0.3, LOFT + 0.56, UP - 0.3, UP + 0.04, 0.5 - NAVE, NAVE - 0.5));
  for (const z of FRONTS) put(trim, box(WEST, LOFT, UP - 0.62, UP - 0.34, z - 0.16, z + 0.16));
  put(trim, box(WEST - 0.5, WEST + 0.14, UP - 0.5, UP, 0.5 - NAVE, NAVE - 0.5));

  // ---- its railing: small pointed arches of stone in a row, under a broad rail
  const pane = new THREE.Shape([[0, 0], [0.5, 0], [0.5, 0.86], [0, 0.86]].map(([a, b]) => new THREE.Vector2(a, b))), hole = new THREE.Path();
  hole.moveTo(0.07, 0.1); hole.lineTo(0.07, 0.52); for (let i = 1; i < 10; i++) { const t = -1 + i / 5; hole.lineTo(0.25 + t * 0.18, 0.52 + 0.25 * pointed(t)); } hole.lineTo(0.43, 0.52); hole.lineTo(0.43, 0.1);
  pane.holes.push(hole);
  const small = new THREE.ExtrudeGeometry(pane, { depth: 0.09, bevelEnabled: false }).translate(0, 0.05, -0.045), places = [];
  const railing = (a, b, at, along) => { // from a to b
    const n = Math.round((b - a) / 0.5), k = (b - a) / n / 0.5;
    for (let i = 0; i < n; i++) places.push(new THREE.Matrix4().compose(along === 'x' ? V(a + i * 0.5 * k, UP, at) : V(at, UP, a + i * 0.5 * k), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), along === 'x' ? 0 : -Math.PI / 2), V(k, 1, 1)));
    const bar = (y0, y1, w) => put(trim, along === 'x' ? box(a, b, UP + y0, UP + y1, at - w, at + w) : box(at - w, at + w, UP + y0, UP + y1, a, b));
    bar(0, 0.08, 0.1); bar(0.9, 1.02, 0.12);
  };
  for (const s of [-1, 1]) {
    const line = s * (NAVE - 0.2);
    railing(LOFT, EDGE + 0.1, line, 'x');
    const end = SPIRALS.find((q) => q.z * s > 0).z;
    railing(Math.min(s * (NAVE - 0.2), end), Math.max(s * (NAVE - 0.2), end), EDGE, 'z'); // toward the stair
    railing(EDGE, SPIRALS[0].x - 0.1, end, 'x'); // and along the landing, over the foot of the stair
    for (const x of [LOFT, ...PILLARS.slice(2), EDGE]) { put(trim, box(x - 0.11, x + 0.11, UP, UP + 1.08, line - 0.11, line + 0.11)); put(gold, new THREE.SphereGeometry(0.1, 10, 8).translate(x, UP + 1.17, line), false); }
    put(trim, box(EDGE - 0.1, EDGE + 0.1, UP, UP + 1.08, end - 0.1, end + 0.1)); put(gold, new THREE.SphereGeometry(0.1, 10, 8).translate(EDGE, UP + 1.17, end), false);
  }
  railing(0.2 - NAVE, NAVE - 0.2, LOFT + 0.2, 'z');
  for (const z of FRONTS) { put(trim, box(LOFT + 0.09, LOFT + 0.31, UP, UP + 1.08, z - 0.11, z + 0.11)); put(gold, new THREE.SphereGeometry(0.1, 10, 8).translate(LOFT + 0.2, UP + 1.17, z), false); }
  const row = new THREE.InstancedMesh(small, trim, places.length);
  places.forEach((m, i) => row.setMatrixAt(i, m)); row.castShadow = row.receiveShadow = true; row.frustumCulled = false;
  all.add(row);

  // ---- the spiral stairs: treads of oak on black iron, around a post, up to the landing
  const oak = new THREE.MeshStandardMaterial({ map: oakTex, color: 0xb8cfc4, roughness: 0.85 }), iron = new THREE.MeshStandardMaterial({ color: 0x35302d, roughness: 0.5, metalness: 0.55 });
  for (const p of SPIRALS) {
    put(iron, new THREE.CylinderGeometry(0.11, 0.11, UP + 1.3, 12).translate(p.x, (UP + 1.3) / 2, p.z)); put(gold, new THREE.SphereGeometry(0.17, 12, 10).translate(p.x, UP + 1.42, p.z), false); put(iron, ring(0.3, 0.2, 0.2, p.x, 0, p.z, 12));
    const edge = [], lower = [];
    for (let i = 0; i < STEPS - 1; i++) {
      const a = (i / STEPS) * RUN, b = ((i + 1.12) / STEPS) * RUN, y = ((i + 1) / STEPS) * UP, s = new THREE.Shape();
      const at = (t, r) => { const [x, z] = hall.onSpiral(p, t, r); return [x, -z]; };
      s.moveTo(...at(a, 0.08)); for (let k = 0; k <= 3; k++) s.lineTo(...at(a + ((b - a) * k) / 3, 1.62)); s.lineTo(...at(b, 0.08));
      const tread = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y - 0.05, 0), { uv, position: q } = tread.attributes;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, 0.02 + 0.13 * ((Math.atan2(q.getZ(k) - p.z, q.getX(k) - p.x) + 9) % 1), Math.hypot(q.getX(k) - p.x, q.getZ(k) - p.z) / 2);
      put(oak, tread);
      const m = (a + b) / 2, riser = new THREE.BoxGeometry(1.5, 0.12, 0.03).translate(0.86, 0, 0), [dx, dz] = hall.onSpiral(p, a + 0.02, 1);
      put(iron, riser.rotateY(-Math.atan2(dz - p.z, dx - p.x)).translate(p.x, y - 0.11, p.z));
      const [bx, bz] = hall.onSpiral(p, m, 1.58);
      const gate = a < 0.62; // open at the foot
      if (!gate) { put(iron, new THREE.CylinderGeometry(0.017, 0.017, 0.98, 6).translate(bx, y + 0.49, bz)); if (i % 3 === 0) put(gold, new THREE.SphereGeometry(0.04, 8, 6).translate(bx, y + 0.5, bz), false); edge.push(V(bx, y + 0.98, bz)); }
      lower.push(V(...[hall.onSpiral(p, m, 1.6)].flatMap(([x, z]) => [x, y - 0.1, z])));
    }
    { // the last piece of the rail goes from the steps straight to the wall, along the edge of the landing
      const wide = SIDE - Math.abs(p.z), most = wide / Math.sin(hall.GATE), at = (r) => hall.onSpiral(p, RUN, r), [ax, az] = at(1.6), [bx, bz] = at(most);
      tube([V(ax, UP + 0.98, az), V((ax + bx) / 2, UP + 0.98, (az + bz) / 2), V(bx, UP + 0.98, bz)], 0.035, iron, 6);
      for (let r = 1.6; r < most; r += 0.2) { const [x, z] = at(r); put(iron, new THREE.CylinderGeometry(0.017, 0.017, 0.98, 6).translate(x, UP + 0.49, z)); }
      edge.push(V(ax, UP + 0.98, az));
    }
    tube(edge, 0.035, iron, 60); tube(lower, 0.05, iron, 60);
    for (const e of [edge[0], edge[edge.length - 1]]) { put(iron, new THREE.CylinderGeometry(0.035, 0.035, 1.1, 8).translate(e.x, e.y - 0.5, e.z)); put(gold, new THREE.SphereGeometry(0.08, 10, 8).translate(e.x, e.y + 0.09, e.z), false); }
  }

  // ---- the pews: a seat and a leaning back of oak, and ends carved into a pointed arch
  const board = (w, h, d, n) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), { uv, position: q } = g.attributes; for (let i = 0; i < uv.count; i++) uv.setXY(i, (n + 0.12 + 0.76 * Math.min(1, Math.max(0, q.getY(i) / Math.max(h, 0.05) + 0.5 + q.getX(i) * 0.2))) / 6, q.getZ(i) / 2.4); return g; }; // the grain runs along it
  const side = new THREE.Shape(); // one end, seen from the side: toward +x is the front
  side.moveTo(-0.34, 0); side.lineTo(0.3, 0); side.lineTo(0.3, 0.1); side.lineTo(0.25, 0.16); side.lineTo(0.25, 0.52); side.quadraticCurveTo(0.27, 0.66, 0.12, 0.7); side.quadraticCurveTo(-0.02, 0.74, -0.05, 0.86);
  for (let i = 0; i <= 10; i++) { const t = 1 - i / 5; side.lineTo(-0.2 + 0.15 * t, 0.86 + 0.26 * pointed(t)); }
  side.lineTo(-0.34, 0.16); side.closePath();
  const cut = new THREE.Path(); cut.moveTo(-0.2, 0.2); cut.lineTo(0.14, 0.2); cut.lineTo(0.14, 0.36); for (let i = 1; i < 8; i++) { const t = 1 - i / 4; cut.lineTo(-0.03 + 0.17 * t, 0.36 + 0.2 * pointed(t)); } cut.lineTo(-0.2, 0.36); cut.closePath();
  for (const { x, a, b } of PEWS) {
    const mid = (a + b) / 2, long = b - a - 0.08;
    put(oak, board(0.44, 0.05, long, 1).translate(x + 0.0, 0.43, mid));
    put(oak, board(0.045, 0.52, long, 3).rotateZ(0.16).translate(x - 0.235, 0.73, mid)); put(oak, board(0.09, 0.06, long, 2).translate(x - 0.285, 1.0, mid));
    put(oak, board(0.04, 0.3, long, 4).translate(x + 0.12, 0.27, mid)); put(oak, board(0.2, 0.03, long, 5).translate(x - 0.36, 0.72, mid)); // the shelf for a book, on the back of it
    for (const z of [a + 0.04, mid, b - 0.04]) {
      const outer = z !== mid, s = side.clone(); if (outer) s.holes = [];
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.075, bevelEnabled: false }).translate(0, 0, -0.0375), { uv, position: q } = g.attributes;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (2.1 + (q.getX(i) + 0.34) * 1.2) / 6, q.getY(i) / 1.6);
      put(oak, g.scale(1, outer ? 1 : 0.8, 1).translate(x, 0, z));
      if (outer) for (const face of [-1, 1]) { // a small blind arch carved into it
        const pts = cut.getPoints().map((q) => V(x + q.x, q.y, z + face * 0.04)); pts.push(pts[0].clone());
        for (let i = 1; i < pts.length; i++) { const l = pts[i].distanceTo(pts[i - 1]); if (l < 0.005) continue; const g2 = new THREE.BoxGeometry(l + 0.01, 0.018, 0.014).rotateZ(Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x)).translate((pts[i].x + pts[i - 1].x) / 2, (pts[i].y + pts[i - 1].y) / 2, pts[i].z); put(dark, g2, false); }
      }
    }
  }

  // ---- the vault of the nave: one long pointed barrel, with a smaller one cutting into it over every arch
  const over = (x, z) => { const u = ((((x + 2.5) % 5) + 5) % 5) / 2.5 - 1; return SPRING + Math.max(RISE * pointed(Math.min(1, Math.abs(z) / NAVE)), LUNETTE * pointed(u)); };
  const low = (x, z) => { const u = ((((x + 2.5) % 5) + 5) % 5) / 2.5 - 1, v = (Math.abs(z) - NAVE) / ((SIDE - NAVE) / 2) - 1; return AISLE + AISLE_RISE * Math.max(pointed(u), pointed(Math.max(-1, Math.min(1, v)))); };
  const sheet = (z0, z1, nx, nz, h) => {
    const g = new THREE.PlaneGeometry(EAST - WEST, z1 - z0, nx, nz).rotateX(Math.PI / 2).translate((WEST + EAST) / 2, 0, (z0 + z1) / 2), { position: q, uv } = g.attributes;
    for (let i = 0; i < q.count; i++) { q.setY(i, h(q.getX(i), q.getZ(i))); uv.setXY(i, q.getX(i) / 5, q.getZ(i) / 5); }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, vault); m.receiveShadow = true; all.add(m);
  };
  sheet(-NAVE, NAVE, 200, 110, over); sheet(-SIDE, -NAVE, 120, 14, low); sheet(NAVE, SIDE, 120, 14, low);
  const R = 1.7, unpointed = (p) => 1 - R + Math.sqrt(Math.max(0, R * R - p * p * (2 * R - 1))); // where the barrel is as high as that
  for (const x of PILLARS) {
    tube(Array.from({ length: 33 }, (_, i) => { const t = -1 + i / 16; return V(x, SPRING + RISE * pointed(t) - 0.06, t * NAVE); }), 0.17, rib, 64);
    put(gold, new THREE.IcosahedronGeometry(0.3, 1).translate(x, CROWN - 0.14, 0), false);
    for (const s of [-1, 1]) tube(Array.from({ length: 13 }, (_, i) => { const t = -1 + i / 6; return V(x, AISLE + AISLE_RISE * pointed(t) - 0.04, s * ((NAVE + SIDE) / 2 + (t * (SIDE - NAVE)) / 2)); }), 0.1, rib, 20);
  }
  tube([V(WEST, CROWN - 0.05, 0), V(-20, CROWN - 0.05, 0), V(0, CROWN - 0.05, 0), V(EAST, CROWN - 0.05, 0)], 0.13, rib, 8);
  for (const c of MID) for (const s of [-1, 1]) {
    const groin = Array.from({ length: 21 }, (_, i) => { const u = -1 + i / 10, y = LUNETTE * pointed(u); return V(c + u * 2.5, SPRING + y - 0.03, s * NAVE * unpointed(y / RISE)); });
    tube(groin, 0.11, rib, 40);
    tube(Array.from({ length: 21 }, (_, i) => { const u = -1 + i / 10; return V(c + u * 2.5, SPRING + LUNETTE * pointed(u) - 0.05, s * (NAVE - 0.36)); }), 0.1, rib, 30);
    const top = groin[10]; tube([V(c, SPRING + LUNETTE - 0.03, s * NAVE), top.clone(), V(c, CROWN - 0.05, 0)].flatMap((p, i, q) => (i < 2 ? [p] : Array.from({ length: 12 }, (_, k) => { const t = (Math.abs(q[1].z) / NAVE) * (1 - (k + 1) / 12); return V(c, SPRING + RISE * pointed(t) - 0.04, s * t * NAVE); }))), 0.07, rib, 40); // a thin one between, up to the crown
    put(gold, new THREE.IcosahedronGeometry(0.17, 1).translate(top.x, top.y - 0.05, top.z), false);
  }

  for (const { mat, parts, shadow } of lists.values()) {
    const m = new THREE.Mesh(mergeGeometries(parts), mat);
    m.castShadow = shadow; m.receiveShadow = true;
    all.add(m);
  }
  return all;
}
const dark = new THREE.MeshStandardMaterial({ color: 0x24130a, roughness: 0.9 });
