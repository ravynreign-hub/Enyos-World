// The red kite over the great roof (art/kite.py), and the magpie that flies around the tower, and sits in an open arch of the belfry when nobody stands too close. Its shape comes
// from art/magpie.py (Blender), its light and its ink from birds.js. Where it is at any moment comes from sky.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { plumage, dress } from './birds.js';

const MAGPIE = { // black, wing, horn, leg, iris, pupil, glint, white, tail; and how black, blue and green feathers shine
  paint: [0x090a12, 0x112048, 0x15151c, 0x16151a, 0x2e180d, 0x050408, 0xfff6e6, 0x787a8c, 0x0c1e20],
  sheens: [0x3a2f96, 0x2a78f0, 0x14c49a],
};
const KITE = { // rust, dark brown, horn, leg, iris, pupil, glint, pale, tail; the shine on it is only the evening
  paint: [0x5c2616, 0x1b1214, 0x15121a, 0xb97c22, 0xd8b45c, 0x050408, 0xfff6e6, 0x746d70, 0x74361c],
  sheens: [0x4a2a20, 0x4a3a50, 0x6a4020],
};
const R = Math.random, hold = (v, a) => Math.max(-a, Math.min(a, v));

export const makeMagpie = () => makeFlier('magpie', MAGPIE, 19), makeKite = () => makeFlier('kite', KITE, 6.5);
function makeFlier(name, LOOK, wingbeat) {
  const bird = new THREE.Group(), sun = new THREE.Vector3(-1, 0.3, 0).normalize(), warm = new THREE.Color(1.9, 1.1, 0.55), reach = { value: 1 };
  const part = {}, now = { turn: 0, nod: 0, tilt: 0, lean: 0, beat: 0 }, from = new THREE.Vector3();
  let to = [0, 0, 0], next = 0, blink = 2, flick = 0, later = 3, bob = 0;
  new GLTFLoader().load(`/models/${name}.glb`, ({ scene }) => {
    const one = scene.getObjectByName(name);
    dress(one, plumage(LOOK, { sun, warm, reach }));
    for (const n of ['body', 'head', 'eyes', 'tail', 'legs', 'folded', 'wingR', 'handR', 'wingL', 'handL']) part[n] = one.getObjectByName(`${name}-${n}`);
    bird.add(part.all = one);
  }, undefined, () => {}); // without it the sky is only a little emptier
  return {
    bird, part, now,
    light(toward, high) { sun.copy(toward); warm.setRGB(1.9, 0.95 + 0.25 * high, 0.42 + 0.22 * high); },
    // steer: how it turns its tail. eating: it picks up seeds. flying: is it in the air? glide: does it hold its wings still? shade: does stone keep the sun from it? eye: whoever it may look at
    update(time, dt, { flying, glide, shade = false, eye, eating = false, steer = 0 }) {
      if (!part.all) return;
      const k = (speed) => 1 - Math.exp(-dt * speed);
      reach.value += ((shade ? 0.65 : 1) - reach.value) * k(3);
      part.folded.visible = part.legs.visible = !flying;
      part.wingR.visible = part.wingL.visible = flying;
      now.lean += ((flying ? 1 : 0) - now.lean) * k(7); // in the air it lies flat, tail and all
      if (flying) {
        now.beat += dt * (glide ? 0 : wingbeat);
        const up = glide ? 0.10 : 0.08 + 0.72 * Math.sin(now.beat), bend = glide ? -0.10 : -0.42 * Math.cos(now.beat) - 0.12;
        now.up = (now.up ?? up) + (up - (now.up ?? up)) * k(30); now.bend = (now.bend ?? bend) + (bend - (now.bend ?? bend)) * k(30);
        for (const [s, side] of [[1, 'R'], [-1, 'L']]) { turn(part[`wing${side}`], s * now.up); turn(part[`hand${side}`], s * now.bend); }
        to = [0, 0, 0]; next = 0;
      } else if ((next -= dt) <= 0) { // it looks somewhere, and stays at it for a while
        next = 0.7 + R() * 3.2;
        if (R() < 0.6 && eye) { // at whoever is there. A magpie looks with one eye: it turns the side of its face to you
          part.head.parent.worldToLocal(from.copy(eye)).sub(part.head.position);
          const side = R() < 0.5 ? 1 : -1, at = Math.atan2(from.x, from.z);
          to = [hold(at + side * 0.8, 1.5), hold(Math.atan2(-from.y, Math.hypot(from.x, from.z)) * 0.6, 0.45), side * 0.16];
        } else to = [(R() - 0.5) * 2.6, (R() - 0.3) * 0.5, (R() - 0.5) * 0.5];
        if (R() < 0.3) bob = 1;
      }
      const q = k(13);
      now.turn += (to[0] - now.turn) * q; now.nod += (to[1] - now.nod) * q; now.tilt += (to[2] - now.tilt) * q;
      bob = Math.max(0, bob - dt * 2.4);
      const bite = time % 1.5; // down, two quick pecks, and up again to swallow with its head tipped back
      now.down = (now.down || 0) + ((eating && bite < 0.75 ? 0.96 + 0.12 * Math.sin(bite * 26) : 0) - (now.down || 0)) * k(16);
      if (eating) to = bite < 0.8 ? [0, 0.66, 0] : bite < 1.15 ? [0, -0.5, 0] : [0.7 * Math.sign(Math.sin(time * 0.9)), 0, 0.1];
      const dip = flying ? 0 : now.down + 0.16 * Math.sin(bob * Math.PI), pitch = 0.50 * now.lean + dip;
      part.all.rotation.x = pitch;
      const hip = part.legs.position, c = Math.cos(dip), s = Math.sin(dip);
      if (flying) part.all.position.set(0, 0.02, 0);
      else part.all.position.set(0, hip.y - (hip.y * c - hip.z * s), hip.z - (hip.y * s + hip.z * c)); // it bows from the hips:
      part.legs.rotation.x = -dip; // the feet stay where they are
      part.head.rotation.set(now.nod - (pitch - now.down) * 0.9, now.turn, now.tilt, 'YXZ');
      if ((later -= dt) < 0) { later = 1.5 + R() * 6; flick = 1; } // up goes the tail, and down again
      flick = Math.max(0, flick - dt * 2.6);
      part.tail.rotation.x = 0.06 * now.lean + 0.22 * (1 - now.lean) + (flying ? 0.05 * Math.sin(now.beat) : 0.34 * Math.sin(flick * Math.PI) * (0.6 + 0.4 * Math.sin(flick * 12)) - dip);
      const puff = 1 + 0.008 * Math.sin(time * 2.6); part.body.scale.set(puff, 1, puff);
      part.tail.rotation.y = (part.tail.rotation.y || 0) + (steer - part.tail.rotation.y) * k(3);
      if ((blink -= dt) < -0.1) blink = 1.2 + R() * 4;
      part.eyes.scale.y = blink < 0 ? 0.08 : 1;
    },
  };
}
const ALONG = new THREE.Vector3(0, 0.54, 0.84).normalize(); // the line of its back: the wings turn around it
function turn(piece, angle) { piece.quaternion.setFromAxisAngle(ALONG, angle); }
