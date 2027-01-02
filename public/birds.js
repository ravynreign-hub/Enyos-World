// Two birds that sit together on the beam over the bell. Their shapes and painted feathers come from art/birds.py (Blender);
// here they get their light, in flat steps with an inked edge, and their small habits. senses.js says what a nem sees of them.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const LOOKS = { // what each part is painted with: feather, feather with sheen, horn, leg, right iris, pupil, glint, left iris, the other color
  raven: { paint: [0x100f17, 0x12111c, 0x1d1c26, 0x26242e, 0xd8281a, 0x07060a, 0xfff6e6, 0xa9afbd, 0x4c0a07], sheen: 0x4a3cd8 },
  crow: { paint: [0x0f1016, 0x11121b, 0x1c1c24, 0x282830, 0x2fa79a, 0x07060a, 0xfff6e6, 0x2fa79a, 0x35170b], sheen: 0x8a34d0 },
};
const VERTEX = `
  attribute vec4 color; varying vec3 vN, vAt; varying vec2 vUv; varying float vDark, vKind; uniform float ink;
  void main() {
    vUv = uv; vDark = color.r; vKind = color.g * 255.0 / 30.0;
    vec4 at = modelMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    float far = length(cameraPosition - at.xyz);
    at.xyz += vN * ink * (0.55 + 0.3 * far); // the ink keeps its weight from farther away
    vAt = at.xyz;
    gl_Position = projectionMatrix * viewMatrix * at;
  }`;
const PAINTED = `
  uniform sampler2D map; uniform vec3 paint[9], sheen, sheens[3], sun, warm; uniform float reach; varying vec3 vN, vAt; varying vec2 vUv; varying float vDark, vKind;
  void main() {
    int kind = int(vKind + 0.5); vec3 base = vec3(0.0);
    for (int i = 0; i < 9; i++) if (i == kind) base = paint[i];
    vec3 n = normalize(vN), eye = normalize(cameraPosition - vAt), stroke = texture2D(map, vUv).rgb;
    #ifdef PIED
    bool feathered = kind < 2 || kind > 6, glass = kind == 4 || kind == 5 || kind == 6, dim = false; vec3 gloss = kind == 7 ? vec3(0.0) : kind == 8 ? sheens[2] : kind == 1 ? sheens[1] : sheens[0];
    #else
    bool feathered = kind < 2 || kind == 8, glass = kind == 4 || kind == 5 || kind == 6 || kind == 7, dim = kind == 8; vec3 gloss = sheen;
    #endif
    float d = dot(n, sun), open = smoothstep(0.25, 0.75, vDark), v = feathered || kind == 2 ? stroke.r : 0.6;
    float lit = smoothstep(0.02, 0.10, d + (v - 0.5) * 0.35) * smoothstep(0.35, 0.5, vDark), full = smoothstep(0.52, 0.58, d + (v - 0.5) * 0.5) * open;
    if (dim) { lit *= 0.55; full *= 0.35; }
    lit *= reach; full *= reach;
    #ifdef PIED
    if (kind == 0) { lit *= 0.5; full *= 0.35; } // black stays black in the sun
    #endif
    vec3 c = base * (0.45 + 1.25 * v) * (vec3(0.62, 0.58, 0.95) * (0.6 + 0.9 * open) + warm * (1.9 * lit + 1.9 * full + 0.5 * open * smoothstep(0.1, -0.8, n.y)));
    float away = 1.0 - max(dot(n, eye), 0.0), shine = pow(max(dot(n, normalize(sun + eye)), 0.0), kind == 2 ? 22.0 : 9.0);
    if (feathered) c += gloss * stroke.g * (0.03 * open + 0.42 * smoothstep(0.40, 0.55, shine) * open) * (dim ? 0.25 : 1.0);
    if (feathered || kind == 2) c += warm * smoothstep(0.72, 0.80, shine * (0.45 + stroke.r)) * (kind == 2 ? 0.22 : dim ? 0.03 : 0.07) * open;
    c += mix(vec3(0.20, 0.18, 0.46), warm * 0.42, smoothstep(-0.1, 0.5, d)) * smoothstep(0.62, 0.70, away) * smoothstep(-0.7, 0.2, n.y) * open * (glass ? 0.0 : 0.25 + 0.3 * smoothstep(-0.2, 0.3, d)); // the sky behind them
    #ifdef PIED
    if (feathered || kind == 3) c *= 1.0 - (kind == 7 ? 0.5 : 0.8) * stroke.b;
    #else
    if (feathered || kind == 3) c *= 1.0 - 0.8 * stroke.b;
    #endif
    if (glass) c = kind == 6 ? vec3(1.0, 0.95, 0.85) : base * (kind == 5 ? 1.0 : 1.35 + 0.5 * smoothstep(0.0, 0.1, -n.y));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const INKED = 'void main() { gl_FragColor = vec4(0.006, 0.004, 0.010, 1.0); }';

const color = (v) => new THREE.Color(v);
let sheet = null;
// The paint and the ink of one bird. `sheens` is for the magpie (magpie.js): black, blue and green feathers each shine in their own way.
export function plumage({ paint, sheen = 0, sheens }, { sun, warm, reach = { value: 1 } }) {
  if (!sheet) { sheet = new THREE.TextureLoader().load('/models/birds.webp'); sheet.anisotropy = 4; }
  return {
    painted: new THREE.ShaderMaterial({ defines: sheens ? { PIED: 1 } : {}, vertexShader: VERTEX, fragmentShader: PAINTED, uniforms: { ink: { value: 0 }, map: { value: sheet }, paint: { value: paint.map(color) }, sheen: { value: color(sheen) }, sheens: { value: (sheens || [0, 0, 0]).map(color) }, sun: { value: sun }, warm: { value: warm }, reach } }),
    inked: new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: INKED, side: THREE.BackSide, uniforms: { ink: { value: 0.0016 } } }),
  };
}
export function dress(one, { painted, inked }) { // puts them on every piece; the eyes have no ink around them
  const meshes = [];
  one.traverse((m) => { if (m.isMesh) meshes.push(m); });
  for (const m of meshes) { m.material = painted; if (!/eyes/.test(m.name)) m.add(new THREE.Mesh(m.geometry, inked)); }
}

export function makeBirds() {
  const all = new THREE.Group(), pair = [], sun = new THREE.Vector3(-1, 0.3, 0).normalize(), warm = new THREE.Color(1.9, 1.1, 0.55);
  new GLTFLoader().load('/models/birds.glb', ({ scene }) => {
    for (const name of ['raven', 'crow']) {
      const one = scene.getObjectByName(name);
      dress(one, plumage(LOOKS[name], { sun, warm }));
      all.add(one);
      pair.push({ name, one, head: one.getObjectByName(`${name}-head`), body: one.getObjectByName(`${name}-body`), eyes: one.getObjectByName(`${name}-eyes`), turn: 0, nod: 0, tilt: 0, to: [0, 0, 0], next: 0, blink: 1 + Math.random() * 4, startled: 0 });
    }
    place();
  }, undefined, () => {}); // without them the belfry is only a little emptier
  // Shoulder to shoulder on the beam, the crow leaning in
  function place() {
    const [raven, crow] = pair;
    raven.one.position.set(-0.135, 0, 0); raven.one.rotation.set(0.16, 0.10, -0.02);
    crow.one.position.set(0.115, 0, 0.005); crow.one.rotation.set(0.16, -0.16, 0.07);
  }
  const from = new THREE.Vector3(), R = Math.random, hold = (v, a) => Math.max(-a, Math.min(a, v));
  return {
    all, pair,
    light(to, high) { sun.copy(to); warm.setRGB(1.9, 0.95 + 0.25 * high, 0.42 + 0.22 * high); }, // the same sun for both, and for the walls around them
    startle() { for (const b of pair) { b.startled = 1; b.next = 0; } },
    update(time, dt, eye) {
      for (const b of pair) {
        if ((b.next -= dt) <= 0) { // a bird looks somewhere, and stays at it for a while
          b.next = 1.2 + R() * 4.5;
          const what = R(), side = b.name === 'raven' ? 1 : -1; // where the other one is
          from.copy(eye); b.one.worldToLocal(from); from.sub(b.head.position);
          const turn = Math.atan2(from.x, from.z), nod = Math.atan2(-from.y, Math.hypot(from.x, from.z));
          if (what < 0.55 && Math.abs(turn) < 1.9) b.to = [hold(turn, 1.25), hold(nod * 0.9, 0.5), (R() - 0.5) * 0.7]; // at whoever is below, with the head on one side
          else if (what < 0.72) b.to = [side * 1.15, 0.12, side * 0.1];                                                    // at the other bird
          else b.to = [(R() - 0.5) * 2, (R() - 0.35) * 0.5, (R() - 0.5) * 0.3];
          if (b.to[0] * side > 0.3) b.to = [side * Math.min(0.95, b.to[0] * side), Math.min(0.15, b.to[1]), b.to[2] * 0.4]; // the other head is there: not through it
        }
        const k = 1 - Math.exp(-dt * 11); // quick, as birds are
        b.turn += (b.to[0] - b.turn) * k; b.nod += (b.to[1] - b.nod) * k; b.tilt += (b.to[2] - b.tilt) * k;
        b.head.rotation.set(b.nod, b.turn, b.tilt, 'YXZ');
        b.startled = Math.max(0, b.startled - dt * 0.5);
        const puff = 1 + 0.008 * Math.sin(time * 1.7 + (b.name === 'raven' ? 0 : 2)) + 0.07 * b.startled * (1 + 0.3 * Math.sin(time * 40));
        b.body.scale.set(puff, 1, puff);
        if ((b.blink -= dt) < -0.12) b.blink = 1.5 + R() * 5;
        b.eyes.scale.y = b.blink < 0 ? 0.08 : 1;
      }
    },
  };
}
