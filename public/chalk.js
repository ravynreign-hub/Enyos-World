// Chalk on the floor and walls. Where it goes and how it is broken into lines is decided by the world (writing.js).
import * as THREE from 'three';

export const makePiece = () => { // the piece itself, 8 cm long
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.08, 10), new THREE.MeshStandardMaterial({ color: 0xf4efe2, roughness: 1, emissive: 0xf4efe2, emissiveIntensity: 0.14 }));
  m.castShadow = true;
  return m;
};

const TURN = { north: 0, south: Math.PI, west: Math.PI / 2, east: -Math.PI / 2 };

export function drawChalk(m) {
  const K = 170, canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'); // K: dots to a metre
  canvas.width = Math.round(m.w * K); canvas.height = Math.round(m.h * K);
  const row = canvas.height / m.lines.length;
  ctx.fillStyle = '#ece6d8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${Math.round(row * 0.72)}px "Segoe Print", "Bradley Hand", "Chalkboard SE", "Comic Sans MS", cursive`;
  m.lines.forEach((line, i) => ctx.fillText(line, canvas.width / 2, row * (i + 0.5), canvas.width * 0.97));
  let seed = Number(m.id) * 7919 + 13; // worn thin here and there, the same for everyone
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = canvas.width * canvas.height / 26; i > 0; i--) { ctx.globalAlpha = 0.25 + r() * 0.6; ctx.fillRect(r() * canvas.width, r() * canvas.height, 1 + r() * 1.6, 1 + r() * 1.2); }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(m.w, m.h), new THREE.MeshStandardMaterial({
    map, transparent: true, depthWrite: false, roughness: 1, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.16, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  mesh.receiveShadow = true;
  if (m.on === 'floor') { mesh.rotation.set(-Math.PI / 2, m.ry, 0, 'YXZ'); mesh.position.set(m.x, 0.008, m.z); }
  else {
    const a = TURN[m.on];
    mesh.rotation.y = a;
    mesh.position.set(m.x + Math.sin(a) * 0.008, m.y, m.z + Math.cos(a) * 0.008);
  }
  return mesh;
}

export function eraseChalk(mesh) {
  mesh.removeFromParent();
  mesh.geometry.dispose(); mesh.material.map.dispose(); mesh.material.dispose();
}

// The bare stone someone looks at: a line from the eye to the floor or a wall, no farther than `most`.
// -> { on, x, z } or { on, along, y, x, z }, or null
export function stoneAhead(eye, dir, bare, most = 3.2) {
  let best = null;
  const hit = (t, spot) => { if (t > 0 && (!best || t < best.t)) best = { t, ...spot(eye.x + dir.x * t, eye.y + dir.y * t, eye.z + dir.z * t) }; };
  if (dir.y < -0.05) hit(-eye.y / dir.y, (x, y, z) => ({ on: 'floor', x, z }));
  if (dir.z < 0) hit((-15 - eye.z) / dir.z, (x, y) => ({ on: 'north', along: x, y, x, z: -15 }));
  if (dir.z > 0) hit((15 - eye.z) / dir.z, (x, y) => ({ on: 'south', along: x, y, x, z: 15 }));
  if (dir.x < 0) hit((-15 - eye.x) / dir.x, (x, y, z) => ({ on: 'west', along: z, y, x: -15, z }));
  if (dir.x > 0) hit((15 - eye.x) / dir.x, (x, y, z) => ({ on: 'east', along: z, y, x: 15, z }));
  if (!best || best.t > most) return null;
  if (best.on !== 'floor' && !(best.y > 0.42 && best.y < 2.4 && (bare?.[best.on] || []).some(([a, b]) => best.along > a && best.along < b))) return null;
  return best;
}
export function markAt(spot, marks) { // the writing under that point, if there is any
  for (const m of marks) {
    if (m.on !== spot.on) continue;
    const dx = spot.x - m.x, dz = spot.z - m.z;
    const [u, v] = m.on === 'floor' ? [dx * Math.cos(m.ry) - dz * Math.sin(m.ry), dx * Math.sin(m.ry) + dz * Math.cos(m.ry)] : [spot.along - m.along, spot.y - m.y];
    if (Math.abs(u) <= m.w / 2 + 0.05 && Math.abs(v) <= m.h / 2 + 0.05) return m;
  }
  return null;
}
