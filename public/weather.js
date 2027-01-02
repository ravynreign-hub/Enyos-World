// What moves outside: mist on the river, low cloud at the northern cliff, smoke over the town, and two birds, a magpie and a raven.
// How much there is of it, and where the birds are, comes from sky.js, which the world's words for nems use too.
import * as THREE from 'three';
import sky from '/sky.js';
import { makeMagpie } from './magpie.js';

let magpie = null; // one for good: everything else here is drawn again whenever the sun has moved
const OUTSIDE = new THREE.Vector3(sky.PERCH.arch.x - 4, sky.PERCH.arch.y + 3, sky.PERCH.arch.z - 7); // it comes to the arch, and leaves it, by way of the open air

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

function makeRaven() {
  const bird = new THREE.Group(), dark = new THREE.MeshBasicMaterial({ color: 0x0b0a10, fog: false, side: THREE.DoubleSide }), grey = new THREE.MeshBasicMaterial({ color: 0x17151d, fog: false, side: THREE.DoubleSide });
  const add = (g, m = dark, to = bird) => { const q = new THREE.Mesh(g, m); to.add(q); return q; };
  add(new THREE.SphereGeometry(0.1, 7, 6).scale(0.85, 0.9, 1.9).translate(0, 0.14, 0));
  add(new THREE.SphereGeometry(0.065, 7, 6).translate(0, 0.25, -0.17));
  add(new THREE.ConeGeometry(0.022, 0.1, 5).rotateX(-Math.PI / 2).translate(0, 0.245, -0.27), grey);
  add(new THREE.BoxGeometry(0.1, 0.015, 0.2).translate(0, 0.12, 0.27), grey);
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.007, 0.007, 0.09, 4).translate(s * 0.035, 0.03, 0), grey);
  const wing = (s) => {
    const shape = new THREE.Shape([[0, -0.13], [s * 0.3, -0.16], [s * 0.62, -0.03], [s * 0.5, 0.12], [s * 0.26, 0.14], [0, 0.12]].map(([x, y]) => new THREE.Vector2(x, y)));
    const w = add(new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2), grey);
    w.position.set(s * 0.06, 0.18, 0);
    return w;
  };
  return { bird, wings: [wing(-1), wing(1)] };
}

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
  const flock = [{ ...makeRaven(), i: 1, last: null }];
  for (const f of flock) { f.bird.visible = false; all.add(f.bird); }
  magpie ||= { ...makeMagpie(), last: null, by: false, way: 0 };
  magpie.light(sun, high); all.add(magpie.bird);
  const goal = new THREE.Vector3(), was = new THREE.Vector3();

  function flies(time, dt, at, eye, food) { // the magpie. food: seeds lie on the ledge
    const f = magpie, here = f.bird.position, p = sky.PERCH[at], a = time * 0.19, arch = sky.PERCH.arch;
    const eats = at === 'arch' && food, hop = Math.floor(time / 2.7), odd = (n) => Math.abs(Math.sin(hop * 12.9898 + n * 78.233)) % 1;
    if (eats) goal.set(p.x + (odd(1) - 0.5) * 0.5, p.y + 0.01, p.z + 0.01 + 0.07 * odd(2)); // from one seed to the next, in small hops
    else if (p) goal.set(p.x, p.y, p.z);
    else if (at === 'circling') goal.set(6 + 24 * Math.cos(a), 31.5 + 1.2 * Math.sin(time * 0.5), 2 + 20 * Math.sin(a));
    else goal.set(-240, 50, 60);
    if (!f.last) here.copy(goal);
    else if (f.last !== at) f.by = at === 'arch' || here.distanceTo(arch) < 2;
    if (at !== 'gone' && !f.bird.visible && here.distanceTo(arch) > 60) here.set(arch.x - 34, arch.y + 15, arch.z - 26); // nobody saw where it was
    f.last = at;
    const last = goal.distanceTo(here);
    if (f.by) { if (here.distanceTo(OUTSIDE) < 0.8) f.by = false; else goal.copy(OUTSIDE); }
    was.copy(here);
    const d = goal.distanceTo(was), speed = p && !f.by ? Math.min(Math.max(11, d / 2.5), 1.2 + d * 2.2) : 11; // fast from far away, slower as it comes in to land
    here.lerp(goal, at === 'circling' && !f.by && d < 8 ? 1 - Math.exp(-3 * dt) : d > 0.001 ? Math.min(1, (speed * dt) / d) : 1);
    f.bird.visible = at !== 'gone' || last > 5;
    const close = !f.by && at === 'arch' && d < 0.75, flying = !close && (f.by || d > 0.03 || !p), dx = here.x - was.x, dz = here.z - was.z;
    const look = flying ? (Math.hypot(dx, dz) > 1e-5 && d > 0.3 ? Math.atan2(dx, dz) : f.way) : eats ? 0.3 - 1.7 * odd(3) : at === 'arch' ? -0.95 : -1.2; // on the ledge its side is to the room, and its tail hangs out over the edge
    f.way += Math.atan2(Math.sin(look - f.way), Math.cos(look - f.way)) * (1 - Math.exp(-dt * 7));
    f.bird.rotation.set(0, f.way, at === 'circling' && !f.by ? -0.25 : 0, 'YXZ');
    if (close && d > 0.03) here.y = goal.y + 0.05 * Math.abs(Math.sin(time * 16)); else if (close) here.y = goal.y;
    f.eats = !!eats && close;
    if (f.bird.visible) f.update(time, dt, { flying, eating: f.eats && d < 0.03, glide: flying && d > 2.5 - 2 * (at === 'circling') && Math.sin(time * 1.9) > 0.35, shade: !flying && at === 'arch', eye: eye && eye.distanceTo(here) < 14 ? eye : null });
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
    flies(time, dt, where[0], eye, seeds);
    for (const f of flock) {
      const at = where[f.i], p = sky.PERCH[at], a = time * 0.16 + f.i * 0.5;
      if (p) goal.set(p.x, p.y, p.z);
      else if (at === 'circling') goal.set(6 + 24 * Math.cos(a), 33 + f.i * 1.5 + 1.5 * Math.sin(time * 0.2 + f.i), 2 + 20 * Math.sin(a));
      else goal.set(-260, 60 + f.i * 8, 40 - f.i * 60);
      if (!f.last) { f.last = at; f.bird.position.copy(goal); }
      f.last = at;
      was.copy(f.bird.position);
      const d = goal.distanceTo(was);
      f.bird.position.lerp(goal, at === 'circling' && d < 8 ? 1 - Math.exp(-3 * dt) : d > 0.001 ? Math.min(1, (13 * dt) / d) : 1);
      f.bird.visible = at !== 'gone' || d > 5;
      const flying = d > 0.05 || at === 'circling', [l, r] = f.wings;
      if (flying) {
        const dx = f.bird.position.x - was.x, dz = f.bird.position.z - was.z;
        if (Math.hypot(dx, dz) > 1e-4) f.bird.rotation.set(0, Math.atan2(-dx, -dz), at === 'circling' ? 0.3 : 0, 'YXZ');
        const beat = at === 'circling' && Math.sin(time * 0.7 + f.i * 2) > -0.2 ? 0.12 : Math.sin(time * 17 + f.i) * 0.75; // it glides, and beats its wings now and then
        l.rotation.set(0, 0, -beat); r.rotation.set(0, 0, beat);
        l.scale.setScalar(1); r.scale.setScalar(1);
      } else { // sitting: wings folded, now and then it turns
        f.bird.rotation.set(0, (at === 'arch' ? 2.4 : 1.2) + 0.7 * Math.sign(Math.sin(time * 0.31 + f.i)) * Math.min(1, Math.abs(Math.sin(time * 0.31 + f.i)) * 6), 0);
        l.rotation.set(0, 0, 1.35); r.rotation.set(0, 0, -1.35);
        l.scale.set(0.42, 1, 1.15); r.scale.set(0.42, 1, 1.15);
      }
    }
  }
  return { all, update, eats: () => magpie.eats };
}
