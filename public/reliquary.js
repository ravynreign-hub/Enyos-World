// The rest of the Reliquary, to the east: a long roof that begins behind the belfry, and beyond the hills naves, towers and
// spires as far as anyone can see. And the people who live at its feet: a small town under the northern wall, a few houses
// by the river. Simple shapes, each corner in its final color.
import * as THREE from 'three';

const Z = -3.2, GROUND = -20;
const STONE = [0.5, 0.45, 0.4], LEAD = [0.3, 0.33, 0.38], AMBER = [1.0, 0.66, 0.28];
function rng(seed) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }

export function makeReliquary({ seen, land, sun, high, glow }) {
  const all = new THREE.Group(), r = rng(4711), pos = [], col = [], n = new THREE.Vector3(), at = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // One face, by its corners in turn. It is seen from both sides, and lit on the one that `out` points along.
  function face(corners, color, out, shade = 1) {
    n.crossVectors(ab.subVectors(corners[1], corners[0]), ac.subVectors(corners[2], corners[0])).normalize();
    if (n.dot(out) < 0) n.negate();
    const light = n.dot(sun);
    const paint = (p) => { const c = seen(color.map((v) => v * shade), light, at.copy(p)); return [c.r, c.g, c.b]; };
    for (let i = 1; i + 1 < corners.length; i++) for (const p of [corners[0], corners[i], corners[i + 1]]) { pos.push(p.x, p.y, p.z); col.push(...paint(p)); }
  }
  const lamp = (corners, much = 1, color = AMBER) => { // it shines by itself, a little dimmer far off
    for (let i = 1; i + 1 < corners.length; i++) for (const p of [corners[0], corners[i], corners[i + 1]]) { pos.push(p.x, p.y, p.z); const c = new THREE.Color().setRGB(...color.map((v) => v * much), THREE.SRGBColorSpace); col.push(c.r, c.g, c.b); }
  };
  const E = V(1, 0, 0), W = V(-1, 0, 0), N = V(0, 0, -1), S = V(0, 0, 1);
  function block(x0, x1, z0, z1, y0, y1, color, shade = 1) {
    face([V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0)], color, W, shade);
    face([V(x1, y0, z0), V(x1, y0, z1), V(x1, y1, z1), V(x1, y1, z0)], color, E, shade);
    face([V(x0, y0, z0), V(x1, y0, z0), V(x1, y1, z0), V(x0, y1, z0)], color, N, shade);
    face([V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1)], color, S, shade);
    face([V(x0, y1, z0), V(x1, y1, z0), V(x1, y1, z1), V(x0, y1, z1)], color, V(0, 1, 0), shade);
  }
  function spire(x, z, half, y0, y1, color) {
    const tip = V(x, y1, z), c = [V(x - half, y0, z - half), V(x - half, y0, z + half), V(x + half, y0, z + half), V(x + half, y0, z - half)];
    [W, S, E, N].forEach((out, i) => face([c[i], c[(i + 1) % 4], tip], color, out));
  }
  // A roof with its ridge along x (or along z), and a gable at each end
  function roof(x0, x1, z0, z1, y0, y1, alongX = true) {
    if (alongX) {
      const m = (z0 + z1) / 2;
      face([V(x0, y0, z0), V(x1, y0, z0), V(x1, y1, m), V(x0, y1, m)], LEAD, V(0, 1, -1)); face([V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, m), V(x0, y1, m)], LEAD, V(0, 1, 1));
      face([V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, m)], STONE, W); face([V(x1, y0, z0), V(x1, y0, z1), V(x1, y1, m)], STONE, E);
    } else {
      const m = (x0 + x1) / 2;
      face([V(x0, y0, z0), V(x0, y0, z1), V(m, y1, z1), V(m, y1, z0)], LEAD, V(-1, 1, 0)); face([V(x1, y0, z0), V(x1, y0, z1), V(m, y1, z1), V(m, y1, z0)], LEAD, V(1, 1, 0));
      face([V(x0, y0, z0), V(x1, y0, z0), V(m, y1, z0)], STONE, N); face([V(x0, y0, z1), V(x1, y0, z1), V(m, y1, z1)], STONE, S);
    }
  }
  function rose(x, y, z, size, much) { // a round window that faces west, with its bars of stone
    const ring = Array.from({ length: 16 }, (_, i) => V(x - 0.25, y + size * Math.sin((i * Math.PI) / 8), z + size * Math.cos((i * Math.PI) / 8)));
    lamp(ring, much);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 8, w = size * 0.022, [c, s] = [Math.cos(a), Math.sin(a)];
      lamp([V(x - 0.4, y + s * size - c * w, z + c * size + s * w), V(x - 0.4, y + s * size + c * w, z + c * size - s * w), V(x - 0.4, y - s * size + c * w, z - c * size - s * w), V(x - 0.4, y - s * size - c * w, z - c * size + s * w)], 0.42 * much, [0.62, 0.36, 0.2]);
      for (const [d, k] of [[0.3, 0.035], [0.72, 0.028], [1.0, 0.07]]) for (const from of [0, Math.PI]) { // and rings of stone
        const p = (g, t) => V(x - 0.45, y + size * g * Math.sin(t + from), z + size * g * Math.cos(t + from)), b = a + Math.PI / 8;
        lamp([p(d - k, a), p(d + k, a), p(d + k, b), p(d - k, b)], 0.42 * much, [0.62, 0.36, 0.2]);
      }
    }
  }
  const pane = (x, z, half, y0, y1, side, much) => lamp([V(x - half, y0, z), V(x + half, y0, z), V(x + half, y1 - half, z), V(x, y1 + half * 0.6, z), V(x - half, y1 - half, z)].map((p) => p.add(V(0, 0, side * 0.15))), much);

  // The long roof behind the tower: walls, windows, and half arches down both sides
  const A = 57, B = 322, half = 9, eave = 3, ridge = 14;
  block(A, B, Z - half, Z + half, GROUND - 2, eave, STONE);
  roof(A, B, Z - half - 0.5, Z + half + 0.5, eave, ridge);
  for (let x = A + 6; x < B; x += 12) for (const s of [-1, 1]) {
    const wall = Z + s * half, pier = Z + s * (half + 6);
    if (x + 6 < B) pane(x + 6, wall, 1.5, -13, 0, s, x > 200 ? 0.62 : 0.8);
    block(x - 0.8, x + 0.8, Math.min(pier, pier + s * 2), Math.max(pier, pier + s * 2), GROUND - 2, -6, STONE);
    spire(x, pier + s, 0.95, -6, -1.5, STONE);
    for (let i = 0; i < 4; i++) { // the half arch, from the pillar up to the wall
      const p = (t) => [pier + (wall - pier) * t, -8.5 + 9 * Math.sin((t * Math.PI) / 2)], [z0, y0] = p(i / 4), [z1, y1] = p((i + 1) / 4);
      face([V(x - 0.5, y0, z0), V(x + 0.5, y0, z0), V(x + 0.5, y1, z1), V(x - 0.5, y1, z1)], STONE, V(0, 1, s), 0.9);
      face([V(x - 0.5, y0, z0), V(x - 0.5, y0 - 1.3, z0), V(x - 0.5, y1 - 1.3, z1), V(x - 0.5, y1, z1)], STONE, W);
      face([V(x + 0.5, y0, z0), V(x + 0.5, y0 - 1.3, z0), V(x + 0.5, y1 - 1.3, z1), V(x + 0.5, y1, z1)], STONE, E);
    }
  }
  for (const x of [120, 200, 280]) spire(x, Z, 1.6, ridge - 1.5, ridge + 11, LEAD);

  // Beyond the hills: ranges of naves, each higher than the one before
  for (const [x, wide, tall, count, much] of [[330, 330, 46, 7, 0.95], [500, 520, 92, 8, 0.62], [690, 560, 165, 7, 0.4]]) {
    for (let i = 0; i < count; i++) {
      const z = Z - wide + ((2 * wide) / (count - 1)) * i + (r() - 0.5) * 30, w = (wide / count) * (0.5 + r() * 0.22), h = tall * (0.75 + r() * 0.4), front = x + r() * 40;
      block(front, front + 150, z - w, z + w, -60, h * 0.72, STONE, 0.85 + r() * 0.25);
      roof(front, front + 150, z - w * 1.02, z + w * 1.02, h * 0.72, h * 0.72 + w * 1.15);
      rose(front, h * 0.52, z, w * 0.4, much);
      for (let k = -3; k <= 3; k++) { // buttresses going down its face like ribs of rock
        const q = z + (k / 3) * w * 0.94;
        if (Math.abs(k) !== 0) block(front - 7, front, q - w * 0.05, q + w * 0.05, -60, h * (0.66 - 0.04 * Math.abs(k)), STONE, 1.05);
        if (Math.abs(k) === 1 || Math.abs(k) === 2) lamp([V(front - 0.3, h * 0.02, q + w * 0.12), V(front - 0.3, h * 0.02, q + w * 0.2), V(front - 0.3, h * 0.24, q + w * 0.2), V(front - 0.3, h * 0.28, q + w * 0.16), V(front - 0.3, h * 0.24, q + w * 0.12)], much * 0.8);
      }
      if (i % 2) { // a square tower at its side
        const t = w * 0.3, q = z + w + t, up = h * (1.1 + r() * 0.3);
        block(front - 4, front - 4 + t * 2, q - t, q + t, -60, up, STONE);
        spire(front - 4 + t, q, t * 1.05, up, up + t * (3 + r() * 2), LEAD);
      } else spire(front + 60, z, w * 0.14, h * 0.72 + w * 0.9, h * 0.72 + w * 2.3, LEAD);
    }
  }
  // One tower apart from the others, with a light at its top
  block(596, 624, -196, -168, -60, 212, STONE); spire(610, -182, 15, 212, 268, LEAD);
  lamp([V(595, 198, -185), V(595, 198, -179), V(595, 207, -179), V(595, 207, -185)], 1.0, [1.0, 0.82, 0.5]);

  // The town under the wall, and the houses by the river
  const lights = [], house = (x, z, w, d, h, turned) => {
    const y = Math.min(land(x - w, z - d), land(x + w, z + d), land(x - w, z + d), land(x + w, z - d)) - 0.3;
    block(x - w, x + w, z - d, z + d, y, y + h, [0.42, 0.33, 0.26]);
    const flat = LEAD.slice(); LEAD.splice(0, 3, 0.36, 0.22, 0.17); roof(x - w - 0.3, x + w + 0.3, z - d - 0.3, z + d + 0.3, y + h, y + h + Math.min(w, d) * 1.2, !turned); LEAD.splice(0, 3, ...flat);
    for (const s of [-1, 1]) for (const k of w > 2.2 ? [-0.5, 0.5] : [0]) if (r() < 0.85) lamp([V(x + k * w - 0.4, y + h * 0.35, z + s * (d + 0.06)), V(x + k * w + 0.4, y + h * 0.35, z + s * (d + 0.06)), V(x + k * w + 0.4, y + h * 0.75, z + s * (d + 0.06)), V(x + k * w - 0.4, y + h * 0.75, z + s * (d + 0.06))], 1, [1.0, 0.72, 0.34]);
    if (r() < 0.8) lamp([V(x - w - 0.06, y + h * 0.35, z - 0.4), V(x - w - 0.06, y + h * 0.35, z + 0.4), V(x - w - 0.06, y + h * 0.75, z + 0.4), V(x - w - 0.06, y + h * 0.75, z - 0.4)], 1, [1.0, 0.72, 0.34]);
    lights.push([x, y + h * 0.5, z, 5 + r() * 3]);
  };
  for (const [x, z] of [[27, -41], [34, -36], [41, -39], [30, -51], [38, -48], [46, -45], [26, -60], [35, -62], [43, -66], [66, -38], [73, -43], [80, -39], [70, -51], [78, -52], [87, -48], [66, -62], [74, -64], [83, -60], [92, -57], [54, -68], [60, -73], [49, -33]]) house(x + r() * 2, z + r() * 2, 1.7 + r() * 1.2, 1.7 + r() * 0.9, 2.3 + r() * 1.5, r() < 0.5);
  for (const [x, z] of [[33, 52], [40, 50], [47, 53], [58, 51], [66, 54]]) house(x, z, 2 + r(), 1.9, 2.6 + r(), r() < 0.5);
  block(49, 51, 55, 64, land(50, 64) + 0.2, land(50, 64) + 1.1, [0.34, 0.26, 0.2]); // the jetty
  // the market: stalls under lit awnings, and lamps on strings between poles
  const my = land(56, -52), poles = [[50, -58], [50, -46], [56, -43], [62, -46], [62, -58], [56, -61]];
  for (const [x, z] of [[53, -55], [59, -55], [54, -48], [59.5, -49]]) {
    block(x - 1.4, x + 1.4, z - 0.8, z + 0.8, my - 0.4, my + 1.0, [0.45, 0.32, 0.22]);
    lamp([V(x - 1.7, my + 2.3, z - 1.2), V(x + 1.7, my + 2.3, z - 1.2), V(x + 1.7, my + 2.8, z + 1.2), V(x - 1.7, my + 2.8, z + 1.2)], 0.8, [1.0, 0.6, 0.3]);
    lights.push([x, my + 2, z, 8]);
  }
  poles.forEach(([x, z], i) => {
    const [u, v] = poles[(i + 1) % poles.length];
    block(x - 0.1, x + 0.1, z - 0.1, z + 0.1, my - 0.5, my + 3.8, [0.2, 0.14, 0.1]);
    for (let k = 0; k < 5; k++) lights.push([x + ((u - x) * k) / 5, my + 3.6 - Math.sin((k / 5) * Math.PI) * 0.9, z + ((v - z) * k) / 5, 1.7]);
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  all.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false, side: THREE.DoubleSide })));
  if (glow) for (const big of [false, true]) { // the shine around the lamps
    const list = lights.filter((l) => (l[3] > 4) === big), dots = new THREE.BufferGeometry();
    dots.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((l) => l.slice(0, 3)), 3));
    const points = new THREE.Points(dots, new THREE.PointsMaterial({ map: glow, size: big ? 9 : 2.6, color: 0xffa24a, transparent: true, opacity: big ? 0.34 + 0.16 * (1 - high) : 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    all.add(points);
  }
  return all;
}
