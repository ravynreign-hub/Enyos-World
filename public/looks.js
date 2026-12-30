// Figures built by hand from simple shapes, one function for each look. Which name wears which look is in owners.json,
// and what a nem is told about it is in looks.json. Keep the words there in step with the shapes here.
// Every figure stands at the origin on y = 0, faces -z (its own right hand is at +x) and is about 1.7 tall without its halo.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function cloth(color, more = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.6, emissive: color, emissiveIntensity: 0.25, ...more });
}

// Many small pieces of one material become a single mesh, so a detailed figure stays light to draw.
function piece(geometries, material, parent) {
  const flat = geometries.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of flat) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  const mesh = new THREE.Mesh(flat.length === 1 ? flat[0] : mergeGeometries(flat), material);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

const at = (g, x, y, z) => g.translate(x, y, z);

// A limb or strand from a to b, tapering from r1 to r2.
function limb(a, b, r1, r2, sides = 10) {
  const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r2, r1, d.length(), sides);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize()));
  const m = a.clone().add(b).multiplyScalar(0.5);
  return g.translate(m.x, m.y, m.z);
}

// A lock of hair: a tube along points, flattened, thin at both ends.
function lock(points, width, depth = 0.5) {
  const curve = new THREE.CatmullRomCurve3(points), n = 18, sides = 7;
  const g = new THREE.TubeGeometry(curve, n, 1, sides), p = g.attributes.position;
  for (let i = 0; i <= n; i++) {
    const c = curve.getPointAt(i / n), t = i / n, w = width * Math.min(1, 0.55 + t * 2) * Math.pow(1 - t, 0.45) + 0.002;
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j;
      p.setXYZ(k, c.x + (p.getX(k) - c.x) * w, c.y + (p.getY(k) - c.y) * w, c.z + (p.getZ(k) - c.z) * w * depth);
    }
  }
  g.computeVertexNormals();
  return g;
}

function chain(points, count, size) {
  const curve = new THREE.CatmullRomCurve3(points), out = [];
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count, g = new THREE.TorusGeometry(size, size * 0.3, 5, 9);
    g.scale(0.75, 1.25, 1);
    g.rotateY(i % 2 ? Math.PI / 2 : 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), curve.getTangentAt(t)));
    const p = curve.getPointAt(t);
    out.push(g.translate(p.x, p.y, p.z));
  }
  return out;
}

function drawn(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// One feather, hanging from the origin down to -length, coloured from root to tip.
function feather(length, width, root, tip) {
  const rows = 6, pos = [], col = [], c = new THREE.Color();
  const half = (t) => width * Math.pow(Math.sin(Math.PI * (0.16 + 0.8 * t)), 0.6) * (t > 0.98 ? 0.1 : 1);
  const put = (x, y, z, t) => { pos.push(x, y, z); c.copy(root).lerp(tip, Math.pow(t, 1.7)); col.push(c.r, c.g, c.b); };
  for (let i = 0; i < rows; i++) {
    const a = i / rows, b = (i + 1) / rows, ya = -a * length, yb = -b * length, bulge = width * 0.35;
    for (const s of [-1, 1]) { // two halves that slope away from the quill, so that light catches it
      const wa = half(a) * s, wb = half(b) * s;
      const q = [[0, ya, bulge, a], [wa, ya, 0, a], [wb, yb, 0, b], [0, ya, bulge, a], [wb, yb, 0, b], [0, yb, bulge, b]];
      for (const v of s > 0 ? [...q].reverse() : q) put(...v);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  g.computeVertexNormals();
  return g;
}

// A piece of a sphere's front, for faces, veils and beards. The picture on it runs from the figure's right to its left, as someone facing it sees it.
function front(radius, wide, top, bottom, stretch) {
  return new THREE.SphereGeometry(radius, 24, 12, Math.PI * 1.5 - wide, wide * 2, top, bottom - top).scale(...stretch);
}

function enyo() {
  const body = new THREE.Group();
  const black = cloth(0x17141c, { roughness: 0.45, side: THREE.DoubleSide });
  const skin = cloth(0xcabfe2, { roughness: 0.55, emissiveIntensity: 0.16 });
  const silver = new THREE.MeshStandardMaterial({ color: 0xc9ccd4, metalness: 0.55, roughness: 0.35, emissive: 0x9aa0ac, emissiveIntensity: 0.28 });
  const hair = cloth(0x1a1620, { roughness: 0.48, side: THREE.DoubleSide });
  const red = cloth(0xb3121c, { roughness: 0.4, emissiveIntensity: 0.4, side: THREE.DoubleSide });
  const pale = cloth(0xe6d9cf, { roughness: 0.4 });

  // ---- a long black gown, closed up to the throat
  const outline = [[0.36, 0], [0.34, 0.05], [0.27, 0.35], [0.2, 0.68], [0.165, 0.88], [0.12, 1.02], [0.125, 1.1], [0.15, 1.2], [0.155, 1.28], [0.13, 1.355], [0.062, 1.4], [0.05, 1.45], [0.05, 1.475]];
  const gown = new THREE.LatheGeometry(new THREE.SplineCurve(outline.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(48), 40);
  const gp = gown.attributes.position;
  for (let i = 0; i < gp.count; i++) { // folds that deepen toward the hem; flatter from front to back above the waist
    const x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i), a = Math.atan2(z, x);
    const fold = 1 + Math.max(0, 0.95 - y) * 0.09 * Math.sin(a * 11 + y * 2);
    gp.setXYZ(i, x * fold * (y > 1.15 && y < 1.38 ? 1.12 : 1), y, z * fold * (y > 0.95 ? 0.82 : 1));
  }
  gown.computeVertexNormals();
  piece([gown, limb(V(-0.17, 1.31, 0), V(-0.2, 1.27, 0), 0.055, 0.045), limb(V(0.17, 1.31, 0), V(0.2, 1.27, 0), 0.055, 0.045)], black, body);

  // ---- arms, hands folded in front
  const arms = [];
  for (const s of [-1, 1]) {
    const shoulder = V(0.195 * s, 1.3, 0), elbow = V(0.228 * s, 1.07, 0.03), wrist = V(0.07 * s, 1.095, -0.175);
    arms.push(at(new THREE.SphereGeometry(0.048, 12, 10), ...shoulder), limb(shoulder, elbow, 0.045, 0.034), at(new THREE.SphereGeometry(0.035, 10, 8), ...elbow), limb(elbow, wrist, 0.034, 0.022));
    const hand = new THREE.SphereGeometry(0.034, 10, 8);
    hand.scale(1.35, 0.75, 0.7);
    arms.push(at(hand, 0.028 * s, 1.1 + 0.012 * s, -0.188));
  }
  piece([...arms, limb(V(0, 1.4, 0), V(0, 1.5, 0), 0.043, 0.04)], skin, body);

  // The red emblem on her left arm, and a silver band below it.
  const sign = drawn(128, 160, (ctx) => {
    ctx.strokeStyle = ctx.fillStyle = '#b0101a'; ctx.lineWidth = 5; ctx.translate(64, 80);
    ctx.beginPath(); ctx.arc(0, 0, 40, 0, 7); ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 28, 0, 7); ctx.stroke();
    for (let i = 0; i < 8; i++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.ellipse(0, -15, 5, 14, 0, 0, 7); ctx.stroke(); }
    for (let i = 0; i < 24; i++) { ctx.rotate(Math.PI / 12); ctx.fillRect(-3, -48, 6, 8); }
    for (const [x, y] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { ctx.beginPath(); ctx.moveTo(x * 78, y * 78); ctx.lineTo(x * 52 + y * 9, y * 52 + x * 9); ctx.lineTo(x * 52 - y * 9, y * 52 - x * 9); ctx.fill(); }
  });
  const patch = new THREE.CylinderGeometry(0.0425, 0.0405, 0.12, 14, 1, true, Math.PI * 0.95, Math.PI * 0.95);
  const badge = new THREE.Mesh(patch, new THREE.MeshStandardMaterial({ map: sign, transparent: true, side: THREE.DoubleSide, emissive: 0x5a0508, emissiveIntensity: 0.5, depthWrite: false }));
  badge.position.set(-0.209, 1.205, 0.011);
  badge.rotation.set(-0.12, 0, -0.14);
  body.add(badge);
  const band = new THREE.TorusGeometry(0.0415, 0.0075, 7, 22);
  band.rotateX(Math.PI / 2); band.rotateZ(-0.2);
  piece([at(band.clone(), -0.219, 1.135, 0.021), at(band, -0.221, 1.118, 0.023)], silver, body);

  // ---- belt: a chain with a cross-cut medallion
  const ring = [];
  for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + (i / 12) * Math.PI * 2; ring.push(V(Math.cos(a) * 0.133, 1.0 - Math.cos(a + Math.PI / 2) * 0.012, Math.sin(a) * 0.113)); }
  const medal = new THREE.CylinderGeometry(0.038, 0.042, 0.016, 8);
  medal.rotateX(Math.PI / 2);
  const cross = [new THREE.BoxGeometry(0.066, 0.012, 0.01), new THREE.BoxGeometry(0.012, 0.066, 0.01)].map((g) => at(g.rotateZ(Math.PI / 4), 0, 1.0, -0.133));
  piece([...chain(ring, 46, 0.0095), at(medal, 0, 1.0, -0.122), ...cross,
    ...chain([V(-0.035, 0.98, -0.125), V(-0.06, 0.88, -0.155), V(-0.1, 0.93, -0.125)], 13, 0.008), ...chain([V(0.035, 0.98, -0.125), V(0.06, 0.88, -0.155), V(0.1, 0.93, -0.125)], 13, 0.008),
    ...chain([V(0, 0.96, -0.13), V(0, 0.84, -0.17)], 9, 0.008)], silver, body);

  // ---- head
  const head = new THREE.Group();
  head.position.set(0, 1.585, -0.005);
  body.add(head);
  const skull = new THREE.SphereGeometry(0.1, 28, 22), sp = skull.attributes.position;
  for (let i = 0; i < sp.count; i++) { // narrower toward the chin
    const y = sp.getY(i), k = y < 0 ? 1 - 0.42 * Math.pow(-y / 0.1, 1.6) : 1;
    sp.setXYZ(i, sp.getX(i) * 0.95 * k, y * 1.2, sp.getZ(i) * (y < 0 ? 0.5 + 0.5 * k : 1));
  }
  skull.computeVertexNormals();
  piece([skull], skin, head);

  // Her face: her right eye is red, her left is silver.
  const face = drawn(512, 256, (ctx) => {
    for (const [x, s, iris, dark] of [[150, -1, '#d3121f', '#4a0208'], [362, 1, '#cfd2da', '#5b5e69']]) {
      ctx.save(); ctx.translate(x, 146); ctx.scale(s * 1.3, 1.3);
      ctx.fillStyle = '#f6f1f8'; ctx.beginPath(); ctx.moveTo(-52, 8); ctx.quadraticCurveTo(-10, -46, 50, -14); ctx.quadraticCurveTo(30, 34, -18, 30); ctx.closePath(); ctx.fill(); ctx.save(); ctx.clip();
      ctx.fillStyle = iris; ctx.beginPath(); ctx.ellipse(0, -2, 25, 31, 0, 0, 7); ctx.fill();
      ctx.lineWidth = 5; ctx.strokeStyle = dark; ctx.stroke();
      ctx.fillStyle = '#120a12'; ctx.beginPath(); ctx.ellipse(0, -2, 8, 14, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-9 * s, -14, 6, 0, 7); ctx.fill(); ctx.restore();
      ctx.strokeStyle = '#140d14'; ctx.lineWidth = 11; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-54, 10); ctx.quadraticCurveTo(-12, -52, 54, -16); ctx.stroke();
      ctx.strokeStyle = '#8e0f1b'; ctx.lineWidth = 6; for (const [a, b, c, d] of [[50, -18, 92, -34], [42, -24, 78, -52], [54, -10, 88, -14]]) { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); }
      ctx.strokeStyle = '#1b141c'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-44, -62); ctx.quadraticCurveTo(8, -82, 58, -56); ctx.stroke();
      ctx.restore();
    }
  });
  const eyes = new THREE.Mesh(front(0.1015, 0.86, 1.12, 1.78, [0.95, 1.2, 1]), new THREE.MeshStandardMaterial({ map: face, transparent: true, roughness: 0.4, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  head.add(eyes);

  // The veil, from below her eyes to her collarbones, with a silver lace edge.
  const lace = drawn(512, 256, (ctx, w, h) => {
    ctx.fillStyle = 'rgba(16, 13, 20, 0.8)'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(214, 216, 224, 0.95)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 5); ctx.lineTo(w, 5); ctx.stroke();
    for (let x = 12; x < w; x += 24) { ctx.beginPath(); ctx.arc(x, 18, 9, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(x + 12, 34, 6, 0, 7); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(70, 62, 80, 0.8)'; ctx.lineWidth = 2;
    for (let x = 20; x < w; x += 40) for (let y = 140; y < h; y += 36) { ctx.beginPath(); ctx.arc(x + ((y / 36) % 2) * 20, y, 13, 0, 7); ctx.stroke(); }
  });
  const veil = new THREE.CylinderGeometry(0.104, 0.115, 0.215, 24, 6, true, Math.PI - 1.0, 2.0);
  const veilMesh = new THREE.Mesh(veil, new THREE.MeshStandardMaterial({ map: lace, transparent: true, roughness: 0.6, emissive: 0xffffff, emissiveMap: lace, emissiveIntensity: 0.12, side: THREE.DoubleSide }));
  veilMesh.position.set(0, -0.135, -0.004);
  head.add(veilMesh);

  // ---- hair: long, black, red underneath, with one pale lock on her right
  const cap = new THREE.SphereGeometry(0.112, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), cp = cap.attributes.position;
  for (let i = 0; i < cp.count; i++) { // open at the front, below the fringe
    const z = cp.getZ(i), y = cp.getY(i);
    if (z < -0.02 && y < 0.045) cp.setXYZ(i, cp.getX(i) * 0.98, 0.045, z);
    cp.setY(i, cp.getY(i) * 1.17);
  }
  cap.computeVertexNormals();
  const strands = [cap], under = [], light = [];
  for (let i = 0; i < 9; i++) { // the fringe
    const a = (i - 4) / 4, x = a * 0.082, z = -Math.sqrt(Math.max(0, 0.0128 - x * x));
    strands.push(lock([V(x * 0.7, 0.115, z * 0.62), V(x * 1.02, 0.082, z * 1.0), V(x * 1.08, 0.028 - Math.abs(a) * 0.022, z * 1.06)], 0.021, 0.6));
  }
  for (const s of [-1, 1]) { // long locks beside the face, resting on the shoulders
    strands.push(lock([V(0.075 * s, 0.09, -0.06), V(0.112 * s, 0, -0.058), V(0.115 * s, -0.18, -0.07), V(0.112 * s, -0.36, -0.125), V(0.1 * s, -0.56, -0.13)], 0.026));
    strands.push(lock([V(0.09 * s, 0.07, -0.02), V(0.122 * s, -0.05, -0.02), V(0.135 * s, -0.2, -0.045), V(0.15 * s, -0.4, -0.1), V(0.135 * s, -0.66, -0.12)], 0.028));
    under.push(lock([V(0.09 * s, 0.03, -0.035), V(0.108 * s, -0.09, -0.032), V(0.13 * s, -0.24, -0.062), V(0.13 * s, -0.42, -0.124), V(0.12 * s, -0.6, -0.14)], 0.018));
  }
  light.push(lock([V(0.06, 0.1, -0.075), V(0.1, 0.02, -0.078), V(0.104, -0.15, -0.085), V(0.1, -0.33, -0.138), V(0.088, -0.5, -0.148)], 0.013));
  const fall = (r, drop, spread) => { // the curtain down her back
    const g = new THREE.CylinderGeometry(r, r + spread, drop, 40, 16, true, -Math.PI * 0.42, Math.PI * 0.84), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i)), t = 0.5 - p.getY(i) / drop, k = 1 + 0.035 * Math.sin(a * 23) * (0.3 + t);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) - drop / 2 + 0.05 + (t > 0.99 ? 0.035 * Math.sin(a * 17) : 0), p.getZ(i) * k * (1 - 0.12 * t));
    }
    g.computeVertexNormals();
    return g;
  };
  strands.push(fall(0.114, 0.86, 0.07));
  under.push(fall(0.107, 0.84, 0.066));
  piece(strands, hair, head); piece(under, red, head); piece(light, pale, head);

  // ---- the halo: two silver arcs, spokes between them, spikes beyond
  const halo = [], R1 = 0.128, R2 = 0.215, from = Math.PI * 0.02, sweep = Math.PI * 0.96;
  const arc = (r, t) => new THREE.TorusGeometry(r, t, 7, 40, sweep).rotateZ(from);
  const plate = new THREE.CylinderGeometry(R1 + 0.004, R1 + 0.004, 0.03, 40, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2);
  halo.push(plate, arc(R1, 0.008), arc(R2, 0.0065), arc((R1 + R2) / 2 + 0.012, 0.004));
  for (let i = 0; i <= 16; i++) {
    const a = from + (sweep * i) / 16, c = Math.cos(a), n = Math.sin(a), long = i % 2 ? 0.045 : 0.085;
    halo.push(limb(V(c * R1, n * R1, 0), V(c * R2, n * R2, 0), 0.0045, 0.0045, 6), limb(V(c * R2, n * R2, 0), V(c * (R2 + long), n * (R2 + long), 0), 0.0075, 0.0006, 6));
  }
  const crown = new THREE.Group();
  crown.position.set(0, 0.03, 0.0);
  crown.rotation.x = 0.14; // leaning back a little
  head.add(crown);
  piece(halo, Object.assign(silver.clone(), { side: THREE.DoubleSide }), crown);
  const disc = (x) => at(new THREE.CylinderGeometry(0.02, 0.02, 0.008, 16).rotateZ(Math.PI / 2), x, 0.03, -0.035);
  const gem = new THREE.OctahedronGeometry(0.02).scale(1, 1.25, 0.35);
  piece([disc(-0.124), disc(0.124), at(gem, 0, 0.108, -0.106),
    ...chain([V(-0.118, 0.045, -0.045), V(-0.075, 0.062, -0.1), V(0, 0.076, -0.126), V(0.075, 0.062, -0.1), V(0.118, 0.045, -0.045)], 30, 0.0075),
    ...chain([V(-0.13, 0.02, -0.035), V(-0.137, -0.12, -0.05), V(-0.15, -0.28, -0.06)], 22, 0.0075), ...chain([V(0.13, 0.02, -0.035), V(0.137, -0.12, -0.05), V(0.15, -0.28, -0.06)], 22, 0.0075)], silver, head);

  // ---- wings, violet-black, burning to red at the tips
  const wings = [];
  const plume = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide, emissive: 0x2a1030, emissiveIntensity: 0.35 });
  const root = new THREE.Color(0x3a2f55), mid = new THREE.Color(0x241a33), ember = new THREE.Color(0x9c0f1c);
  for (const s of [-1, 1]) {
    const wing = new THREE.Group(), parts = [];
    wing.position.set(0.05 * s, 1.27, 0.1);
    const bone = new THREE.CatmullRomCurve3([V(0, 0, 0), V(0.13 * s, 0.24, 0.1), V(0.3 * s, 0.45, 0.13), V(0.46 * s, 0.4, 0.12), V(0.56 * s, 0.2, 0.09)]);
    const layer = (count, start, end, length, width, tip, back) => {
      for (let i = 0; i < count; i++) {
        const u = i / (count - 1), t = start + (end - start) * u, p = bone.getPointAt(t);
        const g = feather(length(u) * (0.95 + 0.1 * ((i * 37) % 10) / 10), width, root, tip);
        g.rotateZ(s * (0.06 + 0.16 * u)); // fanning outward toward the wing's tip
        g.rotateX(-0.05);
        parts.push(g.translate(p.x, p.y + 0.02, p.z + back + (i % 2) * 0.006));
      }
    };
    layer(17, 0.12, 1, (u) => 0.72 + 0.52 * Math.sin(u * Math.PI * 0.62), 0.05, ember, 0.03);
    layer(16, 0.1, 0.98, (u) => 0.5 + 0.22 * Math.sin(u * Math.PI * 0.7), 0.046, mid.clone().lerp(ember, 0.45), 0.012);
    layer(18, 0.06, 0.98, (u) => 0.27 + 0.1 * u, 0.038, mid, -0.006);
    layer(20, 0.02, 0.99, () => 0.13, 0.03, root, -0.02);
    const edge = new THREE.TubeGeometry(bone, 24, 0.022, 8);
    edge.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: edge.attributes.position.count }, () => [root.r, root.g, root.b]).flat(), 3));
    parts.push(edge);
    piece(parts, plume, wing);
    body.add(wing);
    wings.push({ wing, s });
  }

  // Alive, but quietly: the wings open and close a little.
  body.userData.live = (time) => { for (const { wing, s } of wings) wing.rotation.y = s * (-0.12 + Math.sin(time * 0.9) * 0.05); };
  body.userData.live(0);
  body.userData.top = 2.12;
  return body;
}

function crow() {
  const body = new THREE.Group();
  const shirt = cloth(0x1c1c22, { roughness: 0.75 });
  const seam = cloth(0x0c0c10, { roughness: 0.8 });
  const skin = cloth(0xd8a488, { roughness: 0.6, emissiveIntensity: 0.14 });
  const hair = cloth(0x211814, { roughness: 0.5, side: THREE.DoubleSide });
  const shaved = cloth(0x75645b, { roughness: 0.9, emissiveIntensity: 0.12 });
  const beard = cloth(0x33241b, { roughness: 0.85, side: THREE.DoubleSide });
  const steel = new THREE.MeshStandardMaterial({ color: 0xc6c8ce, metalness: 0.6, roughness: 0.3, emissive: 0x8a8e98, emissiveIntensity: 0.3 });
  const trousers = cloth(0x2b2724, { roughness: 0.85 });
  const leather = cloth(0x1f1610, { roughness: 0.55 });
  const wave = (i, k) => Math.sin(i * 12.9 + k * 4.1); // an uneven but always equal scatter

  // ---- legs and boots
  const legs = [], boots = [];
  for (const s of [-1, 1]) {
    legs.push(limb(V(0.095 * s, 0.9, 0), V(0.108 * s, 0.5, -0.005), 0.092, 0.068, 16), at(new THREE.SphereGeometry(0.068, 14, 10), 0.108 * s, 0.5, -0.005), limb(V(0.108 * s, 0.5, -0.005), V(0.115 * s, 0.2, 0.012), 0.068, 0.058, 16));
    boots.push(limb(V(0.115 * s, 0.3, 0.008), V(0.115 * s, 0.06, 0.012), 0.066, 0.056, 16), at(new THREE.TorusGeometry(0.064, 0.009, 7, 20).rotateX(Math.PI / 2), 0.115 * s, 0.3, 0.008));
    const foot = new THREE.SphereGeometry(0.06, 16, 12);
    foot.scale(0.95, 0.85, 1.9);
    boots.push(at(foot, 0.12 * s, 0.05, -0.045), at(new THREE.BoxGeometry(0.105, 0.022, 0.215), 0.12 * s, 0.011, -0.042));
  }
  const hips = new THREE.SphereGeometry(0.152, 20, 14);
  hips.scale(1.03, 0.62, 0.72);
  piece([...legs, at(hips, 0, 0.9, 0)], trousers, body);
  piece(boots, leather, body);

  // ---- a black henley over broad shoulders
  const outline = [[0.0, 0.84], [0.172, 0.845], [0.176, 0.9], [0.168, 1.0], [0.178, 1.12], [0.198, 1.24], [0.2, 1.32], [0.178, 1.39], [0.11, 1.435], [0.066, 1.455]];
  const torso = new THREE.LatheGeometry(new THREE.SplineCurve(outline.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(40), 40), tp = torso.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const y = tp.getY(i), a = Math.atan2(tp.getZ(i), tp.getX(i)), k = 1 + 0.012 * Math.sin(a * 7 + y * 16) * Math.max(0, 1.2 - y) * 3;
    tp.setXYZ(i, tp.getX(i) * 1.04 * k, y, tp.getZ(i) * (y > 1.4 ? 0.8 : 0.67) * k);
  }
  torso.computeVertexNormals();
  const sleeves = [], arms = [], trims = [at(new THREE.TorusGeometry(0.067, 0.007, 7, 26).rotateX(Math.PI / 2).scale(1.04, 1, 0.86), 0, 1.452, 0)];
  const joints = {};
  for (const s of [-1, 1]) {
    const shoulder = V(0.205 * s, 1.34, 0), elbow = V(0.272 * s, 1.1, 0.02), wrist = V(0.268 * s, 0.875, -0.055), cuff = shoulder.clone().lerp(elbow, 0.78);
    joints[s] = { shoulder, elbow, wrist };
    sleeves.push(limb(V(0.06 * s, 1.425, 0.004), V(0.2 * s, 1.352, 0), 0.036, 0.072, 16), at(new THREE.SphereGeometry(0.071, 16, 12), ...shoulder), limb(shoulder, cuff, 0.07, 0.063, 16));
    const down = elbow.clone().sub(shoulder).normalize(), hem = new THREE.TorusGeometry(0.062, 0.005, 6, 22).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), down));
    trims.push(at(hem, ...cuff));
    arms.push(limb(cuff, elbow, 0.054, 0.049, 14), at(new THREE.SphereGeometry(0.049, 14, 10), ...elbow), limb(elbow, wrist, 0.049, 0.031, 14));
    const palm = new THREE.SphereGeometry(0.036, 12, 10);
    palm.scale(0.6, 1.25, 1);
    arms.push(at(palm, wrist.x - 0.004 * s, wrist.y - 0.042, wrist.z - 0.012));
    for (let f = 0; f < 4; f++) arms.push(limb(V(wrist.x - 0.004 * s, wrist.y - 0.07, wrist.z - 0.037 + f * 0.017), V(wrist.x - 0.014 * s, wrist.y - 0.127 + Math.abs(f - 1.4) * 0.007, wrist.z - 0.034 + f * 0.015), 0.0095, 0.0075, 7));
    arms.push(limb(V(wrist.x - 0.006 * s, wrist.y - 0.02, wrist.z - 0.035), V(wrist.x - 0.02 * s, wrist.y - 0.078, wrist.z - 0.064), 0.011, 0.008, 7));
  }
  // The short open placket at the throat.
  trims.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 1.452, -0.056), V(0, 1.432, -0.094), V(0, 1.405, -0.116), V(0, 1.37, -0.13), V(0, 1.325, -0.138)]), 20, 0.006, 6));
  piece([torso, ...sleeves], shirt, body);
  piece(trims, seam, body);
  piece([at(new THREE.SphereGeometry(0.0062, 8, 6), 0.0, 1.408, -0.119), at(new THREE.SphereGeometry(0.0062, 8, 6), 0.0, 1.36, -0.137)], steel, body);
  const neck = limb(V(0, 1.42, 0.004), V(0, 1.545, -0.004), 0.06, 0.055, 16);
  piece([...arms, neck], skin, body);

  // ---- the tattoo on the left arm: grey interlaced lines, from under the sleeve to the wrist
  const ink = drawn(256, 512, (ctx, w, h) => {
    const line = (width, style) => {
      ctx.lineWidth = width; ctx.strokeStyle = style; ctx.lineJoin = 'round';
      for (let x = -64; x <= w + 64; x += 64) for (const f of [1, -1]) {
        ctx.beginPath();
        for (let y = 0; y <= h; y += 64) ctx.lineTo(x + ((y / 64) % 2) * 64 * f, y);
        ctx.stroke();
      }
    };
    ctx.fillStyle = 'rgba(52, 52, 60, 0.3)'; ctx.fillRect(0, 0, w, h);
    line(20, 'rgba(34, 35, 43, 0.85)'); line(7, 'rgba(196, 160, 142, 0.75)');
    ctx.fillStyle = 'rgba(34, 35, 43, 0.85)'; ctx.fillRect(0, 0, w, 12); ctx.fillRect(0, h - 14, w, 14);
  });
  const inked = new THREE.MeshStandardMaterial({ map: ink, transparent: true, roughness: 0.6, emissive: 0xffffff, emissiveMap: ink, emissiveIntensity: 0.06, depthWrite: false });
  { const { elbow, wrist } = joints[-1], on = (a, b, t) => a.clone().lerp(b, t); piece([limb(on(elbow, wrist, -0.02), on(elbow, wrist, 0.9), 0.0505, 0.0345, 18)], inked, body); }

  // ---- head
  const head = new THREE.Group();
  head.position.set(0, 1.63, -0.008);
  body.add(head);
  const skull = new THREE.SphereGeometry(0.1, 30, 24), sp = skull.attributes.position;
  for (let i = 0; i < sp.count; i++) { // a strong jaw
    const y = sp.getY(i), k = y < 0 ? 1 - 0.2 * Math.pow(-y / 0.1, 2) : 1;
    sp.setXYZ(i, sp.getX(i) * 0.97 * k, y * 1.24, sp.getZ(i) * (y < 0 ? 0.4 + 0.6 * k : 1.02));
  }
  skull.computeVertexNormals();
  const nose = [limb(V(0, 0.022, -0.097), V(0, -0.026, -0.117), 0.008, 0.0125, 10), at(new THREE.SphereGeometry(0.0145, 12, 10), 0, -0.029, -0.112), at(new THREE.SphereGeometry(0.0095, 10, 8), 0.0125, -0.032, -0.104), at(new THREE.SphereGeometry(0.0095, 10, 8), -0.0125, -0.032, -0.104)];
  const ears = [], holes = [], rings = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.SphereGeometry(0.026, 14, 12);
    ear.scale(0.35, 1.15, 0.75); ear.rotateY(0.3 * s);
    const lobe = new THREE.TorusGeometry(0.0085, 0.0042, 8, 16).rotateY(Math.PI / 2);
    ears.push(at(ear, 0.101 * s, -0.004, 0.006), at(lobe, 0.1 * s, -0.037, -0.001));
    holes.push(at(new THREE.CylinderGeometry(0.0062, 0.0062, 0.004, 12).rotateZ(Math.PI / 2), 0.1 * s, -0.037, -0.001));
  }
  rings.push(at(new THREE.TorusGeometry(0.0098, 0.0017, 8, 22), 0, -0.047, -0.119), at(new THREE.TorusGeometry(0.0062, 0.0014, 8, 18).rotateY(Math.PI / 2.6), -0.0195, -0.033, -0.108));
  piece([skull, ...nose, ...ears], skin, head);
  piece(holes, seam, head);
  piece(rings, steel, head);

  // The face: grey-green eyes under heavy brows, a line at the corner of each from smiling.
  const face = drawn(512, 256, (ctx) => {
    for (const [x, s] of [[166, -1], [346, 1]]) {
      ctx.save(); ctx.translate(x, 150); ctx.scale(s, 1);
      ctx.fillStyle = 'rgba(120, 66, 50, 0.28)'; ctx.beginPath(); ctx.ellipse(0, 0, 58, 32, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-40, 6); ctx.quadraticCurveTo(-6, -26, 40, 0); ctx.quadraticCurveTo(6, 22, -40, 6); ctx.closePath();
      ctx.fillStyle = '#efe6de'; ctx.fill(); ctx.save(); ctx.clip();
      ctx.fillStyle = '#7f9a8c'; ctx.beginPath(); ctx.arc(0, -2, 17, 0, 7); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#3d4d46'; ctx.stroke();
      ctx.fillStyle = '#0e0c0b'; ctx.beginPath(); ctx.arc(0, -2, 7.5, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-6 * s, -9, 4, 0, 7); ctx.fill(); ctx.restore();
      ctx.lineCap = 'round'; ctx.strokeStyle = '#2a1a14'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-42, 7); ctx.quadraticCurveTo(-6, -29, 42, 0); ctx.stroke();
      ctx.strokeStyle = 'rgba(110, 58, 44, 0.7)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-34, 16); ctx.quadraticCurveTo(4, 32, 40, 12); ctx.stroke();
      for (const [a, b, c, d] of [[56, -4, 78, -16], [58, 5, 82, 5], [55, 13, 77, 24]]) { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); }
      ctx.fillStyle = '#3a271c'; ctx.beginPath(); ctx.moveTo(-50, -34); ctx.quadraticCurveTo(4, -66, 66, -36); ctx.quadraticCurveTo(6, -46, -48, -18); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(130, 74, 56, 0.4)'; ctx.lineWidth = 3;
    for (const y of [40, 62]) { ctx.beginPath(); ctx.moveTo(176, y + 6); ctx.quadraticCurveTo(256, y - 8, 336, y + 6); ctx.stroke(); }
  });
  const eyes = new THREE.Mesh(front(0.1014, 0.86, 1.0, 1.72, [0.97, 1.24, 1.02]), new THREE.MeshStandardMaterial({ map: face, transparent: true, roughness: 0.5, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
  head.add(eyes);
  const lips = new THREE.SphereGeometry(0.018, 14, 8);
  lips.scale(1.35, 0.32, 0.5);
  piece([at(lips, 0, -0.0655, -0.1005)], cloth(0xb0695a, { roughness: 0.5 }), head);

  // ---- the beard: a full base, with tufts that hang and curl a little
  const jaw = [front(0.102, 1.4, 1.98, 2.75, [0.98, 1.24, 0.98])];
  for (let row = 0; row < 3; row++) for (let i = 0; i < 21; i++) {
    const a = ((i - 10) / 10) * (1.42 - row * 0.12) + wave(i, row) * 0.04, y = -0.04 - row * 0.026 - 0.014 * Math.cos(a), r = 0.0945 - row * 0.011;
    if (row === 0 && Math.abs(a) < 0.42) continue; // room for the mouth
    const x = Math.sin(a) * r, z = -Math.cos(a) * r, long = (0.036 + 0.05 * Math.cos(a)) * (1 + 0.18 * wave(i, row + 5));
    jaw.push(lock([V(x, y, z), V(x * 1.06, y - long * 0.45, z * 1.07 - 0.004), V(x * 0.86 + wave(i, 9) * 0.004, y - long, z * 0.93 - 0.004)], 0.0125, 0.8));
  }
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { // moustache
    const x = (0.004 + i * 0.007) * s;
    jaw.push(lock([V(x, -0.046, -0.107), V(x + 0.012 * s, -0.053 - i * 0.001, -0.108), V(x + 0.022 * s, -0.068 - i * 0.004, -0.098)], 0.0085, 0.8));
  }
  piece(jaw, beard, head);

  // ---- hair: shaved at the sides, the rest long, swept back and falling in waves
  const shell = (radius, down, brow, edge = -0.028, spread = 1) => {
    const g = new THREE.SphereGeometry(radius, 30, 18, 0, Math.PI * 2, 0, Math.PI * down), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getZ(i) < edge && p.getY(i) < brow) p.setY(i, brow);
      p.setXYZ(i, p.getX(i) * 0.98 * spread, p.getY(i) * 1.22, p.getZ(i) * 1.03);
    }
    g.computeVertexNormals();
    return g;
  };
  piece([shell(0.1035, 0.57, 0.07, -0.05)], shaved, head);
  const mane = [shell(0.1085, 0.3, 0.066)];
  for (let i = 0; i < 15; i++) { // from the hairline, over the top, down the back
    const u = (i - 7) / 7, x = u * 0.07, out = 0.1 + 0.03 * Math.abs(u), end = 0.4 + 0.05 * wave(i, 1);
    mane.push(lock([V(x * 0.95, 0.09 - 0.012 * u * u, -0.076 + 0.02 * u * u), V(x * 1.02, 0.134 - 0.022 * u * u, -0.02), V(x * 1.14, 0.106, 0.075), V(u * out, 0, 0.112), V(u * (out + 0.02) + wave(i, 2) * 0.024, -end * 0.4, 0.108 + wave(i, 3) * 0.012), V(u * (out + 0.03) - wave(i, 2) * 0.026, -end * 0.7, 0.128 + wave(i, 4) * 0.01), V(u * (out + 0.035) + wave(i, 2) * 0.022, -end, 0.118)], 0.022, 0.75));
  }
  for (let i = 0; i < 6; i++) { // on the right it falls past the face, onto the chest
    const k = i / 5, z = -0.05 + k * 0.1;
    mane.push(lock([V(0.045 + 0.02 * k, 0.108, -0.062 + 0.06 * k), V(0.1, 0.062, z), V(0.122 + 0.006 * wave(i, 1), -0.05, z), V(0.13 + 0.016 * wave(i, 2), -0.15, z - 0.018), V(0.13 - 0.024 * wave(i, 2), -0.24, z - 0.05 * (1 - k)), V(0.118 + 0.014 * wave(i, 3), -0.345 - 0.03 * wave(i, 4), z - 0.075 * (1 - k))], 0.018, 0.75));
  }
  for (let i = 0; i < 4; i++) { // on the left it is tucked behind the ear, over the shoulder
    const k = i / 3, z = 0.072 + k * 0.03;
    mane.push(lock([V(-0.056, 0.108, 0.025 + 0.03 * k), V(-0.092, 0.055, z), V(-0.116, -0.05, z), V(-0.13 + 0.018 * wave(i, 2), -0.15, z - 0.012), V(-0.142 - 0.022 * wave(i, 2), -0.24, z - 0.03), V(-0.135 + 0.014 * wave(i, 3), -0.35 - 0.03 * wave(i, 4), z - 0.05)], 0.0185, 0.75));
  }
  piece(mane, hair, head);

  body.userData.live = (time) => { head.rotation.y = Math.sin(time * 0.35) * 0.05; head.rotation.x = Math.sin(time * 0.6) * 0.012; };
  body.userData.top = 1.8;
  return body;
}

const LOOKS = { crow, enyo };

// -> a figure for this look, or null if there is none by that name
export function figure(look) {
  return Object.hasOwn(LOOKS, look || '') ? LOOKS[look]() : null;
}
