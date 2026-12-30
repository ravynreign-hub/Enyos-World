// Figures built by hand from simple shapes, one function for each look. Which name wears which look is in owners.json,
// and what a nem is told about it is in looks.json. Keep the words there in step with the shapes here.
// Every figure stands at the origin on y = 0, faces -z (its own right hand is at +x) and is about 1.75 tall.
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

function drawn(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// A piece of a sphere's front, for faces, veils and beards. The picture on it runs from the figure's right to its left, as someone facing it sees it.
function front(radius, wide, top, bottom, stretch) {
  return new THREE.SphereGeometry(radius, 24, 12, Math.PI * 1.5 - wide, wide * 2, top, bottom - top).scale(...stretch);
}

// A triskele inked on a forearm: three black spirals at 120 degrees. `turn` is where around the arm its middle is
// (PI is the front); `disc` is the radius of a solid circle they grow from, if any.
function triskele(elbow, wrist, turn, [upper, lower], length, disc = 0) {
  const sign = drawn(256, 256, (ctx) => {
    ctx.translate(128, 136); ctx.strokeStyle = ctx.fillStyle = '#0a080c'; ctx.lineWidth = 11; ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.arc(0, 0, disc, 0, 7); ctx.fill();
    for (let k = 0; k < 3; k++) {
      ctx.save(); ctx.rotate((k * Math.PI * 2) / 3); ctx.beginPath(); ctx.moveTo(0, 0);
      for (let i = 0; i <= 90; i++) { const t = i / 90, a = Math.PI / 2 + t * Math.PI * 4.6, r = 47 * (1 - t * 0.94); ctx.lineTo(Math.cos(a) * r, -57 + Math.sin(a) * r); }
      ctx.stroke(); ctx.restore();
    }
  });
  const wide = Math.PI * 1.04, skin = new THREE.CylinderGeometry(upper, lower, length, 24, 1, true, turn - wide / 2, wide);
  const mark = new THREE.Mesh(skin, new THREE.MeshStandardMaterial({ map: sign, transparent: true, roughness: 0.6, side: THREE.DoubleSide, depthWrite: false }));
  mark.quaternion.setFromUnitVectors(V(0, 1, 0), elbow.clone().sub(wrist).normalize());
  mark.position.copy(elbow.clone().lerp(wrist, 0.44));
  return mark;
}

function enyo() {
  const body = new THREE.Group();
  const coat = cloth(0x1b1a20, { roughness: 0.5, side: THREE.DoubleSide });
  const seam = cloth(0x08080b, { roughness: 0.4 });
  const trousers = cloth(0x121116, { roughness: 0.7 });
  const leather = cloth(0x0d0c10, { roughness: 0.35 });
  const skin = cloth(0xcbb9cf, { roughness: 0.55, emissiveIntensity: 0.15 });
  const pewter = new THREE.MeshStandardMaterial({ color: 0x8c8e96, metalness: 0.6, roughness: 0.4, emissive: 0x5c5e66, emissiveIntensity: 0.25 });
  const hair = cloth(0x15131a, { roughness: 0.38, side: THREE.DoubleSide });
  const ember = cloth(0xa81f0e, { roughness: 0.45, emissiveIntensity: 0.32, side: THREE.DoubleSide });
  const bell = (y, middle, wide) => Math.exp(-(((y - middle) / wide) ** 2));

  // ---- slim trousers and tall boots
  const legs = [], boots = [];
  for (const s of [-1, 1]) {
    legs.push(limb(V(0.072 * s, 0.93, 0), V(0.078 * s, 0.5, -0.004), 0.078, 0.052, 16));
    boots.push(limb(V(0.078 * s, 0.54, -0.004), V(0.082 * s, 0.3, 0.012), 0.057, 0.05, 16), limb(V(0.082 * s, 0.3, 0.012), V(0.084 * s, 0.07, 0.012), 0.05, 0.036, 16));
    const foot = new THREE.SphereGeometry(0.043, 16, 12);
    foot.scale(0.9, 0.8, 2.1);
    boots.push(at(foot, 0.086 * s, 0.045, -0.04), at(new THREE.BoxGeometry(0.052, 0.04, 0.05), 0.085 * s, 0.02, 0.026), at(new THREE.BoxGeometry(0.07, 0.014, 0.15), 0.086 * s, 0.009, -0.05));
  }
  piece(legs, trousers, body);
  piece(boots, leather, body);

  // ---- a fitted black coat, buttoned to a high collar: cut close at the waist, open in front below it
  const turned = (outline, steps, ...arc) => new THREE.LatheGeometry(new THREE.SplineCurve(outline.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(steps), 48, ...arc);
  const top = turned([[0.13, 0.95], [0.107, 1.04], [0.1, 1.09], [0.112, 1.17], [0.131, 1.26], [0.137, 1.33], [0.118, 1.39], [0.066, 1.43], [0.051, 1.445], [0.05, 1.5]], 48), tp = top.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const y = tp.getY(i), z = tp.getZ(i), deep = y > 1.42 ? 0.95 : 0.76;
    tp.setXYZ(i, tp.getX(i) * 1.05, y, z * deep - (z < 0 ? 0.024 * bell(y, 1.275, 0.065) * Math.min(1, -z / 0.08) : 0));
  }
  top.computeVertexNormals();
  const skirt = turned([[0.104, 1.07], [0.128, 0.98], [0.156, 0.88], [0.178, 0.72], [0.205, 0.5]], 28, Math.PI + 0.16, Math.PI * 2 - 0.32), kp = skirt.attributes.position;
  for (let i = 0; i < kp.count; i++) {
    const x = kp.getX(i), y = kp.getY(i), z = kp.getZ(i), fold = 1 + Math.max(0, 0.95 - y) * 0.07 * Math.sin(Math.atan2(z, x) * 8);
    kp.setXYZ(i, x * 1.05 * fold, y, z * 0.84 * fold);
  }
  skirt.computeVertexNormals();
  const coats = [top, skirt], trims = [], arms = [], joints = {};
  for (const s of [-1, 1]) {
    const shoulder = V(0.172 * s, 1.365, 0), elbow = V(0.208 * s, 1.115, 0.018), wrist = V(0.212 * s, 0.885, -0.035), cuff = shoulder.clone().lerp(elbow, 0.86);
    joints[s] = { elbow, wrist };
    const cap = new THREE.SphereGeometry(0.05, 16, 12);
    cap.scale(1.05, 0.85, 1.05);
    coats.push(limb(V(0.05 * s, 1.415, 0.002), V(0.165 * s, 1.378, 0), 0.03, 0.042, 14), at(cap, ...shoulder), limb(shoulder, cuff, 0.05, 0.043, 16));
    const down = elbow.clone().sub(shoulder).normalize(), hem = new THREE.TorusGeometry(0.043, 0.005, 6, 22).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), down));
    trims.push(at(hem, ...cuff));
    trims.push(at(new THREE.TorusGeometry(0.0465, 0.0035, 6, 22).rotateY(Math.PI / 2).rotateZ(0.18 * s), 0.153 * s, 1.374, 0)); // the sharp seam at the shoulder
    arms.push(limb(cuff, elbow, 0.036, 0.034, 14), at(new THREE.SphereGeometry(0.034, 14, 10), ...elbow), limb(elbow, wrist, 0.034, 0.021, 14));
    const palm = new THREE.SphereGeometry(0.027, 12, 10);
    palm.scale(0.6, 1.35, 1);
    arms.push(at(palm, wrist.x - 0.003 * s, wrist.y - 0.036, wrist.z - 0.008));
    for (let f = 0; f < 4; f++) arms.push(limb(V(wrist.x - 0.003 * s, wrist.y - 0.062, wrist.z - 0.027 + f * 0.0125), V(wrist.x - 0.011 * s, wrist.y - 0.123 + Math.abs(f - 1.4) * 0.008, wrist.z - 0.027 + f * 0.0115), 0.0068, 0.0048, 7));
    arms.push(limb(V(wrist.x - 0.005 * s, wrist.y - 0.018, wrist.z - 0.024), V(wrist.x - 0.016 * s, wrist.y - 0.072, wrist.z - 0.046), 0.0078, 0.0052, 7));
  }
  piece(coats, coat, body);
  // The front edge, following the coat from collar to waist, with a row of small buttons.
  const face = (y) => { // how far forward the coat reaches at this height
    let z = 0;
    for (let i = 0; i < tp.count; i++) if (Math.abs(tp.getY(i) - y) < 0.012) z = Math.min(z, tp.getZ(i));
    return z;
  };
  const edge = [1.495, 1.46, 1.43, 1.4, 1.36, 1.32, 1.27, 1.22, 1.16, 1.1, 1.06].map((y) => V(0.012, y, face(y) - 0.001));
  trims.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 40, 0.0035, 6), at(new THREE.TorusGeometry(0.0505, 0.0035, 6, 26).rotateX(Math.PI / 2).scale(1.05, 1, 0.95), 0, 1.499, 0));
  piece(trims, seam, body);
  const belt = new THREE.CylinderGeometry(0.109, 0.113, 0.026, 32, 1, true).scale(1.05, 1, 0.8);
  piece([at(belt, 0, 1.065, 0)], leather, body);
  const buckle = [[0, 0.013, 0.036, 0.005], [0, -0.013, 0.036, 0.005], [-0.0165, 0, 0.005, 0.03], [0.0165, 0, 0.005, 0.03]].map(([x, y, w, h]) => at(new THREE.BoxGeometry(w, h, 0.006), x, 1.065 + y, -0.0935));
  piece([...buckle, ...[1.47, 1.4, 1.345, 1.29, 1.235, 1.18, 1.125].map((y) => at(new THREE.SphereGeometry(0.0058, 9, 7), -0.004, y, face(y) - 0.002))], pewter, body);
  piece(arms, skin, body);

  // ---- the triskele on her left forearm: three black spirals, joined in the middle
  body.add(triskele(joints[-1].elbow, joints[-1].wrist, Math.PI * 1.14, [0.0318, 0.0262], 0.098));

  // ---- head
  const neck = limb(V(0, 1.42, 0), V(0, 1.55, -0.002), 0.042, 0.039, 16);
  piece([neck], skin, body);
  const head = new THREE.Group();
  head.position.set(0, 1.628, -0.006);
  body.add(head);
  const skull = new THREE.SphereGeometry(0.092, 30, 24), sp = skull.attributes.position;
  for (let i = 0; i < sp.count; i++) { // narrower toward the chin
    const y = sp.getY(i), k = y < 0 ? 1 - 0.36 * Math.pow(-y / 0.092, 1.7) : 1;
    sp.setXYZ(i, sp.getX(i) * 0.89 * k, y * 1.24, sp.getZ(i) * (y < 0 ? 0.45 + 0.55 * k : 1));
  }
  skull.computeVertexNormals();
  piece([skull, limb(V(0, 0.01, -0.09), V(0, -0.026, -0.103), 0.004, 0.0066, 10), at(new THREE.SphereGeometry(0.0074, 12, 10), 0, -0.027, -0.0985)], skin, head);

  // Her face: her right eye is red, her left is grey, both level and calm.
  const look = drawn(512, 256, (ctx) => {
    for (const [x, s, iris, dark] of [[152, -1, '#c81e1a', '#4a0606'], [360, 1, '#8d98a8', '#3f4753']]) {
      ctx.save(); ctx.translate(x, 158); ctx.scale(s * 1.28, 1.28);
      ctx.fillStyle = 'rgba(70, 44, 70, 0.3)'; ctx.beginPath(); ctx.ellipse(4, -4, 60, 32, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-44, 8); ctx.quadraticCurveTo(-8, -34, 46, -6); ctx.quadraticCurveTo(14, 26, -44, 8); ctx.closePath();
      ctx.fillStyle = '#f1ebf0'; ctx.fill(); ctx.save(); ctx.clip();
      ctx.fillStyle = iris; ctx.beginPath(); ctx.arc(0, -3, 21, 0, 7); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = dark; ctx.stroke();
      ctx.fillStyle = '#0d090d'; ctx.beginPath(); ctx.arc(0, -3, 8.5, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-7 * s, -11, 4.5, 0, 7); ctx.fill(); ctx.restore();
      ctx.lineCap = 'round'; ctx.strokeStyle = '#0e0a0e'; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(-45, 8); ctx.quadraticCurveTo(-8, -37, 47, -7); ctx.lineTo(56, -12); ctx.stroke();
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(40, 22, 36, 0.8)'; ctx.beginPath(); ctx.moveTo(-34, 13); ctx.quadraticCurveTo(12, 28, 45, -3); ctx.stroke();
      ctx.fillStyle = '#171218'; ctx.beginPath(); ctx.moveTo(-46, -36); ctx.quadraticCurveTo(14, -58, 66, -38); ctx.quadraticCurveTo(14, -47, -46, -26); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  });
  head.add(new THREE.Mesh(front(0.0934, 0.86, 1.08, 1.76, [0.89, 1.24, 1]), new THREE.MeshStandardMaterial({ map: look, transparent: true, roughness: 0.45, emissive: 0xffffff, emissiveMap: look, emissiveIntensity: 0.28, side: THREE.DoubleSide, depthWrite: false })));
  const mouth = drawn(256, 128, (ctx) => {
    ctx.translate(128, 64);
    ctx.fillStyle = '#8f4f58'; ctx.beginPath(); ctx.moveTo(-66, 0); ctx.quadraticCurveTo(-28, -24, 0, -13); ctx.quadraticCurveTo(28, -24, 66, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a8626a'; ctx.beginPath(); ctx.moveTo(-66, 0); ctx.quadraticCurveTo(0, 48, 66, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#4c2430'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-68, -2); ctx.quadraticCurveTo(0, 7, 68, -3); ctx.stroke();
  });
  const lips = new THREE.PlaneGeometry(0.056, 0.028, 12, 6), lp = lips.attributes.position, uv = lips.attributes.uv;
  for (let i = 0; i < lp.count; i++) { // laid onto the curve of her face
    const x = lp.getX(i), y = lp.getY(i) - 0.06, k = 1 - 0.36 * Math.pow(-y / 1.24 / 0.092, 1.7), q = 1 - (y / 1.24 / 0.092) ** 2 - (x / (0.0819 * k)) ** 2;
    lp.setXYZ(i, x, y, -0.092 * Math.sqrt(Math.max(0, q)) * (0.45 + 0.55 * k) - 0.0014); uv.setX(i, 1 - uv.getX(i));
  }
  lips.computeVertexNormals();
  head.add(new THREE.Mesh(lips, new THREE.MeshStandardMaterial({ map: mouth, transparent: true, roughness: 0.45, side: THREE.DoubleSide, depthWrite: false, emissive: 0xffffff, emissiveMap: mouth, emissiveIntensity: 0.12 })));

  // ---- hair: long, straight and black, parted in the middle, down her back past the waist
  const crown = new THREE.SphereGeometry(0.1, 36, 22, 0, Math.PI * 2, 0, Math.PI * 0.66), cp = crown.attributes.position;
  for (let i = 0; i < cp.count; i++) { // open at the face, highest at the parting
    const x = cp.getX(i), z = cp.getZ(i), low = 0.07 - Math.abs(x) * 0.7;
    if (z < -0.015 && cp.getY(i) < low) cp.setY(i, low);
    cp.setXYZ(i, x * 0.99, cp.getY(i) * 1.23 - 0.004 * bell(x, 0, 0.006), z * 1.02);
  }
  crown.computeVertexNormals();
  const strands = [crown];
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { // from the parting, past the temple, and back over the shoulder
    const k = i / 5;
    strands.push(lock([V(0.004 * s, 0.121 - 0.004 * k, -0.045 + 0.05 * k), V(0.05 * s, 0.096, -0.076 + 0.066 * k), V(0.081 * s, 0.03, -0.06 + 0.065 * k), V(0.097 * s, -0.06, -0.018 + 0.05 * k), V((0.1 + 0.006 * k) * s, -0.17, 0.042 + 0.03 * k), V((0.112 - 0.03 * k) * s, -0.3, 0.098 + 0.012 * k), V((0.11 - 0.035 * k) * s, -0.55, 0.112 + 0.01 * k), V((0.098 - 0.035 * k) * s, -0.73 - 0.02 * Math.sin(i * 5), 0.112)], 0.0185, 0.7));
  }
  for (const [r, drop, wave] of [[0.1, 0.77, 27], [0.094, 0.74, 19]]) { // the curtain down her back
    const g = new THREE.CylinderGeometry(r, r, drop, 56, 22, true, -Math.PI * 0.46, Math.PI * 0.92), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = 0.5 - p.getY(i) / drop, a = Math.atan2(p.getX(i), p.getZ(i)), out = Math.min(1, t / 0.45), k = 1 + 0.03 * Math.sin(a * wave) * (0.4 + t);
      p.setXYZ(i, Math.sin(a) * r * k * (1 + 0.16 * out - 0.12 * t), 0.02 - t * drop + (t > 0.99 ? 0.018 * Math.sin(a * 13) : 0), Math.max(Math.cos(a) * r, 0.088 * out) * k * (1 + 0.16 * out));
    }
    g.computeVertexNormals();
    strands.push(g);
  }
  piece(strands, hair, head);
  // One ember-red streak from the parting, on her right, falling in front.
  const streak = [0, 1].map((i) => lock([V(0.006, 0.122, -0.05), V(0.05 + 0.003 * i, 0.1, -0.075), V(0.088, 0.03, -0.062 + 0.006 * i), V(0.098 + 0.002 * i, -0.07, -0.055 + 0.006 * i), V(0.1 + 0.005 * i, -0.19, -0.05), V(0.098 + 0.007 * i, -0.31, -0.108 + 0.006 * i), V(0.09 + 0.008 * i, -0.46 - 0.03 * i, -0.112)], 0.0072, 0.8));
  piece(streak, ember, head);

  body.userData.live = (time) => { head.rotation.y = Math.sin(time * 0.3) * 0.04; head.rotation.x = Math.sin(time * 0.5) * 0.008; };
  body.userData.top = 1.8;
  return body;
}

function crow() {
  const body = new THREE.Group();
  const shirt = cloth(0x1c1c22, { roughness: 0.75 });
  const seam = cloth(0x0c0c10, { roughness: 0.8 });
  const skin = cloth(0xd8a488, { roughness: 0.6, emissiveIntensity: 0.14 });
  const hair = cloth(0x211814, { roughness: 0.5, side: THREE.DoubleSide });
  const shaved = cloth(0x75645b, { roughness: 0.9, emissiveIntensity: 0.12 });
  const beard = cloth(0x52301c, { roughness: 0.85, side: THREE.DoubleSide });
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

  // ---- the triskele on the left inner forearm: a solid circle with three spiral arms
  body.add(triskele(joints[-1].elbow, joints[-1].wrist, Math.PI * 0.84, [0.0462, 0.0382], 0.125, 25));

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
  rings.push(at(new THREE.TorusGeometry(0.0098, 0.0017, 8, 22), 0, -0.047, -0.119));
  piece([skull, ...nose, ...ears], skin, head);
  holes.push(at(new THREE.SphereGeometry(0.0042, 10, 8), -0.1065, -0.0235, 0.0045)); // a black stud, above the left one
  piece(holes, seam, head);
  piece(rings, steel, head);

  // The face: greenish-blue eyes under heavy brows, a line at the corner of each from smiling.
  const face = drawn(512, 256, (ctx) => {
    for (const [x, s] of [[166, -1], [346, 1]]) {
      ctx.save(); ctx.translate(x, 150); ctx.scale(s, 1);
      ctx.fillStyle = 'rgba(120, 66, 50, 0.28)'; ctx.beginPath(); ctx.ellipse(0, 0, 58, 32, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-40, 6); ctx.quadraticCurveTo(-6, -26, 40, 0); ctx.quadraticCurveTo(6, 22, -40, 6); ctx.closePath();
      ctx.fillStyle = '#efe6de'; ctx.fill(); ctx.save(); ctx.clip();
      ctx.fillStyle = '#6fa6ab'; ctx.beginPath(); ctx.arc(0, -2, 17, 0, 7); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#2c5258'; ctx.stroke();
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
  const threads = []; // a few stray silver ones, at the very edges
  for (const [a, y, long] of [[-1.12, -0.05, 0.05], [-0.8, -0.075, 0.062], [0.72, -0.08, 0.062], [1.05, -0.052, 0.052], [-0.3, -0.105, 0.085], [0.24, -0.108, 0.08]]) {
    const x = Math.sin(a), z = -Math.cos(a);
    threads.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(x * 0.104, y, z * 0.106), V(x * 0.111, y - long * 0.45, z * 0.116), V(x * 0.094, y - long, z * 0.104)]), 10, 0.0007, 4));
  }
  piece(threads, cloth(0xa39c98, { roughness: 0.5 }), head);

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
  piece([shell(0.1013, 0.57, 0.07, -0.05)], shaved, head);
  const mane = [shell(0.1085, 0.3, 0.066)];
  for (let i = 0; i < 15; i++) { // from the hairline, over the top, down the back
    const u = (i - 7) / 7, x = u * 0.07, out = 0.1 + 0.03 * Math.abs(u), end = 0.47 + 0.04 * wave(i, 1);
    mane.push(lock([V(x * 0.95, 0.09 - 0.012 * u * u, -0.076 + 0.02 * u * u), V(x * 1.02, 0.134 - 0.022 * u * u, -0.02), V(x * 1.14, 0.106, 0.075), V(u * out, 0, 0.112), V(u * (out + 0.02) + wave(i, 2) * 0.024, -end * 0.4, 0.108 + wave(i, 3) * 0.012), V(u * (out + 0.03) - wave(i, 2) * 0.026, -end * 0.7, 0.128 + wave(i, 4) * 0.01), V(u * (out + 0.035) + wave(i, 2) * 0.022, -end, 0.118)], 0.022, 0.75));
  }
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { // on both sides it goes behind the ear and over the shoulder
    const k = i / 3, z = 0.072 + k * 0.03;
    mane.push(lock([V(0.056 * s, 0.108, 0.025 + 0.03 * k), V(0.092 * s, 0.055, z), V(0.116 * s, -0.05, z), V((0.13 + 0.018 * wave(i, 2 + s)) * s, -0.15, z - 0.006), V((0.14 + 0.022 * wave(i, 2 + s)) * s, -0.24, z + 0.004), V((0.135 + 0.014 * wave(i, 3)) * s, -0.4 - 0.03 * wave(i, 4), z + 0.01)], 0.0185, 0.75));
  }
  piece(mane, hair, head);

  body.userData.live = (time) => { head.rotation.y = Math.sin(time * 0.35) * 0.05; head.rotation.x = Math.sin(time * 0.6) * 0.012; };
  body.userData.top = 1.8;
  return body;
}

// The two basic bodies anyone may choose. They differ only in build and hair; the shirt has the person's own colour.
const BUILD = {
  man: { outline: [[0.0, 0.84], [0.15, 0.845], [0.155, 0.92], [0.147, 1.02], [0.156, 1.14], [0.172, 1.25], [0.172, 1.33], [0.15, 1.39], [0.09, 1.43], [0.056, 1.45]], shoulder: [0.18, 1.345], arm: [0.058, 0.046, 0.034], hip: 0.076, thigh: 0.069, neck: 0.055, head: 1.61, jaw: 0.2, brow: 9 },
  woman: { outline: [[0.0, 0.84], [0.15, 0.845], [0.155, 0.9], [0.122, 1.02], [0.112, 1.09], [0.126, 1.18], [0.141, 1.27], [0.138, 1.33], [0.118, 1.38], [0.07, 1.42], [0.046, 1.44]], shoulder: [0.155, 1.34], arm: [0.046, 0.037, 0.028], hip: 0.077, thigh: 0.07, neck: 0.041, head: 1.605, jaw: 0.34, brow: 6 },
};
function basic(kind, color) {
  const b = BUILD[kind], body = new THREE.Group();
  const shirt = cloth(color, { roughness: 0.8, emissiveIntensity: 0.12 });
  const skin = cloth(0xc99a7c, { roughness: 0.6, emissiveIntensity: 0.14 });
  const hair = cloth(0x3a271b, { roughness: 0.6, side: THREE.DoubleSide });
  const trousers = cloth(0x2c2a2c, { roughness: 0.85 });
  const shoes = cloth(0x191513, { roughness: 0.6 });

  const legs = [], feet = [];
  for (const s of [-1, 1]) {
    const x = b.hip * s;
    legs.push(limb(V(x, 0.9, 0), V(x * 1.08, 0.5, -0.004), b.thigh, 0.058, 16), at(new THREE.SphereGeometry(0.058, 14, 10), x * 1.08, 0.5, -0.004), limb(V(x * 1.08, 0.5, -0.004), V(x * 1.12, 0.09, 0.012), 0.058, 0.046, 16));
    feet.push(at(new THREE.SphereGeometry(0.05, 16, 12).scale(0.92, 0.85, 2), x * 1.14, 0.045, -0.04));
  }
  const hips = new THREE.SphereGeometry(0.138, 20, 14).scale(1, 0.62, 0.7);
  piece([...legs, at(hips, 0, 0.9, 0)], trousers, body);
  piece(feet, shoes, body);

  const torso = new THREE.LatheGeometry(new THREE.SplineCurve(b.outline.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(40), 40), tp = torso.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setXYZ(i, tp.getX(i) * 1.04, tp.getY(i), tp.getZ(i) * (tp.getY(i) > 1.4 ? 0.85 : 0.72));
  torso.computeVertexNormals();
  const cloths = [torso], hands = [], [sx, sy] = b.shoulder, [r1, r2, r3] = b.arm;
  for (const s of [-1, 1]) {
    const shoulder = V(sx * s, sy, 0), elbow = V((sx + 0.05) * s, 1.1, 0.02), wrist = V((sx + 0.05) * s, 0.875, -0.045);
    cloths.push(limb(V(0.05 * s, sy + 0.068, 0.003), V((sx - 0.004) * s, sy + 0.01, 0), 0.032, r1, 14), at(new THREE.SphereGeometry(r1, 16, 12), ...shoulder), limb(shoulder, elbow, r1, r2, 16), at(new THREE.SphereGeometry(r2, 14, 10), ...elbow), limb(elbow, wrist, r2, r3, 16));
    hands.push(at(new THREE.SphereGeometry(r3, 12, 10).scale(0.62, 1.5, 1), wrist.x - 0.003 * s, wrist.y - 0.036, wrist.z - 0.01));
    for (let f = 0; f < 4; f++) hands.push(limb(V(wrist.x - 0.003 * s, wrist.y - 0.066, wrist.z - 0.031 + f * 0.0145), V(wrist.x - 0.012 * s, wrist.y - 0.122 + Math.abs(f - 1.4) * 0.007, wrist.z - 0.03 + f * 0.013), 0.0078, 0.006, 7));
    hands.push(limb(V(wrist.x - 0.005 * s, wrist.y - 0.018, wrist.z - 0.029), V(wrist.x - 0.017 * s, wrist.y - 0.073, wrist.z - 0.054), 0.009, 0.0065, 7));
  }
  piece(cloths, shirt, body);
  piece([...hands, limb(V(0, 1.41, 0.002), V(0, b.head - 0.08, -0.002), b.neck, b.neck * 0.94, 16)], skin, body);

  const head = new THREE.Group();
  head.position.set(0, b.head, -0.006);
  body.add(head);
  const skull = new THREE.SphereGeometry(0.096, 30, 24), sp = skull.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const y = sp.getY(i), k = y < 0 ? 1 - b.jaw * Math.pow(-y / 0.096, 1.8) : 1;
    sp.setXYZ(i, sp.getX(i) * 0.93 * k, y * 1.23, sp.getZ(i) * (y < 0 ? 0.42 + 0.58 * k : 1));
  }
  skull.computeVertexNormals();
  const ears = [-1, 1].map((s) => at(new THREE.SphereGeometry(0.023, 12, 10).scale(0.35, 1.15, 0.75), 0.092 * s, -0.004, 0.006));
  piece([skull, ...ears, limb(V(0, 0.012, -0.094), V(0, -0.027, -0.108), 0.005, 0.009, 10), at(new THREE.SphereGeometry(0.0102, 12, 10), 0, -0.029, -0.103)], skin, head);
  const face = drawn(512, 256, (ctx) => {
    for (const [x, s] of [[156, -1], [356, 1]]) {
      ctx.save(); ctx.translate(x, 134); ctx.scale(s * 1.1, 1.1);
      ctx.beginPath(); ctx.moveTo(-42, 7); ctx.quadraticCurveTo(-6, -30, 42, -3); ctx.quadraticCurveTo(8, 25, -42, 7); ctx.closePath();
      ctx.fillStyle = '#f0e8e0'; ctx.fill(); ctx.save(); ctx.clip();
      ctx.fillStyle = '#5b3a22'; ctx.beginPath(); ctx.arc(0, -2, 19, 0, 7); ctx.fill();
      ctx.fillStyle = '#100b08'; ctx.beginPath(); ctx.arc(0, -2, 8.5, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-6 * s, -10, 4, 0, 7); ctx.fill(); ctx.restore();
      ctx.lineCap = 'round'; ctx.strokeStyle = '#241710'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-43, 7); ctx.quadraticCurveTo(-6, -33, 44, -4); ctx.stroke();
      ctx.strokeStyle = '#33221a'; ctx.lineWidth = b.brow; ctx.beginPath(); ctx.moveTo(-44, -36); ctx.quadraticCurveTo(8, -56, 58, -36); ctx.stroke();
      ctx.restore();
    }
    ctx.lineCap = 'round'; ctx.strokeStyle = '#8c4c42'; ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(216, 246); ctx.quadraticCurveTo(256, 255, 296, 246); ctx.stroke();
  });
  head.add(new THREE.Mesh(front(0.0974, 0.86, 1.1, 2.12, [0.93, 1.23, 1]), new THREE.MeshStandardMaterial({ map: face, transparent: true, roughness: 0.5, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.2, side: THREE.DoubleSide, depthWrite: false })));

  const long = kind === 'woman';
  const cap = new THREE.SphereGeometry(0.104, 34, 20, 0, Math.PI * 2, 0, Math.PI * (long ? 0.62 : 0.6)), cp = cap.attributes.position;
  for (let i = 0; i < cp.count; i++) { // open at the face
    const x = cp.getX(i), z = cp.getZ(i), low = long ? 0.07 - Math.abs(x) * 0.5 : 0.066;
    if (z < (long ? -0.02 : -0.012) && cp.getY(i) < low) cp.setY(i, low);
    cp.setXYZ(i, x * 0.96, cp.getY(i) * 1.21, z * 1.02);
  }
  cap.computeVertexNormals();
  const strands = [cap];
  if (long) { // to the shoulders, behind the ears
    const g = new THREE.CylinderGeometry(0.1, 0.112, 0.25, 48, 12, true, -Math.PI * 0.52, Math.PI * 1.04), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i)), t = 0.5 - p.getY(i) / 0.25, k = 1 + 0.03 * Math.sin(a * 21) * (0.3 + t) - 0.14 * Math.max(0, t - 0.75);
      p.setXYZ(i, p.getX(i) * k, 0.03 - t * 0.25, p.getZ(i) * k + 0.004);
    }
    g.computeVertexNormals();
    strands.push(g);
    for (const s of [-1, 1]) strands.push(lock([V(0.006 * s, 0.121, -0.05), V(0.052 * s, 0.098, -0.074), V(0.085 * s, 0.035, -0.052), V(0.1 * s, -0.05, -0.018), V(0.106 * s, -0.14, 0.006), V(0.098 * s, -0.215, 0.008)], 0.021, 0.8));
  } else for (let i = 0; i < 9; i++) { // short, brushed to one side
    const u = (i - 4) / 4;
    strands.push(lock([V(u * 0.066 + 0.012, 0.118 - 0.018 * u * u, 0.0), V(u * 0.07, 0.116 - 0.024 * u * u, -0.058), V(u * 0.074 - 0.014, 0.085 - 0.016 * u * u, -0.086 + 0.026 * u * u)], 0.02, 0.6));
  }
  piece(strands, hair, head);

  body.userData.live = (time) => { head.rotation.y = Math.sin(time * 0.32) * 0.045; };
  body.userData.top = b.head + 0.15;
  return body;
}
const man = (color) => basic('man', color);
const woman = (color) => basic('woman', color);

const LOOKS = { crow, enyo, man, woman };
export const BASIC = ['woman', 'man']; // the ones anyone may choose; the others belong to a name

// -> a figure for this look, or null if there is none by that name
export function figure(look, color = '#7f8c8d') {
  return Object.hasOwn(LOOKS, look || '') ? LOOKS[look](color) : null;
}
