// The ironwork that every door here has: hinge straps with a curl at the end, nails, a ring to turn, and a keyhole under it.
// The hinges are on the left and the ring on the right, as seen from the front. x = 0 is the middle of the door, z = 0 its front.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const HOLE = new THREE.MeshBasicMaterial({ color: 0x050302 });
let metal;

// hw: half as wide as the door; straps, nails: how high; ring: how high it hangs; size: of the ring and the lock.
export function doorIron({ hw, straps, nails, ring: up, size = 1 }) {
  metal ||= new THREE.MeshStandardMaterial({ color: 0x3a3632, metalness: 0.55, roughness: 0.5 });
  const all = new THREE.Group(), iron = [], put = (g, x, y, z = 0.02) => iron.push((g.index ? g.toNonIndexed() : g).translate(x, y, z));
  for (const y of straps) {
    put(new THREE.BoxGeometry(hw * 1.53, 0.09 * size, 0.035), -hw * 0.235, y);
    put(new THREE.TorusGeometry(0.075 * size, 0.02 * size, 6, 14), hw * 0.61, y);
    put(new THREE.CylinderGeometry(0.035, 0.035, 0.22 * size, 8), -hw + 0.04, y, 0.03);
  }
  for (const y of nails) for (let i = 0; i < 6; i++) put(new THREE.SphereGeometry(0.02 * size, 6, 4), hw * (-0.835 + i * 0.334), y, 0.01);
  const x = hw * 0.67, lock = up - 0.29 * size;
  put(new THREE.CylinderGeometry(0.06 * size, 0.06 * size, 0.04, 12).rotateX(Math.PI / 2), x, up);
  put(new THREE.BoxGeometry(0.1 * size, 0.17 * size, 0.02), x, lock, 0.01);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1 * size, 0.017 * size, 8, 20).translate(0, -0.1 * size, 0), metal);
  ring.position.set(x, up, 0.06);
  all.add(new THREE.Mesh(mergeGeometries(iron), metal), ring);
  for (const g of [new THREE.CircleGeometry(0.018 * size, 10).translate(0, 0.025 * size, 0), new THREE.PlaneGeometry(0.016 * size, 0.06 * size)]) all.add(new THREE.Mesh(g.translate(x, lock, 0.022), HOLE));
  return { all, ring };
}
