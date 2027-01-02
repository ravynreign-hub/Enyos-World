// The sounds of the room, made here from noise and a few tones: nothing is loaded.
// Whatever has a place (the candles, the door) gets quieter as you walk away from it, and comes from its own side.
// Keep the places in step with senses.js, which tells nems the same in words.
import plan from '/tower-plan.js';
export const CANDLES = [[13.5, 1.95, -5.35], [13.5, 1.95, -1.05]], DOOR = [15, 1.1, -3.2];

export function makeSounds(ctx, to = ctx.destination) {
  const sr = ctx.sampleRate, now = () => ctx.currentTime;
  const gain = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const filter = (type, frequency, Q = 0.7) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.Q.value = Q; return f; };
  const chain = (...nodes) => { nodes.reduce((a, b) => { a.connect(b); return b; }); return nodes[0]; };
  const master = gain(0);
  master.connect(to);

  // A long stone hall answers everything with a soft tail.
  const hall = ctx.createConvolver(), tail = ctx.createBuffer(2, Math.round(sr * 3.2), sr);
  for (let c = 0; c < 2; c++) {
    const d = tail.getChannelData(c);
    let v = 0;
    for (let i = 0; i < d.length; i++) { const t = i / sr; v += ((Math.random() * 2 - 1) - v) * (0.5 * Math.exp(-t) + 0.08); d[i] = v * Math.exp(-t * 2.1) * Math.min(1, t * 60); }
  }
  hall.buffer = tail;
  chain(hall, master);

  // Noise that repeats without a seam: the end is blended into the beginning.
  function loop(seconds, loud, fill) {
    const n = Math.round(seconds * sr), f = Math.round(sr / 2), raw = new Float32Array(n + f), buffer = ctx.createBuffer(1, n, sr), d = buffer.getChannelData(0);
    fill(raw);
    for (let i = 0; i < n; i++) d[i] = i < f ? raw[i] * Math.sqrt(i / f) + raw[n + i] * Math.sqrt(1 - i / f) : raw[i];
    let sum = 0;
    for (const v of d) sum += v * v;
    const k = loud / Math.sqrt(sum / n);
    for (let i = 0; i < n; i++) d[i] *= k;
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.start();
    return s;
  }
  const soft = (speed) => (raw) => { let v = 0; for (let i = 0; i < raw.length; i++) raw[i] = v += ((Math.random() * 2 - 1) - v) * speed; };
  function swaying(base, waves) { // slowly louder and softer
    const g = gain(base);
    for (const [every, much] of waves) { const o = ctx.createOscillator(), m = gain(much); o.frequency.value = 1 / every; o.connect(m); m.connect(g.gain); o.start(); }
    return g;
  }
  function at([x, y, z], near, falls) {
    const p = ctx.createPanner();
    Object.assign(p, { panningModel: 'HRTF', distanceModel: 'exponential', refDistance: near, rolloffFactor: falls });
    p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z;
    return p;
  }

  // Air, high in the vault. It has no place of its own.
  chain(loop(17, 0.008, soft(0.05)), filter('lowpass', 320), swaying(0.7, [[23, 0.2], [37, 0.15]]), master);
  chain(loop(13, 0.012, soft(0.4)), filter('bandpass', 430, 3), swaying(0.45, [[29, 0.2], [43, 0.15]]), master);

  // The candles: small crackles and pops, and the quick, uneven lapping of flames. Between them it is silent: a steady
  // noise here sounds like wind.
  const burning = gain(1), fire = gain(1), wait = (perSecond) => Math.round((-Math.log(1 - Math.random()) / perSecond) * sr);
  for (const p of CANDLES) chain(burning, at(p, 1.2, 1.4), master);
  chain(fire, burning); // the torches on the landing burn with the same sound, a little deeper
  const torches = gain(1.5);
  chain(fire, filter('lowpass', 2400), torches);
  for (const p of plan.TORCHES) chain(torches, at(p, 0.8, 1.7), master);
  // Wind in the arches of the belfry, and very low, the bell that hums with it.
  const high = at([plan.BELL.x, plan.HIGH + 2, plan.BELL.z], 4.5, 2.4);
  chain(high, master);
  chain(loop(21, 0.05, soft(0.25)), filter('bandpass', 380, 0.9), swaying(0.6, [[7, 0.2], [11, 0.18], [17, 0.15]]), high);
  chain(loop(17, 0.02, soft(0.5)), filter('bandpass', 1100, 2), swaying(0.4, [[5, 0.2], [13, 0.2]]), high);
  const hum = ctx.createOscillator();
  hum.frequency.value = 104;
  chain(hum, swaying(0.006, [[9, 0.003], [15, 0.003]]), high);
  hum.start();
  chain(loop(23, 0.011, (raw) => { // crackles, often a few close together
    let i = wait(1.5);
    while (i < raw.length) {
      for (let n = Math.random() < 0.35 ? 2 + Math.floor(Math.random() * 5) : 1; n > 0 && i < raw.length; n--) {
        const loud = 0.12 + 0.88 * Math.random() ** 3, long = sr * (0.0004 + 0.0022 * Math.random() ** 2), tone = (2 * Math.PI * (700 + 2600 * Math.random())) / sr;
        let last = 0;
        for (let k = 0; k < long * 7 && i + k < raw.length; k++) { // a sharp tick, with a little of the wood's own tone
          const v = Math.random() * 2 - 1;
          raw[i + k] += loud * Math.exp(-k / long) * (0.55 * (v - last) + 0.6 * Math.sin(tone * k));
          last = v;
        }
        i += Math.round(sr * (0.012 + 0.07 * Math.random()));
      }
      i += wait(2.2);
    }
  }), fire);
  chain(loop(19, 0.009, (raw) => { // lapping: short soft puffs, some close together, then a rest
    let i = 0;
    while (i < raw.length) {
      for (let n = 1 + Math.floor(Math.random() * 6); n > 0 && i < raw.length; n--) {
        const loud = 0.2 + 0.8 * Math.random() ** 2, long = sr * (0.018 + 0.025 * Math.random());
        let v = 0, low = 0;
        for (let k = 0; k < long * 6 && i + k < raw.length; k++) {
          v += ((Math.random() * 2 - 1) - v) * 0.07;
          low += (v - low) * 0.015;
          raw[i + k] += (v - low) * loud * Math.min(1, k / (sr * 0.006)) * Math.exp(-k / long);
        }
        i += Math.round(sr * (0.06 + 0.1 * Math.random()));
      }
      i += Math.round(sr * (0.15 + 0.9 * Math.random()));
    }
  }), fire);

  // A thin draught under each of the two locked doors on the landing.
  const draught = gain(0.75);
  chain(loop(19, 0.9, soft(0.6)), filter('bandpass', 900, 3), swaying(0.5, [[11, 0.25], [17, 0.2]]), draught);
  for (const d of [plan.LEFT, plan.RIGHT]) chain(draught, at([d.x, 0.1, d.z], 0.8, 2), master);

  let purring = null;
  const knock = (when, tone, loud, long, into) => { // a short burst of filtered noise
    const n = Math.round(sr * long * 6), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0), s = ctx.createBufferSource();
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * long));
    s.buffer = b;
    chain(s, filter('bandpass', tone, 4), gain(loud), into);
    s.start(when);
  };

  return {
    // Where you are, and which way you look.
    place([x, y, z], [fx, fy, fz]) {
      const l = ctx.listener;
      if (!l.positionX) { l.setPosition(x, y, z); l.setOrientation(fx, fy, fz, 0, 1, 0); return; }
      for (const [k, v] of Object.entries({ positionX: x, positionY: y, positionZ: z, forwardX: fx, forwardY: fy, forwardZ: fz })) l[k].value = v;
    },
    on(yes) { master.gain.setTargetAtTime(yes ? 1 : 0, now(), 0.25); },
    purr(where) { // where the cat is, while a hand is on it; or null. It purrs both ways, in and out
      if (!where) { if (purring) { purring.level.gain.setTargetAtTime(0, now(), 0.5); const old = purring; purring = null; setTimeout(() => { for (const n of old.stop) n.stop(); old.p.disconnect(); }, 3000); } return; }
      if (!purring) {
        const p = at(where, 0.7, 1.9), level = gain(0), beat = gain(0.5), o = ctx.createOscillator(), breath = ctx.createOscillator(), pitch = gain(2.2), swell = gain(0.35), air = gain(0.65), hiss = loop(7, 0.16, soft(0.35)), low = ctx.createOscillator(), body = gain(0.05);
        o.type = 'sawtooth'; o.frequency.value = 25; breath.frequency.value = 0.42; low.type = 'triangle'; low.frequency.value = 50;
        chain(breath, pitch, o.frequency); chain(breath, swell, air.gain); chain(o, gain(0.5), beat.gain);
        chain(hiss, filter('bandpass', 210, 0.8), beat); chain(low, body, beat); chain(beat, air, level, p, master);
        for (const n of [o, breath, low]) n.start();
        level.gain.setTargetAtTime(1, now(), 0.7);
        purring = { p, level, stop: [o, breath, low, hiss] };
      }
      const [x, y, z] = where; purring.p.positionX.value = x; purring.p.positionY.value = y; purring.p.positionZ.value = z;
    },
    paws(where, hard) { const p = at(where, 1, 1.2); chain(p, master); knock(now() + 0.01, 110, 1.6 * hard, 0.03, p); knock(now() + 0.05, 140, 1.1 * hard, 0.025, p); },
    beak(where) { const p = at(where, 1, 1.3); chain(p, master); knock(now() + 0.01, 2600, 0.35, 0.004, p); },
    rustle(where) { const p = at(where, 1.2, 1); chain(p, master); for (let i = 0; i < 16; i++) knock(now() + 0.02 + i * 0.025 * (0.5 + Math.random()), 3200 + 2500 * Math.random(), 0.10 + 0.12 * Math.random(), 0.005, p); },
    candles(lit) { burning.gain.setTargetAtTime(lit ? 1 : 0, now(), lit ? 0.5 : 0.12); },
    swing(open) { // the latch, the hinges, and the weight of the door
      const p = at(DOOR, 1.8, 0.55), echo = gain(0.6), t = now() + 0.02;
      chain(p, master);
      chain(p, echo, hall);
      knock(t, 1700, 0.8, 0.02, p);
      const o = ctx.createOscillator(), creak = gain(0), long = open ? 1.1 : 0.6; // old iron, moving in small jerks
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(open ? 62 : 74, t + 0.15);
      o.frequency.linearRampToValueAtTime(open ? 88 : 58, t + 0.15 + long);
      creak.gain.setValueAtTime(0, t + 0.15);
      for (let k = 0; k < long; k += 0.05) creak.gain.linearRampToValueAtTime(0.05 * Math.sin((Math.PI * k) / long) * (0.3 + 0.7 * Math.random()), t + 0.15 + k);
      creak.gain.linearRampToValueAtTime(0, t + 0.15 + long);
      chain(o, filter('bandpass', 720, 3), creak, p);
      o.start(t); o.stop(t + 0.3 + long);
      knock(t + 0.1 + long, 95, open ? 2.2 : 5, 0.09, p);
      if (!open) knock(t + 0.13 + long, 1500, 0.6, 0.02, p);
    },
    door(side) { // the ring turns, the latch rattles, and the door stays shut
      const q = plan[side.toUpperCase()], p = at([q.x, 1, q.z], 1.5, 0.75), echo = gain(0.5), t = now() + 0.02;
      chain(p, master);
      chain(p, echo, hall);
      knock(t, 1500, 0.6, 0.02, p);
      for (const [after, loud] of [[0.22, 0.6], [0.36, 0.45], [0.55, 0.5]]) { knock(t + after, 1900, loud * 1.1, 0.018, p); knock(t + after + 0.01, 130, loud * 3.5, 0.05, p); }
    },
    bell(where) { // one stroke: far off in the gallery, close on the stair, and right above you in the belfry
      const [tone, straight, around] = { landing: [1300, 0.7, 0.8], stair: [2000, 1.3, 1.2], belfry: [4500, 3.2, 0.6] }[where] || [1100, 0.35, 0.5], into = filter('lowpass', tone), t = now() + 0.05;
      chain(into, gain(straight), master);
      chain(into, gain(around), hall);
      for (const [ratio, loud, long] of [[0.5, 0.35, 9], [1, 0.6, 7], [1.2, 0.35, 5], [1.5, 0.2, 4], [2, 0.3, 4], [2.7, 0.1, 2.5]]) {
        const o = ctx.createOscillator(), g = gain(0);
        o.frequency.value = 208 * ratio;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.05 * loud, t + 0.02);
        g.gain.setTargetAtTime(0, t + 0.02, long / 4);
        chain(o, g, into);
        o.start(t);
        o.stop(t + long * 1.6);
      }
    },
  };
}
