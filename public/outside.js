// What lies outside the windows: a valley at evening, and to the east the rest of the Reliquary (reliquary.js). Grassland far below, cliffs with trees to the north and south, and a
// river that winds away to the west, toward the low sun. Everything is drawn in its final color, so no lamp has to light it.
// The room is the upper gallery, so the ground is far down. views.js tells nems the same in words: keep the two in step.
// It is drawn for where the sun is now, and drawn again when the sun has moved on (index.html).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeReliquary } from './reliquary.js';
import { makeWeather } from './weather.js';

const GROUND = -20, EYE = new THREE.Vector3(0, 1.6, 0);
const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function rng(seed) { // the same valley for everyone
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The evening sky: gold low in the west, then rose, then deep blue. The shader below has the same colors.
const GOLD = { goldW: [1.0, 0.66, 0.34], goldE: [0.27, 0.25, 0.37], roseW: [0.74, 0.44, 0.45], roseE: [0.16, 0.17, 0.31], top: [0.09, 0.11, 0.25] };
const EMBER = { goldW: [0.94, 0.42, 0.17], goldE: [0.19, 0.18, 0.31], roseW: [0.52, 0.25, 0.34], roseE: [0.10, 0.11, 0.24], top: [0.05, 0.065, 0.18] }; // when the sun is lowest
let SKY = GOLD;
function skyAt(x, y, z, sun) {
  const flat = Math.hypot(x, z) || 1, w = ((x * sun.x + z * sun.z) / flat / Math.hypot(sun.x, sun.z)) * 0.5 + 0.5, h = Math.max(0, y / Math.hypot(flat, y));
  return mix(mix(mix(SKY.goldE, SKY.goldW, w ** 4), mix(SKY.roseE, SKY.roseW, w ** 5), smooth(0, 0.26, h)), SKY.top, smooth(0.18, 0.85, h));
}

// How high the land is. The cliffs stand to the north and south, all along the valley.
const wave = (x, z) => Math.sin(x * 0.031 + z * 0.017) + Math.sin(x * 0.013 - z * 0.041 + 2) + 0.5 * Math.sin(x * 0.09 + z * 0.07);
const edge = (x, side) => 94 + 8 * Math.sin(x * 0.021 + side) + 5 * Math.sin(x * 0.067 + side * 2);
function land(x, z) {
  const side = z < 0 ? 0 : 3, e = edge(x, side), a = Math.abs(z);
  const cliff = smooth(e, e + 9, a) * 0.55 + smooth(e + 13, e + 24, a) * 0.45; // two steps with a ledge between
  const far = smooth(-420, -640, x) * (15 + 9 * Math.sin(z * 0.03) + 6 * Math.sin(z * 0.011 + 1)), east = smooth(120, 300, x) * (17 + 5 * Math.sin(z * 0.04));
  return GROUND + wave(x, z) * 0.35 + cliff * (48 + 7 * Math.sin(x * 0.017 + side) + 3 * wave(x * 2, z)) + (1 - cliff) * (far + east);
}

export function makeOutside(sunDir, high = 1, glow = null) { // high: 1 when the sun is at its highest, 0 at its lowest
  SKY = Object.fromEntries(Object.keys(GOLD).map((k) => [k, mix(EMBER[k], GOLD[k], high)]));
  const all = new THREE.Group(), sun = sunDir.clone().normalize(), r = rng(2031), at = new THREE.Vector3(), c = new THREE.Color();
  // A color as it looks from the gallery: evening light on it, and haze between.
  function seen(color, light, p) {
    const d = p.distanceTo(EYE), haze = skyAt(p.x, 0, p.z, sun), warm = mix([1.1, 0.6, 0.36], [1.12, 0.93, 0.72], high), cool = mix([0.42, 0.48, 0.74], [0.62, 0.7, 0.95], high);
    const lit = color.map((v, i) => v * (0.5 * cool[i] + 1.0 * Math.max(0, light) * warm[i]));
    return c.setRGB(...mix(lit, haze, (1 - Math.exp(-d / 330)) * 0.92).map(clamp), THREE.SRGBColorSpace);
  }
  const paint = () => new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false });

  // The sky, with thin clouds in the west and the sun where its light comes from.
  const f = (v) => `vec3(${v.map((n) => n.toFixed(3)).join(',')})`;
  all.add(new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { sun: { value: sun } },
    vertexShader: 'varying vec3 dir; void main() { dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 sun; varying vec3 dir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float around(vec2 p, float n) { // smooth noise; once around the sky (n) it meets itself without a seam
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = mod(i.x, n), b = mod(i.x + 1.0, n);
        return mix(mix(hash(vec2(a, i.y)), hash(vec2(b, i.y)), f.x), mix(hash(vec2(a, i.y + 1.0)), hash(vec2(b, i.y + 1.0)), f.x), f.y); }
      void main() {
        vec3 d = normalize(dir);
        float w = dot(normalize(d.xz), normalize(sun.xz)) * 0.5 + 0.5, h = max(0.0, d.y);
        vec3 col = mix(mix(mix(${f(SKY.goldE)}, ${f(SKY.goldW)}, pow(w, 4.0)), mix(${f(SKY.roseE)}, ${f(SKY.roseW)}, pow(w, 5.0)), smoothstep(0.0, 0.26, h)), ${f(SKY.top)}, smoothstep(0.18, 0.85, h));
        float along = atan(d.z, -d.x), turn = along / 6.2831853, streak = around(vec2(turn * 32.0, h * 46.0), 32.0) * 0.6 + around(vec2(turn * 82.0 + 7.0, h * 110.0), 82.0) * 0.4;
        col = mix(col, mix(vec3(0.30, 0.25, 0.38), ${f(mix([0.95, 0.34, 0.24], [1.0, 0.56, 0.42], high))}, pow(w, 6.0)), smoothstep(0.5, 0.85, streak) * smoothstep(0.03, 0.12, h) * (1.0 - smoothstep(0.35, 0.6, h)) * 0.55);
        float s = max(0.0, dot(d, sun));
        col += ${f(mix([1.0, 0.42, 0.16], [1.0, 0.62, 0.3], high))} * (pow(s, 14.0) * 0.22 + pow(s, 260.0) * 0.5) + ${f(mix([1.0, 0.7, 0.42], [1.0, 0.9, 0.7], high))} * smoothstep(0.9988, 0.9993, s);
        float star = step(${mix([0.991], [0.9975], high)[0].toFixed(4)}, hash(floor(vec2(along * 160.0, h * 160.0)))) * (1.0 - w) * smoothstep(0.12, 0.4, h);
        gl_FragColor = vec4(pow(clamp(col + star * 0.6, 0.0, 1.0), vec3(2.2)), 1.0);
        #include <colorspace_fragment>
      }`,
  })));

  // The land, one flat color for each small face. Finer where it is near.
  const xs = [], zs = [];
  for (let x = -760; x < 420;) { xs.push(x); x += Math.abs(x) > 420 ? 26 : Math.abs(x) > 180 ? 13 : 9; }
  for (let z = -190; z <= 190; z += Math.abs(z) > 84 ? 4.5 : 9) zs.push(z);
  const pos = [], col = [], P = (x, z) => new THREE.Vector3(x, land(x, z), z), n = new THREE.Vector3();
  for (let i = 0; i + 1 < xs.length; i++) {
    for (let k = 0; k + 1 < zs.length; k++) {
      const [a, b, d, e] = [P(xs[i], zs[k]), P(xs[i], zs[k + 1]), P(xs[i + 1], zs[k]), P(xs[i + 1], zs[k + 1])];
      for (const [u, v, w] of [[a, b, d], [d, b, e]]) {
        n.subVectors(v, u).cross(at.subVectors(w, u)).normalize();
        at.copy(u).add(v).add(w).divideScalar(3);
        const steep = 1 - smooth(0.45, 0.8, n.y), shade = 0.88 + r() * 0.24;
        const color = mix([0.40, 0.47, 0.22], [0.47, 0.42, 0.37], steep).map((q) => q * shade);
        const { r: cr, g, b: cb } = seen(color, n.dot(sun), at);
        for (const p of [u, v, w]) { pos.push(p.x, p.y, p.z); col.push(cr, g, cb); }
      }
    }
  }
  const mesh = (p, q) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(q, 3));
    return new THREE.Mesh(geo, paint());
  };
  all.add(mesh(pos, col));

  // The river: from under the south cliff it turns west and winds away. It gives the sky back.
  const way = new THREE.CatmullRomCurve3([[330, 62], [180, 70], [60, 72], [-20, 72], [-75, 60], [-115, 30], [-165, -8], [-225, -16], [-290, 10], [-370, 20], [-460, -8], [-560, -4], [-700, 14]].map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const wet = [], blue = [], banks = [];
  for (let i = 0; i <= 150; i++) {
    const p = way.getPoint(i / 150), t = way.getTangent(i / 150), half = 7 + 4 * smooth(-120, -500, p.x);
    banks.push([1, -1].map((s) => { const x = p.x - t.z * half * s, z = p.z + t.x * half * s; return new THREE.Vector3(x, Math.max(land(x, z), land(p.x, p.z)) + 0.5, z); }));
  }
  for (let i = 0; i < 150; i++) {
    const [a, b] = banks[i], [d, e] = banks[i + 1];
    for (const p of [a, d, b, b, d, e]) {
      const s = skyAt(p.x, EYE.y - p.y, p.z, sun), { r: cr, g, b: cb } = c.setRGB(...s.map((v) => clamp(v * 0.95 + 0.04)), THREE.SRGBColorSpace);
      wet.push(p.x, p.y, p.z); blue.push(cr, g, cb);
    }
  }
  const river = mesh(wet, blue);
  river.material.side = THREE.DoubleSide;
  all.add(river);

  // Trees: thick on the cliffs and their ledges, a few in the grass, and a dark line in the east.
  const cone = (radius, tall, y) => new THREE.ConeGeometry(radius, tall, 6).translate(0, y, 0).toNonIndexed();
  const fir = mergeGeometries([cone(0.3, 0.6, 0.45), cone(0.23, 0.5, 0.75)]), round = mergeGeometries([[0.27, 0, 0.62, 0], [0.22, 0.17, 0.42, 0.06], [0.23, -0.15, 0.45, -0.1]].map(([size, x, y, z]) => new THREE.IcosahedronGeometry(size, 0).rotateY(x * 9).translate(x, y, z)));
  for (const g of [fir, round]) { // the side toward the sun is lighter
    g.computeVertexNormals();
    const q = [], m = g.attributes.normal;
    for (let i = 0; i < m.count; i++) { const v = 0.5 + 0.35 * (m.getY(i) * 0.5 + 0.5) + 0.6 * Math.max(0, m.getX(i) * sun.x + m.getY(i) * sun.y + m.getZ(i) * sun.z); q.push(v, v * 0.97, v * 0.9); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(q, 3));
  }
  const spots = [[], []], plant = (x, z, tall) => spots[r() < 0.6 ? 0 : 1].push([x, z, tall]);
  for (let i = 0; i < 2300; i++) {
    const side = r() < 0.5 ? -1 : 1, x = 330 - 900 * r() ** 0.8, a = edge(x, side < 0 ? 0 : 3) + 3 + 62 * r() ** 1.3;
    plant(x, side * a, 6 + 6 * r());
  }
  for (let i = 0; i < 260; i++) plant(210 + 90 * r(), -85 + 170 * r(), 7 + 6 * r());
  for (let i = 0; i < 60; i++) { const x = -60 - 420 * r(), z = -80 + 160 * r(); if (banks.every(([p]) => Math.hypot(p.x - x, p.z - z) > 22)) plant(x, z, 5 + 4 * r()); }
  const put = new THREE.Object3D();
  spots.forEach((list, kind) => {
    const trees = new THREE.InstancedMesh([fir, round][kind], paint(), list.length);
    list.forEach(([x, z, tall], i) => {
      put.position.set(x, land(x, z) - 0.6, z);
      put.scale.set(tall * (kind ? 1 : 0.8), tall, tall * (kind ? 1 : 0.8));
      put.updateMatrix();
      trees.setMatrixAt(i, put.matrix);
      const k = 0.8 + r() * 0.4;
      trees.setColorAt(i, seen((kind ? [0.38, 0.42, 0.18] : [0.22, 0.34, 0.2]).map((v) => v * k), 0.5, put.position));
    });
    all.add(trees);
  });
  all.add(makeReliquary({ seen, land, sun, high, glow }));
  all.traverse((o) => { o.frustumCulled = false; o.matrixAutoUpdate = false; });
  const weather = makeWeather({ land, banks, high, glow, sun, hazeAt: (x, y, z) => skyAt(x, y, z, sun) });
  all.add(weather.all);
  return { all, update: weather.update, eats: weather.eats };
}
