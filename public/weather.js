// What moves outside: mist on the river, low cloud at the northern cliff, smoke over the town, and two birds, a magpie and a red kite.
// How much there is of it, and where the birds are, comes from sky.js, which the world's words for nems use too.
import * as THREE from 'three';
import sky from '/sky.js';
import { makeMagpie, makeKite } from './magpie.js';

let magpie = null, kite = null; // one for good: everything else here is drawn again whenever the sun has moved
// To a ledge of the belfry, and away from it, they go by way of the open air before it; and to the far side of the tower around its corner.
const before = (on) => { const q = sky.PERCH[on], { nx, nz, along } = sky.LEDGES[on] || sky.LEDGES['north left'], a = Math.sign(along) * 4; return new THREE.Vector3(q.x + (nx ? nx * 7 : a), q.y + 3, q.z + (nz ? nz * 7 : a)); };
const isLedge = (at) => at === 'arch' || !!sky.LEDGES[at];

function puff(seed) { // a soft, uneven patch
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = 256; c.height = 128;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 60; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()), x = 128 + Math.cos(a) * d * 76, y = 64 + Math.sin(a) * d * 26, size = 18 + r() * 24, k = g.createRadialGradient(x, y, 0, x, y, size);
    k.addColorStop(0, 'rgba(255,255,255,0.13)'); k.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = k; g.fillRect(x - size, y - size, size * 2, size * 2);
  }
  return new THREE.CanvasTexture(c);
}
const PUFFS = [puff(11), puff(97)];

export function makeWeather({ land, banks, high, glow, hazeAt, sun }) {
  const all = new THREE.Group(), soft = [];
  const tint = (x, y, z, k) => new THREE.Color().setRGB(...hazeAt(x, y, z).map((v, i) => Math.min(1, v * k + [0.1, 0.09, 0.1][i])), THREE.SRGBColorSpace);
  const patch = (what, x, y, z, w, h, much, i) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: PUFFS[i % 2], color: tint(x, 2, z, what === 'mist' ? 1.25 : 1.35), transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false }));
    m.position.set(x, y, z); m.scale.set(w, h, 1);
    all.add(m); soft.push({ m, what, much, x, i });
  };
  for (let i = 0; i < 22; i++) { // along the water, all the way down the valley
    const [a, b] = banks[Math.floor(28 + i * 5)], x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, big = 1 + Math.max(0, -x) / 220;
    patch('mist', x, a.y + 2.4 * big, z, 46 * big, 9 * big, 0.95, i);
  }
  for (let i = 0; i < 11; i++) patch('cloud', -130 + i * 30, 14 + 5 * Math.sin(i * 2.4), -88 - 3 * Math.cos(i * 1.7), 62, 19, 0.95, i);
  // Smoke: each thread is a row of puffs that rise, widen and thin out
  const smoke = [];
  if (glow) for (const [x, z] of [[31, -51], [43, -66], [56, -50], [74, -64], [83, -60], [44, 53]]) for (let i = 0; i < 9; i++) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: PUFFS[i % 2], color: new THREE.Color().setRGB(0.42 + 0.1 * high, 0.38 + 0.08 * high, 0.42, THREE.SRGBColorSpace), transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false }));
    all.add(m); smoke.push({ m, x, z, y: land(x, z) + 4.5, from: i / 9 });
  }
  magpie ||= { ...makeMagpie(), last: null, path: [], way: 0, hops: 1, corner: new THREE.Vector3(54, 27, -15) };
  kite ||= { ...makeKite(), last: null, path: [], way: 0, hops: 0.4, corner: new THREE.Vector3(54, 27, 9) };
  for (const f of [magpie, kite]) { f.light(sun, high); all.add(f.bird); }
  const goal = new THREE.Vector3(), was = new THREE.Vector3();

  // One step of a bird toward where it belongs. To a perch it comes slower and slower; on a ledge with seeds it goes from one to the next, in small hops.
  function goes(f, time, dt, at, { ring, away, cruise, landing }) {
    const here = f.bird.position, p = sky.PERCH[at], food = sky.LEDGES[at], n = Math.floor(time / 2.7 + f.hops), odd = (k) => Math.abs(Math.sin(n * 12.9898 + k * 78.233)) % 1;
    if (food) { const a = (odd(1) - 0.5) * (f === kite ? 0.3 : food.nx < 0 ? 0.36 : 0.5), b = 0.01 + 0.07 * odd(2); goal.set(p.x - food.nx * b + (food.nz ? a : 0), p.y + 0.01, p.z - food.nz * b + (food.nx ? a : 0)); }
    else if (p) goal.set(p.x, p.y - (at === 'pinnacle' ? 0.06 : 0), p.z); // its toes close around the point
    else if (at === 'circling') goal.set(...ring);
    else goal.set(...away);
    if (!f.last) here.copy(goal);
    else if (f.last !== at) {
      const from = isLedge(f.last) && here.distanceTo(sky.PERCH[f.last]) < 2 && !(f.last === 'arch' && at === 'north left') && !(at === 'arch' && f.last === 'north left') ? f.last : null, far = (on) => (/^east/.test(on) ? [f.corner] : []);
      f.path = from ? [before(from), ...far(from)] : [];
      if (isLedge(at) && !(isLedge(f.last) && !from && here.distanceTo(sky.PERCH[at]) < 2)) f.path.push(...far(at), before(at));
      if (at !== 'gone' && !f.bird.visible && isLedge(at) && here.distanceTo(goal) > 60) here.set(goal.x - 34, goal.y + 15, goal.z + (f === kite ? 26 : -26)); // nobody saw where it was
    }
    f.last = at;
    const last = goal.distanceTo(here);
    while (f.path.length && here.distanceTo(f.path[0]) < 0.8) f.path.shift();
    const by = f.path.length > 0;
    if (by) goal.copy(f.path[0]);
    was.copy(here);
    const d = goal.distanceTo(was), speed = by ? (food ? Math.max(cruise, d / 1.5) : cruise) : p ? Math.min(Math.max(cruise, d / 2.5), 1.2 + d * landing) : cruise;
    here.lerp(goal, at === 'circling' && !by && d < 8 ? 1 - Math.exp(-3 * dt) : d > 0.001 ? Math.min(1, (speed * dt) / d) : 1);
    f.bird.visible = at !== 'gone' || last > 5;
    const close = !by && isLedge(at) && d < 0.75, flying = !close && (by || d > 0.03 || !p), dx = here.x - was.x, dz = here.z - was.z;
    const inward = food ? Math.atan2(-food.nx, -food.nz) : 0;
    if (close) here.y = goal.y + (d > 0.03 ? 0.05 * f.hops * Math.abs(Math.sin(time * 16)) : 0);
    f.eats = !!food && close;
    return { d, by, flying, close, food, still: food ? inward + (1.7 * odd(3) - 0.3) * Math.sign(food.along * (food.nx - food.nz)) : 0, ahead: flying && Math.hypot(dx, dz) > 1e-5 && d > 0.3 ? Math.atan2(dx, dz) : f.way, circles: at === 'circling' && !by && d < 8 };
  }
  const faces = (f, look, dt, quick) => { f.way += Math.atan2(Math.sin(look - f.way), Math.cos(look - f.way)) * (1 - Math.exp(-dt * quick)); };
  const sees = (f, eye) => (eye && eye.distanceTo(f.bird.position) < 14 ? eye : null);

  function flies(time, dt, at, eye) { // the magpie
    const f = magpie, a = time * 0.19, m = goes(f, time, dt, at, { ring: [6 + 24 * Math.cos(a), 31.5 + 1.2 * Math.sin(time * 0.5), 2 + 20 * Math.sin(a)], away: [-240, 50, 60], cruise: 11, landing: 2.2 });
    faces(f, m.flying ? m.ahead : m.food ? m.still : at === 'arch' ? -0.95 : -1.2, dt, 7); // on the ledge its side is to the room, and its tail hangs out over the edge
    f.bird.rotation.set(0, f.way, at === 'circling' && !m.by ? -0.25 : 0, 'YXZ');
    if (f.bird.visible) f.update(time, dt, { flying: m.flying, eating: f.eats && m.d < 0.03, glide: m.flying && m.d > 2.5 - 2 * (at === 'circling') && Math.sin(time * 1.9) > 0.35, shade: !m.flying && isLedge(at) && !/^west/.test(at), eye: sees(f, eye) });
  }

  function soars(time, dt, at, eye) { // the kite: it hardly ever beats its wings, and steers with its tail
    const f = kite, a = time * 0.15 + 0.5, wide = 1 + 0.25 * Math.sin(time * 0.031), m = goes(f, time, dt, at, { ring: [6 + 25 * wide * Math.cos(a), 34.5 + 2.5 * Math.sin(time * 0.11), 2 + 21 * wide * Math.sin(a)], away: [-260, 75, -20], cruise: 13, landing: 1.6 });
    faces(f, m.flying ? m.ahead : m.food ? m.still : -1.9 + 0.8 * Math.sign(Math.sin(time * 0.05)), dt, 4);
    f.bird.rotation.set(0, f.way, m.circles ? 0.34 + 0.06 * Math.sin(time * 0.5) : 0, 'YXZ');
    if (f.bird.visible) f.update(time + 0.7, dt, { flying: m.flying, eating: f.eats && m.d < 0.03, glide: m.flying && (m.circles ? Math.sin(time * 0.43) < 0.86 : m.d > 4 && Math.sin(time * 0.9) > -0.2), steer: m.flying ? 0.28 * Math.sin(time * 0.8) : 0, shade: !m.flying && isLedge(at) && !/^west/.test(at), eye: m.food ? sees(f, eye) : null });
  }

  function update(time, dt, now, people, eye, seeds) {
    const much = { mist: sky.mist(now), cloud: sky.cloud(now) };
    for (const { m, what, much: k, x, i } of soft) {
      m.material.opacity = k * Math.min(1, Math.max(0, much[what] - 0.12) * 1.25) * (0.82 + 0.18 * Math.sin(time * 0.05 + i * 2));
      m.position.x = x + 9 * Math.sin(time * 0.012 + i * 1.3);
      m.visible = m.material.opacity > 0.01;
    }
    for (const { m, x, z, y, from } of smoke) {
      const t = (time * 0.028 + from) % 1;
      m.position.set(x + 13 * t * t + Math.sin(time * 0.4 + from * 9 + t * 5) * 0.7 * t, y + t * 38, z - 2 * t);
      m.scale.set(3 + 11 * t, 4 + 9 * t, 1);
      m.material.opacity = 0.62 * Math.min(1, t * 8) * (1 - t);
    }
    const where = sky.birds(now, people, seeds);
    flies(time, dt, where[0], eye);
    soars(time, dt, where[1], eye);
  }
  return { all, update, eats: () => [magpie, kite].filter((f) => f.eats).map((f) => f.bird.position.toArray()) };
}
