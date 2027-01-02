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

// Where chalk has been used for longer than anyone remembers: grey smears worn into the stone, and a letter here and there.
export function drawSmudge([x, z, ry, w], n) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  canvas.width = 512; canvas.height = 288;
  let seed = 5000 + n * 991;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 90; i++) { // rubbed, always from side to side
    const a = 60 + r() * 392, b = 40 + r() * 208, size = 20 + r() * 46, g = ctx.createRadialGradient(0, 0, 0, 0, 0, size);
    ctx.save(); ctx.translate(a, b); ctx.rotate((r() - 0.5) * 0.7); ctx.scale(1.9, 0.6);
    g.addColorStop(0, `rgba(214,206,190,${0.05 + r() * 0.07})`); g.addColorStop(1, 'rgba(214,206,190,0)');
    ctx.fillStyle = g; ctx.fillRect(-size, -size, size * 2, size * 2); ctx.restore();
  }
  ctx.textBaseline = 'middle'; ctx.fillStyle = '#d9d2c2';
  for (let row = 0; row < 4; row++) for (let k = 0; k < 11; k++) if (r() < 0.45) {
    ctx.save(); ctx.globalAlpha = 0.12 + r() * 0.3; ctx.translate(62 + k * 36 + r() * 10, 62 + row * 54 + r() * 9); ctx.rotate((r() - 0.5) * 0.3);
    ctx.font = `${34 + r() * 10}px "Segoe Print", "Bradley Hand", "Chalkboard SE", "Comic Sans MS", cursive`;
    ctx.fillText('RSEANTOLHMDW'[Math.floor(r() * 12)], 0, 0); ctx.restore();
  }
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 5200; i++) { ctx.globalAlpha = 0.3 + r() * 0.6; ctx.fillRect(r() * 512, r() * 288, 1 + r() * 5, 1 + r() * 2); }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.5625), new THREE.MeshStandardMaterial({ map, transparent: true, opacity: 0.8, depthWrite: false, roughness: 1, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.035, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  mesh.receiveShadow = true;
  mesh.rotation.set(-Math.PI / 2, ry, 0, 'YXZ'); mesh.position.set(x, 0.005, z);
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
  if (dir.z < 0) hit((-17 - eye.z) / dir.z, (x, y) => ({ on: 'north', along: x, y, x, z: -17 })); // where the walls are: hall.js
  if (dir.z > 0) hit((17 - eye.z) / dir.z, (x, y) => ({ on: 'south', along: x, y, x, z: 17 }));
  if (dir.x < 0) hit((-35 - eye.x) / dir.x, (x, y, z) => ({ on: 'west', along: z, y, x: -35, z }));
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
