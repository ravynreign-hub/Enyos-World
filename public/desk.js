// The writing desk: dark oak, with a candle, an inkwell, a quill and an open book. It stands with its back to z = 0 and faces +z.
// senses.js tells nems the same in words (`desk`): keep the two in step.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const DESK = { w: 1.5, d: 0.7 };

export function makeDesk() {
  const all = new THREE.Group(), parts = [], c = new THREE.Color();
  function add(g, color, x, y, z) {
    if (g.index) g = g.toNonIndexed();
    g.translate(x, y, z);
    c.set(color);
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
    parts.push(g);
  }
  const box = (w, h, d, color, x, y, z) => add(new THREE.BoxGeometry(w, h, d), color, x, y, z);
  const OAK = 0x5a3a22, DARK = 0x3a2415, BRASS = 0xb08a3a, { w, d } = DESK, mid = 0.2 + (d - 0.2) / 2;
  box(w, 0.05, d, OAK, 0, 0.8, d / 2);
  box(w - 0.12, 0.14, d - 0.26, DARK, 0, 0.705, mid);
  for (const x of [-0.34, 0.34]) { box(0.56, 0.1, 0.02, OAK, x, 0.705, d - 0.02); add(new THREE.SphereGeometry(0.018, 8, 6), BRASS, x, 0.705, d); }
  for (const x of [-(w / 2) + 0.07, w / 2 - 0.07]) {
    for (const z of [0.27, d - 0.07]) add(new THREE.CylinderGeometry(0.036, 0.026, 0.64, 8), OAK, x, 0.32, z);
    box(0.035, 0.035, d - 0.34, DARK, x, 0.16, mid);
  }
  box(w - 0.14, 0.035, 0.035, DARK, 0, 0.16, mid);
  // the open book, a little toward whoever stands there
  box(0.56, 0.018, 0.36, 0x54301c, 0, 0.835, 0.44);
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.262, 0.026, 0.33).rotateZ(s * 0.07), 0xd9c9a4, s * 0.134, 0.856, 0.44);
    for (let i = 0; i < 7; i++) add(new THREE.BoxGeometry(0.19 - (i % 3) * 0.02, 0.001, 0.004).rotateZ(s * 0.07), 0x8a7a5c, s * 0.134, 0.8705, 0.33 + i * 0.035);
  }
  add(new THREE.CylinderGeometry(0.034, 0.042, 0.055, 10), 0x1c2030, 0.42, 0.852, 0.36);
  add(new THREE.ConeGeometry(0.016, 0.26, 5).rotateZ(-0.5), 0xd8d2c4, 0.475, 0.98, 0.36);
  // the candle: a brass dish with a ring to carry it by, a socket, and wax that has run over on one side
  const X = -0.5, Z = 0.3, WAX = 0xe9dcb8;
  add(new THREE.LatheGeometry([[0, 0], [0.075, 0], [0.1, 0.018], [0.104, 0.026], [0.096, 0.024], [0.07, 0.008], [0, 0.008]].map(([a, b]) => new THREE.Vector2(a, b)), 24), BRASS, X, 0.826, Z);
  add(new THREE.TorusGeometry(0.028, 0.006, 8, 16), BRASS, X - 0.125, 0.85, Z);
  add(new THREE.CylinderGeometry(0.036, 0.03, 0.045, 16), BRASS, X, 0.855, Z); add(new THREE.TorusGeometry(0.036, 0.006, 8, 20).rotateX(Math.PI / 2), BRASS, X, 0.878, Z);
  add(new THREE.LatheGeometry([[0, 0], [0.0265, 0], [0.026, 0.13], [0.0275, 0.15], [0.024, 0.158], [0.016, 0.15], [0, 0.146]].map(([a, b]) => new THREE.Vector2(a, b)), 18), WAX, X, 0.875, Z); // a little hollow at the top
  for (const [a, long, r, y] of [[0.5, 0.09, 0.0075, 0.975], [0.95, 0.045, 0.006, 1.0], [2.6, 0.06, 0.0065, 0.99], [4.3, 0.1, 0.007, 0.965], [5.2, 0.03, 0.006, 1.01]]) { // drips, each with a bead at its end
    add(new THREE.CapsuleGeometry(r, long, 4, 8), WAX, X + 0.027 * Math.cos(a), y, Z + 0.027 * Math.sin(a));
    add(new THREE.SphereGeometry(r * 1.35, 8, 6), WAX, X + 0.0285 * Math.cos(a), y - long / 2, Z + 0.0285 * Math.sin(a));
  }
  add(new THREE.SphereGeometry(0.042, 14, 8).scale(1.1, 0.16, 0.9), WAX, X + 0.03, 0.838, Z + 0.025); // and a pool in the dish
  add(new THREE.CylinderGeometry(0.0022, 0.0028, 0.022, 6).rotateZ(-0.18), 0x18100a, X + 0.001, 1.03, Z);

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  material.onBeforeCompile = (shader) => { // a little of its own color, as on the bookshelf
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(0.12, 0.1, 0.08);');
  };
  const body = new THREE.Mesh(mergeGeometries(parts), material);
  body.castShadow = body.receiveShadow = true;
  // the flame: a drop of light, blue at the wick, with a paler one inside it
  const drop = (w, h) => new THREE.LatheGeometry([[0, 0], [0.55, 0.12], [0.95, 0.3], [0.9, 0.45], [0.55, 0.7], [0.2, 0.9], [0, 1]].map(([a, b]) => new THREE.Vector2(a * w, b * h)), 14), flame = new THREE.Group();
  const outer = drop(0.0125, 0.058), { position: q } = outer.attributes, low = new THREE.Color(0x5a6bd8), warm = new THREE.Color(0xff9a35), high = new THREE.Color(0xffd27a);
  outer.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: q.count }, (_, i) => { const t = q.getY(i) / 0.058; c.copy(t < 0.25 ? low.clone().lerp(warm, t * 4) : warm.clone().lerp(high, Math.min(1, (t - 0.25) * 1.6))); return [c.r, c.g, c.b]; }).flat(), 3));
  flame.add(new THREE.Mesh(outer, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, opacity: 0.85 })), new THREE.Mesh(drop(0.0068, 0.036).translate(0, 0.008, 0), new THREE.MeshBasicMaterial({ color: 0xfff3cf, toneMapped: false })));
  flame.position.set(X + 0.003, 1.034, Z);
  flame.children[0].onBeforeRender = () => { const t = performance.now() / 1000; flame.scale.set(1 + 0.05 * Math.sin(t * 13), 1 + 0.09 * Math.sin(t * 9.1) + 0.05 * Math.sin(t * 21), 1); flame.rotation.z = 0.05 * Math.sin(t * 3.1) + 0.03 * Math.sin(t * 7.7); };
  const light = new THREE.PointLight(0xffb060, 1.5, 6, 1.8);
  light.position.set(-0.45, 1.24, 0.42);
  all.add(body, flame, light);
  return all;
}
