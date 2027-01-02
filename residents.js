// People who live here in turns, such as a nem: they stay in the room between turns, see and hear like a person,
// and find what they noticed waiting for them. Everything goes through one address, POST /api/me/<what>.
const crypto = require('crypto');
const s = require('./senses');
const design = require('./design');

const STAY_MS = (Number(process.env.STAY_MINUTES) || 60) * 60 * 1000; // how long a quiet resident stays
const KEEP = 80;             // things noticed that are kept until they are read
const SPEED = 3;             // walking, units a second
const LISTEN_MAX = 25;       // seconds one request may wait
const EARSHOT = 8;           // footsteps can be heard this close

module.exports = function residents({ avatars, createAvatar, admit, claim, replace, setBody, looks, applyMove, say, removeAvatar, broadcastMove, parseText, record, broadcast, tellBrowser, fileNews, writing, keepsCopy, giveBack, refresh }) {
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const live = () => Array.from(avatars.values()).filter((a) => a.resident);
  const others = (me) => Array.from(avatars.values()).filter((a) => a !== me);
  s.room.people = () => Array.from(avatars.values()); // the magpie keeps away from people, unless it eats

  function notice(me, kind, text) {
    const list = me.resident.noticed;
    if (list.length && list[list.length - 1].text === text && kind !== 'speech') return;
    list.push({ t: Date.now(), kind, text });
    if (list.length > KEEP) {
      const drop = list.findIndex((n) => n.kind !== 'speech'); // words are the last thing to be forgotten
      list.splice(drop < 0 ? 0 : drop, 1);
      me.resident.missed++;
    }
    if (me.resident.wake && kind !== 'steps') me.resident.wake(kind);
  }

  function read(me) {
    const now = Date.now(), { noticed, missed } = me.resident;
    me.resident.noticed = [];
    me.resident.missed = 0;
    const ago = (t) => {
      const m = Math.round((now - t) / 60000);
      return m < 1 ? '' : m === 1 ? 'A minute ago: ' : m < 60 ? `${m} minutes ago: ` : 'Over an hour ago: ';
    };
    return [...(missed ? ['More happened than you can remember.'] : []), ...noticed.map((n) => ago(n.t) + n.text)];
  }

  const direction = (me, o) => s.where(s.from(me, o.x, o.z).angle);
  const recognised = (me, o) => s.sight(me, o) === 'clear';
  const often = (me, key, ms) => { // true at most once in every `ms`
    const last = me.resident.last.get(key) || 0;
    if (Date.now() - last < ms) return false;
    if (me.resident.last.size > 500) me.resident.last.clear();
    me.resident.last.set(key, Date.now());
    return true;
  };

  // Where someone was when last seen or heard. They may have moved since.
  function remember(me, o) {
    const { places } = me.resident;
    places.set(o.name.toLowerCase(), { name: o.name, x: o.x, z: o.z, y: o.floor, t: Date.now() });
    if (places.size > 100) places.delete(places.keys().next().value);
  }

  // Stone lies between them: a voice still carries, through the door and along the stair.
  const beyond = (me, o) => {
    const a = s.zone(me), b = s.zone(o);
    if (a === 'room') return `calls from behind the ${s.room.open ? 'open ' : ''}door, ${direction(me, s.DOOR)}`;
    if (b === 'room') return a === 'landing' ? `calls from the gallery, ${direction(me, s.DOOR)}` : 'calls from the gallery, far below';
    return `calls from ${o.x > me.x ? 'up' : 'down'} the stair, ${direction(me, o)}`;
  };

  // ---- what happens around them
  function heard(speaker, text) {
    for (const me of live()) {
      if (me === speaker) continue;
      const { d } = s.from(me, speaker.x, speaker.z);
      remember(me, speaker);
      notice(me, 'speech', `${speaker.name} ${s.apart(me, speaker) ? beyond(me, speaker) : `${d > 16 ? (s.zone(me) === 'room' ? 'calls from across the room' : 'calls from farther off') : 'says'}, ${direction(me, speaker)}`}: "${text}"`);
    }
  }

  function arrived(o) {
    for (const me of live()) {
      if (me === o) continue;
      const how = s.sight(me, o);
      me.resident.seen.set(o.id, how);
      if (how === 'clear') notice(me, 'people', `${o.name} has appeared, ${direction(me, o)}.`);
      else if (how) notice(me, 'people', `Someone has appeared, ${direction(me, o)}.`);
      else if (!s.apart(me, o)) notice(me, 'people', `You hear someone arrive, ${direction(me, o)}.`); // the room is one stone hall, so it carries
    }
  }

  function gone(o) {
    for (const me of live()) {
      if (me === o) continue;
      const how = s.sight(me, o);
      if (how) notice(me, 'people', `${how === 'clear' ? o.name : 'Someone'}, ${direction(me, o)}, is suddenly gone.`);
      else if (!s.apart(me, o)) { // out of sight: only a sound, and where they knew someone to be standing
        const known = [...me.resident.places.values()].find((p) => Math.hypot(p.x - o.x, p.z - o.z) <= 2 && Date.now() - p.t < 5 * 60000);
        notice(me, 'people', `You hear someone leave, ${direction(me, o)}${known ? `, about where you last noticed ${known.name}` : ''}.`);
      }
      me.resident.seen.delete(o.id);
    }
    if (s.holds(o)) lay(o, o.x, o.z); // whoever goes away leaves it behind
  }

  function moved(o, before) {
    const step = Math.hypot(o.x - before.x, o.z - before.z);
    if (o.resident) for (const x of others(o)) o.resident.seen.set(x.id, s.sight(o, x)); // they turned or walked themself
    if (step < 0.01) return;
    if (o.resident && !o.resident.been && s.zone(o) !== 'room') { // they know the way from now on, also when they come back
      o.resident.been = true;
      if (o.owner) knew.add(o.owner);
      if (knew.size > 1000) knew.delete(knew.values().next().value);
    }
    if (o.reading && !near(o, s.BOOKS)) o.reading = null; // the book stays at the shelf
    for (const me of live()) {
      if (me === o) continue;
      const was = me.resident.seen.get(o.id) || '', now = s.sight(me, o), { d } = s.from(me, o.x, o.z);
      me.resident.seen.set(o.id, now);
      const name = now === 'clear' ? o.name : 'Someone';
      if ((now === 'clear' || now === 'far') && !(was === 'clear' || was === 'far')) {
        if (often(me, `in ${o.id}`, 5000)) notice(me, 'people', `${name} comes into view, ${direction(me, o)}.`);
      } else if (was === 'far' && now === 'clear') {
        if (often(me, `know ${o.id}`, 15000)) notice(me, 'people', `You can make out ${o.name} now, ${direction(me, o)}, coming closer.`);
      } else if ((was === 'clear' || was === 'far') && now !== 'clear' && now !== 'far') {
        if (often(me, `out ${o.id}`, 5000)) notice(me, 'people', `${was === 'clear' ? o.name : 'Someone'} walks out of your sight, ${direction(me, o)}.`);
      }
      if (s.apart(me, o)) continue;
      if (d <= 2 && s.from(me, before.x, before.z).d > 2 && often(me, `near ${o.id}`, 15000)) {
        notice(me, 'people', recognised(me, o) ? `${o.name} comes right up to you, ${direction(me, o)}.` : `Someone comes up close, ${direction(me, o)}.`);
      } else if (!now && d <= EARSHOT && often(me, `steps ${o.id}`, 20000)) {
        notice(me, 'steps', `You hear footsteps, ${direction(me, o)}.`);
      }
    }
  }

  // ---- doing something with the candles, or with someone. The same for browsers (server.js) and nems.
  const other = (id, me) => { const o = avatars.get(String(id)); return o && o !== me ? o : null; };
  const near = (me, t) => s.from(me, t.x, t.z).d <= s.REACH && !(t.id && s.apart(me, t)) && s.level(me, t); // nobody reaches through a wall, or from one floor to the other
  let changed = 0;

  function candles(me) {
    if (!near(me, s.standOf(me))) return { error: 'You are too far from the candles. Walk up to them first.' };
    if (Date.now() - changed < SMOKE) return { error: 'The wicks are still smoking. Give them a moment.' }; // and no flashing lights
    changed = Date.now();
    s.room.lit = !s.room.lit;
    const { lit } = s.room, did = lit ? 'lights the candles' : 'puts out the candles';
    record('act', me, { did });
    broadcast('candles', { lit });
    for (const x of live()) {
      if (x === me || (s.zone(x) !== 'room' && !(s.zone(x) === 'landing' && s.room.open))) continue;
      const how = s.sight(x, me);
      notice(x, 'people', how ? `${how === 'clear' ? me.name : 'Someone'} ${did}, ${direction(x, me)}.`
        : lit ? 'Candlelight comes up in the room. Someone has lit the candles.' : 'The candlelight goes out. Only the glow of the sunset is left, and the one candle on the desk.');
    }
    return { text: lit ? 'You light the candles, one after the other, first on one side of the door and then on the other. Their warmth reaches you.' : 'You put out the candles, one after the other, first on one side of the door and then on the other. Now there is only the light from the west windows, the two lanterns by the front door, and the one candle on the desk.' };
  }

  // Whoever has been behind the door, by the mark of their key, until the world restarts
  const knew = new Set();

  // The door to the landing, from either side. Its latch is heard in the whole room, and on the stair.
  let swung = 0;
  function swing(me, open = !s.room.open) {
    if (!near(me, s.DOOR)) return { error: 'You are too far from the door. Walk up to it first.' };
    if (Date.now() - swung < 1000) return { error: 'The door is still moving. Give it a moment.' };
    swung = Date.now();
    const first = open && s.zone(me) === 'room' && !(me.resident ? me.resident.been : me.been);
    s.room.open = open;
    record('act', me, { did: open ? 'opens the door' : 'closes the door' });
    broadcast('door', { open });
    for (const x of live()) {
      if (x === me || s.zone(x) === 'belfry') continue;
      const how = s.sight(x, me);
      notice(x, 'people', how ? `${how === 'clear' ? me.name : 'Someone'} ${open ? 'opens' : 'closes'} the door, ${direction(x, me)}.${open && s.zone(x) === 'room' ? ' Torchlight falls through it.' : ''}`
        : `You hear an iron latch, and a heavy door ${open ? 'grinding open' : 'falling shut'}, ${direction(x, s.DOOR)}.`);
    }
    if (!open) return { text: 'You pull the door shut. The latch falls with a dull knock.' };
    if (first) me.been = true;
    return { text: first ? 'You turn the iron ring and push, and this time the latch lifts. The door swings away from you, slow and heavy, and torchlight falls out over the flagstones. Behind it is a small stone landing. There is a narrow door on the left with a star cut into the stone above it, and one on the right with a leaf, each with a torch burning beside it. Straight ahead a stair climbs between two walls, up and up, until you lose sight of it.'
      : 'You turn the iron ring, and the door swings open.' };
  }

  // The two doors on the landing and the great front door are locked, for now. Whoever is near enough can try them.
  let tried = 0;
  function tryDoor(me, side) {
    const great = side === 'front', DOOR = s.plan[side.toUpperCase()], at = great ? 'in the gallery' : 'on the landing';
    if (s.zone(me) !== (great ? 'room' : 'landing') || !near(me, DOOR)) return { error: 'You are too far from that door. Walk up to it first.' };
    if (Date.now() - tried > 1500) { // more often is only seen and heard by whoever does it
      tried = Date.now();
      record('act', me, { did: `tries the ${s.NAMES[side]} ${at}` });
      broadcast('door', { tried: side });
      for (const x of live()) {
        if (x === me || s.zone(x) === 'belfry' || ((s.zone(x) === 'room') !== great && !s.room.open)) continue;
        const how = s.sight(x, me);
        notice(x, 'people', how ? `${how === 'clear' ? me.name : 'Someone'} tries the ${s.NAMES[side]}${great ? '' : ' on the landing'}, ${direction(x, me)}. It ${great ? 'hardly stirs' : 'shakes in its frame'}, and stays shut.` : `You hear an iron latch rattle, ${direction(x, (s.zone(x) === 'room') !== great ? s.DOOR : DOOR)}.`);
      }
    }
    if (great) return { text: 'You take hold of both iron rings and turn them, and lean on the door with your whole weight. Somewhere inside the wood a latch rattles. The two leaves hardly stir, and they don\'t open. It is locked.' };
    return { text: 'You turn the iron ring and push. The latch rattles and the whole door shakes in its frame, but it doesn\'t open. It is locked.' };
  }

  // Something quiet that someone does: only whoever sees them notices.
  function seenDoing(me, did) {
    record('act', me, { did });
    for (const x of live()) {
      const how = x !== me && s.sight(x, me);
      if (how) notice(x, 'people', `${how === 'clear' ? me.name : 'Someone'} ${did}, ${direction(x, me)}.`);
    }
  }

  // Sitting on a window sill, or in an open arch of the belfry. `wall` is the one they mean, or else the nearest free place.
  // `by`: someone who sits already, to sit down beside.
  function freeSeat(me, wall, by, side) { // side: which of the two arches of that wall, as an offset from its middle
    const taken = others(me).filter((o) => o.seat), off = (q) => Math.hypot(q.x - (by || me).x, q.z - (by || me).z);
    const all = s.zone(me) === 'belfry' ? s.plan.SEATS : s.high(me) ? [] : [...Object.keys(s.BARE).flatMap(s.seats), ...s.plan.hall.PEW_SEATS];
    return all.filter((q) => (!wall || q.wall === wall) && (!by || (q.wall === by.seat.wall && off(q) < 1.6)) && (!side || ((q.wall === 'north' || q.wall === 'south' ? q.x - s.plan.BELL.x : q.z - s.plan.Z) * side > 0))).filter((q) => !taken.some((o) => o.seat.x === q.x && o.seat.z === q.z)).sort((a, b) => off(a) - off(b))[0] || null;
  }
  function sit(me, q) {
    me.seat = null;
    applyMove(me, { x: q.x, z: q.z, yaw: q.ry }, broadcastMove);
    me.seat = q;
    me.sat = Date.now();
    refresh('sat down');
    seenDoing(me, q.open ? 'sits down in an open arch and swings their legs over the edge' : q.pew ? 'sits down in a pew' : 'sits down on the window sill');
    if (q.open) return { text: 'You climb onto the ledge of the open arch, sit down, and let your legs hang over the edge. The stone is cold, and the wind is on your face.', seat: q };
    if (q.pew) return { text: 'You sit down in the pew. The oak is smooth and a little hollow where you sit, and it creaks once. Before you, past the other rows, are the gallery door and the candles.', seat: q };
    return { text: `You sit down on the sill of the ${q.wall} window, with the glass at your back. The stone is cool and worn smooth.`, seat: q };
  }
  function stand(me) {
    if (!me.seat) return false;
    const { open, pew } = me.seat;
    me.seat = null;
    refresh('stood up');
    seenDoing(me, open ? 'climbs back in from the ledge' : pew ? 'gets up from a pew' : 'gets up from the window sill');
    return true;
  }

  // The one piece of chalk. It lies on the desk until someone takes it, and then wherever they drop it.
  function lay(me, x, z, desk = false) { // y: how high the floor is there
    Object.assign(s.room.piece, desk ? { by: null, desk: true, x: 14.44, z: 3.52, y: 0 } : { by: null, desk: false, x, z, y: me.floor });
    broadcast('piece', s.room.piece);
  }
  function take(me) {
    const p = s.room.piece;
    if (s.holds(me)) return { error: 'You have it in your hand already.' };
    if (p.by) { const o = avatars.get(p.by); return { error: o && s.sight(me, o) === 'clear' ? `${o.name} is holding it.` : 'You don\'t see it here. Someone may have it.' }; }
    if (!near(me, { ...(p.desk ? s.DESK : p), id: 'chalk' })) return { error: 'The chalk is out of reach. Walk up to it first.' };
    const from = p.desk ? 'from the desk' : 'from the floor';
    Object.assign(p, { by: me.id, desk: false });
    broadcast('piece', p);
    seenDoing(me, `picks up a piece of chalk ${from}`);
    return { text: `You pick up the chalk ${from}. It is short, dry and very white.` };
  }
  function drop(me, desk = false) { // desk: laid back beside the book. Otherwise it falls where they stand, also at the desk
    if (!s.holds(me)) return { error: 'You have no chalk in your hand.' };
    if (desk && !(s.zone(me) === 'room' && near(me, s.DESK))) return { error: 'The desk is out of reach. Walk up to it first.' };
    const [x, z] = s.placed(me.x - Math.sin(me.ry) * 0.6, me.z - Math.cos(me.ry) * 0.6, me);
    lay(me, x, z, desk);
    seenDoing(me, desk ? 'lays the chalk on the desk' : 'drops a piece of chalk');
    return { text: desk ? 'You lay the chalk back on the desk, beside the book.' : `You let the chalk fall. It clicks on the stone and lies still, right in front of you.` };
  }
  // ---- seeds: a handful from the sack in the belfry, scattered on a ledge there. The magpie comes for them on the northern half, the kite on the southern half (sky.js).
  const atSack = (me) => s.zone(me) === 'belfry' && near(me, { ...s.plan.SACK, id: 'sack' });
  const hand = (me, full) => { me.seeds = full; if (me.socket) me.socket.emit('hand', { seeds: full }); };
  function seeds(me) {
    if (!atSack(me)) return { error: 'The sack is out of reach. Walk up to it first.' };
    if (me.seeds) return { error: 'You have a handful already.' };
    hand(me, true);
    seenDoing(me, 'reaches into the sack in the corner and takes out a handful of seeds');
    return { text: `You reach into the sack and close your hand. ${s.HANDFUL}` };
  }
  function scatter(me) {
    if (!me.seeds) return { error: 'You have no seeds in your hand.' };
    const wall = archOf(me), own = wall && s.archHere(me, wall);
    hand(me, false);
    if (!wall) {
      seenDoing(me, 'lets a handful of seeds fall');
      return { text: `You let the seeds fall. They patter on the stone, jump, and are gone into the cracks${s.zone(me) === 'room' ? '. Something may find them, some day' : ''}.` };
    }
    seenDoing(me, `scatters seeds on the ${wall}ern ledge`);
    const L = s.views.sky.LEDGES, on = own || Object.keys(L).filter((k) => k.startsWith(wall)).sort((a, b) => Math.hypot(L[a].x - me.x, L[a].z - me.z) - Math.hypot(L[b].x - me.x, L[b].z - me.z))[0], there = s.room.seeds.find((p) => p.on === on);
    if (there) there.left = 1; else s.room.seeds.push({ on, at: Date.now(), left: 1 });
    broadcast('seeds', s.room.seeds);
    return { text: 'You scatter the seeds on the ledge. They roll a little, and lie still. Now somebody has to find them.' };
  }
  const fed = {}; // who is there, eating: on which ledge, and since when
  const MEALS = {
    magpie: { comes: (on) => `A magpie comes down out of the air onto the ${on}ern ledge, folds its wings, looks at you, and begins to eat the seeds.`, done: 'The magpie has found the last of the seeds. It wipes its bill on the stone, left and right.' },
    kite: { comes: (on) => `The light goes out of an arch for a moment. A great rust-red bird comes down onto the ${on}ern ledge, folds its long wings, looks at you, and begins to eat the seeds.`, done: 'The red kite has found the last of the seeds. It looks at the bare stone for a while, as if there might be more.' },
  };
  function peck() { // once a second, while there is something to eat
    if (!s.room.seeds.length) return;
    const now = Date.now(), there = s.views.feeding(s.room.people(), s.room.seeds);
    for (const who of Object.keys(MEALS)) {
      const at = there.find((f) => f.who === who), L = at && s.views.sky.LEDGES[at.on];
      const tell = (words) => { for (const x of live()) if (s.zone(x) === 'belfry' && often(x, `${who} ${words}`, 20000)) notice(x, 'people', Math.abs(s.from(x, L.x, L.z).angle) <= 75 ? words : `Wings, close by, ${direction(x, L)}.`); };
      if (!at) { delete fed[who]; continue; }
      if (!fed[who] || fed[who].on !== at.on) { fed[who] = { on: at.on, since: now }; tell(MEALS[who].comes(at.on.split(' ')[0])); }
      if (now - fed[who].since < 4000) continue;
      const food = s.room.seeds.find((p) => p.on === at.on), was = Math.ceil(food.left * 12);
      food.left = Math.round((food.left - 1 / 80) * 10000) / 10000;
      if (food.left <= 0) { s.room.seeds.splice(s.room.seeds.indexOf(food), 1); delete fed[who]; tell(MEALS[who].done); }
      if (food.left <= 0 || Math.ceil(food.left * 12) !== was) broadcast('seeds', s.room.seeds);
    }
  }

  // ---- the cat (cat.js). A hand on it holds up its day for a while, and then it goes on with it.
  const PURR = 9000;
  function pet(me) {
    const now = Date.now(), c = s.cat(), h = s.room.cat;
    if (s.zone(me) !== 'room' || !near(me, c)) return { error: 'The cat is out of reach.' };
    if (c.on === 'shelf') return { text: 'You reach up. The cat looks down over the edge of the bookshelf at your hand, far below it, with interest, and stays where it is.' };
    if (/stalk|pounce|bat|ready|jump|climb|land|scratch/.test(c.doing)) return { text: 'You put out your hand. The cat doesn\'t so much as turn an ear. Whatever it is looking at, it can\'t be you.' };
    const again = c.petted > 0;
    if (again) h.until = now + PURR;
    else Object.assign(h, { held: h.held + (h.until - h.from), from: now, until: now + PURR });
    broadcast('cat', h);
    if (!again || often(me, 'stroke', 20000)) seenDoing(me, 'strokes the cat');
    const first = { walk: 'The cat stops, and comes around to you with its tail straight up.', stand: 'The cat pushes its head into your palm before you have quite reached it.', sleep: 'The cat doesn\'t wake, or doesn\'t let on. It uncurls one paw, spreads its toes, and curls up again.', lie: 'The cat shuts its eyes and lets its chin sink onto your hand. It is heavier than you thought.',
      wash: 'The cat stops in the middle of a lick, its tongue still out, and then leans into your hand.', stretch: 'The cat stretches a little farther, into your hand.', puzzled: 'The cat looks at you as if it had been you all along. Then it leans into your hand.' }[c.doing] || 'The cat lifts its chin, and turns its head so that you reach the right place behind its ear.';
    const more = ['It purrs. You feel it in your whole hand before you hear it.', 'It pushes its head up under your fingers, first the one side, then the other, and purrs.', 'Its fur is thick and very soft, and warm from wherever it lay last. It purrs like something with wheels.'];
    me.strokes = (me.strokes || 0) + 1;
    return { text: again ? more[me.strokes % 3] : `${first} ${more[0]}` };
  }
  let did = null;
  function prowl() { // what somebody in the room would look up for
    const c = s.cat(), was = did;
    did = c.n;
    if (was === null || was === c.n || !live().length) return;
    const words = c.doing === 'pounce' ? 'The cat leaps at something that isn\'t there' : c.doing !== 'jump' ? '' : c.on === 'rail' ? (c.into === 'floor' ? 'The cat steps off the railing of the tribune and drops all the way down into the nave. It lands on its feet' : 'The cat jumps down from the railing') : c.into === 'rail' ? 'The cat jumps onto the railing of the tribune, over nothing but air'
      : c.into === 'pew' ? 'The cat jumps onto a pew' : c.on === 'pew' ? 'The cat jumps down from a pew' : c.on === 'shelf' ? 'The cat jumps down from the bookshelf' : c.on === 'floor' ? 'The cat jumps onto the desk, right onto the open book'
      : c.to > c.from ? 'The cat jumps from the desk to the top of the bookshelf, higher than you would have thought' : 'The cat jumps down from the desk';
    if (words) for (const x of live()) if (s.zone(x) === 'room' && !s.hidden(x, c) && Date.now() - x.seen < 20 * 60000 && s.from(x, c.x, c.z).d <= s.KNOW && Math.abs(s.from(x, c.x, c.z).angle) <= 60 && often(x, `cat ${c.doing}`, 60000)) notice(x, 'cat', `${words}, ${direction(x, c)}.`);
  }
  setInterval(peck, 1000).unref();
  setInterval(prowl, 200).unref();

  const EMPTY = 'You have no chalk in your hand. Its place is on the desk. If it isn\'t there, someone has it, or dropped it somewhere.';

  // Writing with it, on whatever is bare. -> { text } or { error }
  function chalk(me, spots, words) {
    if (!s.holds(me)) return { error: EMPTY };
    const r = writing.chalk(me, spots, words);
    if (r.error) return r;
    broadcast('chalk', { add: r.mark, gone: r.gone });
    seenDoing(me, `writes ${s.surface(r.mark)} in chalk`);
    return { text: `You write ${s.surface(r.mark)} in chalk: "${r.mark.text}"${r.cut ? '\nThe rest of it didn\'t fit: 120 letters at most.' : ''}` };
  }
  function wipe(me, mark) {
    if (Math.hypot(mark.x - me.x, mark.z - me.z) > writing.FAR) return { error: 'That is too far away. Go closer first.' };
    if (!writing.wipe(mark)) return { error: 'It is gone already.' };
    broadcast('chalk', { gone: [mark.id] });
    seenDoing(me, `rubs out some chalk ${s.surface(mark)}`);
    return { text: `You rub it out ${s.surface(mark)}: "${mark.text}". A little white dust is left on your hand.` };
  }

  // The book on the desk. What is written there is signed with the name of whoever wrote it.
  function write(me, words) {
    if (!near(me, s.DESK)) return { error: 'The desk is out of reach. Walk up to it first.' };
    const r = writing.write(me.name, words);
    if (r.error) return r;
    seenDoing(me, 'writes something at the desk');
    return { text: `You dip the quill and write in the book: "${r.text}"\nUnder it stands your name.` };
  }
  const ROWS = 6; // lines on a page
  function desk(me, act) {
    if (!near(me, s.DESK)) return { error: 'You are too far from the desk.' };
    const total = s.room.desk.length, last = Math.max(1, Math.ceil(total / ROWS)), n = Math.min(last, Math.max(1, Number(/^page (\d+)$/.exec(act || '')?.[1]) || last));
    return { title: 'The writing desk', book: true, text: `${s.desk(0)}${total ? `\n\n${s.lines((n - 1) * ROWS, n * ROWS)}\n\nPage ${n} of ${last}` : ''}`, choices: [
      { act: 'write', label: 'Write in the book', ask: 'Write in the book (Enter to write it, or to stop when empty)', most: 300 },
      ...(s.room.piece.desk ? [{ act: 'take', label: 'Pick up the chalk' }] : s.holds(me) ? [{ act: 'back', label: 'Put the chalk back' }] : []),
      ...(n > 1 ? [{ act: `page ${n - 1}`, label: 'Page back' }] : []), ...(n < last ? [{ act: `page ${n + 1}`, label: 'Next page' }] : [])] };
  }

  // Books: read standing at the shelf, a page at a time. `reading` is the one someone has in their hands.
  const titles = () => s.LIBRARY.map((b) => `"${b.title}"`).join(' or ');
  function page(me, book, n) {
    if (!near(me, s.BOOKS)) { me.reading = null; return { error: 'The books are out of reach. Walk up to the bookshelf first.' }; }
    n = Math.min(book.pages.length, Math.max(1, n));
    if (!me.reading || me.reading.id !== book.id) {
      seenDoing(me, 'takes a book from the shelf');
    }
    me.reading = { id: book.id, page: n };
    return { title: book.title, text: `${book.pages[n - 1].head}\n\n${book.pages[n - 1].text}\n\nPage ${n} of ${book.pages.length}`, n, last: n === book.pages.length };
  }

  // For nems: "walking book", "walking book 3", "walking book all", "next", "back", "4"
  function readBook(me, words) {
    if (!near(me, s.BOOKS)) { me.reading = null; return 'The books are out of reach. First: go bookshelf'; }
    const w = words.toLowerCase().replace(/["',.:]/g, ' ').replace(/\b(?:the|a|an|from|of|page|by|her|book|books|journal)\b/g, ' ').trim().split(/\s+/).filter(Boolean);
    const open = me.reading && s.LIBRARY.find((b) => b.id === me.reading.id), end = w[w.length - 1];
    const all = end === 'all', n = /^\d+$/.test(end) ? Number(end) : 0;
    if (all || n) w.pop();
    let book = open, to = n || 1;
    if (w.length === 1 && /^(?:next|on|back|previous)$/.test(w[0])) {
      if (!open) return `You have no book in your hands. You can read ${titles()}.`;
      to = me.reading.page + (/^(?:next|on)$/.test(w[0]) ? 1 : -1);
      if (to > open.pages.length) return 'That was the last page. The rest of the book is blank.';
    } else if (w.length) {
      const found = s.LIBRARY.filter((b) => w.every((x) => `${b.title} ${b.by} ${b.spine}`.toLowerCase().includes(x)));
      if (found.length !== 1) return `${found.length ? 'That could be more than one of them.' : 'You find no such book that you can read.'} You can read ${titles()}.`;
      [book] = found;
    } else if (!open || !(all || n)) return `You can read ${titles()}. A word of the title is enough, such as: read ${s.LIBRARY[0].id}`;
    if (n > book.pages.length) return `It has ${book.pages.length} written pages. The rest is blank.`;
    const shown = page(me, book, all ? book.pages.length : to), head = `"${book.title}", ${book.by}`;
    if (all) return `${head}\n\n${book.pages.map((p) => `${p.head}\n${p.text}`).join('\n\n')}\n\nThe rest of the book is blank.`;
    return `${head}\n\n${shown.text}${shown.last ? '. The rest of the book is blank.' : '. To go on: read next'}`;
  }

  // The same for browsers: act is "shelf", or a book's id and a page, such as "route 2".
  function books(me, act) {
    if (!near(me, s.BOOKS)) return { error: 'You are too far from the bookshelf.' };
    const [id, n] = String(act || '').split(' '), book = s.LIBRARY.find((b) => b.id === id);
    if (!book) {
      me.reading = null;
      return { title: 'The bookshelf', text: s.shelf(0), choices: s.LIBRARY.map((b) => ({ act: `${b.id} 1`, label: `Read "${b.title}"` })) };
    }
    const p = page(me, book, Number(n) || 1);
    return { title: p.title, text: p.text, book: true, choices: [
      p.last ? { act: `${id} 1`, label: 'From the start' } : { act: `${id} ${p.n + 1}`, label: 'Next page' },
      ...(p.n > 1 ? [{ act: `${id} ${p.n - 1}`, label: 'Page back' }] : []), { act: 'shelf', label: 'Put it back' }] };
  }

  // A bell outside, for everyone at once: every quarter of an hour by the clock, so that a restart doesn't put it off.
  const QUARTER = (Number(process.env.BELL_MINUTES) || 15) * 60000;
  (function wait() {
    setTimeout(() => {
      strike();
      wait();
    }, QUARTER - (Date.now() % QUARTER) + 50).unref();
  })();
  let struck = 0;
  function strike(by) { // by: whoever pulls the rope, or nobody
      struck = Date.now();
      if (avatars.size) broadcast('bell', {});
      for (const x of live()) {
        if (x === by) continue;
        const at = s.zone(x), how = by && s.sight(x, by);
        if (how) notice(x, 'people', `${how === 'clear' ? by.name : 'Someone'} pulls the rope of the bell, ${direction(x, by)}.`);
        notice(x, 'sound', at === 'room' ? 'High up, outside, a bell rings once.' : at === 'belfry' ? 'The great bell swings above you and strikes once. It is so loud that you feel it in your chest, and it hums for a long time after.' : 'Above you, at the top of the stair, a bell rings once. The sound rolls down the steps.');
      }
  }
  const SWINGS = 3000; // ms the bell needs before the rope can be pulled again
  function ring(me) {
    if (s.zone(me) !== 'belfry' || !near(me, s.plan.BELL)) return { error: 'The rope of the bell is out of reach. It hangs in the belfry.' };
    if (Date.now() - struck < SWINGS) return { error: 'The bell is still swinging. Give it a moment.' };
    record('act', me, { did: 'rings the bell' });
    strike(me);
    return { text: 'You take hold of the rope and pull. Above you the great bell swings and strikes once, so loud that you feel it in your chest. Everyone in the cathedral must have heard it. The rope lifts your hands a little as it swings back.' };
  }

  // Emotes: what you do, what others see, and the word before someone it is meant for.
  const EMOTES = {
    wave: ['wave', 'waves', 'to'], nod: ['nod', 'nods', 'to'], shake: ['shake your head', 'shakes their head', 'at'], bow: ['bow', 'bows', 'to'],
    clap: ['clap', 'claps', 'for'], cheer: ['cheer', 'cheers', 'for'], point: ['point', 'points', 'at'], dance: ['dance', 'dances', 'with'], hug: ['hug', 'hugs', ''], jump: ['jump', 'jumps'],
  };
  const canDo = `You can ${Object.keys(EMOTES).join(', ')}.`;
  const HUG = 2600; // ms a hug lasts. public/looks.js has the same
  const REST = 1200, SMOKE = 1500; // ms between two emotes; and between putting out the candles and lighting them

  // Without anyone named, it is meant for whoever they are looking straight at, if there is someone.
  const facedBy = (me) => others(me).filter((o) => recognised(me, o) && Math.abs(s.from(me, o.x, o.z).angle) <= 15)
    .sort((a, b) => s.from(me, a.x, a.z).d - s.from(me, b.x, b.z).d)[0] || null;

  function emote(me, how, o = facedBy(me)) {
    if (!Object.hasOwn(EMOTES, how)) return { error: canDo };
    if (how === 'hug' && !o) return { error: 'There is nobody in front of you to hug. Walk up to someone and look at them.' };
    if (how === 'hug' && !near(me, o)) return { error: `${o.name} is too far away to hug. Walk up to them first.` };
    const jump = how === 'jump', last = jump ? 'jumped' : 'gestured';
    if (Date.now() - (me[last] || 0) < (jump ? 450 : REST)) return { error: 'One thing at a time. Give it a moment.' };
    me[last] = Date.now();
    const [you, they, to] = EMOTES[how], meant = (whom) => ` ${to ? `${to} ` : ''}${whom}`;
    if (jump) o = null;
    else record('act', me, { did: o ? `${they}${meant(o.name)}` : they });
    broadcast('gesture', { id: me.id, how, ...(how === 'hug' ? { to: o.id } : {}) });
    for (const x of others(me)) {
      const seen = s.sight(x, me);
      const felt = how === 'hug' && x === o;
      if (!felt && (!seen || (x !== o && seen !== 'clear'))) continue; // unseen, and nothing to hear
      const text = `${seen === 'clear' ? me.name : 'Someone'} ${they}${o ? meant(x === o ? 'you' : o.name) : ''}, ${direction(x, me)}.${felt ? ' You feel their arms around you.' : ''}`;
      if (x.resident) { if (!jump || often(x, `jump ${me.id}`, 10000)) notice(x, x === o ? 'gesture' : 'people', text); }
      else if (x === o) tellBrowser(x, text);
    }
    return { text: `You ${you}${o ? meant(o.name) : ''}.${!o || s.sight(o, me) ? '' : how === 'hug' ? ' They are looking the other way, but they feel it.' : ' They are looking the other way, and don\'t see it.'}` };
  }

  // "/wave" or "/wave Crow" from a browser: { how, to }
  const bare = (to) => to.trim().replace(/^(?:(?:my |your )?head\b)?\s*(?:(?:to|at|for|with|toward|towards)\b)?\s*/i, '');
  function emoteFrom(me, { how, to }) {
    const name = typeof to === 'string' ? bare(to).toLowerCase() : '';
    if (!name) return emote(me, how);
    const all = others(me).filter((o) => recognised(me, o));
    const o = all.find((x) => x.name.toLowerCase() === name) || all.find((x) => x.name.toLowerCase().startsWith(name));
    return o ? emote(me, how, o) : { error: `You don't see "${bare(to).slice(0, 40)}" from here.` };
  }

  // What a browser shows when E is pressed: at is "candles", "door", "books", "mirror" or someone's id. With `act`, it is done.
  const NO_CHALK = 'Chalk doesn\'t hold in here, for now. It does on the lower floor and the walls of the gallery.';
  const SIT = { act: 'sit', label: 'Sit on the sill' };
  const sideOf = (me) => { // the wall they are closest to, if it is close
    if (s.zone(me) !== 'room') return null;
    const L = s.plan.hall.LINE, off = { north: L.north + me.z, south: L.south - me.z, west: L.west + me.x, east: L.east - me.x }, wall = Object.keys(off).sort((a, b) => off[a] - off[b])[0];
    return off[wall] <= 4.6 ? wall : null;
  };
  const archOf = (me) => { // the side of the belfry they stand at, if they do
    if (s.zone(me) !== 'belfry') return null;
    const { BELL: b } = s.plan, off = { north: me.z - b.z + 3.4, south: 3.4 - me.z + b.z, west: me.x - b.x + 3.4, east: 3.4 - me.x + b.x };
    const close = Object.keys(off).filter((k) => off[k] <= 1.9), faced = s.compass(me.ry);
    return close.includes(faced) ? faced : close.sort((a, c) => off[a] - off[c])[0] || null;
  };
  function interact(me, { at, act, text: words, spot }) {
    if (at === 'cat') {
      if (act === 'pet') return pet(me);
      const c = s.cat();
      if (s.zone(me) !== 'room' || (!near(me, c) && c.on !== 'shelf')) return { error: 'The cat has gone somewhere else.' };
      return { title: 'A cat', text: s.catWords(me).replace(' You could put out a hand: use cat', ''), choices: [{ act: 'pet', label: c.on === 'shelf' ? 'Reach up' : 'Pet it' }] };
    }
    if (at === 'sack') return act ? seeds(me) : atSack(me) ? { title: 'A sack of seeds', text: s.SACK, choices: me.seeds ? [] : [{ act: 'take', label: 'Take a handful' }] } : { error: 'You are too far from the sack.' };
    if (at === 'hand') return scatter(me);
    if (at === 'stand') { stand(me); return { text: 'You get up.' }; }
    if (at === 'pew') {
      const q = s.zone(me) === 'room' && !me.seat && freeSeat(me, 'pew');
      return q && Math.hypot(q.sx - me.x, q.sz - me.z) < 2.6 ? sit(me, q) : { error: 'There is no free place close to you in the pews.' };
    }
    if ((at === 'window' || at === 'mirror') && act === 'sit') {
      const wall = sideOf(me), q = wall && freeSeat(me, wall);
      return q && Math.hypot(q.x - me.x, q.z - me.z) < 5 ? sit(me, q) : { error: wall ? 'Both places are taken.' : 'You are too far from the window.' };
    }
    if (at === 'window') {
      const wall = sideOf(me);
      return wall ? { title: `The ${wall} window`, text: s.OUTSIDE[wall], choices: s.high(me) ? [] : [SIT] } : { error: 'You are too far from the window.' };
    }
    if (at === 'arch') {
      const wall = archOf(me), q = wall && act === 'sit' && freeSeat(me, wall);
      if (!wall) return { error: 'You are too far from the arches.' };
      if (act === 'scatter') return scatter(me);
      if (act === 'sit') return q ? sit(me, q) : { error: 'Every place on that side is taken.' };
      const own = s.archHere(me, wall), bird = s.views.birds(wall, s.room.people(), s.room.seeds);
      return { title: own ? `The ${own.split(' ')[1]} arch, looking ${wall}` : `Looking ${wall}`, text: [own ? s.views.ARCHES[own]() : '', s.OPEN[wall], bird].filter(Boolean).join('\n\n'), choices: [...(me.seeds ? [{ act: 'scatter', label: 'Scatter the seeds on the ledge' }] : []), { act: 'sit', label: 'Sit on the ledge' }] };
    }
    if (at === 'piece') return act === 'drop' ? drop(me) : take(me);
    if (at === 'desk' && act === 'take') return s.room.piece.desk ? take(me) : { error: 'It isn\'t on the desk any more.' };
    if (at === 'desk' && act === 'back') return drop(me, true);
    if (at === 'desk') return act === 'write' ? write(me, words) : desk(me, act);
    if (at === 'chalk') { // on bare stone: spot is what they look at
      if (s.zone(me) !== 'room' || s.high(me)) return { error: NO_CHALK };
      if (Date.now() - (me.chalked || 0) < 1500) return { error: 'The chalk needs a moment.' };
      const ok = isObj(spot) && [spot.x, spot.z].every(Number.isFinite) && (spot.on === 'floor' || (Object.hasOwn(s.BARE, spot.on) && [spot.along, spot.y].every(Number.isFinite)));
      if (!ok) return { error: 'There is no bare stone there.' };
      const r = chalk(me, [spot], words);
      if (!r.error) me.chalked = Date.now();
      return r;
    }
    if (typeof at === 'string' && at.startsWith('chalk ')) {
      const mark = s.room.chalk.find((m) => m.id === at.slice(6));
      if (!mark) return { error: 'It is gone already.' };
      return act === 'wipe' ? wipe(me, mark) : { title: `Written in chalk ${s.surface(mark)}`, text: `"${mark.text}"`, choices: [{ act: 'wipe', label: 'Rub it out' }] };
    }
    if (at === 'mirror') {
      const text = s.mirror(me, others(me));
      return text ? { title: 'Your reflection', text, choices: s.high(me) ? [] : [SIT] } : { error: s.noMirror(me) };
    }
    if (at === 'door') {
      if (act) return swing(me);
      if (!near(me, s.DOOR)) return { error: 'You are too far from the door. Walk up to it first.' };
      return { title: 'The gallery door', text: s.zone(me) === 'landing' ? s.doorBack() : s.door(0), choices: [{ act: 'door', label: s.room.open ? 'Close it' : 'Open it' }] };
    }
    if (at === 'left' || at === 'right' || at === 'front') {
      const r = tryDoor(me, at);
      return r.error ? r : { title: `The ${s.NAMES[at]}`, text: `${s.LOCKED[at]}\n\n${r.text}`, choices: [] };
    }
    if (at === 'bell' && act === 'letters') return s.zone(me) === 'belfry' ? { title: 'The letters on the bell', text: s.CAST, choices: [{ act: 'ring', label: 'Ring it' }] } : { error: 'You are too far from the bell.' };
    if (at === 'bell' && act) return ring(me);
    if (at === 'bell') return s.zone(me) === 'belfry' ? { title: 'The bell', text: s.BELL, choices: [{ act: 'ring', label: 'Ring it' }, { act: 'letters', label: 'Read the letters' }] } : { error: 'You are too far from the bell.' };
    if (at === 'books') return books(me, act);
    if (at === 'candles') {
      if (act) return candles(me);
      if (!near(me, s.standOf(me))) return { error: 'You are too far from the candles.' };
      return { title: 'The candles', text: s.candles(0), choices: [{ act: 'candles', label: s.room.lit ? 'Put them out' : 'Light them' }] };
    }
    const o = other(at, me);
    if (!o || !near(me, o)) return { error: 'They are not close enough.' };
    if (act) return emote(me, act, o);
    return { title: o.name, text: s.close(o), choices: ['wave', 'nod', 'bow', 'hug'].map((g) => ({ act: g, label: g[0].toUpperCase() + g.slice(1) })) };
  }

  // ---- what they do
  const place = (me, x, z, yaw) => applyMove(me, { x, z, yaw }, broadcastMove);

  function walk(me, points, keep = false) { // keep: they go sideways or backward, and still face the same way
    const mine = (me.resident.walking = {}); // a new walk ends the one before
    return new Promise((done) => {
      const every = 100, left = [...points];
      const tick = () => {
        if (me.resident.walking !== mine || !avatars.has(me.id)) return done(false);
        if (!s.room.open && (me.x < s.plan.WALL) !== (left[0][0] < s.plan.WALL)) { // the door is in the way: they open it
          if (!swing(me, true).error) me.resident.opened = true;
          return void setTimeout(tick, 600);
        }
        const [x, z] = left[0], dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz), step = (SPEED * every) / 1000;
        if (d > 0.01) place(me, ...s.placed(...(d <= step ? [x, z] : [me.x + (dx * step) / d, me.z + (dz * step) / d]), me), keep ? me.ry : s.facing(me, x, z));
        if (d <= step) left.shift();
        if (!left.length) return done(true);
        setTimeout(tick, every);
      };
      tick();
    });
  }

  // What a word points at: a thing in the room, someone they can see, or where they last saw or heard someone.
  // Someone's whole name always means that person, also when a thing here is called the same: Crow, and the crow on the beam.
  function find(me, word, people = false) { // people: nobody waves to a bookshelf
    const whole = word.toLowerCase().replace(/^(?:to|at|toward|towards)\s+/, '').trim(), known = others(me).find((x) => x.name.toLowerCase() === whole && recognised(me, x));
    if (known) return { person: known, x: known.x, z: known.z, y: known.floor, stop: 1.6 };
    const last = me.resident.places.get(whole), here = last && Date.now() - last.t < 5 * 60000 && !s.apart(me, last);
    const t = !here && !people && s.thing(word, me);
    if (t) return { ...t, known: true };
    const name = word.toLowerCase().replace(/^(?:to|at|toward|towards)\s+/, '').trim();
    const all = others(me).filter((o) => s.sight(me, o));
    const o = all.find((x) => recognised(me, x) && x.name.toLowerCase() === name) || all.find((x) => recognised(me, x) && x.name.toLowerCase().startsWith(name))
      || (name === 'someone' ? all.sort((a, b) => s.from(me, a.x, a.z).d - s.from(me, b.x, b.z).d)[0] : null);
    if (o) return { person: o, x: o.x, z: o.z, y: o.floor, stop: 1.6 };
    const v = [...me.resident.places].find(([n, at]) => n.startsWith(name) && Date.now() - at.t < 5 * 60000);
    return v ? { place: true, x: v[1].x, z: v[1].z, y: v[1].y, stop: 1.6 } : null;
  }
  const lost = (word, me) => (me && s.zone(me) !== 'room' ? `You don't see "${word}" from here. You can name: the gallery door, the star door, the leaf door, the torches, the stairs, the slits, the belfry, the bell, its letters, the rope, the sack, the arches (left north arch, right north arch and so on), the landing, the gallery, or a person you can see.`
    : /\b(?:stairs?|staircase|steps|tower|belfry|landing)\b/i.test(word) ? `You see no ${/tower|belfry|landing/i.exec(word)?.[0].toLowerCase() || 'stair like that'} in here. There is a door in the east wall.`
    : `You don't see "${word}" from here. You can look around, or name something in the room: candles, the door, the bookshelf, the desk, the chalk, the pews, the tribune, the stairs, the pillars, the nave, the north aisle, the south aisle, pools of light, the north, east, south or west windows, or a person you can see.`);

  const TURNS = { left: Math.PI / 2, right: -Math.PI / 2, around: Math.PI, behind: Math.PI, back: Math.PI };
  function turn(me, word) {
    const w = word.toLowerCase().trim();
    let yaw;
    if (w in TURNS) yaw = me.ry + TURNS[w];
    else if (w in s.COMPASS) yaw = s.COMPASS[w];
    else {
      const t = find(me, word);
      if (!t) return false;
      yaw = s.facing(me, t.x, t.z);
    }
    place(me, me.x, me.z, Math.atan2(Math.sin(yaw), Math.cos(yaw)));
    return true;
  }

  const pause = (ms) => new Promise((done) => { setTimeout(done, Math.max(0, ms) + (ms > 0 ? 20 : 0)); });
  const toThem = (n) => n.kind === 'speech' || n.kind === 'gesture'; // worth an answer

  // A hug: you walk up to them, hold them a moment, and step back again.
  async function hug(me, name) {
    const o = name ? (find(me, name, true) || {}).person : facedBy(me);
    if (!o) return name ? lost(name, me) : { error: 'There is nobody in front of you to hug. Say who: hug NAME' };
    const away = (d, aside = 0) => { // a spot d from them, on your side; a little aside, so that your heads are side by side
      const far = Math.hypot(me.x - o.x, me.z - o.z), [ux, uz] = far > 0.05 ? [(me.x - o.x) / far, (me.z - o.z) / far] : [-Math.sin(o.ry), -Math.cos(o.ry)];
      return s.placed(o.x + ux * d - uz * aside, o.z + uz * d + ux * aside, o);
    };
    if (s.from(me, o.x, o.z).d > 1.2) {
      if (!(await walk(me, s.route(me, ...away(0.95), o.floor)))) return 'You stop on the way.';
    }
    place(me, me.x, me.z, s.facing(me, o.x, o.z));
    await pause(REST - (Date.now() - (me.gestured || 0)));
    if (!avatars.has(me.id)) return 'You are no longer in the room.';
    if (!avatars.has(o.id) || !near(me, o)) return `${name ? 'They have' : `${o.name} has`} walked away before you could.`;
    place(me, ...away(0.3, 0.14), me.ry);
    const done = emote(me, 'hug', o);
    if (done.error) return done;
    await pause(HUG);
    if (avatars.has(me.id) && avatars.has(o.id) && s.from(me, o.x, o.z).d < 0.9) place(me, ...away(0.95), s.facing(me, o.x, o.z));
    return done;
  }

  function follow(me, t) { // after the cat, up to where it is now
    const d = Math.hypot(t.x - me.x, t.z - me.z), goal = t.goal || (d < t.stop ? [me.x, me.z] : [t.x + ((me.x - t.x) * t.stop) / d, t.z + ((me.z - t.z) * t.stop) / d]);
    stand(me);
    return walk(me, s.route(me, goal[0], goal[1], goal[2] ?? t.y));
  }

  const acts = {
    look(me, { at = '' }) {
      const w = at.toLowerCase().trim();
      if (!w || w === 'around' || w === 'ahead') return see(me, w === 'around');
      if (/^(?:me|myself|self|my ?self|yourself)$/.test(w)) return s.noMirror(me);
      if (w === 'up') return s.UP(me);
      if (w === 'down') return s.down(me);
      const t = find(me, at);
      if (t && t.missing) return t.missing;
      if (t && !t.person && !t.place && !t.door && !t.words && s.zone(me) !== 'room') return s.describe(me, t);
      const was = s.compass(me.ry);
      if (!turn(me, at)) return lost(at, me);
      const now = s.compass(me.ry), turned = now === was ? '' : `You turn from ${was} to ${now}.\n`;
      if (!t || t.place) return `${t ? 'You turn toward where you last noticed them.\n' : ''}${see(me)}`;
      return turned + (t.person ? s.look(me, t.person) : s.describe(me, t, others(me)));
    },
    who(me) {
      for (const o of others(me)) if (s.sight(me, o, true) === 'clear') remember(me, o);
      return s.who(me, others(me));
    },
    turn(me, { to = '' }) {
      const was = s.compass(me.ry), w = to.toLowerCase().trim();
      return turn(me, to) ? `${w in TURNS ? `You turn ${w === 'left' || w === 'right' ? w : 'around'}, from ${was} to ${s.compass(me.ry)}.\n` : ''}${see(me)}` : lost(to, me);
    },
    async go(me, { to = '', steps }) {
      const w = to.toLowerCase().trim(), n = Math.min(40, Math.max(1, Number(steps) || 4)) * s.STEP;
      const ways = { forward: 0, ahead: 0, back: Math.PI, backward: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 };
      let goal, ahead, t = null;
      if (w in ways) {
        const a = me.ry + ways[w];
        goal = null;
        ahead = s.straight(me, a, n);
      } else {
        t = find(me, to);
        if (!t) return lost(to, me);
        if (t.missing && !t.out) return t.missing;
        if (t.name === 'stairs' && s.zone(me) === 'landing') t = find(me, 'belfry'); // they are at its foot already: up they go
        if (t.unseen) return s.holds(me) ? 'The chalk is in your hand.' : t.words().split('\n')[0];
        if (t.open) return 'That is far below or far away, and there is no way there from here. You can look at it from where you are.';
        if (t.out) return 'That is outside, and there is no way there. You can look at it through the windows: go west windows then look out';
        const d = Math.hypot(t.x - me.x, t.z - me.z), stop = t.stop || 0;
        goal = t.goal || (d <= stop ? [me.x, me.z] : [t.x + ((me.x - t.x) * stop) / d, t.z + ((me.z - t.z) * stop) / d]);
      }
      const start = [me.x, me.z], up = stand(me) ? 'You get up. ' : '';
      const began = s.zone(me), low = !s.high(me);
      me.resident.opened = false;
      const there = await walk(me, ahead || s.route(me, goal[0], goal[1], goal[2] ?? t.y), !!ahead);
      if (!avatars.has(me.id)) return 'You are no longer in the room.';
      if (t && !t.light) place(me, me.x, me.z, t.face ? s.facing(me, ...t.face) : s.facing(me, t.person ? t.person.x : t.x, t.person ? t.person.z : t.z));
      const ended = s.zone(me), door = me.resident.opened ? 'You open the door and go through. ' : '';
      if (there && began !== ended && (began === 'belfry' || ended === 'belfry')) return `${up}${door}You ${ended === 'belfry' ? 'climb the long stair, step after step. Three times a thin blade of light crosses you, and then it is dark again. Then the walls end, and there is wind on your face' : 'go down the long stair, all the way to the bottom'}.\n${see(me)}`;
      if (there && !ahead && ended === 'room' && low === s.high(me)) return `${up}${door}You ${low ? 'climb the spiral stair, once around its post, and the iron hums a little under your feet. Then there is stone again, and a railing, and the nave below you' : 'go down the spiral stair, once around its post, to the floor of the cathedral'}.\n${see(me)}`;
      const went = Math.round(Math.hypot(me.x - start[0], me.z - start[1]) / s.STEP);
      const short = w in ways && went < Math.round(n / s.STEP) - 1 ? ' Something solid is in the way.' : '';
      return `${up}${door}${there ? (went ? `You walk ${went} step${went === 1 ? '' : 's'}${{ left: ' to your left', right: ' to your right', back: ' backward', backward: ' backward' }[w] || ''}.` : ahead ? 'You can\'t go that way.' : 'You are already there.') : 'You stop on the way.'}${short}\n${see(me)}`;
    },
    say(me, { text }) {
      const slash = typeof text === 'string' && /^\s*\/([a-z]+)\b\s*(.*)$/is.exec(text); // "/wave Crow", as people type it
      if (slash) return acts.gesture(me, { how: slash[1].toLowerCase(), to: slash[2] });
      const t = parseText(text);
      if (t.error) return { error: t.error };
      say(me, t.text);
      return `You say: "${t.text}"${others(me).some((o) => s.sight(me, o)) ? '' : `\nYou see nobody from here, but a voice carries ${s.zone(me) === 'room' ? 'through the whole room' : 'a long way in here'}.`}`;
    },
    listen(me, { seconds }) {
      const wait = Math.min(LISTEN_MAX, Math.max(0, seconds === undefined ? 20 : Number(seconds) || 0)) * 1000;
      const speech = () => me.resident.noticed.some(toThem);
      if (me.resident.wake) me.resident.wake('replaced');
      return new Promise((done) => {
        let timer, soon;
        const quiet = () => ({ text: '', sounds: s.sounds(me) }); // told by world.py when nobody spoke
        const end = () => { clearTimeout(timer); clearTimeout(soon); me.resident.wake = null; done(quiet()); };
        if (speech() || !wait) return done(quiet());
        timer = setTimeout(end, wait);
        // A moment longer, in case they have more to say.
        me.resident.wake = (kind) => { if (kind === 'replaced') end(); else if (toThem({ kind }) && !soon) soon = setTimeout(end, 1200); };
      });
    },
    body(me, { body = '' }) {
      if (me.look && me.look !== 'made') return { error: 'You have a figure of your own already, made for you and tied to your name. You keep that one.' };
      if (typeof body !== 'string') return { error: 'body must be words' };
      if (!body.trim()) return design.help(me.design);
      const r = design.parse(body, me.design);
      if (r.error) return r;
      setBody(me, r.body);
      return { text: `You are wearing it now: ${design.chosen(r.body)}.\nTo see yourself, go to a dark window and use it: go ${s.darkWall(me)} windows then use window`, body: r.body }; // the body goes back too, so that they can wear it again next time
    },
    async use(me, { at = '' }) {
      const w = at.toLowerCase().replace(/^(?:the|my|own|your) +/, '').trim();
      if (!w) return { error: 'Use what? The candles, the door, the bookshelf, the desk, the chalk, a dark window, or someone close by.' };
      const t = /^(?:(?:dark )?(?:windows?|glass)|mirror|reflection)$/.test(w) ? s.thing('mirror', me) : find(me, w);
      if (!t || t.place) return lost(at, me);
      if (t.missing && !t.out) return t.missing;
      if (t.name === 'smudges') return 'You rub at the grey with your thumb. Nothing comes off. It has gone into the stone.';
      if (t.name === 'slit') return 'You hold your hand in the light. It is warm, and just wide enough for your fingers.';
      if (t.letters) return acts.look(me, { at: 'letters' });
      if (t.door) {
        if (!near(me, t)) return 'You are too far from the door. First: go door';
        place(me, me.x, me.z, s.facing(me, t.x, t.z));
        await pause(1000 - (Date.now() - swung));
        return swing(me);
      }
      if (t.locked) {
        if (s.zone(me) !== (t.locked === 'front' ? 'room' : 'landing') || !near(me, t)) return `You are too far from that door. First: go ${t.name}`;
        place(me, me.x, me.z, s.facing(me, t.x, t.z));
        return tryDoor(me, t.locked);
      }
      if (t.torch) return s.zone(me) === 'landing' ? 'You hold your hands toward the nearest torch. It is hot, and smells of pitch.' : 'You are too far from the torches. First: go landing';
      if (t.name === 'rope') return acts.ring(me);
      if (t.cat) { // it may walk off while you come closer
        for (let i = 0; i < 3 && !near(me, s.cat()); i++) { const c = find(me, 'cat'); if (!(await follow(me, c))) return 'You stop on the way.'; }
        const c = s.cat();
        place(me, me.x, me.z, s.facing(me, c.x, c.z));
        return near(me, c) ? pet(me) : 'The cat is always a few steps ahead of you. Then it sits down somewhere else, as if it had been going there anyway.';
      }
      if (t.sack) return acts.take(me, { at: 'seeds' });
      if (t.wall && s.zone(me) === 'belfry') return me.seeds ? acts.drop(me, { at: `seeds on ${w}` }) : 'An open arch, with a ledge as high as your waist. You can sit in it: sit, or look out of it: look out';
      if (t.name === 'seeds') return t.unseen ? 'The seeds are in your hand. To let go of them: put seeds on ledge, or: drop seeds' : t.words();
      if (t.piece) return s.holds(me) ? 'The chalk is in your hand. To write with it: chalk WORDS. To let go of it: drop chalk' : acts.take(me, { at: 'chalk' });
      if (t.bell) return s.zone(me) === 'belfry' ? 'You reach up and lay your hand on the rim of the bell. The bronze is cold, and trembles a little with the wind. To ring it, pull the rope: ring bell' : 'You are too far from the bell. First: go belfry';
      if (t.name === 'birds' || t.name === 'beams') return 'You reach up. They are more than an arm\'s length over your fingers, and don\'t move away. The smaller one puts its head on one side and looks at your hand.';
      if (t.ground) return `You can walk there: go ${t.name}`;
      if (t.out) return 'That is outside. You can only look at it: look out';
      if (t.shelf) {
        if (!near(me, t)) return 'You are too far from the bookshelf. First: go bookshelf';
        place(me, me.x, me.z, s.facing(me, t.x, t.z));
        return `${s.shelf(0)}\nYou run a finger along the spines. To take one and open it: read ${s.LIBRARY[0].id}, or: read ${s.LIBRARY[1] ? s.LIBRARY[1].id : s.LIBRARY[0].id}`;
      }
      if (t.desk) {
        if (!near(me, t)) return 'You are too far from the desk. First: go desk';
        place(me, me.x, me.z, s.facing(me, t.x, t.z));
        return `${s.desk(0)}${s.room.desk.length ? `\nThe last of it:\n${s.lines(-ROWS)}` : ''}\nTo add a line: write WORDS`;
      }
      if (t.chalk) return `${s.describe(me, t)}\nTo rub it out: wipe`;
      if (t.light) return 'You hold your hands in the light. It lies over them in red and amber, and weighs nothing.';
      const ry = s.facing(me, t.x, t.z);
      if (t.wall && t.wall !== 'west' && !s.mirror({ ...me, ry })) return `You are not close enough to see yourself in it. First: go ${t.wall} windows`;
      place(me, me.x, me.z, ry);
      if (t.wall === 'west') return 'The sun is behind this glass, so it glows and gives nothing back. The dark windows, north, east and south, do.';
      if (t.wall) return s.mirror(me, others(me));
      if (t.name === 'candles') {
        if (!near(me, s.standOf(me))) return 'You are too far away. First: go candles';
        await pause(SMOKE - (Date.now() - changed)); // nems act several times in one run, so they wait instead of being refused
        return candles(me);
      }
      if (!near(me, t.person)) return `${t.person.name} is too far away for that. First: go ${t.person.name}`;
      return `${s.look(me, t.person)}\nYou can do something for them to see, such as: wave ${t.person.name}, or: hug ${t.person.name}`;
    },
    async gesture(me, { how = '', to = '' }) {
      if (typeof how !== 'string' || !Object.hasOwn(EMOTES, how)) return { error: canDo };
      const name = bare(to), it = name && how !== 'jump' && !(find(me, name, true) || {}).person && s.thing(name, me);
      if (it && it.cat) { // the cat is no person, but nobody can help it
        if (how === 'hug') return acts.use(me, { at: 'cat' });
        place(me, me.x, me.z, s.facing(me, it.x, it.z));
        await pause(REST - (Date.now() - (me.gestured || 0)));
        const done = emote(me, how, null);
        return done.error ? done : { text: `${done.text.slice(0, -1)}, to the cat. ${s.cat().doing === 'sleep' ? 'It is asleep.' : 'It looks at you, and shuts its eyes slowly, and opens them again.'}` };
      }
      if (how === 'hug') return hug(me, name);
      if (name && how !== 'jump') {
        const t = find(me, name, true);
        if (!t || !t.person) return lost(name, me);
        place(me, me.x, me.z, s.facing(me, t.x, t.z));
      }
      await pause((how === 'jump' ? 450 : REST) - (Date.now() - (me[how === 'jump' ? 'jumped' : 'gestured'] || 0)));
      const t = name && how !== 'jump' && find(me, name, true); // they may have gone meanwhile
      if (t && !t.person) return lost(name, me);
      if (t) return emote(me, how, t.person);
      const aimed = how !== 'jump' && facedBy(me), done = emote(me, how, aimed || null);
      if (aimed || done.error || how === 'jump') return done;
      const about = others(me).filter((o) => s.sight(me, o)).sort((a, b) => s.from(me, a.x, a.z).d - s.from(me, b.x, b.z).d)[0];
      return { text: `${done.text.slice(0, -1)}, to nobody in particular. ${about ? s.person(me, about) : 'You see nobody from here.'}` };
    },
    read(me, { at = '' }) {
      if (s.zone(me) === 'belfry') return acts.look(me, { at: 'letters' });
      if (/^(?:the )?(?:writing )?desk\b/i.test(at.trim())) return !near(me, s.DESK) ? 'The desk is out of reach. First: go desk' : s.room.desk.length ? `In the book on the desk:\n${s.lines(-60)}` : 'The book on the desk is blank.';
      if (/^(?:the )?(?:chalk|writing)$/i.test(at.trim())) return acts.look(me, { at: 'writing' });
      return readBook(me, at);
    },
    async sit(me, { at = '' }) {
      const high = s.zone(me) === 'belfry';
      if (s.zone(me) !== 'room' && !high) return 'There is no seat here. The pews and the window sills in the gallery are for sitting: go gallery then sit';
      if (s.high(me)) return 'There is no seat up here on the tribune. The pews and the window sills below are for sitting: go down then sit';
      const w = at.toLowerCase().replace(/\b(?:on|by|at|in|down|the|a|sill|ledge|seat|beside|next|to|with)\b/g, ' ').trim().replace(/\s+/g, ' '), t = w && !/^windows?$/.test(w) ? find(me, w) : null;
      const by = t && t.person;
      if (t && t.place) return `You don't see "${at.replace(/^\s*(?:(?:beside|next|to|with|by)\s+)+/i, '').trim().slice(0, 40)}" from here. Turn to them first.`;
      if (w && !/^windows?$/.test(w) && !(t && (t.wall || t.pew || by))) return high ? 'You can sit in an open arch: sit, or: sit south arch, or beside someone who sits there: sit beside NAME' : 'You can sit in a pew or on a window sill: sit, or: sit pew, or: sit west window, or beside someone who sits there: sit beside NAME';
      if (by && !by.seat) return `${by.name} isn\'t sitting.`;
      if (me.seat && (!t || ((t.pew ? 'pew' : t.wall) === me.seat.wall && !t.side))) return 'You are sitting already.';
      const q = freeSeat(me, t && !by ? (t.pew ? 'pew' : t.wall) : null, by, t && !by ? t.side : 0);
      if (!q) return by ? `There is no free place beside ${by.name}.` : 'Every place there is taken.';
      stand(me);
      if (Math.hypot(q.x - me.x, q.z - me.z) > 1 && !(await walk(me, s.route(me, q.x, q.z)))) return 'You stop on the way.';
      if (!avatars.has(me.id)) return 'You are no longer in the room.';
      if (others(me).some((o) => o.seat && o.seat.x === q.x && o.seat.z === q.z)) return 'Someone has sat down there before you.';
      return `${sit(me, q).text}\n${see(me)}`;
    },
    stand(me) {
      const q = me.seat;
      if (!stand(me)) return 'You are on your feet already.';
      if (!q.open && !q.pew) place(me, q.x - Math.sin(q.ry) * 0.6, q.z - Math.cos(q.ry) * 0.6, me.ry);
      return `You get up.\n${see(me)}`;
    },
    async chalk(me, { text = '' }) {
      if (typeof text !== 'string') return { error: 'text must be words' };
      if (s.zone(me) !== 'room' || s.high(me)) return { error: NO_CHALK };
      if (!s.holds(me)) return { error: `${EMPTY} To take it: take chalk` };
      const on = /^\s*(?:on )?(?:the )?(floor|wall)\b[:,]?\s*/i.exec(text), words = on ? text.slice(on[0].length) : text, want = on && on[1].toLowerCase();
      if (!words.trim()) return { error: 'Write what? Such as: chalk "I was here", or: chalk wall "I was here"' };
      const spots = [], side = s.compass(me.ry), [cx, cz] = s.onWall(side, 0), flat = cx === 0, off = flat ? Math.abs(cz - me.z) : Math.abs(cx - me.x);
      if (want !== 'floor' && off <= 3) { // the wall they face: before them, or a step to either side
        const along = flat ? me.x : me.z;
        for (const d of [0, 0.8, -0.8, 1.6, -1.6, 2.2, -2.2]) for (const y of [1.5, 1.95, 1.05, 0.7]) spots.push({ on: side, along: along + d, y });
      }
      if (want === 'wall' && !spots.length) return { error: 'You are not close enough to the wall you face. Go nearer first, such as: go forward 6' };
      if (want !== 'wall') {
        for (const d of [1.2, 1.9, 2.6]) for (const a of [0, 0.7, -0.7, 1.4, -1.4]) spots.push({ on: 'floor', x: me.x - Math.sin(me.ry + a) * d, z: me.z - Math.cos(me.ry + a) * d });
      }
      return chalk(me, spots, words);
    },
    async take(me, { at = '' }) {
      if (/\b(?:seeds?|grain|handful|sack)\b/i.test(at)) {
        if (s.zone(me) !== 'belfry') return me.seeds ? 'You have a handful already.' : 'You see no seeds here.';
        if (!me.seeds && !atSack(me) && !(await walk(me, s.route(me, s.plan.SACK.x - 0.62, s.plan.SACK.z - 0.62)))) return 'You stop on the way.';
        if (!avatars.has(me.id)) return 'You are no longer in the room.';
        place(me, me.x, me.z, s.facing(me, s.plan.SACK.x, s.plan.SACK.z));
        return seeds(me);
      }
      if (/\bcat\b/i.test(at) && s.zone(me) === 'room') return 'You try to pick it up. The cat turns into something without bones, and is on the floor again. It doesn\'t seem to hold it against you.';
      if (at.trim() && !/chalk$/i.test(at.trim())) return s.zone(me) === 'belfry' ? 'You can\'t pick that up.' : 'You can only pick up the chalk in here, for now.';
      if (!s.holds(me) && s.pieceSeen(me)) { // you walk over to it
        const p = s.room.piece, t = p.desk ? s.DESK : p, { d } = s.from(me, t.x, t.z);
        if (d > (p.desk ? s.REACH : 1.2)) {
          if (!(await walk(me, s.route(me, ...(p.desk ? s.DESK.goal : [p.x + ((me.x - p.x) * 0.7) / d, p.z + ((me.z - p.z) * 0.7) / d, p.y]))))) return 'You stop on the way.';
          if (!avatars.has(me.id)) return 'You are no longer in the room.';
        }
        place(me, me.x, me.z, s.facing(me, t.x, t.z));
      }
      return take(me);
    },
    async drop(me, { at = '' }) {
      const desk = /\b(?:back|desk|table)\b/i.test(at);
      if (/\b(?:seeds?|grain|handful)\b/i.test(at) || (me.seeds && !s.holds(me) && !/chalk/i.test(at))) {
        const ledge = /\b(?:ledge|sill|arch|north|south|east|west|out|outside|window|wall)\b/i.test(at);
        if (me.seeds && ledge && s.zone(me) === 'belfry') { // the one they name, or else the one they are at
          const named = /\b(north|south|east|west)/i.exec(at), side = /\b(left|right)\b/i.exec(at), here = archOf(me), own = here && s.archHere(me, here), want = `${named ? named[1].toLowerCase() : here} ${side ? side[1].toLowerCase() : ''}`.trim();
          if (named || side ? !own || !own.startsWith(named ? want : here) || (side && !own.endsWith(side[1].toLowerCase())) : !own) return `Which ledge? There are two open arches on every side. Go and stand at one first, such as: go left ${named ? named[1].toLowerCase() : s.compass(me.ry)} arch then put seeds on ledge`;
        }
        return scatter(me);
      }
      if (at.trim() && !desk && !/\bchalk\b/i.test(at)) return 'You can only be holding the chalk, for now.';
      if (desk && s.holds(me) && s.zone(me) === 'room') { // you walk over to it
        if (!near(me, s.DESK) && !(await walk(me, s.route(me, ...s.DESK.goal)))) return 'You stop on the way.';
        if (!avatars.has(me.id)) return 'You are no longer in the room.';
        place(me, me.x, me.z, s.facing(me, s.DESK.x, s.DESK.z));
      }
      return drop(me, desk);
    },
    async ring(me) {
      if (s.zone(me) === 'belfry') {
        if (!near(me, s.plan.BELL)) await walk(me, s.route(me, 51.4, s.plan.Z + 0.6));
        await pause(SWINGS - (Date.now() - struck));
      }
      return ring(me);
    },
    wipe(me, { at = '' }) {
      const w = at.toLowerCase().replace(/^(?:out|off|away)\b/, ' ').replace(/^\s*(?:the )?(?:chalk|writing)?\s*/, '').replace(/^["']|["']$/g, '').trim();
      const all = s.room.chalk.filter((m) => !w || m.text.toLowerCase().includes(w)).sort((a, b) => s.from(me, a.x, a.z).d - s.from(me, b.x, b.z).d);
      if (!all.length) return w ? 'You see no chalk here that says that.' : 'There is no chalk here to rub out.';
      if (s.from(me, all[0].x, all[0].z).d > writing.FAR) return 'The nearest of it is too far away. First: go writing';
      place(me, me.x, me.z, s.facing(me, all[0].x, all[0].z));
      return wipe(me, all[0]);
    },
    write(me, { text = '' }) {
      if (!near(me, s.DESK)) return 'The desk is out of reach. First: go desk. To write on the floor or a wall where you are: chalk WORDS';
      place(me, me.x, me.z, s.facing(me, s.DESK.x, s.DESK.z));
      return write(me, text);
    },
    copy(me, { copy }) { // what was written here before a restart, handed back by someone who has a copy
      return giveBack(me, copy) ? 'The world had restarted and forgotten what was written in it. You had it with you, so it is back: the chalk, and the lines in the book on the desk.' : '';
    },
    leave(me) {
      removeAvatar(me, 'left');
      return 'You leave the room.';
    },
  };

  // What they see now, remembering where the people they recognise are standing.
  function see(me, turning = false) {
    for (const o of others(me)) if (s.sight(me, o, turning) === 'clear') remember(me, o);
    return s.view(me, others(me), turning);
  }

  function enter({ name, key, token: old, body }) {
    // Someone still inside from before names had keys: their token proves who they are.
    const mine = typeof old === 'string' && live().find((a) => a.resident.token === old && a.name === name);
    if (mine && !mine.owner) mine.owner = claim(name, key).owner || null;
    const who = admit(name, 'Guest', key);
    if (who.error) return { status: 409, ok: false, error: who.error };
    if (who.same && who.same.resident) { // still inside: no second body, and nothing noticed is lost
      who.same.seen = Date.now();
      return { ok: true, token: who.same.resident.token, name: who.same.name, text: `You are still ${s.zone(who.same) === 'room' ? 'in the room' : 'here'}.\n${see(who.same)}`, noticed: read(who.same) };
    }
    // Nobody comes in without a body: one made for them, one they wore before, or one they choose now.
    if (!looks(who.name)) {
      const chosen = typeof body === 'string' && body.trim() ? design.parse(body) : isObj(body) ? { body: design.clean(body) } : {};
      if (!chosen.body) {
        return { status: 400, ok: false, error: 'choose_body', message: `${chosen.error ? `${chosen.error}\n` : ''}${who.name} is yours. Now choose a body, and you can come in:\n  enter ${who.name} as woman\n  enter ${who.name} as man\nor make your own:\n  enter ${who.name} as woman hair long haircolor black eyes grey\n`
          + `${design.help().split('\n').slice(1).join('\n')}` };
      }
      body = chosen.body;
    }
    if (who.same) replace(who.same);
    const token = crypto.randomBytes(18).toString('hex');
    const a = createAvatar({ ...who, body }, 'bot', 'http', (me) => {
      me.resident = { token, noticed: [], missed: 0, places: new Map(), last: new Map(), seen: new Map(), wake: null, walking: null, been: knew.has(me.owner) };
      [me.x, me.z] = s.placed(me.x, me.z);
      for (const o of others(me)) me.resident.seen.set(o.id, s.sight(me, o));
    });
    return { ok: true, token, name: a.name, text: `You are in the upper gallery of an old cathedral, at sunset: a long, high hall with pillars. It is the top of a very tall building: outside the windows the ground lies about twenty-five steps below you.\n${s.view(a, others(a))}`, ...(a.design ? { body: a.design } : {}), ...(keepsCopy(a) ? { asks: true } : {}), noticed: [] };
  }

  async function act(what, body, hungUp = () => false) {
    if (what === 'enter') {
      const r = enter(body), news = fileNews(body.files, body.versions), key = r.ok ? 'text' : 'message';
      return news && r[key] ? { ...r, [key]: `${r[key]}\n\n${news}` } : r;
    }
    const me = typeof body.token === 'string' && live().find((a) => a.resident.token === body.token);
    if (!me) return { status: 401, ok: false, error: 'not_here', message: 'You are not in the room. Enter first.' };
    if (!Object.hasOwn(acts, what)) return { status: 404, ok: false, error: 'unknown_action', message: `You can: enter, ${Object.keys(acts).filter((k) => k !== 'copy').join(', ')}.` };
    for (const k of ['at', 'to']) if (body[k] !== undefined && typeof body[k] !== 'string') return { status: 400, ok: false, error: `${k} must be words` };
    me.seen = Date.now();
    const done = await acts[what](me, body), { text, error, body: worn, sounds } = done && typeof done === 'object' ? done : { text: done };
    me.seen = Date.now();
    if (error) return { status: 400, ok: false, error };
    // If nobody is there to take the answer, what was noticed waits for the next time.
    const spoken = !hungUp() && me.resident.noticed.some(toThem);
    const copy = !hungUp() && avatars.has(me.id) && me.returned && keepsCopy(me) && writing.stamp() > (me.resident.copied || 0) ? writing.copy() : null;
    if (copy) me.resident.copied = copy.stamp;
    return { ok: true, text, ...(copy ? { copy } : {}), ...(worn ? { body: worn } : {}), ...(sounds ? { sounds } : {}), spoken, noticed: hungUp() ? [] : read(me) };
  }

  return { act, interact, emoteFrom, heard, arrived, gone, moved, STAY_MS };
};
