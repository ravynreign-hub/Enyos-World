// Figures, one function for each look: two are sculpted in Blender, the rest are put together here from simple shapes. Which name wears which look is in owners.json,
// and what a nem is told about it is in looks.json. Keep the words there in step with the shapes here.
// Every figure stands at the origin on y = 0, faces -z (its own right hand is at +x) and is about 1.75 tall.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dress } from './painted.js';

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

// Joints. Everything is still built in body coordinates; what is added to thigh, shin or arm turns around its joint.
function rig(body, { hip, knee, shoulder, ease = 0 }, swing) { // ease: how far the weight rests on one leg when standing still
  const joint = (parent, [x, y], s) => {
    const turn = new THREE.Group(), inner = new THREE.Group();
    turn.position.set(x * s, y, 0);
    inner.position.set(-x * s, -y, 0);
    turn.add(inner);
    parent.add(turn);
    return { turn, inner };
  };
  const lap = joint(body, [0, hip[1]], 1); // a skirt: it keeps hanging down when the back bends
  const parts = { thigh: {}, shin: {}, arm: {}, lap: lap.inner }, turns = [];
  for (const s of [-1, 1]) {
    const upper = joint(body, hip, s), lower = joint(upper.inner, knee, s), arm = joint(body, shoulder, s);
    parts.thigh[s] = upper.inner; parts.shin[s] = lower.inner; parts.arm[s] = arm.inner;
    turns.push([s, upper.turn, lower.turn, arm.turn]);
  }
  body.userData.step = (phase, amount) => {
    const wide = swing * amount, still = ease * Math.max(0, 1 - amount * 3);
    for (const [s, upper, lower, arm] of turns) {
      upper.rotation.x = s * Math.sin(phase) * wide;                              // forward and back
      lower.rotation.x = -Math.max(0, s * Math.cos(phase)) * wide * 1.5;          // the knee bends while that leg swings forward
      arm.rotation.x = -s * Math.sin(phase) * Math.min(0.42, wide) * 0.75;        // each arm goes with the other leg
    }
    for (const [s, upper, lower] of turns) { // the left knee loose and that foot a little out and ahead
      upper.rotation.z = s * still * (s < 0 ? 0.11 : 0.02);
      if (s < 0) { upper.rotation.x += still * 0.17; lower.rotation.x -= still * 0.2; }
    }
    body.position.y = -hip[1] * (1 - Math.cos(Math.sin(phase) * wide)) * 0.85;    // so the feet stay on the floor
  };
  // Drawn over the walking. -> false once it is over (t in seconds)
  body.userData.gesture = (how, t) => {
    const long = { wave: 2.2, nod: 1.3, shake: 1.4, bow: 2.4, clap: 2.2, cheer: 2.4, point: 2.2, dance: 5, hug: 2.6, jump: 0.62 }[how], over = !(t < long);
    const k = over ? 0 : Math.max(0, Math.min(1, t / (how === 'jump' ? 0.1 : 0.35), (long - t) / (how === 'jump' ? 0.12 : 0.4))), ease = k * k * (3 - 2 * k);
    const { head } = body.userData, beat = t * 6.5, room = Math.min(1, swing / 0.5); // less room for the knees in a robe
    body.rotation.set(0, 0, 0);
    body.position.x = body.position.z = 0;
    lap.turn.rotation.x = 0;
    for (const [s, upper, lower, arm] of turns) {
      let x = 0, z = 0, mine = true; // where this arm goes, instead of swinging along
      if (how === 'wave' && s === 1) z = 2.45 + 0.28 * Math.sin(t * 13);
      else if (how === 'cheer') z = 2.6 + 0.16 * Math.sin(t * 11);
      else if (how === 'clap') { x = 1.15; z = -0.24 + 0.1 * Math.sin(t * 20); }
      else if (how === 'point' && s === 1) x = 1.5;
      else if (how === 'dance') { x = 0.5 + 0.4 * Math.sin(beat + s); z = 0.75 + 0.35 * Math.sin(beat * 0.5) * s; }
      else if (how === 'hug') { x = 1.32 + 0.1 * s; z = 0.5 - 0.82 * Math.min(1, t / 0.7); } // opened, then closed around them
      else if (how === 'jump') { x = 0.3; z = 0.4; }
      else mine = false;
      arm.rotation.z = s * z * ease;
      if (mine) arm.rotation.x += (x - arm.rotation.x) * ease;
      if (how === 'jump') { // knees drawn up a little
        upper.rotation.x += ((0.45 + 0.1 * s) * room - upper.rotation.x) * ease;
        lower.rotation.x += (-0.85 * room - lower.rotation.x) * ease;
      }
      if (how === 'dance') { // one knee, then the other
        const lift = Math.max(0, s * Math.sin(beat)) * ease * room;
        upper.rotation.x += lift * 0.4;
        lower.rotation.x -= lift * 0.75;
      }
    }
    if (how === 'nod' && head) head.rotation.x -= over ? 0 : 0.17 * Math.abs(Math.sin((t / long) * Math.PI * 2));
    if (how === 'shake' && head) head.rotation.y += 0.42 * Math.sin((t / long) * Math.PI * 4) * ease;
    if (how === 'hug' && head) head.rotation.z = (body.userData.tilt || 0) - (over ? 0 : 0.16 * ease);
    if (how === 'dance') {
      body.rotation.y = 0.3 * Math.sin(beat * 0.5) * ease;
      body.position.x = 0.05 * Math.sin(beat) * ease;
      body.position.y -= 0.02 * Math.abs(Math.sin(beat)) * ease;
    }
    if (how === 'bow') {
      const lean = ease * 0.4; // from the hips: the legs stay where they are
      body.rotation.x = -lean;
      lap.turn.rotation.x = lean;
      body.position.z = hip[1] * Math.sin(lean);
      body.position.y += hip[1] * (1 - Math.cos(lean));
      for (const [, upper] of turns) upper.rotation.x += lean;
    }
    return !over;
  };
  // Sitting, legs down over the edge. Drawn over the rest; `on` is false once they are up again.
  body.userData.sit = (on) => {
    if (!on) { lap.turn.rotation.x = 0; return; }
    for (const [, upper, lower] of turns) { upper.rotation.x = 1.45; lower.rotation.x = -1.45; }
    lap.turn.rotation.x = 1.25;
    body.position.y = 0;
  };
  // Puts something small into the right hand; it moves with the arm.
  body.userData.hold = (thing) => {
    const inner = parts.arm[1], copy = inner.clone();
    copy.position.set(0, 0, 0);
    copy.updateMatrixWorld(true);
    const points = [], v = new THREE.Vector3();
    copy.traverse((o) => { const at = o.geometry?.attributes.position; for (let i = 0; at && i < at.count; i++) points.push(v.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld).clone()); });
    const low = Math.min(...points.map((p) => p.y)), tips = points.filter((p) => p.y < low + 0.05), mid = (k) => tips.reduce((n, p) => n + p[k], 0) / tips.length; // the fingertips
    if (tips.length) thing.position.set(mid('x'), low + 0.02, Math.min(...tips.map((p) => p.z)) - 0.015);
    else thing.position.set(shoulder[0] + 0.08, 0.8, -0.05);
    thing.rotation.set(0.7, 0, 0.25);
    inner.add(thing);
  };
  body.userData.seated = hip[1] - 0.58; // how far down the body goes
  return parts;
}

// Pieces of both sides at once: each goes to the joint on its own side.
function sided(geometries, material, groups) {
  for (const s of [-1, 1]) {
    piece(geometries.filter((g) => { g.computeBoundingBox(); return (g.boundingBox.min.x + g.boundingBox.max.x) * s > 0; }), material, groups[s]);
  }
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

// Two who have a figure of their own. Their shapes are made in Blender by art/people.py, which uses the same joints.
function sculpted(name, { hip, knee, shoulder, swing, at, sway, ease, tilt }) {
  const body = new THREE.Group(), R = rig(body, { hip, knee, shoulder, ease }, swing), head = new THREE.Group();
  head.position.set(...at);
  head.rotation.z = body.userData.tilt = tilt;
  body.add(head);
  dress(body, name, { body, head, lap: R.lap, armR: R.arm[1], armL: R.arm[-1], thighR: R.thigh[1], thighL: R.thigh[-1], shinR: R.shin[1], shinL: R.shin[-1] });
  body.userData.head = head;
  body.userData.live = (time) => { head.rotation.y = Math.sin(time * sway[0]) * sway[1]; head.rotation.x = Math.sin(time * sway[2]) * sway[3]; };
  body.userData.top = 1.8;
  return body;
}
const enyo = () => sculpted('enyo', { hip: [0.072, 0.93], knee: [0.078, 0.5], shoulder: [0.172, 1.365], swing: 0.36, at: [0, 1.608, -0.006], sway: [0.3, 0.04, 0.5, 0.008], ease: 0.8, tilt: 0.035 });
const crow = () => sculpted('crow', { hip: [0.095, 0.9], knee: [0.108, 0.5], shoulder: [0.205, 1.34], swing: 0.5, at: [0, 1.606, -0.008], sway: [0.35, 0.05, 0.6, 0.012], ease: 1, tilt: -0.03 });

// A body put together by its wearer. The choices are in design.json; what is said about them is in design.js on the server.
export const PARTS = await (await fetch(new URL('./design.json', import.meta.url))).json();
const BUILD = {
  man: { outline: [[0.0, 0.84], [0.15, 0.845], [0.155, 0.92], [0.147, 1.02], [0.156, 1.14], [0.172, 1.25], [0.172, 1.33], [0.15, 1.39], [0.09, 1.43], [0.056, 1.45]], shoulder: [0.18, 1.345], arm: [0.058, 0.046, 0.034], hip: 0.076, thigh: 0.069, neck: 0.055, head: 1.61, jaw: 0.2, brow: 9 },
  woman: { outline: [[0.0, 0.84], [0.15, 0.845], [0.155, 0.9], [0.122, 1.02], [0.112, 1.09], [0.126, 1.18], [0.141, 1.27], [0.138, 1.33], [0.118, 1.38], [0.07, 1.42], [0.046, 1.44]], shoulder: [0.155, 1.34], arm: [0.046, 0.037, 0.028], hip: 0.077, thigh: 0.07, neck: 0.041, head: 1.605, jaw: 0.34, brow: 6 },
};
function made(color, given = {}) {
  const d = Object.fromEntries(Object.entries(PARTS).map(([key, { choices }]) => [key, Object.hasOwn(choices, given[key] || '') ? given[key] : Object.keys(choices)[0]]));
  if (!given.hair && d.frame === 'woman') d.hair = 'shoulder';
  if (d.mark !== 'none') d.sleeves = 'short';
  const pick = (key) => PARTS[key].choices[d[key]], b = BUILD[d.frame], w = pick('build').wide, body = new THREE.Group();
  const fabric = cloth(d.color === 'own' ? color : pick('color').hex, { roughness: 0.8, emissiveIntensity: 0.12, side: THREE.DoubleSide });
  const skin = cloth(pick('skin').hex, { roughness: 0.6, emissiveIntensity: 0.14 });
  const hair = cloth(pick('haircolor').hex, { roughness: 0.6, side: THREE.DoubleSide });
  const trousers = cloth(0x2c2a2c, { roughness: 0.85 }), shoes = cloth(0x191513, { roughness: 0.6 }), ink = cloth(0x0c0a0e, { roughness: 0.7 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xc6c8ce, metalness: 0.6, roughness: 0.3, emissive: 0x8a8e98, emissiveIntensity: 0.3 });
  const hip = b.hip * w, thigh = b.thigh * w, sx = b.shoulder[0] * w, sy = b.shoulder[1], [r1, r2, r3] = b.arm.map((r) => r * (0.5 + w / 2));
  const R = rig(body, { hip: [hip, 0.9], knee: [hip * 1.08, 0.5], shoulder: [sx, sy] }, { shirt: 0.5, coat: 0.36, robe: 0.24 }[d.clothes]);

  const thighs = [], shins = [], feet = [];
  for (const s of [-1, 1]) {
    const x = hip * s;
    thighs.push(limb(V(x, 0.9, 0), V(x * 1.08, 0.5, -0.004), thigh, 0.058, 16), at(new THREE.SphereGeometry(0.058, 14, 10), x * 1.08, 0.5, -0.004));
    shins.push(limb(V(x * 1.08, 0.5, -0.004), V(x * 1.12, 0.09, 0.012), 0.057, 0.046, 16));
    feet.push(at(new THREE.SphereGeometry(0.05, 16, 12).scale(0.92, 0.85, 2), x * 1.14, 0.045, -0.04));
  }
  sided(thighs, trousers, R.thigh); sided(shins, trousers, R.shin); sided(feet, shoes, R.shin);
  piece([at(new THREE.SphereGeometry(0.138 * w, 20, 14).scale(1, 0.62, 0.7), 0, 0.9, 0)], trousers, body);

  const turned = (outline, steps, ...arc) => new THREE.LatheGeometry(new THREE.SplineCurve(outline.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(steps), 48, ...arc);
  const torso = turned(b.outline, 40), tp = torso.attributes.position;
  for (let i = 0; i < tp.count; i++) { const wide = tp.getY(i) > 1.4 ? 1 : w; tp.setXYZ(i, tp.getX(i) * 1.04 * wide, tp.getY(i), tp.getZ(i) * (tp.getY(i) > 1.4 ? 0.85 : 0.72) * wide); }
  torso.computeVertexNormals();
  const fixed = [torso];
  if (d.clothes !== 'shirt') { // a coat to the knee, open in front, or a closed robe to the ankles
    const coat = d.clothes === 'coat', gap = coat ? 0.14 : 0, waist = d.frame === 'woman' ? 0.116 : 0.15;
    const skirt = turned(coat ? [[waist, 1.07], [0.158, 0.9], [0.182, 0.72], [0.21, 0.5]] : [[waist, 1.07], [0.16, 0.9], [0.2, 0.6], [0.25, 0.25], [0.275, 0.06]], 30, Math.PI + gap, Math.PI * 2 - gap * 2), kp = skirt.attributes.position;
    for (let i = 0; i < kp.count; i++) {
      const x = kp.getX(i), y = kp.getY(i), z = kp.getZ(i), fold = (1 + Math.max(0, 0.95 - y) * 0.07 * Math.sin(Math.atan2(z, x) * 9)) * w;
      kp.setXYZ(i, x * 1.05 * fold, y, z * (coat ? 0.86 : 0.76 + 0.24 * Math.min(1, (1.07 - y) / 0.6)) * fold);
    }
    skirt.computeVertexNormals();
    piece([skirt], fabric, R.lap);
  }
  const sleeves = [], bare = [], bands = [], joints = {};
  for (const s of [-1, 1]) {
    const shoulder = V(sx * s, sy, 0), elbow = V((sx + 0.05) * s, 1.1, 0.02), wrist = V((sx + 0.05) * s, 0.875, -0.045), cuff = shoulder.clone().lerp(elbow, 0.75);
    joints[s] = { elbow, wrist };
    fixed.push(limb(V(0.05 * s, sy + 0.068, 0.003), V((sx - 0.004) * s, sy + 0.01, 0), 0.032, r1, 14));
    sleeves.push(at(new THREE.SphereGeometry(r1, 16, 12), ...shoulder));
    if (d.sleeves === 'long') sleeves.push(limb(shoulder, elbow, r1, r2, 16), at(new THREE.SphereGeometry(r2, 14, 10), ...elbow), limb(elbow, wrist, r2, r3, 16));
    else {
      sleeves.push(limb(shoulder, cuff, r1, r2 * 1.12, 16));
      bare.push(limb(cuff, elbow, r2 * 0.96, r2 * 0.88, 16), at(new THREE.SphereGeometry(r2 * 0.88, 14, 10), ...elbow), limb(elbow, wrist, r2 * 0.88, r3 * 0.84, 16));
    }
    bare.push(at(new THREE.SphereGeometry(r3, 12, 10).scale(0.62, 1.5, 1), wrist.x - 0.003 * s, wrist.y - 0.036, wrist.z - 0.01));
    for (let f = 0; f < 4; f++) bare.push(limb(V(wrist.x - 0.003 * s, wrist.y - 0.066, wrist.z - 0.031 + f * 0.0145), V(wrist.x - 0.012 * s, wrist.y - 0.122 + Math.abs(f - 1.4) * 0.007, wrist.z - 0.03 + f * 0.013), 0.0078, 0.006, 7));
    bare.push(limb(V(wrist.x - 0.005 * s, wrist.y - 0.018, wrist.z - 0.029), V(wrist.x - 0.017 * s, wrist.y - 0.073, wrist.z - 0.054), 0.009, 0.0065, 7));
  }
  piece(fixed, fabric, body);
  sided(sleeves, fabric, R.arm); sided(bare, skin, R.arm);
  const { elbow, wrist } = joints[-1], thick = (t) => r2 * 0.88 + (r3 * 0.84 - r2 * 0.88) * t;
  if (d.mark === 'triskele') R.arm[-1].add(triskele(elbow, wrist, Math.PI * 1.1, [thick(0.23) + 0.0012, thick(0.65) + 0.0012], 0.098));
  if (d.mark === 'bands') {
    for (const [t, long] of [[0.36, 0.09], [0.54, 0.05]]) bands.push(limb(elbow.clone().lerp(wrist, t), elbow.clone().lerp(wrist, t + long), thick(t) + 0.0012, thick(t + long) + 0.0012, 20));
    piece(bands, ink, R.arm[-1]);
  }
  piece([limb(V(0, 1.41, 0.002), V(0, b.head - 0.08, -0.002), b.neck, b.neck * 0.94, 16)], skin, body);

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
  const iris = pick('eyes').hex, brows = d.hair === 'none' && d.beard === 'none' ? '#33221a' : `#${new THREE.Color(pick('haircolor').hex).multiplyScalar(0.7).getHexString()}`;
  const face = drawn(512, 256, (ctx) => {
    for (const [x, s] of [[156, -1], [356, 1]]) {
      ctx.save(); ctx.translate(x, 134); ctx.scale(s * 1.1, 1.1);
      ctx.beginPath(); ctx.moveTo(-42, 7); ctx.quadraticCurveTo(-6, -30, 42, -3); ctx.quadraticCurveTo(8, 25, -42, 7); ctx.closePath();
      ctx.fillStyle = '#f0e8e0'; ctx.fill(); ctx.save(); ctx.clip();
      ctx.fillStyle = iris; ctx.beginPath(); ctx.arc(0, -2, 19, 0, 7); ctx.fill();
      ctx.fillStyle = '#100b08'; ctx.beginPath(); ctx.arc(0, -2, 8.5, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-6 * s, -10, 4, 0, 7); ctx.fill(); ctx.restore();
      ctx.lineCap = 'round'; ctx.strokeStyle = '#1c120d'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-43, 7); ctx.quadraticCurveTo(-6, -33, 44, -4); ctx.stroke();
      ctx.strokeStyle = brows; ctx.lineWidth = b.brow; ctx.beginPath(); ctx.moveTo(-44, -36); ctx.quadraticCurveTo(8, -56, 58, -36); ctx.stroke();
      ctx.restore();
    }
    ctx.lineCap = 'round'; ctx.strokeStyle = d.skin === 'dark' || d.skin === 'brown' ? '#4d2320' : '#8c4c42'; ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(216, 246); ctx.quadraticCurveTo(256, 255, 296, 246); ctx.stroke();
  });
  head.add(new THREE.Mesh(front(0.0974, 0.86, 1.1, 2.12, [0.93, 1.23, 1]), new THREE.MeshStandardMaterial({ map: face, transparent: true, roughness: 0.5, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.2, side: THREE.DoubleSide, depthWrite: false })));

  if (d.beard !== 'none') {
    const jaw = [], long = d.beard === 'long';
    for (let i = 0; i < 17; i++) { // tufts all along the jaw, longest at the chin
      const u = (i - 8) / 8, q = u * 1.35, x = Math.sin(q) * 0.088, z = -Math.cos(q) * 0.088, y = -0.074 + 0.045 * u * u, drop = (long ? 0.04 + 0.075 * Math.cos(q) : 0.034 + 0.012 * Math.cos(q));
      jaw.push(lock([V(x * 1.02, y + 0.012, z * 1.0), V(x * 1.0, y - drop * 0.45, z * 1.02), V(x * 0.8, y - drop, z * (long ? 0.95 : 0.78))], 0.0165, 0.8));
    }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) jaw.push(lock([V((0.003 + i * 0.006) * s, -0.045, -0.099), V((0.013 + i * 0.007) * s, -0.049 - i * 0.001, -0.1), V((0.022 + i * 0.007) * s, -0.06 - i * 0.004, -0.092)], 0.0068, 0.8));
    piece(jaw, hair, head);
  }
  if (d.ring === 'nose') piece([at(new THREE.TorusGeometry(0.0085, 0.0015, 8, 20), 0, -0.043, -0.109)], steel, head);
  if (d.ring === 'ears') piece([-1, 1].map((s) => at(new THREE.TorusGeometry(0.009, 0.0015, 8, 20).rotateY(Math.PI / 2), 0.0945 * s, -0.036, 0.003)), steel, head);

  if (d.hair !== 'none') {
    const loose = d.hair !== 'short', strands = [];
    const cap = new THREE.SphereGeometry(0.104, 34, 20, 0, Math.PI * 2, 0, Math.PI * (loose ? 0.62 : 0.6)), cp = cap.attributes.position;
    for (let i = 0; i < cp.count; i++) { // open at the face
      const x = cp.getX(i), z = cp.getZ(i), low = loose ? 0.07 - Math.abs(x) * 0.5 : 0.066;
      if (z < (loose ? -0.02 : -0.012) && cp.getY(i) < low) cp.setY(i, low);
      cp.setXYZ(i, x * 0.96, cp.getY(i) * 1.21, z * 1.02);
    }
    cap.computeVertexNormals();
    strands.push(cap);
    if (loose) {
      const far = d.hair === 'long', drop = far ? 0.56 : 0.25, g = new THREE.CylinderGeometry(0.1, 0.1, drop, 48, 18, true, -Math.PI * (far ? 0.46 : 0.52), Math.PI * (far ? 0.92 : 1.04)), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getX(i), p.getZ(i)), t = 0.5 - p.getY(i) / drop, out = far ? Math.min(1, t / 0.45) : 0, k = 1 + 0.03 * Math.sin(a * 21) * (0.3 + t) + (far ? 0.14 * out - 0.1 * t : 0.1 * t - 0.14 * Math.max(0, t - 0.75));
        p.setXYZ(i, Math.sin(a) * 0.1 * k, 0.03 - t * drop, Math.max(Math.cos(a) * 0.1, (0.09 + 0.02 * w) * out) * (far ? 1 + 0.12 * out : k) + 0.004);
      }
      g.computeVertexNormals();
      strands.push(g);
      for (const s of [-1, 1]) strands.push(lock([V(0.006 * s, 0.121, -0.05), V(0.052 * s, 0.098, -0.074), V(0.085 * s, 0.035, -0.052), V(0.1 * s, -0.05, -0.018), V(0.106 * s, -0.14, far ? 0.03 : 0.006), V(0.098 * s, far ? -0.28 : -0.215, far ? 0.1 : 0.008)], 0.021, 0.8));
    } else for (let i = 0; i < 9; i++) { // short, brushed to one side
      const u = (i - 4) / 4;
      strands.push(lock([V(u * 0.066 + 0.012, 0.118 - 0.018 * u * u, 0.0), V(u * 0.07, 0.116 - 0.024 * u * u, -0.058), V(u * 0.074 - 0.014, 0.085 - 0.016 * u * u, -0.086 + 0.026 * u * u)], 0.02, 0.6));
    }
    piece(strands, hair, head);
  }
  body.userData.head = head;
  body.userData.live = (time) => { head.rotation.y = Math.sin(time * 0.32) * 0.045; head.rotation.x = 0; };
  body.userData.top = b.head + 0.15;
  return body;
}

const LOOKS = { crow, enyo };

// -> a figure for this look, or null if there is none by that name. `made` is one put together by its wearer.
// userData: live(time) small movements; step(phase, amount) legs and arms, one full turn of phase for two steps; top, for the name above.
export function figure(look, color = '#7f8c8d', design) {
  const body = look === 'made' ? made(color, design) : Object.hasOwn(LOOKS, look || '') ? LOOKS[look]() : null;
  if (!body) return null;
  const outer = new THREE.Group(); // stays where the person stands, while the body inside it dips with every step
  outer.add(body);
  outer.userData = body.userData;
  return outer;
}
