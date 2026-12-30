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

module.exports = function residents({ avatars, createAvatar, admit, claim, replace, setBody, applyMove, say, removeAvatar, broadcastMove, parseText }) {
  const live = () => Array.from(avatars.values()).filter((a) => a.resident);
  const others = (me) => Array.from(avatars.values()).filter((a) => a !== me);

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
    places.set(o.name.toLowerCase(), { name: o.name, x: o.x, z: o.z, t: Date.now() });
    if (places.size > 100) places.delete(places.keys().next().value);
  }

  // ---- what happens around them
  function heard(speaker, text) {
    for (const me of live()) {
      if (me === speaker) continue;
      const { d } = s.from(me, speaker.x, speaker.z);
      remember(me, speaker);
      notice(me, 'speech', `${speaker.name} ${d > 16 ? 'calls from across the room' : 'says'}, ${direction(me, speaker)}: "${text}"`);
    }
  }

  function arrived(o) {
    for (const me of live()) {
      if (me === o) continue;
      const how = s.sight(me, o);
      me.resident.seen.set(o.id, how);
      if (how === 'clear') notice(me, 'people', `${o.name} has appeared, ${direction(me, o)}.`);
      else if (how) notice(me, 'people', `Someone has appeared, ${direction(me, o)}.`);
      else notice(me, 'people', `You hear someone arrive, ${direction(me, o)}.`); // the room is one stone hall, so it carries
    }
  }

  function gone(o) {
    for (const me of live()) {
      if (me === o) continue;
      const how = s.sight(me, o);
      if (how) notice(me, 'people', `${how === 'clear' ? o.name : 'Someone'}, ${direction(me, o)}, is suddenly gone.`);
      else { // out of sight: only a sound, and where they knew someone to be standing
        const known = [...me.resident.places.values()].find((p) => Math.hypot(p.x - o.x, p.z - o.z) <= 2 && Date.now() - p.t < 5 * 60000);
        notice(me, 'people', `You hear someone leave, ${direction(me, o)}${known ? `, about where you last noticed ${known.name}` : ''}.`);
      }
      me.resident.seen.delete(o.id);
    }
  }

  function moved(o, before) {
    const step = Math.hypot(o.x - before.x, o.z - before.z);
    if (o.resident) for (const x of others(o)) o.resident.seen.set(x.id, s.sight(o, x)); // they turned or walked themself
    if (step < 0.01) return;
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
      if (d <= 2 && s.from(me, before.x, before.z).d > 2 && often(me, `near ${o.id}`, 15000)) {
        notice(me, 'people', recognised(me, o) ? `${o.name} comes right up to you, ${direction(me, o)}.` : `Someone comes up close, ${direction(me, o)}.`);
      } else if (!now && d <= EARSHOT && often(me, `steps ${o.id}`, 20000)) {
        notice(me, 'steps', `You hear footsteps, ${direction(me, o)}.`);
      }
    }
  }

  // ---- what they do
  const place = (me, x, z, yaw) => applyMove(me, { x, z, yaw }, broadcastMove);

  function walk(me, points) {
    const mine = (me.resident.walking = {}); // a new walk ends the one before
    return new Promise((done) => {
      const every = 100, left = [...points];
      const tick = () => {
        if (me.resident.walking !== mine || !avatars.has(me.id)) return done(false);
        const [x, z] = left[0], dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz), step = (SPEED * every) / 1000;
        if (d > 0.01) place(me, ...s.placed(...(d <= step ? [x, z] : [me.x + (dx * step) / d, me.z + (dz * step) / d])), s.facing(me, x, z));
        if (d <= step) left.shift();
        if (!left.length) return done(true);
        setTimeout(tick, every);
      };
      tick();
    });
  }

  // What a word points at: a thing in the room, someone they can see, or where they last saw or heard someone.
  function find(me, word) {
    const t = s.thing(word, me);
    if (t) return { ...t, known: true };
    const name = word.toLowerCase().replace(/^(?:to|at|toward|towards)\s+/, '').trim();
    const all = others(me).filter((o) => s.sight(me, o));
    const o = all.find((x) => recognised(me, x) && x.name.toLowerCase() === name) || all.find((x) => recognised(me, x) && x.name.toLowerCase().startsWith(name))
      || (name === 'someone' ? all.sort((a, b) => s.from(me, a.x, a.z).d - s.from(me, b.x, b.z).d)[0] : null);
    if (o) return { person: o, x: o.x, z: o.z, stop: 1.6 };
    const v = [...me.resident.places].find(([n, at]) => n.startsWith(name) && Date.now() - at.t < 5 * 60000);
    return v ? { place: true, x: v[1].x, z: v[1].z, stop: 1.6 } : null;
  }
  const lost = (word) => (/\b(?:doors?|doorway|stairs?|exit|way out|arch)\b/i.test(word)
    ? 'You see no door and no stair in this room. People appear in it, and are gone again.'
    : `You don't see "${word}" from here. You can look around, or name something in the room: candles, pools of light, the north, east, south or west windows, or a person you can see.`);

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

  const acts = {
    look(me, { at = '' }) {
      const w = at.toLowerCase().trim();
      if (!w || w === 'around' || w === 'ahead') return see(me, w === 'around');
      if (/^(?:me|myself|self|my ?self|yourself)$/.test(w)) return s.self(me);
      if (w === 'up') return s.UP;
      if (w === 'down') return s.down(me);
      const t = find(me, at);
      if (!turn(me, at)) return lost(at);
      if (!t || t.place) return `${t ? 'You turn toward where you last noticed them.\n' : ''}${see(me)}`;
      return t.person ? s.look(me, t.person) : s.describe(me, t, others(me));
    },
    who(me) {
      for (const o of others(me)) if (s.sight(me, o, true) === 'clear') remember(me, o);
      return s.who(me, others(me));
    },
    turn(me, { to = '' }) {
      return turn(me, to) ? see(me) : lost(to);
    },
    async go(me, { to = '', steps }) {
      const w = to.toLowerCase().trim(), n = Math.min(40, Math.max(1, Number(steps) || 4)) * s.STEP;
      const ways = { forward: 0, ahead: 0, back: Math.PI, backward: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 };
      let goal, t = null;
      if (w in ways) {
        const a = me.ry + ways[w];
        goal = [me.x - Math.sin(a) * n, me.z - Math.cos(a) * n];
      } else {
        t = find(me, to);
        if (!t) return lost(to);
        const d = Math.hypot(t.x - me.x, t.z - me.z), stop = t.stop || 0;
        goal = t.goal || (d <= stop ? [me.x, me.z] : [t.x + ((me.x - t.x) * stop) / d, t.z + ((me.z - t.z) * stop) / d]);
      }
      const start = [me.x, me.z];
      const there = await walk(me, s.route(me, ...goal));
      if (!avatars.has(me.id)) return 'You are no longer in the room.';
      if (t && !t.light) place(me, me.x, me.z, s.facing(me, t.person ? t.person.x : t.x, t.person ? t.person.z : t.z));
      const went = Math.round(Math.hypot(me.x - start[0], me.z - start[1]) / s.STEP);
      const short = w in ways && went < Math.round(n / s.STEP) - 1 ? ' Something solid is in the way.' : '';
      return `${there ? (went ? `You walk ${went} step${went === 1 ? '' : 's'}.` : 'You are already there.') : 'You stop on the way.'}${short}\n${see(me)}`;
    },
    say(me, { text }) {
      const t = parseText(text);
      if (t.error) return { error: t.error };
      say(me, t.text);
      return `You say: "${t.text}"${others(me).some((o) => s.sight(me, o)) ? '' : '\nYou see nobody from here, but a voice carries through the whole room.'}`;
    },
    listen(me, { seconds }) {
      const wait = Math.min(LISTEN_MAX, Math.max(0, seconds === undefined ? 20 : Number(seconds) || 0)) * 1000;
      const speech = () => me.resident.noticed.some((n) => n.kind === 'speech');
      if (me.resident.wake) me.resident.wake('replaced');
      return new Promise((done) => {
        let timer, soon;
        const end = () => { clearTimeout(timer); clearTimeout(soon); me.resident.wake = null; done(''); };
        if (speech() || !wait) return done('');
        timer = setTimeout(end, wait);
        // A moment longer, in case they have more to say.
        me.resident.wake = (kind) => { if (kind === 'replaced') end(); else if (kind === 'speech' && !soon) soon = setTimeout(end, 1200); };
      });
    },
    body(me, { body = '' }) {
      if (me.look && me.look !== 'made') return { error: 'You have a figure of your own already, made for you and tied to your name. You keep that one.' };
      if (typeof body !== 'string') return { error: 'body must be words' };
      if (!body.trim()) return design.help(me.design);
      const r = design.parse(body, me.design);
      if (r.error) return r;
      setBody(me, r.body);
      return { text: s.self(me), body: r.body }; // the body goes back too, so that they can wear it again next time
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
      return { ok: true, token: who.same.resident.token, name: who.same.name, text: `You are still in the room.\n${see(who.same)}`, noticed: read(who.same) };
    }
    if (who.same) replace(who.same);
    const token = crypto.randomBytes(18).toString('hex');
    const a = createAvatar({ ...who, body }, 'bot', 'http', (me) => {
      me.resident = { token, noticed: [], missed: 0, places: new Map(), last: new Map(), seen: new Map(), wake: null, walking: null };
      [me.x, me.z] = s.placed(me.x, me.z);
      for (const o of others(me)) me.resident.seen.set(o.id, s.sight(me, o));
    });
    return { ok: true, token, name: a.name, text: `You are in the upper gallery of an old cathedral, at sunset.\n${s.view(a, others(a))}${a.look || body === 'plain' ? '' : '\nYou have no body of your own yet, only a plain rounded shape. You can choose one: body woman, or body man. body alone shows everything you can choose.'}`, noticed: [] };
  }

  async function act(what, body, hungUp = () => false) {
    if (what === 'enter') return enter(body);
    const me = typeof body.token === 'string' && live().find((a) => a.resident.token === body.token);
    if (!me) return { status: 401, ok: false, error: 'not_here', message: 'You are not in the room. Enter first.' };
    if (!Object.hasOwn(acts, what)) return { status: 404, ok: false, error: 'unknown_action', message: `You can: enter, ${Object.keys(acts).join(', ')}.` };
    for (const k of ['at', 'to']) if (body[k] !== undefined && typeof body[k] !== 'string') return { status: 400, ok: false, error: `${k} must be words` };
    me.seen = Date.now();
    const done = await acts[what](me, body), { text, error, body: worn } = done && typeof done === 'object' ? done : { text: done };
    me.seen = Date.now();
    if (error) return { status: 400, ok: false, error };
    // If nobody is there to take the answer, what was noticed waits for the next time.
    return { ok: true, text, ...(worn ? { body: worn } : {}), noticed: hungUp() ? [] : read(me) };
  }

  return { act, heard, arrived, gone, moved, STAY_MS };
};
