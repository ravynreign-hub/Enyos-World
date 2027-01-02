// The body of the cat: its shape comes from art/cat.py (Blender), its light and ink from painted.js, and where it is and what it
// does from cat.js. Here it learns how a cat sits, walks, washes, sleeps and jumps. Every pose is a list of numbers, and the
// body always moves from the one it is in toward the one it wants, so it never jerks from one to the next.
import * as THREE from 'three';
import { load, paint, ink } from './painted.js';
import BONES from './cat-bones.js';

const at = Object.fromEntries(BONES.map(([n, , p]) => [n, p])), D = Math.PI / 180;
const SHOULDER = at.armR, HIP = at.thighR;
const long = (a, b) => Math.hypot(at[a][1] - at[b][1], at[a][2] - at[b][2]);
const LEG = { arm: long('armR', 'foreR'), fore: long('foreR', 'pawR'), thigh: long('thighR', 'shinR'), shin: long('shinR', 'hockR'), hock: long('hockR', 'footR') };
const rest = (a, b) => Math.atan2(at[b][2] - at[a][2], -(at[b][1] - at[a][1])); // how a bone leans as it was made: 0 straight down, more toward the back
const LEAN = { arm: rest('armR', 'foreR'), fore: rest('foreR', 'pawR'), thigh: rest('thighR', 'shinR'), shin: rest('shinR', 'hockR'), hock: rest('hockR', 'footR') };

// y, z: where the hips are. hips, spine, chest, neck, nod: how far each tips up (+) or down (-) from the one before. turn: the head, tilt: its lean.
// tail: how far it stands up at its root, curl: how much more each joint of it goes up, wrap: how far it goes around.
// bend: the back, to the left. f, h: the four paws, [to the side, up, ahead (-) or back (+)]. heel: how far the back feet lie down.
const S = { y: 0.250, z: 0.115, hips: -0.07, spine: 0, chest: 0.05, neck: 0, nod: 0, turn: 0, tilt: 0, bend: 0, roll: 0,
  fRx: 0.044, fRy: 0, fRz: -0.118, fLx: 0.044, fLy: 0, fLz: -0.118, hRx: 0.046, hRy: 0, hRz: 0.145, hLx: 0.046, hLy: 0, hLz: 0.145, heel: 0, palm: 0,
  tail: -0.5, curl: 0.16, sway: 0, wrap: 0, lids: 0, ears: 0 };
const pose = (o) => ({ ...S, ...o });
const SIT = pose({ y: 0.085, z: 0.075, hips: 0.72, spine: 0.16, chest: 0.10, neck: -0.34, nod: -0.62, fRz: -0.062, fLz: -0.062, fRx: 0.026, fLx: 0.026, hRx: 0.064, hLx: 0.064, hRz: 0.055, hLz: 0.055, heel: 1.2, tail: -0.22, curl: 0.05, wrap: 0.46 });
const LIE = pose({ y: 0.088, z: 0.10, hips: -0.04, spine: -0.03, chest: 0.02, neck: 0.16, nod: -0.16, fRz: -0.215, fLz: -0.205, fRx: 0.040, fLx: 0.036, hRx: 0.070, hLx: 0.070, hRz: 0.035, hLz: 0.035, heel: 1.35, tail: -0.55, curl: 0.13, wrap: 0.34, lids: 0.45 });
const SLEEP = pose({ y: 0.080, z: 0.085, hips: 0.0, spine: -0.03, chest: -0.05, neck: -0.62, nod: 0.18, turn: 0.55, tilt: 0.35, bend: 1.25, fRz: -0.150, fLz: -0.135, fRx: 0.020, fLx: 0.030, hRx: 0.066, hLx: 0.066, hRz: 0.03, hLz: 0.03, heel: 1.4, tail: -0.52, curl: 0.13, wrap: -0.50, lids: 1, ears: 0.25 });
const LOW = pose({ y: 0.165, z: 0.10, hips: -0.16, spine: 0, chest: -0.02, neck: -0.12, nod: 0.10, fRz: -0.165, fLz: -0.145, hRz: 0.13, hLz: 0.15, heel: 0.35, tail: -0.45, curl: -0.02, ears: 0.1 });
const STRETCH = pose({ y: 0.245, z: 0.13, hips: -0.50, spine: -0.16, chest: 0.10, neck: 0.34, nod: 0.10, fRz: -0.285, fLz: -0.275, hRz: 0.165, hLz: 0.165, tail: 0.95, curl: 0.10, lids: 0.9, ears: 0.5 });
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => { const o = {}; for (const k in S) o[k] = a[k] + (b[k] - a[k]) * t; return o; };

// What its body should be doing, `t` seconds into whatever cat.js says; `step` counts the distance it has walked.
function want(c, t, time, step) {
  const swish = Math.sin(time * 1.1) * 0.10 + Math.sin(time * 0.37) * 0.12;
  if (c.petted && c.doing !== 'sleep' && c.doing !== 'lie') { // it pushes its head up into the hand
    const p = c.doing === 'sit' || c.doing === 'wash' || c.doing === 'puzzled' ? { ...SIT } : pose({ tail: 1.25, curl: -0.10 }), w = Math.sin(time * 2.2);
    return { ...p, nod: p.nod + 0.34 + 0.08 * w, neck: p.neck + 0.10, turn: 0.32 * Math.sin(time * 1.1), tilt: 0.34 * Math.sin(time * 1.1), lids: 1, ears: 0.3, sway: 0.25 * Math.sin(time * 1.7), y: p.y + 0.006 * w };
  }
  switch (c.doing) {
    case 'walk': { // four beats: each paw leaves the floor in its turn
      const fast = c.speed > 1, stride = fast ? 0.46 : 0.30, reach = fast ? 0.088 : 0.066, lift = fast ? 0.040 : 0.028, p = pose({ tail: fast ? 0.1 : 0.75, curl: fast ? 0.06 : -0.02, sway: 0.16 * Math.sin(step * 7), nod: -0.10, neck: fast ? -0.22 : -0.10 });
      for (const [leg, from] of fast ? [['fR', 0], ['hL', 0.04], ['fL', 0.5], ['hR', 0.54]] : [['hR', 0], ['fR', 0.25], ['hL', 0.5], ['fL', 0.75]]) {
        const f = (((step / stride + from) % 1) + 1) % 1, air = fast ? 0.42 : 0.34;
        p[`${leg}z`] += f < air ? reach * (1 - 2 * sm(0, 1, f / air)) : -reach + (2 * reach * (f - air)) / (1 - air);
        p[`${leg}y`] = f < air ? lift * Math.sin((Math.PI * f) / air) : 0;
      }
      p.y += 0.005 * Math.sin((step / stride) * 4 * Math.PI); p.bend = 0.07 * Math.sin((step / stride) * 2 * Math.PI); p.hips = 0.02 * Math.sin((step / stride) * 4 * Math.PI + 1);
      return p;
    }
    case 'stand': return pose({ tail: 0.2, sway: swish });
    case 'lie': return { ...LIE, sway: swish * 0.5, lids: c.petted ? 1 : 0.35 + 0.4 * sm(0.1, 0.5, Math.sin(time * 0.23)), turn: c.petted ? 0.2 * Math.sin(time) : 0.35 * Math.sin(time * 0.19), nod: LIE.nod + (c.petted ? 0.35 : 0) };
    case 'sleep': return { ...SLEEP, y: SLEEP.y + 0.0025 * Math.sin(time * 1.5), ears: SLEEP.ears + (Math.sin(time * 0.71) > 0.985 ? 0.5 : 0) };
    case 'stretch': return mix(S, STRETCH, sm(0, 0.9, t) * (1 - sm(2.3, 3.1, t)));
    case 'ready': return { ...LOW, nod: 0.55, hips: -0.02, neck: 0.1, sway: 0.1 * Math.sin(time * 6) };
    case 'stalk': { const w = sm(1.6, 2.6, t) * Math.sin(time * 15); return { ...LOW, y: 0.170, hips: -0.24, sway: 0.5 * Math.sin(time * 5), bend: 0.05 * w, hRz: LOW.hRz + 0.012 * w, hLz: LOW.hLz - 0.012 * w, roll: 0.04 * w }; }
    case 'jump': case 'pounce': {
      const f = Math.min(1, t / c.of), fly = pose({ y: 0.245, hips: 0.30, neck: 0.1, nod: -0.2, fRz: -0.25, fLz: -0.235, fRy: 0.10, fLy: 0.09, hRz: 0.30, hLz: 0.29, hRy: 0.05, hLy: 0.06, tail: 0.15, curl: 0.05 });
      const down = pose({ y: 0.225, hips: -0.24, nod: 0.1, fRz: -0.21, fLz: -0.19, fRy: 0.02, fLy: 0.02, hRz: 0.10, hLz: 0.12, hRy: 0.07, hLy: 0.07, tail: 0.5 });
      return mix(fly, down, sm(0.45, 0.9, f));
    }
    case 'bat': { const w = Math.max(0, Math.sin(t * 9)); return { ...LOW, y: 0.19, nod: -0.25, turn: 0.2 * Math.sin(t * 4.5), fRz: -0.20 - 0.03 * w, fRy: 0.05 * w, fLz: -0.19, fLy: 0.035 * Math.max(0, -Math.sin(t * 9)), sway: 0.5 * Math.sin(time * 7), tail: 0.2 }; }
    case 'puzzled': return { ...SIT, turn: t < 1.6 ? 0.75 * sm(0, 0.35, t) : 0.75 - 1.5 * sm(1.6, 2.0, t) + 0.7 * sm(3.2, 3.6, t), nod: SIT.nod - 0.18, tilt: 0.16 * sm(0.4, 0.8, t), ears: -0.1 };
    case 'wash': { // a paw, licked and drawn over the ear; then the breast
      const r = t % 9, up = sm(0, 0.7, r) * (1 - sm(6.0, 6.7, r)), ear = sm(3.0, 3.5, r) * (1 - sm(5.5, 6.0, r)), lick = Math.sin(time * 10.5), rub = Math.sin(time * 6.5), chest = sm(6.5, 7.1, r) * (1 - sm(8.4, 9, r));
      return { ...SIT, fRx: 0.026 - 0.022 * up + 0.022 * ear, fRy: (0.292 + 0.055 * ear + 0.020 * rub * ear) * up, fRz: -0.062 - 0.085 * up + 0.030 * ear, palm: up * 1.1, nod: SIT.nod + up * (-0.46 + 0.16 * ear + 0.10 * lick * (1 - ear)) - chest * (0.62 - 0.10 * lick), neck: SIT.neck - 0.24 * up + 0.14 * ear - 0.25 * chest, turn: -0.12 * up - 0.34 * ear, tilt: 0.42 * ear, lids: 0.55 * up + 0.3 * chest, sway: swish * 0.4 };
    }
    default: return { ...SIT, sway: swish * 0.6, turn: 0.55 * sm(0.35, 0.7, Math.sin(time * 0.31)) - 0.5 * sm(0.35, 0.7, Math.sin(time * 0.23 + 2)), nod: SIT.nod - 0.10 * sm(0.3, 0.8, Math.sin(time * 0.17)), ears: Math.sin(time * 1.3) > 0.97 ? 0.4 : 0 };
  }
}

const SPEED = { tail: 4, curl: 4, wrap: 4, sway: 6, turn: 6, tilt: 6, lids: 9, ears: 10 };

export function makeCat() {
  const all = new THREE.Group(), body = new THREE.Group(), bones = {}, list = BONES.map(([name, on, p]) => {
    const b = bones[name] = new THREE.Bone(), from = on ? at[on] : [0, 0, 0];
    b.position.set(p[0] - from[0], p[1] - from[1], p[2] - from[2]); b.rotation.order = 'YXZ'; (on ? bones[on] : body).add(b);
    return b;
  });
  body.add(bones.hips); all.add(body);
  body.updateMatrixWorld(true);
  const spot = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.86).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { dark: { value: 0.6 } }, vertexShader: 'varying vec2 at; void main() { at = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 at; uniform float dark; void main() { gl_FragColor = vec4(0.02, 0.008, 0.012, dark * pow(max(0.0, 1.0 - dot(at, at)), 1.6)); }' })); // the dark under it, so that it stands on the floor
  spot.position.set(0, 0.006, 0.02); spot.renderOrder = 1; all.add(spot);
  all.scale.setScalar(1.15);
  const skeleton = new THREE.Skeleton(list);
  const ready = load('cat').then((parts) => {
    const painted = paint(0.25), inked = ink();
    for (const { geometry, size } of Object.values(parts)) {
      const g = geometry.clone(), q = g.attributes.position, flat = new Float32Array(q.count * 3); // at its own size, so that the joints fit
      for (let i = 0; i < q.count; i++) { flat[i * 3] = q.getX(i) * size; flat[i * 3 + 1] = q.getY(i) * size; flat[i * 3 + 2] = q.getZ(i) * size; }
      g.setAttribute('position', new THREE.BufferAttribute(flat, 3));
      for (const m of [painted, inked]) {
        const mesh = new THREE.SkinnedMesh(g, m);
        mesh.bind(skeleton, new THREE.Matrix4()); mesh.castShadow = m === painted; mesh.receiveShadow = false; mesh.frustumCulled = false;
        body.add(mesh);
      }
    }
  }).catch(() => {});
  const now = { ...S }, M = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion();
  let step = 0, n = null, since = 0, blink = 3, placed = false;

  // A leg, from where it hangs on the body to where its paw should be: two bones and, behind, the foot.
  const inv = { chest: new THREE.Matrix4(), hips: new THREE.Matrix4() };
  const two = (y, z, a, b, sign) => { // -> how the upper and the lower bone lean, to end y below and z behind
    const d = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-4, Math.hypot(y, z))), to = Math.atan2(z, y), k = Math.acos(Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))));
    const up = to + sign * k; return [up, Math.atan2(d * Math.sin(to) - a * Math.sin(up), d * Math.cos(to) - a * Math.cos(up))];
  };
  function front(side, s) {
    const round = now.bend * 1.1, x = s * now[`f${side}x`], ahead = now[`f${side}z`] - 0.05; // a bent back takes the front paws with it
    v.set(x * Math.cos(round) + ahead * Math.sin(round), now[`f${side}y`] + at.pawR[1], 0.05 + ahead * Math.cos(round) - x * Math.sin(round)).applyMatrix4(inv.chest);
    const dx = v.x - s * SHOULDER[0], y = SHOULDER[1] - v.y, z = v.z - SHOULDER[2], out = Math.atan2(dx, Math.max(0.03, y));
    const [a, b] = two(Math.hypot(y, dx), z, LEG.arm, LEG.fore, 1), tip = bones.chest.userData.tip;
    bones[`arm${side}`].rotation.set(-(a - LEAN.arm), 0, out, 'ZXY');
    bones[`fore${side}`].rotation.x = -(b - LEAN.fore) + (a - LEAN.arm);
    bones[`paw${side}`].rotation.x = (b - LEAN.fore) - tip - now.palm * (side === 'R' ? 1 : 0);
  }
  function back(side, s) {
    const heel = LEAN.hock + now.heel * -1; // the foot, from the heel to the toes, leans forward as it lies down
    const ty = now[`h${side}y`] + at.footR[1] * Math.cos(now.heel * 0.6), tz = now[`h${side}z`];
    v.set(s * now[`h${side}x`], ty + LEG.hock * Math.cos(heel), tz - LEG.hock * Math.sin(heel)).applyMatrix4(inv.hips);
    const dx = v.x - s * HIP[0], y = HIP[1] - v.y, z = v.z - HIP[2], out = Math.atan2(dx, Math.max(0.05, y));
    const [a, b] = two(y, z, LEG.thigh, LEG.shin, -1), tip = now.hips;
    bones[`thigh${side}`].rotation.set(-(a - LEAN.thigh), 0, out, 'ZXY');
    bones[`shin${side}`].rotation.x = -(b - LEAN.shin) + (a - LEAN.thigh);
    bones[`hock${side}`].rotation.x = -(heel - LEAN.hock) + (b - LEAN.shin) - tip;
    bones[`foot${side}`].rotation.x = (heel - LEAN.hock);
  }

  return {
    all, body, bones, now, ready,
    // c: what cat.js says. `eye`: whoever it may look at.
    update(time, dt, c, eye) {
      const fresh = !placed, k = (speed) => (fresh ? 1 : 1 - Math.exp(-dt * speed));
      placed = true;
      const moved = Math.hypot(c.x - all.position.x, c.z - all.position.z);
      all.position.set(c.x, c.y, c.z);
      if (moved < 0.5) step += moved / all.scale.x;
      const off = Math.atan2(Math.sin(c.ry - all.rotation.y), Math.cos(c.ry - all.rotation.y));
      all.rotation.y += off * k(5);
      if (c.n !== n) { n = c.n; since = time - c.u; }
      const t = c.petted ? c.u : time - since, to = want(c, t, time, step), quick = c.doing === 'jump' || c.doing === 'pounce' || c.doing === 'bat' ? 16 : c.doing === 'walk' || c.doing === 'wash' ? 14 : 5;
      if (eye && !c.petted && /sit|lie|puzzled/.test(c.doing) && Math.sin(time * 0.29) > -0.3) { // it likes to know who is there
        all.worldToLocal(v.copy(eye)); const side = Math.atan2(-v.x, -v.z), d = Math.hypot(v.x, v.z);
        if (d < 5 && Math.abs(side) < 1.5) { to.turn = Math.max(-1.1, Math.min(1.1, side)); to.nod += Math.min(0.6, Math.atan2(v.y - 0.3, d) * 0.8); to.tilt = 0; if (c.doing === 'lie') to.lids = Math.min(to.lids, 0.4); }
      }
      for (const key in S) now[key] += (to[key] - now[key]) * k(SPEED[key] || quick);
      if ((blink -= dt) < -0.12) blink = 2 + Math.random() * 6;
      const shut = Math.max(now.lids, blink < 0 ? 1 : 0);

      const b = bones;
      body.rotation.z = now.roll;
      spot.material.uniforms.dark.value = c.doing === 'jump' || c.doing === 'pounce' ? 0 : 0.75 - 1.4 * Math.max(0, now.y - 0.1);
      b.hips.position.set(0, now.y, now.z); b.hips.rotation.set(now.hips, 0, 0);
      b.spine.rotation.set(now.spine, now.bend * 0.55, 0); b.chest.rotation.set(now.chest, now.bend * 0.6, 0);
      b.chest.userData.tip = now.hips + now.spine + now.chest;
      b.neck.rotation.set(now.neck, now.bend * 0.5 + now.turn * 0.4, now.tilt * 0.3); b.head.rotation.set(now.nod, now.turn * 0.6 + now.bend * 0.3, now.tilt * 0.7);
      for (let i = 0; i < 6; i++) { // from how the whole tail stands at its root, each joint bends a little more
        const w = now.sway * (0.3 + i * 0.18);
        b[`tail${i}`].rotation.set(i ? -now.curl : -now.tail - now.hips, (i ? now.wrap : now.wrap * 0.9) + w * 0.5, 0, 'YXZ');
      }
      for (const [s, side] of [[1, 'R'], [-1, 'L']]) { b[`lid${side}`].rotation.x = 1.45 * (1 - shut) - 0.5 * shut; b[`ear${side}`].rotation.set(0, s * now.ears * -0.9, -s * now.ears * 0.5); }
      b.hips.updateMatrix(); b.spine.updateMatrix(); b.chest.updateMatrix();
      // the legs are measured from the body as it was made: every joint knows only the turn of the one before it
      const P = (bone, name) => M.copy(bone.matrix).multiply(new THREE.Matrix4().makeTranslation(-at[name][0], -at[name][1], -at[name][2]));
      const hips = P(b.hips, 'hips').clone(), chest = b.hips.matrix.clone().multiply(b.spine.matrix).multiply(b.chest.matrix).multiply(new THREE.Matrix4().makeTranslation(-at.chest[0], -at.chest[1], -at.chest[2]));
      inv.hips.copy(hips).invert(); inv.chest.copy(chest).invert();
      front('R', 1); front('L', -1); back('R', 1); back('L', -1);
    },
  };
}
