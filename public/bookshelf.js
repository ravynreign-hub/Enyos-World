// Enyo's bookshelf: dark oak, two halves of five shelves, full of old books. It stands with its back to z = 0 and faces +z.
// senses.js tells nems the same in words (`shelf`): keep the two in step.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const SHELF = { w: 2.5, h: 2.95, d: 0.47 };
const OAK = 0x5a3a22, DARK = 0x2a1a0f, GOLD = 0xc79a45;
const LEATHER = [0x6b4024, 0x7d2a2c, 0x3f5a38, 0x2c4568, 0x54301c, 0x8a5c2e, 0x5a2f4a, 0x2f2a28, 0x9a7a4c, 0x35595a];

export function makeBookshelf(rng) {
  const r = rng(77), parts = [], c = new THREE.Color();
  function box(w, h, d, x, y, z, color, { lean = 0, shade = 1 } = {}) { // x, y: the middle of its foot; z: its back
    const g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, d / 2);
    if (lean) g.rotateZ(lean);
    g.translate(x, y, z);
    c.set(color).multiplyScalar(shade);
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
    parts.push(g);
  }
  const { w, h, d } = SHELF, foot = 0.42, top = h - 0.14, side = 0.07, board = 0.035;
  box(w, foot, d, 0, 0, 0, OAK, { shade: 0.85 });                  // the foot, in front of the stone plinth
  box(w + 0.08, 0.07, d + 0.04, 0, foot - 0.07, 0, OAK);
  box(w - 0.05, top - foot, 0.03, 0, foot, 0, DARK);               // the back
  for (const x of [-(w - side) / 2, 0, (w - side) / 2]) box(side, top - foot, d - 0.02, x, foot, 0, OAK);
  box(w + 0.06, 0.06, d + 0.03, 0, top, 0, OAK);
  box(w + 0.16, 0.08, d + 0.08, 0, top + 0.06, 0, OAK, { shade: 1.1 });

  const inside = (w - side * 3) / 2, gap = (top - foot) / 5;
  for (let row = 0; row < 5; row++) {
    for (const half of [-1, 1]) {
      const from = half < 0 ? -(w / 2) + side : side / 2, y = foot + row * gap + board, room = gap - board;
      if (row) box(inside, board, d - 0.05, from + inside / 2, y - board, 0, OAK, { shade: 0.95 });
      let x = from + 0.01;
      const end = from + inside - 0.01, pile = r() < 0.45 ? 0.3 + r() * 0.35 : 2; // how far along a small pile lies flat
      let piled = false;
      while (end - x > 0.075) {
        if (!piled && (x - from) / inside > pile && end - x > 0.32) {
          piled = true;
          let up = y;
          for (let n = 2 + Math.floor(r() * 3); n > 0 && up < y + room - 0.12; n--) {
            const thick = 0.035 + r() * 0.025, long = 0.24 + r() * 0.05;
            box(long, thick, 0.22, x + 0.15, up, 0.14 + r() * 0.03, LEATHER[Math.floor(r() * LEATHER.length)], { shade: 0.8 + r() * 0.4 });
            up += thick;
          }
          x += 0.32;
          continue;
        }
        const wide = 0.03 + r() * 0.04, tall = room * (0.62 + r() * 0.27), deep = 0.23 + r() * 0.07, z = d - 0.09 - deep - r() * 0.03, color = LEATHER[Math.floor(r() * LEATHER.length)], shade = 0.75 + r() * 0.5;
        if (r() < 0.07 && end - x > 0.2) { // one that leans on those before it, and a gap after it
          box(wide, tall * 0.92, deep, x + 0.1 + wide / 2, y + 0.006, z, color, { lean: 0.27, shade });
          x += 0.13 + wide + r() * 0.05;
          continue;
        }
        box(wide, tall, deep, x + wide / 2, y, z, color, { shade });
        if (r() < 0.5) for (const at of r() < 0.5 ? [0.14, 0.8] : [0.2, 0.7, 0.86]) box(wide * 0.98, 0.008, 0.004, x + wide / 2, y + tall * at, z + deep, GOLD);
        x += wide + 0.002;
      }
    }
  }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
  material.onBeforeCompile = (shader) => { // a little of their own color, or the last sun would make every book red
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(0.3, 0.27, 0.23);');
  };
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
