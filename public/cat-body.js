// The body of the cat: its shape comes from art/cat.py (Blender), its light and ink from painted.js, and where it is and what it
// does from cat.js. Here it learns how a cat sits, walks, washes, sleeps and jumps. Every pose is a list of numbers, and the
// body always moves from the one it is in toward the one it wants, so it never jerks from one to the next.
import * as THREE from 'three';
import { load, paint, ink } from './painted.js';
import BONES from './cat-bones.js';

const at = Object.fromEntries(BONES.map(([n, , p]) => [n, new THREE.Vector3(...p)])), on = Object.fromEntries(BONES.map(([n, o]) => [n, o]));
const TOE = { toe: new THREE.Vector3(0, -0.006, -0.028), foot: new THREE.Vector3(0, -0.008, -0.038) };
const long = (a, b) => at[a].distanceTo(at[b]), LEN = { arm: long('armR', 'foreR'), fore: long('foreR', 'pawR'), paw: long('pawR', 'toeR'), thigh: long('thighR', 'shinR'), shin: long('shinR', 'hockR'), hock: long('hockR', 'footR') };

// y, z: where the hips are. hips, loin, spine, chest, neck, nod: how far each tips up (+) or down (-) from the one before; sway of the hips: rock.
// turn: the head, tilt: its lean. tail: how far it stands up at its root, curl: how much more each joint of it goes up, wrap: how far it goes around.
// bend: the back, to the left. The four paws, fR fL in front and hR hL behind: x to the side, y up, z ahead (-) or back (+) for the ball of the
// paw; l: how the long bone above it leans (0 upright, 1.5 flat on the floor with the heel behind, below 0 folded back); t: the same for the toes.
// o: how far elbow or knee goes out to the side. hand: how much the washing paw follows the head instead (u v w: where on the head, a b c: where it points).
const S = { y: 0.245, z: 0.130, hips: 0, loin: 0, spine: 0, chest: 0, neck: -0.05, nod: 0.05, turn: 0, tilt: 0, bend: 0, roll: 0, rock: 0,
  tail: -0.5, curl: 0.16, sway: 0, wrap: 0, lids: 0, ears: 0, earR: 0, earL: 0, tongue: 0, hand: 0, left: 0, u: 0, v: 0, w: -0.07, a: 0, b: 1, c: 0 };
for (const [leg, x, z, l] of [['fR', 0.036, -0.122, 0.33], ['fL', 0.036, -0.122, 0.33], ['hR', 0.042, 0.150, 0.35], ['hL', 0.042, 0.150, 0.35]]) Object.assign(S, { [`${leg}x`]: x, [`${leg}y`]: 0, [`${leg}z`]: z, [`${leg}l`]: l, [`${leg}t`]: 1.36, [`${leg}o`]: 0.1 });
const pose = (o) => ({ ...S, ...o });
const fore = (o) => Object.fromEntries(['fR', 'fL'].flatMap((g) => Object.entries(o).map(([k, n]) => [g + k, n]))), hind = (o) => Object.fromEntries(['hR', 'hL'].flatMap((g) => Object.entries(o).map(([k, n]) => [g + k, n])));
// It sits: the pelvis stands almost upright, the thighs lie along the belly with the knees forward, the whole long foot is flat on the floor, and the forelegs are two straight pillars right before it.
const SIT = pose({ y: 0.078, z: 0.100, hips: 1.05, loin: 0.0, spine: -0.20, chest: -0.35, neck: -0.06, nod: -0.42, ...fore({ x: 0.022, z: -0.105, l: 0.28, o: 0.05 }), ...hind({ x: 0.058, z: 0.010, l: 1.5, o: 0.32 }), tail: -0.30, curl: 0.06, wrap: 0.46 });
// It lies like a sphinx: belly down, elbows on the floor under the shoulders, forearms flat and straight ahead.
const LIE = pose({ y: 0.080, z: 0.120, hips: 0.06, loin: 0.05, spine: 0.02, chest: 0.0, neck: 0.20, nod: -0.28, ...fore({ x: 0.034, z: -0.212, l: 1.45, t: 1.5, o: 0.25 }), ...hind({ x: 0.064, z: 0.050, l: 1.5, o: 0.45 }), tail: -0.42, curl: 0.10, wrap: 0.36, lids: 0.45 });
const LOAF = { ...LIE, ...fore({ x: 0.026, z: -0.165, l: -1.35, t: -1.2, o: 0.35 }), neck: 0.10, nod: -0.16 }; // both paws folded under its breast
const SLEEP = pose({ ...LIE, y: 0.076, hips: 0.02, loin: 0, spine: -0.02, chest: -0.04, neck: -0.75, nod: 0.42, turn: 0.45, tilt: 0.42, bend: 1.55, roll: 0.10, ...fore({ x: 0.030, z: -0.185, l: 1.45, t: 1.5, o: 0.3 }), wrap: -0.52, lids: 1, ears: 0.25 });
const LOW = pose({ y: 0.165, z: 0.125, hips: -0.02, loin: -0.06, spine: -0.03, chest: 0, neck: -0.25, nod: 0.25, ...fore({ x: 0.040, z: -0.150, l: 0.5, o: 0.25 }), ...hind({ x: 0.052, z: 0.120, l: 0.9, o: 0.25 }), fLz: -0.130, hLz: 0.140, tail: -0.45, curl: -0.02, ears: 0.1 });
const STRETCH = pose({ y: 0.250, z: 0.145, hips: -0.42, loin: -0.20, spine: -0.10, chest: 0.10, neck: 0.42, nod: 0.12, ...fore({ x: 0.040, z: -0.300, l: 1.35, o: 0.1 }), ...hind({ z: 0.165 }), tail: 0.95, curl: 0.10, lids: 0.9, ears: 0.5 });
// It sharpens its claws on the end of a pew: up on its hind legs, long and steep, both forepaws high on the wood.
const REAR = pose({ y: 0.165, z: 0.060, hips: 0.98, loin: 0.06, spine: -0.04, chest: 0.04, neck: -0.18, nod: -0.50, ...fore({ x: 0.040, y: 0.44, z: -0.245, l: 2.25, t: 2.85, o: 0.25 }), ...hind({ x: 0.056, z: 0.075, l: 0.95, o: 0.3 }), tail: -0.55, curl: 0.16, ears: 0.25 });
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => { const o = {}; for (const k in S) o[k] = a[k] + (b[k] - a[k]) * t; return o; };
const line = (x, ...p) => { for (let i = 0; i + 3 < p.length; i += 2) if (x < p[i + 2]) return p[i + 1] + (p[i + 3] - p[i + 1]) * sm(p[i], p[i + 2], x); return p.at(-1); }; // through points, softly

// One paw in its round. Real cats walk hind right, fore right, hind left, fore left, and each paw is on the floor for two thirds of the round. What
// matters most: on the floor it stays where it is, so it goes back under the body exactly as fast as the body goes forward.
function pace(p, leg, f, long, down) {
  const reach = (long * down) / 2, air = 1 - down, front = leg[0] === 'f', mid = front ? -0.135 : 0.128;
  if (f < down) { // it carries
    const g = f / down; p[`${leg}z`] = mid - reach + long * f; p[`${leg}y`] = 0.006 * sm(0.86, 1, g);
    p[`${leg}l`] = front ? line(g, 0, 0.52, 0.5, 0.20, 1, -0.50) : line(g, 0, 0.72, 0.45, 0.42, 1, -0.28); p[`${leg}t`] = 1.36 - 0.75 * sm(0.82, 1, g); p[`${leg}o`] = 0.06;
  } else { // it swings: the wrist folds back first, and opens again just before the paw comes down
    const g = (f - down) / air, x = g * g * (3 - 2 * g); p[`${leg}z`] = mid + reach - 2 * reach * x; p[`${leg}y`] = 0.006 * (1 - g) + (front ? 0.040 : 0.026) * Math.sin(Math.PI * Math.min(1, g ** 0.8));
    p[`${leg}l`] = front ? line(g, 0, -0.50, 0.35, -1.25, 0.72, -0.35, 1, 0.52) : line(g, 0, -0.28, 0.35, -0.55, 0.75, 0.35, 1, 0.72); p[`${leg}t`] = front ? line(g, 0, 0.6, 0.35, -0.7, 0.75, 0.6, 1, 1.36) : line(g, 0, 0.6, 0.4, 0.2, 1, 1.36); p[`${leg}o`] = front ? 0.06 + 0.10 * Math.sin(Math.PI * g) : 0.12;
  }
}

// What its body should be doing, `t` seconds into whatever cat.js says; `step` counts the distance it has walked.
function want(c, t, time, step) {
  const swish = Math.sin(time * 1.1) * 0.10 + Math.sin(time * 0.37) * 0.12, breath = Math.sin(time * 1.9);
  if (c.petted && c.doing !== 'sleep' && c.doing !== 'lie') { // it pushes its head up into the hand
    const p = c.doing === 'sit' || c.doing === 'wash' || c.doing === 'puzzled' ? { ...SIT } : pose({ tail: 1.25, curl: -0.10 }), w = Math.sin(time * 2.2);
    return { ...p, nod: p.nod + 0.34 + 0.08 * w, neck: p.neck + 0.10, turn: 0.32 * Math.sin(time * 1.1), tilt: 0.34 * Math.sin(time * 1.1), lids: 1, ears: 0.3, sway: 0.25 * Math.sin(time * 1.7), y: p.y + 0.004 * w };
  }
  switch (c.doing) {
    case 'walk': {
      const trot = c.speed > 1, long = trot ? 0.60 : 0.42, down = trot ? 0.50 : 0.66, r = step / long, w = 2 * Math.PI * r;
      const p = pose({ y: 0.240, tail: trot ? 0.05 : 0.70, curl: trot ? 0.05 : -0.03, sway: 0.14 * Math.sin(w * 0.5), neck: trot ? -0.30 : -0.24, nod: trot ? 0.28 : 0.20, ...fore({ x: 0.022 }), ...hind({ x: 0.028 }) });
      for (const [leg, from] of trot ? [['fR', 0], ['hL', 0.03], ['fL', 0.5], ['hR', 0.53]] : [['hR', 0], ['fR', 0.77], ['hL', 0.5], ['fL', 0.27]]) pace(p, leg, (((r + from) % 1) + 1) % 1, long, down);
      p.y += (trot ? 0.007 : 0.004) * Math.sin(2 * w + 0.8); p.rock = 0.055 * Math.sin(w + 0.6); p.bend = 0.10 * Math.sin(w + 0.4); p.turn = -0.05 * Math.sin(w + 0.4); // the hip over the swinging leg sinks, and the back snakes along
      p.hips = 0.02 * Math.sin(2 * w + 1); p.nod += 0.025 * Math.sin(2 * w + 2); p.chest = 0.015 * Math.sin(2 * w + 3);
      return p;
    }
    case 'climb': { // one step of the stair: the forepaws go first, then the body, then the hind paws; the whole cat leans with the stair (tip)
      const f = Math.min(1, Math.max(0, t / c.of)), long = c.stride / 1.15, a = sm(0.02, 0.52, f), b = sm(0.44, 0.96, f), up = c.tip > 0 ? 1 : -1, p = pose({ y: 0.228, hips: 0.10 * (b - a), loin: 0.16 * (a - b), spine: 0.08 * (a - b), neck: up > 0 ? -0.15 : 0.20, nod: up > 0 ? -0.15 : 0.15, tail: up > 0 ? 0.15 : 0.55, curl: 0.06, sway: 0.1 * Math.sin(time * 5) });
      for (const g of ['fR', 'fL', 'hR', 'hL']) { const n = g[0] === 'f' ? a : b, side = g[1] === 'R' ? 0.012 : -0.012; p[`${g}z`] += -(n - f) * long + side; p[`${g}y`] = 0.075 * Math.sin(Math.PI * n); p[`${g}l`] += -0.7 * Math.sin(Math.PI * n); p[`${g}t`] -= 0.5 * Math.sin(Math.PI * n); }
      return p;
    }
    case 'land': { const w = sm(0, 0.12, t) * (1 - sm(0.25, 0.65, t)); return mix(pose({ tail: 0.2 }), { ...LOW, y: 0.125, tail: 0.5 }, w); }
    case 'sniff': return pose({ y: 0.225, neck: -0.22, nod: 0.10 + 0.04 * Math.sin(time * 9), turn: 0.10 * Math.sin(time * 1.7), tail: 0.25, sway: swish });
    case 'scratch': {
      const go = sm(0, 0.7, t) * (1 - sm(c.of - 0.7, c.of - 0.05, t)), w = Math.sin(t * 8.5), p = { ...REAR, sway: 0.3 * Math.sin(time * 4), lids: 0.3 };
      for (const [g, s] of [['fR', 1], ['fL', -1]]) { p[`${g}y`] += 0.045 * s * w; p[`${g}z`] += 0.016 * Math.max(0, s * Math.cos(t * 8.5)); } // pulled down hard, lifted off, and up again
      p.rock = 0.05 * w; p.y += 0.004 * Math.cos(t * 17);
      return mix(pose({ tail: 0.2 }), p, go);
    }
    case 'stand': return pose({ tail: 0.2, sway: swish });
    case 'lie': return { ...(Math.abs(c.n) % 200 < 100 ? LIE : LOAF), sway: swish * 0.5, y: LIE.y + 0.0012 * breath, lids: c.petted ? 1 : 0.35 + 0.4 * sm(0.1, 0.5, Math.sin(time * 0.23)), turn: c.petted ? 0.2 * Math.sin(time) : 0.35 * Math.sin(time * 0.19), nod: LIE.nod + (c.petted ? 0.35 : 0) };
    case 'sleep': return { ...SLEEP, y: SLEEP.y + 0.0022 * Math.sin(time * 1.5), ears: SLEEP.ears + (Math.sin(time * 0.71) > 0.985 ? 0.5 : 0) };
    case 'stretch': return mix(S, STRETCH, sm(0, 0.9, t) * (1 - sm(2.3, 3.1, t)));
    case 'ready': return { ...LOW, nod: c.down ? -0.45 : 0.60, neck: c.down ? -0.1 : 0.1, sway: 0.1 * Math.sin(time * 6) };
    case 'stalk': { const w = sm(1.6, 2.6, t) * Math.sin(time * 15); return { ...LOW, y: 0.178, hips: -0.12, sway: 0.5 * Math.sin(time * 5), bend: 0.05 * w, rock: 0.05 * w, hRy: 0.006 * Math.max(0, w), hLy: 0.006 * Math.max(0, -w) }; }
    case 'jump': case 'pounce': {
      const f = Math.min(1, t / c.of), fly = pose({ y: 0.245, hips: 0.22, loin: 0.10, neck: 0.1, nod: -0.2, ...fore({ y: 0.10, z: -0.235, l: 0.3, t: 0.5 }), ...hind({ y: 0.04, z: 0.315, l: -0.75, t: -0.5 }), fLz: -0.215, hLz: 0.300, tail: 0.15, curl: 0.05 });
      const down = pose({ y: 0.225, hips: -0.24, nod: 0.1, ...fore({ y: 0.02, z: -0.205, l: 0.5, t: 1 }), ...hind({ y: 0.07, z: 0.10, l: 0.4, t: 0.8 }), fLz: -0.185, hLz: 0.12, tail: 0.5 });
      return mix(fly, down, sm(0.45, 0.9, f));
    }
    case 'bat': { const w = Math.max(0, Math.sin(t * 9)), q = Math.max(0, -Math.sin(t * 9)); return { ...LOW, y: 0.19, nod: -0.05, turn: 0.2 * Math.sin(t * 4.5), fRz: -0.185 - 0.045 * w, fRy: 0.055 * w, fRl: 0.5 - 0.5 * w, fRt: 1.36 - 0.9 * w, fLz: -0.175 - 0.03 * q, fLy: 0.04 * q, fLl: 0.5 - 0.5 * q, fLt: 1.36 - 0.9 * q, sway: 0.5 * Math.sin(time * 7), tail: 0.2 }; }
    case 'puzzled': return { ...SIT, turn: t < 1.6 ? 0.75 * sm(0, 0.35, t) : 0.75 - 1.5 * sm(1.6, 2.0, t) + 0.7 * sm(3.2, 3.6, t), nod: SIT.nod - 0.18, tilt: 0.16 * sm(0.4, 0.8, t), ears: -0.1 };
    case 'wash': return wash(t, time, swish);
    default: return { ...SIT, y: SIT.y + 0.001 * breath, sway: swish * 0.6, turn: 0.55 * sm(0.35, 0.7, Math.sin(time * 0.31)) - 0.5 * sm(0.35, 0.7, Math.sin(time * 0.23 + 2)), nod: SIT.nod - 0.10 * sm(0.3, 0.8, Math.sin(time * 0.17)), ears: Math.sin(time * 1.3) > 0.97 ? 0.4 : 0 };
  }
}
// It washes as cats do: it lifts a paw to its bowed head and licks the inside of it with short strokes, then draws the wet paw from behind the ear
// forward over ear, eye and cheek while the head leans into it, each time from a little farther back; licks again; and then it does its shoulder, and its breast.
const STROKE = [[0.052, 0.012, 0.030, -0.55, 0.40, 0.60], [0.036, 0.046, 0.012, -0.90, 0.10, 0.10], [0.028, 0.036, -0.034, -0.90, 0.05, -0.25], [0.026, 0.004, -0.062, -0.75, 0.30, -0.20], [0.012, -0.024, -0.080, -0.50, 0.70, 0.10]];
function wash(t, time, swish) {
  const r = t % 17, left = Math.floor(t / 17) % 2, s = left ? -1 : 1, lick = Math.sin(time * 15), p = { ...SIT, sway: swish * 0.4, left };
  const up = sm(0, 0.7, r) * (1 - sm(9.3, 10.0, r)), rub = r > 2.9 && r < 5.9 ? (r - 2.9) / 1.0 : r > 7.3 && r < 9.3 ? (r - 7.3) / 1.0 : -1;
  if (r < 10) {
    const g = left ? 'fL' : 'fR'; p.hand = up; p[`${g}o`] = 0.05 + 0.75 * up; p.chest = SIT.chest - 0.06 * up;
    if (rub >= 0) { // drawn over the ear
      const f = (rub % 1) ** 0.9, i = Math.min(3, Math.floor(f * 5 - 0.6 < 0 ? 0 : f * 5 - 0.6)), back = rub % 1 < 0.14, deep = Math.min(1, 0.55 + 0.25 * Math.floor(rub));
      const x = Math.min(1, Math.max(0, f * 5 - 0.6 - i)), P = STROKE[i].map((n, k) => n + (STROKE[i + 1][k] - n) * x);
      [p.u, p.v, p.w, p.a, p.b, p.c] = P; p.u *= s; p.a *= s; if (i === 0) p.w -= 0.03 * (1 - deep);
      const press = Math.sin(Math.PI * Math.min(1, rub % 1)); p.turn = -s * (0.18 + 0.30 * press); p.tilt = -s * (0.20 + 0.34 * press); p.nod = SIT.nod - 0.34 - 0.26 * press; p.neck = SIT.neck - 0.14; p[left ? 'earL' : 'earR'] = back ? 0.2 : 1.1 * sm(0.14, 0.3, f) * (1 - sm(0.55, 0.8, f)); p.lids = 1;
    } else { // licked
      p.u = s * 0.010; p.v = -0.044 + 0.012 * lick; p.w = -0.082; p.a = -s * 0.42; p.b = 0.85; p.c = 0.30; p.nod = SIT.nod + up * (-0.50 + 0.085 * lick); p.neck = SIT.neck - 0.20 * up; p.turn = -s * 0.14 * up; p.tilt = -s * 0.12 * up; p.lids = 0.62 * up; p.tongue = up * (0.55 + 0.45 * lick); p[left ? 'fLt' : 'fRt'] = 0.5;
    }
  } else if (r < 14) { // its shoulder: the head goes all the way around
    const k = sm(10, 10.9, r) * (1 - sm(13.2, 14, r)), l2 = Math.sin(time * 12); p.bend = -s * 0.42 * k; p.turn = -s * 1.55 * k; p.neck = SIT.neck + 0.08 * k; p.nod = SIT.nod - k * (0.62 - 0.13 * l2); p.tilt = s * 0.25 * k; p.lids = 0.6 * k; p.tongue = k * (0.5 - 0.5 * l2);
  } else { // its breast, chin pressed down
    const k = sm(14, 14.7, r) * (1 - sm(16.3, 17, r)), l2 = Math.sin(time * 12); p.nod = SIT.nod - k * (0.95 - 0.14 * l2); p.neck = SIT.neck - 0.10 * k; p.chest = SIT.chest + 0.10 * k; p.lids = 0.5 * k; p.tongue = k * (0.5 - 0.5 * l2);
  }
  return p;
}

const SPEED = { tail: 4, curl: 4, wrap: 4, sway: 6, turn: 6, tilt: 6, lids: 9, ears: 10, earR: 14, earL: 14, tongue: 30 };

export function makeCat() {
  const all = new THREE.Group(), body = new THREE.Group(), bones = {}, list = BONES.map(([name, on, p]) => {
    const b = bones[name] = new THREE.Bone();
    b.position.set(...p); if (on) b.position.sub(at[on]); b.rotation.order = 'YXZ'; (on ? bones[on] : body).add(b);
    return b;
  });
  body.add(bones.hips); all.add(body);
  body.updateMatrixWorld(true);
  const spot = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.86).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { dark: { value: 0.6 } }, vertexShader: 'varying vec2 at; void main() { at = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 at; uniform float dark; void main() { gl_FragColor = vec4(0.02, 0.008, 0.012, dark * pow(max(0.0, 1.0 - dot(at, at)), 1.6)); }' })); // the dark under it, so that it stands on the floor
  spot.position.set(0, 0.006, 0.02); spot.renderOrder = 1; all.add(spot);
  all.scale.setScalar(1.15); all.rotation.order = 'YXZ';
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
  const now = { ...S }, v = new THREE.Vector3(), V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
  let step = 0, n = null, since = 0, blink = 3, placed = false, begun = 0;

  // Where every joint is and how it is turned, measured from the cat as a whole. A joint is turned only against the one before it, so each
  // is worked out from the body to the paw: put() for what is turned by so much, aim() for a bone that has to point somewhere.
  const P = Object.fromEntries(BONES.map(([name]) => [name, V()])), G = Object.fromEntries(BONES.map(([name]) => [name, Q()])), q1 = Q(), m1 = new THREE.Matrix4(), e1 = new THREE.Euler();
  const place = (name) => { const o = on[name]; P[name].copy(bones[name].position); if (o) P[name].applyQuaternion(G[o]).add(P[o]); };
  const put = (name, x, y = 0, z = 0) => { bones[name].quaternion.setFromEuler(e1.set(x, y, z, 'YXZ')); G[name].copy(bones[name].quaternion); if (on[name]) G[name].premultiply(G[on[name]]); place(name); };
  const frame = (dir, axis, out) => { const d = V().copy(dir).normalize().negate(), x = V().copy(axis).addScaledVector(d, -axis.dot(d)).normalize(); return out.setFromRotationMatrix(m1.makeBasis(x, d, V().crossVectors(x, d))); };
  const REST = {};
  for (const side of ['R', 'L']) for (const [a, b] of [['arm', 'fore'], ['fore', 'paw'], ['paw', 'toe'], ['toe'], ['thigh', 'shin'], ['shin', 'hock'], ['hock', 'foot'], ['foot']]) REST[a + side] = frame(b ? V().subVectors(at[b + side], at[a + side]) : TOE[a], X, Q()).invert();
  const aim = (name, dir, axis) => { place(name); frame(dir, axis, G[name]).multiply(REST[name]); bones[name].quaternion.copy(q1.copy(G[on[name]]).invert()).multiply(G[name]); };
  // Two bones from `from` to `to`, with the joint between them toward `pole` -> where that joint is
  const knee = (from, to, a, b, pole) => {
    const u = V().subVectors(to, from), d = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-3, u.length())); u.normalize();
    const side = V().copy(pole).addScaledVector(u, -pole.dot(u)).normalize(), c = (a * a + d * d - b * b) / (2 * a * d);
    return { at: V().copy(from).addScaledVector(u, a * c).addScaledVector(side, a * Math.sqrt(Math.max(0, 1 - c * c))), u, side };
  };
  const lean = (l, round) => V().set(0, -Math.cos(l), -Math.sin(l)).applyAxisAngle(UP, round);
  function leg(front, side, s) {
    const g = (front ? 'f' : 'h') + side, [A, B, C, D] = (front ? ['arm', 'fore', 'paw', 'toe'] : ['thigh', 'shin', 'hock', 'foot']).map((k) => k + side), a = front ? LEN.arm : LEN.thigh, b = front ? LEN.fore : LEN.shin, c = front ? LEN.paw : LEN.hock;
    const round = front ? now.bend * 1.15 : 0, ball = V().set(s * now[`${g}x`], now[`${g}y`] + at[D].y, now[`${g}z`]), dir = lean(now[`${g}l`], round), toe = lean(now[`${g}t`], round);
    if (front) { ball.z -= now.straight; ball.applyAxisAngle(UP, round); ball.x += P.chest.x; ball.z += P.chest.z; } // a bent back takes the forepaws with it
    const pole = front ? V().set(s * now[`${g}o`], 0, 1).applyAxisAngle(UP, round) : V().set(s * now[`${g}o`], 0.15, -1);
    const hand = front && (now.left > 0.5) === (side === 'L') ? now.hand : 0;
    if (hand > 0.001) {
      const h = V().set(now.u, now.v + 0.022, now.w - 0.040).applyQuaternion(G.head).add(P.head), d = V().set(now.a, now.b, now.c).normalize().applyQuaternion(G.head);
      ball.lerp(h, hand); ball.z -= 0.055 * Math.sin(Math.PI * hand); dir.lerp(d, hand).normalize(); toe.lerp(d.clone().lerp(V().set(0, 0.1, 1).applyQuaternion(G.head), 0.35), hand).normalize(); pole.lerp(V().set(s * 0.75, -0.7, 0.35), hand);
    }
    const end = V().copy(ball).addScaledVector(dir, -c);
    if (front) { // the shoulder blade glides over the ribs: forward and back with the leg, down when it reaches, up when it carries
      const n = `blade${side}`, home = V().subVectors(at[n], at.chest); bones[n].position.copy(home);
      put(n, now.chestUp * -0.35 * (1 - hand) + 0.42 * Math.max(-0.9, Math.min(0.9, (P.chest.z - 0.072 - end.z) / 0.16)) * (1 - 0.3 * hand)); place(A);
      const far = P[A].distanceTo(end), most = (a + b) * 0.985, over = far > most ? Math.min(0.040, far - most) : far < (a + b) * 0.80 && hand < 0.5 ? -Math.min(0.016, ((a + b) * 0.80 - far) * 0.25) : 0;
      if (over) { bones[n].position.add(V().subVectors(end, P[A]).normalize().multiplyScalar(over).applyQuaternion(q1.copy(G.chest).invert())); place(n); }
    }
    place(A);
    let k = knee(P[A], end, a, b, pole);
    for (let i = 1; front && hand < 0.3 && k.at.y < 0.021 && i < 12; i++) k = knee(P[A], end, a, b, V().copy(pole).lerp(V().set(s, 0.55, 0.2).applyAxisAngle(UP, round), i / 12)); // elbows lie on the floor, not in it
    const axis = front ? V().crossVectors(k.side, k.u).normalize() : V().crossVectors(k.u, k.side).normalize();
    aim(A, V().subVectors(k.at, P[A]), axis); place(B); aim(B, V().subVectors(end, P[B]), axis); place(C);
    const flat = V().copy(X).applyAxisAngle(UP, round + (front ? 0 : -s * 0.10)).lerp(axis, hand).normalize();
    aim(C, dir, flat); place(D); aim(D, toe, flat);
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
      all.rotation.y += off * k(c.doing === 'climb' ? 9 : 5); all.rotation.x = c.tip || 0;
      if (c.n !== n) { n = c.n; since = time - c.u; begun = time; }
      const t = c.petted || c.doing === 'climb' ? c.u : time - since, to = want(c, t, time, step), quick = c.doing === 'jump' || c.doing === 'pounce' || c.doing === 'bat' ? 16 : c.doing === 'climb' ? 45 : c.doing === 'land' || c.doing === 'scratch' ? 20 : c.doing === 'walk' ? 7 + 60 * sm(0.1, 0.8, time - begun) : c.doing === 'wash' ? 17 : 5;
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
      b.hips.position.set(0, now.y, now.z);
      put('hips', now.hips, 0, now.rock); put('loin', now.loin, now.bend * 0.36, -now.rock * 0.8); put('spine', now.spine, now.bend * 0.42, -now.rock * 0.8); put('chest', now.chest, now.bend * 0.37, now.rock * 0.5);
      const t1 = now.hips, t2 = t1 + now.loin, t3 = t2 + now.spine; now.chestUp = t3 + now.chest;
      now.straight = now.z + (at.loin.z - at.hips.z) * Math.cos(t1) + (at.spine.z - at.loin.z) * Math.cos(t2) + (at.chest.z - at.spine.z) * Math.cos(t3);
      put('neck', now.neck * 0.6, now.bend * 0.35 + now.turn * 0.34, now.tilt * 0.2); put('nape', now.neck * 0.4 + now.nod * 0.35, now.bend * 0.25 + now.turn * 0.30, now.tilt * 0.3); put('head', now.nod * 0.65, now.turn * 0.36 + now.bend * 0.15, now.tilt * 0.5);
      for (let i = 0; i < 6; i++) { // from how the whole tail stands at its root, each joint bends a little more
        const w = now.sway * (0.3 + i * 0.18);
        b[`tail${i}`].rotation.set(i ? -now.curl : -now.tail - now.hips, (i ? now.wrap : now.wrap * 0.9) + w * 0.5, 0, 'YXZ');
      }
      for (const [s, side] of [[1, 'R'], [-1, 'L']]) { b[`lid${side}`].rotation.x = 1.02 * (1 - shut) - 0.10 * shut; const e = now.ears + now[`ear${side}`]; b[`ear${side}`].rotation.set(-0.5 * now[`ear${side}`], s * e * -0.9, -s * e * 0.5); }
      b.tongue.scale.setScalar(Math.max(0.001, Math.min(1, now.tongue * 1.6))); b.tongue.position.z = at.tongue.z - at.head.z - 0.010 * Math.max(0, now.tongue); b.tongue.rotation.x = -0.5 + 0.9 * now.tongue;
      leg(true, 'R', 1); leg(true, 'L', -1); leg(false, 'R', 1); leg(false, 'L', -1);
    },
  };
}
