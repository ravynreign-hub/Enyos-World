// Figures sculpted and painted in Blender (art/people.py): here they get their colors, the room's own light in flat steps,
// and an inked edge. Each part of the file is named after the joint it turns around; looks.js has the joints.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const files = new Map(); // name -> a promise of { part: geometry and size }
export function load(name) {
  if (!files.has(name)) {
    const fetched = (left) => new GLTFLoader().loadAsync(`/models/${name}.glb`).catch((e) => { if (!left) throw e; return new Promise((r) => setTimeout(r, 3000)).then(() => fetched(left - 1)); });
    const p = fetched(3).then(({ scene }) => { const parts = {}; scene.traverse((m) => { if (m.isMesh) parts[m.name] = { geometry: m.geometry, size: m.scale.x }; }); return parts; });
    p.catch(() => files.delete(name)); // try again the next time someone comes in
    files.set(name, p);
  }
  return files.get(name);
}

const STEPS = (() => { // how light falls: shade, half light, full light, with a short way between
  const n = 64, d = new Uint8Array(n * 4), s = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < n; i++) { const x = i / (n - 1), v = 0.05 + 0.5 * s(0.5, 0.56, x) + 0.45 * s(0.72, 0.77, x); d.fill(Math.round(v * 255), i * 4, i * 4 + 4); }
  const t = new THREE.DataTexture(d, n, 1); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
})();
let brush = null;

export function paint(glow) {
  brush ||= Object.assign(new THREE.TextureLoader().load('/models/brush.png'), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 });
  const m = new THREE.MeshToonMaterial({ gradientMap: STEPS, emissive: 0xffffff, emissiveIntensity: glow });
  m.onBeforeCompile = (s) => {
    s.uniforms.brush = { value: brush };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 color, _shade; varying vec4 vTint, vShade; varying vec3 vSpot, vFace; varying vec2 vBrush;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vTint = color; vShade = _shade; vSpot = position * length(modelMatrix[0].xyz); vFace = normal; vBrush = (uv - 0.5) * 24.0;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D brush; varying vec4 vTint, vShade; varying vec3 vSpot, vFace; varying vec2 vBrush; float stroke;`)
      .replace('#include <color_fragment>', `
      int kind = int(vShade.x * 3.0 + 0.5);
      vec3 w = pow(abs(normalize(vFace)), vec3(4.0)); w /= w.x + w.y + w.z;
      vec3 a = texture2D(brush, vSpot.zy * 3.4).rgb * w.x + texture2D(brush, vSpot.xz * 3.4).rgb * w.y + texture2D(brush, vSpot.xy * 3.4).rgb * w.z;
      stroke = kind == 0 ? texture2D(brush, vBrush).r : kind == 1 ? a.g : kind == 2 ? a.b : 0.5;
      diffuseColor.rgb = vTint.rgb * vTint.rgb * (1.0 + (stroke - 0.5) * 2.0 * vShade.y);`)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance *= diffuseColor.rgb * (0.35 + 0.65 * vTint.a) * (1.0 + 5.0 * vShade.w);`)
      .replace('#include <opaque_fragment>', `
      float open = smoothstep(0.15, 0.85, vTint.a), lid = step(0.01, vShade.w) * (1.0 - step(0.2, vShade.z));
      vec3 direct = reflectedLight.directDiffuse * mix(0.25 + 0.75 * open, 1.0, lid), around = reflectedLight.indirectDiffuse * (0.35 + 0.65 * open);
      vec3 eye = normalize(vViewPosition), lightness = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(diffuseColor.rgb, vec3(0.004));
      float lit = dot(lightness, vec3(0.34)), held = lit < 0.3 ? 1.0 : (0.3 + (lit - 0.3) / (1.0 + (lit - 0.3) / 0.45)) / lit; // close to a candle paint keeps its color
      direct *= held; around *= held; lightness *= held;
      float shadow = smoothstep(0.42, 0.10, lit * held); // shade is not grey: it leans to violet, and the edges of the light are warm
      vec3 cool = vec3(0.80, 0.74, 1.12), warm = vec3(1.10, 0.99, 0.90); direct *= mix(warm, cool, shadow); around *= mix(vec3(1.0), cool * 1.06, shadow);
      float fall = min(1.0, lit * held), shine = max(dot(normal, normalize(eye + vec3(0.0, 1.1, 0.15))), 0.0);
      outgoingLight = direct + around + totalEmissiveRadiance;
      float edge = 1.0 - max(dot(normal, eye), 0.0), ragged = (stroke - 0.5) * 0.4;
      if (kind == 0) { // hair: a ring of light around the head, and a long streak down one side of every lock
        float up = normal.y + ragged, across = -normal.x + ragged;
        float ringed = smoothstep(0.36, 0.40, up) * (1.0 - smoothstep(0.60, 0.64, up)), streak = smoothstep(0.34, 0.40, across) * (1.0 - smoothstep(0.56, 0.62, across));
        outgoingLight += vShade.z * (0.3 + fall) * max(ringed, 0.6 * streak) * (diffuseColor.rgb * 2.2 + vec3(0.050, 0.056, 0.095)) * open;
      } else outgoingLight += vShade.z * (0.25 + fall) * (0.03 + lightness * 0.05) * smoothstep(0.84, 0.87, shine + (stroke - 0.5) * 0.2) * open;   // painted shine
      outgoingLight += (0.45 + fall) * mix(vec3(0.13, 0.13, 0.34), lightness * 0.12, 0.35) * smoothstep(0.68, 0.74, edge) * smoothstep(-0.5, 0.4, normal.y) * (kind == 0 ? 0.45 : 1.0) * open * (1.0 - lid);
      float torn = edge + (stroke - 0.5) * 0.14, sided = smoothstep(0.28, 0.40, dot(normal, vec3(0.871, 0.491, 0.0))) * smoothstep(0.55, 0.8, vTint.a) * (1.0 - lid); // a hard white light from behind, with a printed fringe of blue and pink
      vec3 burn = vec3(smoothstep(0.600, 0.615, torn), smoothstep(0.588, 0.603, torn), smoothstep(0.575, 0.590, torn)); burn.g *= 1.0 - 0.5 * smoothstep(0.93, 0.95, torn);
      outgoingLight += burn * sided * (0.14 + 0.55 * fall) * (kind == 0 ? 0.35 * smoothstep(0.3, 0.8, vShade.z) : kind == 2 ? 0.38 : 1.0);
      #include <opaque_fragment>`);
  };
  return m;
}
export const ink = () => new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: {}, vertexShader: `
  #include <skinning_pars_vertex>
  attribute vec4 _ink; void main() { vec3 transformed = position, objectNormal = normal;
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <skinning_vertex>
    vec4 at = modelMatrix * vec4(transformed, 1.0); float far = length(cameraPosition - at.xyz);
    at.xyz += normalize(mat3(modelMatrix) * objectNormal) * _ink.x * 0.0015 * (0.85 + 0.6 * sin(position.x * 9.0 + position.y * 13.0) * sin(position.y * 7.0 - position.z * 11.0)) * (0.6 + 0.35 * min(far, 9.0)); gl_Position = projectionMatrix * viewMatrix * at; if (_ink.x < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
fragmentShader: 'void main() { gl_FragColor = vec4(0.006, 0.004, 0.009, 1.0); }' });

// Hangs the parts on their joints as soon as they are here. `where`: part -> group.
export function dress(body, name, where, glow = 0.25) {
  const painted = paint(glow), inked = ink();
  const first = new THREE.Mesh(new THREE.BufferGeometry(), painted); // holds the material until then, for whoever looks for it
  body.add(first);
  body.userData.ready = load(name).then((parts) => {
    for (const [part, { geometry, size }] of Object.entries(parts)) {
      const to = where[part];
      if (!to) continue;
      const mesh = new THREE.Mesh(geometry, painted), edge = new THREE.Mesh(geometry, inked);
      mesh.castShadow = true;
      for (const m of [mesh, edge]) { m.scale.setScalar(size); m.layers.mask = first.layers.mask; to.add(m); }
    }
  }).catch(() => {});
}
export const ahead = () => { for (const n of ['crow', 'enyo']) load(n).catch(() => {}); };
