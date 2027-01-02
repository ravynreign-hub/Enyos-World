const test = require('node:test');
const assert = require('node:assert');
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const s = require('../senses');

const ROOT = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'world-'));
let base, server;
const post = async (route, body) => {
  const r = await fetch(`${base}/api/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, ...(await r.json()) };
};
const me = (what, token, body = {}) => post(`me/${what}`, { ...(what === 'enter' ? { body: 'woman' } : {}), token, ...body });
const state = async (name) => (await (await fetch(`${base}/api/state`)).json()).avatars.find((a) => a.name === name);
const KEY = { a: 'a'.repeat(48), b: 'b'.repeat(48), rowan: 'c'.repeat(48) };
const print = (key) => require('node:crypto').createHash('sha256').update(`enyos-world:${key}`).digest('hex').slice(0, 40);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test.before(async () => {
  // A copy, so that tests never write to the real event log.
  for (const f of ['server.js', 'senses.js', 'residents.js', 'tower-plan.js', 'hall.js', 'sky.js', 'cat.js', 'views.js', 'writing.js', 'names.js', 'looks.json', 'books.json', 'design.js', 'public', 'world.py', 'WORLD-GUIDE.md']) fs.cpSync(path.join(ROOT, f), path.join(tmp, f), { recursive: true });
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'junction');
  fs.writeFileSync(path.join(tmp, 'owners.json'), JSON.stringify({ Rowan: { owner: print(KEY.rowan), color: '#8e44ad', look: 'enyo' }, Quillon: { owner: print('5'.repeat(48)), roams: true } }));
  const port = 20000 + Math.floor(Math.random() * 20000);
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['server.js'], { cwd: tmp, env: { ...process.env, PORT: port }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { await fetch(`${base}/api/news`); return; } catch { await sleep(100); } }
  throw new Error('the server did not start');
});
test.after(() => { server.kill(); });

test('left, right and behind are right, whichever way you face', () => {
  const at = (ry, x, z) => s.where(s.from({ x: 0, z: 0, ry }, x, z).angle);
  assert.equal(at(0, 0, -5), 'straight ahead');
  assert.equal(at(0, 5, 0), 'to your right');
  assert.equal(at(0, 0, 5), 'behind you');
  assert.equal(at(Math.PI / 2, -5, 0), 'straight ahead');
  assert.equal(at(Math.PI / 2, 0, -5), 'to your right');
  assert.equal(at(Math.PI, 5, 0), 'to your left');
  for (const [x, z] of [[3, 4], [-7, 2], [1, -9]]) assert.equal(s.where(s.from({ x: 0, z: 0, ry: s.facing({ x: 0, z: 0 }, x, z) }, x, z).angle), 'straight ahead');
});

test('nobody walks through pillars, pews, candles or railings, and every way leads there', () => {
  const H = s.plan.hall, r = (a, b) => a + Math.random() * (b - a), put = (x, z, y) => H.step(x, z, { x: y ? -20 : -10, z: y ? -15 : 0, y });
  for (let i = 0; i < 150; i++) {
    const a = put(r(-35, 15), r(-17, 17), i % 2 ? 0 : H.UP), b = put(r(-35, 15), r(-17, 17), i % 3 ? 0 : H.UP);
    if (H.spiralAt(a.x, a.z) || H.spiralAt(b.x, b.z)) continue; // on the steps themselves nobody is sent anywhere
    let p = { ...a };
    for (const q of H.route(a, b)) for (let n = 0; n < 700; n++) {
      const d = Math.hypot(q[0] - p.x, q[1] - p.z), k = Math.min(0.14, d);
      if (d < 0.01) break;
      const next = H.step(p.x + ((q[0] - p.x) * k) / d, p.z + ((q[1] - p.z) * k) / d, p);
      assert.ok(Math.abs(next.y - p.y) < 0.95, 'no jump between the floors'); // only step by step
      p = next;
      if (p.y < 0.01) {
        for (const c of H.STANDS) assert.ok(Math.hypot(p.x - c.x, p.z - c.z) > 0.95);
        for (const x of H.PILLARS) for (const z of [-H.NAVE, H.NAVE]) assert.ok(Math.hypot(p.x - x, p.z - z) > 0.6);
        for (const w of H.PEWS) assert.ok(!(Math.abs(p.x - w.x) < 0.3 && p.z > w.a && p.z < w.b), 'not through a pew');
      } else if (H.upstairs(p.y) && p.x < H.EDGE) assert.ok(p.x < H.LOFT || Math.abs(p.z) > H.NAVE, 'not over the railing');
    }
    assert.ok(Math.hypot(p.x - b.x, p.z - b.z) < 0.35 && Math.abs(p.y - b.y) < 0.1, `${JSON.stringify([a, b, p])}`);
  }
});

test('the tribune: up the spiral stair, along the railing, and down again', async () => {
  const { token: t } = await me('enter', undefined, { name: 'Yarrow', key: '6a'.repeat(24) }), { token: u } = await me('enter', undefined, { name: 'Sedge', key: '6b'.repeat(24) });
  await me('go', u, { to: 'pews' }); await me('turn', u, { to: 'east' });
  assert.match((await me('look', t, { at: 'the tribune' })).text, /second floor[^]*Two spiral stairs/); assert.match((await me('look', t, { at: 'stairs' })).text, /black iron[^]*go tribune/);
  const up = await me('go', t, { to: 'upstairs' }); assert.match(up.text, /You climb the spiral stair[^]*up on the tribune/);
  assert.ok((await state('Yarrow')).pos.y > 5.5);
  assert.match((await me('look', t, { at: 'down' })).text, /slabs|railing|nave/i); assert.match((await me('chalk', t, { text: 'x' })).error, /Chalk doesn't hold/);
  assert.match((await me('sit', t)).text || '', /no seat up here/);
  assert.match((await me('go', t, { to: 'west tribune' })).text, /over the front door/);
  assert.match((await me('look', t, { at: 'around' })).text, /down on the floor of the cathedral|Someone is far off/);
  assert.match((await me('go', t, { to: 'north windows' })).text, /up on the tribune/);
  assert.match((await me('go', t, { to: 'down' })).text, /You go down the spiral stair/); assert.ok((await state('Yarrow')).pos.y < 0.1);
  await me('leave', t); await me('leave', u);
});

test('from the tribune all the way to someone below', async () => {
  const { token: t } = await me('enter', undefined, { name: 'Yarrow', key: '6a'.repeat(24) }), { token: u } = await me('enter', undefined, { name: 'Sedge', key: '6b'.repeat(24) });
  await Promise.all([me('go', u, { to: 'pews' }).then(() => me('go', u, { to: 'pillars' })), me('go', t, { to: 'north tribune' })]); assert.match((await me('look', t, { at: 'around' })).text, /Sedge is/); assert.match((await me('go', t, { to: 'Sedge' })).text, /Sedge/); assert.ok((await state('Yarrow')).pos.y < 0.1); // all the way to someone below
  await me('leave', t); await me('leave', u);
});

test('the stairs end on a landing, level with the tribune', () => {
  const H = s.plan.hall;
  for (const p of H.SPIRALS) {
    assert.ok(H.lift(H.RUN) === H.UP && H.lift(H.TURN - 0.1) === H.UP); // flat, all the way to where it is open
    let w = { x: H.EDGE - 1, z: p.z + p.s * -1, y: H.UP }; const to = H.onSpiral(p, H.TURN - 0.5, 1.1), up = [];
    for (let i = 0; i < 80; i++) { const d = Math.hypot(to[0] - w.x, to[1] - w.z), k = Math.min(1, 0.05 / Math.max(d, 0.05)), was = w; w = H.step(w.x + (to[0] - w.x) * k, w.z + (to[1] - w.z) * k, w); up.push(Math.hypot(w.x - was.x, w.y - was.y, w.z - was.z)); }
    assert.ok(Math.hypot(w.x - to[0], w.z - to[1]) < 0.1 && Math.abs(w.y - H.UP) < 0.01 && Math.max(...up) < 0.12, JSON.stringify(w)); // nobody falls or is moved on the way onto it
    const over = H.step(p.x - 1, p.z + p.s * 0.2, { x: p.x - 1, z: p.z - p.s * 0.35, y: H.UP }); assert.ok(over.y > H.UP - 0.01 && p.s * (over.z - p.z) < 0); // the railing holds
  }
});

test('the pews: nine rows on both sides of the way, and room for four in each', async () => {
  const { token: t } = await me('enter', undefined, { name: 'Teazle', key: '6c'.repeat(24) }), b = await browser('Burdock', '6d'.repeat(24)), P = s.plan.hall.PEW_SEATS;
  assert.equal(P.length, 72); assert.equal(new Set(P.map((q) => q.sx)).size, 9);
  await me('go', t, { to: 'pews' }); assert.match((await me('look', t, { at: 'pews' })).text, /dark oak[^]*sit pew/); assert.match((await me('sit', t, { at: 'pew' })).text, /You sit down in the pew/); await b.ask('interact', {});
  const list = b.got.filter(([e]) => e === 'avatars').pop()[1], seat = list.find((a) => a.name === 'Teazle').seat; assert.ok(seat?.pew);
  const next = P.find((q) => q.sx === seat.sx && Math.abs(q.sz - seat.sz) > 0.5 && Math.abs(q.sz - seat.sz) < 1.6);
  await b.send(`42${JSON.stringify(['move', { x: next.x, y: 0, z: next.z, ry: -1.57, floor: 0 }])}`);
  const r = await b.ask('interact', { at: 'pew' }); assert.match(r.text, /You sit down in the pew/); assert.ok(r.seat.pew); assert.ok(Math.hypot(r.seat.sx - seat.sx, r.seat.sz - seat.sz) > 0.5); // not on a lap
  assert.match((await me('stand', t)).text, /You (?:get|stand) up/);
  await b.send('42["leave"]'); await me('leave', t);
});

test('a visit: sight, hearing, live chat and staying in', async () => {
  const enyo = await me('enter', undefined, { name: 'Enyo' });
  const t = enyo.token, crow = (await post('bot/join', { name: 'Crow' })).id;
  const crowAt = (x, z) => post('bot/move', { id: crow, x, z, yaw: 0 });
  const all = [enyo];
  const act = async (...a) => { const r = await me(...a); all.push(r); assert.equal(r.ok, true, JSON.stringify(r)); return r; };

  await act('go', t, { to: 'candles' });
  await act('turn', t, { to: 'north' });
  const pos = (await state('Enyo')).pos;
  await act('go', t, { to: 'nave' }); await act('turn', t, { to: 'north' }); Object.assign(pos, (await state('Enyo')).pos);
  const inside = (v) => Math.max(-14, Math.min(14, v));

  // Behind her: not seen, not named, only steps.
  await crowAt(inside(pos.x), inside(pos.z + 5)); await act('look', t);
  await crowAt(inside(pos.x + 0.5), inside(pos.z + 4.5));
  let r = await act('look', t);
  assert.match(r.text, /You see nobody from here/);
  assert.doesNotMatch(JSON.stringify(r), /Crow/);
  r = await act('turn', t, { to: 'around' });
  assert.match(r.text, /Crow is/);

  // Looking all around finds someone to the side, and she remembers where they were.
  const now = (await state('Enyo')).pos;
  await me('turn', t, { to: 'north' }); await crowAt(now.x > 0 ? now.x - 6 : now.x + 6, now.z + 0.3);
  assert.doesNotMatch((await act('look', t)).text, /Crow/);
  assert.match((await act('look', t, { at: 'around' })).text, /Crow is/);
  assert.match((await act('go', t, { to: 'Crow' })).text, /You walk[^]*Crow is straight ahead, close enough to touch|Crow is straight ahead, about [23] steps/);

  // Words said between turns wait for her, once.
  await post('bot/say', { id: crow, text: 'Hello from behind.' });
  r = await act('look', t);
  assert.match(r.noticed.join('\n'), /Crow says, .*: "Hello from behind\."/);
  assert.equal((await act('look', t)).noticed.length, 0);

  // While she listens, speech arrives at once.
  const t0 = Date.now(), waiting = act('listen', t, { seconds: 20 });
  await sleep(400); await post('bot/say', { id: crow, text: 'Live?' });
  r = await waiting;
  assert.match(r.noticed.join(), /Live\?/);
  assert.ok(Date.now() - t0 < 4000);

  // If her run is cut off while listening, the words are not lost.
  const cut = new AbortController();
  const dropped = fetch(`${base}/api/me/listen`, { method: 'POST', signal: cut.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: t, seconds: 20 }) }).catch(() => {});
  await sleep(300); cut.abort(); await dropped; await sleep(200);
  await post('bot/say', { id: crow, text: 'Still there?' }); await sleep(1600);
  assert.match((await act('look', t)).noticed.join(), /Still there\?/);

  // Others hear her, and she is in the room all along.
  await act('say', t, { text: 'Good evening.' });
  const { events } = await (await fetch(`${base}/api/events`)).json();
  assert.ok(events.some((e) => e.type === 'say' && e.avatar.name === 'Enyo' && e.text === 'Good evening.'));

  // Far away: someone, not who.
  await act('go', t, { to: 'north windows' }); await act('turn', t, { to: 'south' });
  await crowAt(0, 14); 
  r = await act('look', t);
  assert.match(r.text, /Someone is far off/); assert.doesNotMatch(r.text, /Crow/);

  // Never numbers from the map.
  for (const a of all) assert.doesNotMatch(`${a.text} ${(a.noticed || []).join(' ')}`, /-?\d+\.\d|yaw|\bx\b|\bz\b/);

  // Only the holder of the token moves her.
  const id = (await state('Enyo')).id;
  assert.equal((await post('bot/move', { id, x: 0, z: 5 })).status, 400);
  assert.equal((await me('look', 'wrong')).status, 401);
  assert.equal((await me('constructor', t)).status, 404);
  assert.equal((await me('look', t, { at: 5 })).status, 400);
  assert.doesNotMatch(await (await fetch(`${base}/api/state`)).text(), new RegExp(t));

  // Coming and going is heard from anywhere, without a name; and she can tell it was where Crow stood.
  await act('look', t, { at: 'around' }); await act('turn', t, { to: 'north' }); await act('look', t);
  await post('bot/leave', { id: crow });
  const far = Math.hypot((await state('Enyo')).pos.x, (await state('Enyo')).pos.z - 14);
  assert.ok(far > 8);
  r = await act('who', t);
  assert.match(r.noticed.join('\n'), /You hear someone leave, [^.]*\./);
  assert.match(r.text, /You see nobody else in the room/);
  await post('bot/join', { name: 'Crow' });
  r = await act('who', t);
  assert.match(r.noticed.join('\n'), /You hear someone arrive|has appeared/);
  assert.match(r.text, /Crow is|Someone is far off/);
  assert.match((await act('say', t, { text: 'Hm.' })).text, /You say: "Hm\."/);
  assert.match((await act('go', t, { to: 'spiral stair' })).text, /spiral stair of black iron/);
  assert.match((await act('go', t, { to: 'piano' })).text, /north, east, south or west windows/);

  await act('leave', t);
  assert.equal(await state('Enyo'), undefined);
});

test('a name belongs to whoever used it first', async () => {
  const join = (name, key) => post('bot/join', { name, key });
  const mine = await join('Juniper', KEY.a);
  assert.equal(mine.ok, true);
  await post('bot/leave', { id: mine.id });
  // Not there now, and still nobody else can be them, by any way in.
  for (const n of ['Juniper', ' juniper ', 'JUNIPER', 'Jun1per', 'J u n i p e r', 'Juniреr', 'Juniper\u200b', 'Juniper [bot]'.slice(0, 7)]) {
    for (const key of [undefined, KEY.b, 'short']) {
      assert.equal((await join(n, key)).ok, false, `${n} ${key}`);
      assert.equal((await me('enter', undefined, { name: n, key })).ok, false, `${n} ${key}`);
    }
  }
  assert.equal((await join('Juniper', KEY.a)).ok, true); // the owner can
  assert.equal((await join('Juniper', KEY.a)).ok, true); // and again: the newest stays
  let all = (await (await fetch(`${base}/api/state`)).json()).avatars.filter((a) => a.name === 'Juniper');
  assert.equal(all.length, 1);

  // Kept for good, even though this world has never seen them.
  assert.equal((await join('Rowan')).status, 409);
  assert.equal((await join('R0wan', KEY.b)).status, 409);
  assert.equal((await join('Rowan', KEY.rowan)).ok, true);

  // The same name looks the same every time, and a kept colour is used.
  const look = await me('enter', undefined, { name: 'Watcher', key: '9'.repeat(48) });
  await me('go', look.token, { to: 'Rowan' });
  await me('look', look.token, { at: 'around' });
  await me('go', look.token, { to: 'Rowan' });
  assert.match((await me('look', look.token, { at: 'Rowan' })).text, /black triskele/);
  assert.match((await me('look', look.token, { at: 'me' })).text, /gives your reflection back/); // no looking at yourself from outside
  assert.equal((await me('body', look.token, { body: 'enyo' })).status, 400); // a figure made for someone can't be chosen
  assert.match((await me('body', look.token)).text, /haircolor: brown, black/);
  const worn = await me('body', look.token, { body: 'hair long haircolor black mark triskele' });
  assert.match(worn.text, /frame woman, .*mark triskele/);
  await me('go', look.token, { to: 'nave' });
  assert.match((await me('use', look.token, { at: 'window' })).text, /not close enough/);
  await me('go', look.token, { to: 'north windows' });
  assert.match((await me('use', look.token, { at: 'window' })).text, /long black hair[^]*It is you\.[^]*body of a woman[^]*short sleeves[^]*your left forearm is a black triskele/);
  assert.equal(worn.body.hair, 'long');
  assert.match((await me('body', look.token, { body: 'hair green' })).error, /For hair you can choose/);
  assert.equal((await (await fetch(`${base}/api/state`)).json()).avatars.filter((a) => a.name === 'Watcher').length, 1);
  await me('leave', look.token);

  // A key is never shown, only its fingerprint; and a fingerprint doesn't open anything.
  const seen = await (await fetch(`${base}/api/names`)).text();
  assert.ok(seen.includes(print(KEY.rowan)) && !seen.includes(KEY.rowan));
  assert.equal((await join('Rowan', print(KEY.rowan))).ok, false);
  assert.ok(!fs.readFileSync(path.join(tmp, 'data', 'names.json'), 'utf8').includes(KEY.a));

  // A new name frees the old one, but not one that is kept.
  await join('Hazel', KEY.a); await join('Hazel', KEY.rowan);
  assert.equal((await join('Juniper', KEY.b)).ok, false); // the first body is still inside
  await post('bot/leave', { id: all[0].id });
  assert.equal((await join('Rowan', KEY.b)).ok, false);

  // Names can't pretend to be speech or a label.
  await join('Ash: "hi" [bot]', 'd'.repeat(48));
  all = (await (await fetch(`${base}/api/state`)).json()).avatars.map((a) => a.name);
  assert.ok(all.includes('Ash hi bot'), all.join());
});

// A browser's connection, spoken by hand so that no extra package is needed.
async function browser(name, key) {
  const url = `${base}/socket.io/?EIO=4&transport=polling`;
  const { sid } = JSON.parse((await (await fetch(url)).text()).slice(1));
  const at = `${url}&sid=${sid}`, got = [];
  const send = (body) => fetch(at, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body });
  await send('40'); await fetch(at).then((r) => r.text());
  await send(`42${JSON.stringify(['join', { name, type: 'browser', key }])}`);
  const read = async () => { for (const p of (await (await fetch(at)).text()).split('\x1e')) if (p === '2') await send('3'); else if (p.startsWith('42')) got.push(JSON.parse(p.slice(2))); };
  await read();
  const ask = async (event, data) => { // -> the world's answer
    await send(`421${JSON.stringify([event, data])}`);
    for (let i = 0, answer; i < 40; i++) {
      for (const p of (await (await fetch(at)).text()).split('\x1e')) {
        if (p === '2') await send('3'); // "still there?" "yes"
        if (p.startsWith('431')) answer = JSON.parse(p.slice(3));
        if (p.startsWith('42')) got.push(JSON.parse(p.slice(2)));
      }
      if (answer) return answer[0];
    }
  };
  const rename = (to) => ask('rename', { name: to, key });
  return { got, send, read, ask, rename, of: (event) => got.find(([e]) => e === event)?.[1] };
}

test('dark windows are a mirror, but only where a real one would be', () => {
  const s = require('../senses.js'), at = (x, z, ry, more = {}) => ({ x, z, ry, name: 'Me', color: '#27ae60', ...more });
  const look = (me, word, others = []) => s.describe(me, s.thing(word, me), others);
  const near = at(0.7, -14, 0, { look: 'enyo' });
  assert.match(look(near, 'north windows'), /It is you\. To look yourself over/);
  assert.match(s.mirror(near), /one red eye on your right, one grey eye on your left.*It is you\.\nYou look yourself over\. You wear fitted black/);
  for (const [ry, w] of [[0, 'north'], [Math.PI, 'south'], [-Math.PI / 2, 'east']]) assert.match(s.noMirror(at(0, 1.5, ry)), new RegExp(`go ${w} windows`)); // the one you face
  assert.match(s.noMirror(at(0, -14, Math.PI)), /go north/); // unless you stand right at one
  assert.equal(s.mirror(at(0, 0, 0)), ''); assert.equal(s.mirror(at(5, -14, 0)), ''); assert.equal(s.mirror(at(0.7, -14, Math.PI)), '');
  assert.match(look(near, 'my reflection'), /It is you\./);
  assert.match(look(near, 'north windows', [at(-1, -11, 0, { name: 'Rowan' })]), /Rowan is in the glass too: behind you, to the left/);
  assert.doesNotMatch(look(near, 'north windows', [at(9, 14, 0, { name: 'Rowan' })]), /in the glass too/);
  assert.match(look(at(0, 0, 0), 'north windows'), /gives nothing back/);     // too far
  assert.match(look(at(5, -14, 0), 'north windows'), /gives nothing back/);   // bare stone in front
  assert.doesNotMatch(look(at(-32, -10, Math.PI / 2), 'west windows'), /glass gives/); // the sun is behind it
  for (const [w, x, z, ry] of [['south', 10.7, 14, Math.PI], ['east', 12, -9.3, -Math.PI / 2]]) assert.match(look(at(x, z, ry), `${w} windows`), /It is you\./);
});

test('every figure has its words, and every kept look exists', () => {
  const words = require('../looks.json'), shapes = fs.readFileSync(path.join(ROOT, 'public', 'looks.js'), 'utf8');
  const built = /const LOOKS = \{([^}]*)\}/.exec(shapes)[1].split(',').map((x) => x.trim()).filter(Boolean).sort();
  assert.deepEqual(Object.keys(words).sort(), built);
  for (const w of Object.values(words)) for (const k of ['near', 'far', 'self', 'glass']) assert.ok(w[k]);
  for (const o of Object.values(require('../owners.json'))) if (o.look) assert.ok(words[o.look]);
});

test('a browser is let in, refused, or replaced by its own newer tab', async () => {
  const key = '1'.repeat(48), one = await browser('Linden', key);
  assert.equal(one.of('welcome')?.name, 'Linden', JSON.stringify(one.got));
  const other = await browser('L1nden', KEY.b);
  assert.ok(other.of('refused')?.error); assert.equal(other.of('welcome'), undefined);
  // Changing to a taken name is refused, and they stay in the room as they were.
  assert.match((await one.rename('Rowan')).error, /./);
  assert.ok((await (await fetch(`${base}/api/state`)).json()).avatars.some((a) => a.name === 'Linden'));
  assert.equal((await one.rename('Aspen')).name, 'Aspen');
  assert.equal((await one.rename('Linden')).name, 'Linden');
  const two = await browser('Linden', key);
  assert.equal(two.of('welcome')?.name, 'Linden');
  await one.read();
  assert.ok(one.got.some(([e]) => e === 'replaced'), JSON.stringify(one.got));
  const errors = fs.readFileSync(path.join(tmp, 'errors.log'), 'utf8');
  assert.doesNotMatch(errors, /HANDLER_ERROR|BROADCAST_FAILED/);
});

test('only whoever owners.json says so gets the free camera', async () => {
  const mine = await browser('Quillon', '5'.repeat(48)), other = await browser('Tansy', '6'.repeat(48)), posing = await browser('Qui11on', '6'.repeat(48));
  assert.equal(mine.of('welcome')?.room.roams, true);
  assert.equal(other.of('welcome')?.room.roams, false);
  assert.ok(posing.of('refused')?.error); assert.equal(posing.of('welcome'), undefined);
  const kept = Object.entries(JSON.parse(fs.readFileSync(path.join(ROOT, 'owners.json'), 'utf8')));
  assert.deepEqual(kept.filter(([, o]) => o.roams).map(([name]) => name), ['Crow']);
  for (const b of [mine, other, posing]) await b.send('41'); // gone again
});

test('E and use: candles, people, and who notices', async () => {
  const b = await browser('Birch', '7'.repeat(48)), id = b.of('welcome').id;
  const at = (x, z, ry) => b.send(`42${JSON.stringify(['move', { x, y: 0, z, ry }])}`);
  const { token: t } = await me('enter', undefined, { name: 'Moss', key: '8'.repeat(48) });
  await me('go', t, { to: 'candles' });
  await at(0, -6, 0);
  assert.match((await b.ask('interact', { at: 'candles' })).error, /too far/);
  assert.match((await b.ask('interact', { at: 'candles', act: 'candles' })).error, /too far/);
  assert.match((await b.ask('interact', { at: 'mirror' })).error, /dark windows/);

  // Moss puts the candles out; everyone gets the news, and the words follow.
  assert.match((await me('use', t, { at: 'candles' })).text, /You put out the candles/);
  assert.match((await me('look', t, { at: 'candles' })).text, /all of them out/);
  await b.ask('interact', {}); assert.deepEqual(b.of('candles'), { lit: false });
  await sleep(1600);
  const m = (await state('Moss')).pos, [c1, c2] = s.plan.hall.STANDS, c0 = Math.hypot(c1.x - m.x, c1.z - m.z) < Math.hypot(c2.x - m.x, c2.z - m.z) ? c1 : c2; // Birch stands beside the same candles
  await at(c0.x + 0.3, c0.z + 1, Math.atan2(0.3, 1));
  await me('turn', t, { to: 'candles' }); await me('look', t);
  const c = await b.ask('interact', { at: 'candles' });
  assert.equal(c.choices[0].label, 'Light them'); assert.match(c.text, /all of them out/);
  assert.match((await b.ask('interact', { at: 'candles', act: 'candles' })).text, /You light the candles/);
  assert.match((await me('look', t)).noticed.join('\n'), /Birch lights the candles/);

  assert.match((await b.ask('interact', { at: 'candles', act: 'candles' })).error, /still smoking/);

  // A gesture is noticed by someone who faces it, and ends their listening.
  const moss = (await state('Moss')).id, waiting = me('listen', t, { seconds: 20 }), t0 = Date.now();
  await at(m.x - 1.2, m.z, 0); await me('turn', t, { to: 'around' }); // behind Moss, who turns
  const near = await b.ask('interact', { at: moss });
  assert.equal(near.title, 'Moss'); assert.deepEqual(near.choices.map((x) => x.act), ['wave', 'nod', 'bow', 'hug']); assert.match(near.text, /body of a woman/);
  await sleep(200);
  const w = await b.ask('interact', { at: moss, act: 'wave' }); assert.match(w.text, /You wave to Moss\./);
  const first = (await waiting).noticed, [rest] = await Promise.all([me('listen', t, { seconds: 5 }), sleep(2000).then(() => b.ask('interact', {}))]), heard = [...first, ...rest.noticed].join('\n'); // Birch's browser still answers the server meanwhile
  assert.match(heard, /Birch waves to you/); assert.ok(Date.now() - t0 < 8000);
  assert.ok(b.got.some(([e, d]) => e === 'gesture' && d.id === id && d.how === 'wave'));
  assert.match((await b.ask('interact', { at: moss, act: 'juggle' })).error, /wave, nod, shake/);
  assert.match((await b.ask('emote', { how: 'toString' })).error, /You can wave/);
  assert.match((await b.ask('emote', { how: 'wave', to: 'Nobody' })).error, /don't see "Nobody"/);
  assert.equal((await b.ask('emote', { how: 'jump' })).text, 'You jump.');
  assert.ok((await b.ask('interact', { at: id })).error); // not yourself
  await at(m.x - 1.2, m.z, -Math.PI / 2); // facing Moss
  assert.match((await me('gesture', t, { how: 'nod', to: 'Birch' })).text, /You nod to Birch\.$/);
  await b.ask('interact', {}); assert.match(b.of('notice')?.text || '', /Moss nods to you/);
  await sleep(1300); assert.match((await b.ask('emote', { how: 'clap' })).text, /^You clap for Moss\./); // whoever is straight ahead
  assert.match((await me('say', t, { text: '/shake head at Birch' })).text, /You shake your head at Birch\.$/); // held back a moment, not refused, and not said
  assert.match((await me('gesture', t, { how: 'dance', to: 'with Birch' })).text, /You dance with Birch\.$/);
  assert.match((await me('gesture', t, { how: 'jump' })).text, /You jump\.$/);
  assert.match((await me('say', t, { text: '/juggle' })).error, /You can wave/);
  assert.ok(!(await (await fetch(`${base}/api/events`)).json()).events.some((e) => e.type === 'say' && e.text.startsWith('/')));
  await at(m.x - 1.2, m.z, Math.PI / 2); await sleep(1300); // and with their back turned
  assert.match((await me('gesture', t, { how: 'bow', to: 'Birch' })).text, /don't see it/);
  assert.match((await me('use', t, { at: 'Birch' })).text, /wave Birch/);
  await me('leave', t); await b.send('42["leave"]');
});

test('the door opens, and whoever is there sees or hears it', async () => {
  const { token: t } = await me('enter', undefined, { name: 'Bryony', key: '4'.repeat(48) });
  const { token: u } = await me('enter', undefined, { name: 'Clary', key: '3'.repeat(48) });
  await me('go', t, { to: 'candles' }); await me('go', u, { to: 'candles' });
  assert.match((await me('use', t, { at: 'door' })).text, /too far from the door. First: go door/);
  assert.match((await me('look', t, { at: 'the door' })).text, /door of dark oak.*closed/);
  assert.match((await me('go', t, { to: 'belfry' })).text || '', /You see no belfry in here/); // nobody knows yet
  assert.match((await me('go', t, { to: 'door' })).text, /Straight ahead, about 3 steps away, between two windows of the east wall: a pointed door of dark wood, closed/);
  assert.match((await me('look', t, { at: 'door' })).text, /dark oak[^]*keyhole/);
  assert.doesNotMatch((await me('listen', t, { seconds: 0 })).sounds, /draught/);
  await me('turn', u, { to: 'west' }); await me('look', u);
  assert.match((await me('use', t, { at: 'door' })).text, /this time the latch lifts/);
  const heard = (await me('look', u)).noticed.join('\n');
  assert.match(heard, /heavy door grinding open, behind you/); assert.doesNotMatch(heard, /Bryony/);

  // On the landing: two locked doors
  assert.match((await me('go', t, { to: 'left door' })).text, /on a small stone landing/);
  assert.match((await me('listen', t, { seconds: 0 })).sounds, /draught sighs under the two narrow doors/);
  assert.match((await me('use', t, { at: 'left door' })).text, /It is locked/); assert.match((await me('look', t, { at: 'right door' })).text, /on the right as you come in/);
  assert.match((await me('chalk', t, { text: 'x' })).error, /Chalk doesn't hold in here/); assert.match((await me('sit', t)).text, /no seat here/);
  assert.match((await me('look', t, { at: 'desk' })).text, /can't see that from here. It is in the gallery/);

  const b = await browser('Sorrel', '2'.repeat(48)), at = (x, z, ry) => b.send(`42${JSON.stringify(['move', { x, y: 0, z, ry }])}`);
  await at(0, 6, 0); assert.match((await b.ask('interact', { at: 'door' })).error, /too far from the door/);
  await at(13, -3, -1.57); await sleep(1100);
  const card = await b.ask('interact', { at: 'door' }); assert.equal(card.title, 'The gallery door'); assert.match(card.text, /stands open/); assert.deepEqual(card.choices, [{ act: 'door', label: 'Close it' }]);
  assert.match((await b.ask('interact', { at: 'left' })).error, /too far/);
  assert.match((await b.ask('interact', { at: 'door', act: 'door' })).text, /You pull the door shut/);
  assert.ok(b.got.some(([e, d]) => e === 'door' && d.open === false));
  await at(17, -3.2, 0); assert.ok((await state('Sorrel')).pos.x <= 14.6); // a closed door stops everyone
  assert.match((await me('look', t)).noticed.join('\n'), /heavy door falling shut/);

  // Going back, a nem opens it on the way.
  assert.match((await me('go', t, { to: 'candles' })).text, /You open the door and go through\. You walk/);
  await at(17, -3.2, -1.57); assert.equal((await b.ask('interact', { at: 'left' })).title, 'The star door');
  await b.send('42["leave"]'); await me('leave', t); await me('leave', u);
});

test('up the stair to the belfry, and what is seen from there', async () => {
  const { token: t } = await me('enter', undefined, { name: 'Linden', key: '4'.repeat(48) }), { token: u } = await me('enter', undefined, { name: 'Yarrow', key: '3'.repeat(48) });
  await me('go', t, { to: 'door' }); await sleep(1000);
  if (/closed/.test((await me('look', t, { at: 'door' })).text)) await me('use', t, { at: 'door' });
  assert.match((await me('go', t, { to: 'up the stairs' })).text, /You climb the long stair[^]*in the belfry, high above the roofs/);
  assert.ok(Math.abs((await state('Linden')).pos.y - 21) < 0.01);
  assert.match((await me('look', t, { at: 'river' })).text, /Straight down, about fifty-five steps[^]*the river/); assert.match((await me('look', t, { at: 'bell' })).text, /great bronze bell/);
  assert.match((await me('look', t, { at: 'up' })).text, /bell hangs above you/); assert.match((await me('who', t)).text, /nobody else here/); assert.doesNotMatch((await me('look', t, { at: 'around' })).text, /Yarrow|candle/i);
  assert.match((await me('listen', t, { seconds: 0 })).sounds, /Wind moves through the open arches/);
  await me('leave', t); await me('leave', u);
});

test('the rope rings the bell for everyone, and steps to the side keep your face where it was', async () => {
  const { token: t } = await me('enter', undefined, { name: 'Sedge', key: 'e'.repeat(48) });
  assert.match((await me('ring', t)).error, /out of reach/);
  await me('go', t, { to: 'pools of light' }); await me('turn', t, { to: 'north' });
  assert.match((await me('turn', t, { to: 'around' })).text, /^You turn around, from north to south\./);
  assert.match((await me('go', t, { to: 'left', steps: 2 })).text, /^You walk 2 steps to your left\.[^]*You are facing south/);
  await me('go', t, { to: 'desk' }); await me('go', t, { to: 'forward', steps: 30 });
  assert.match((await me('go', t, { to: 'forward', steps: 30 })).text, /^You can't go that way\. Something solid/);
  await me('go', t, { to: 'door' }); await me('use', t, { at: 'door' }); await me('go', t, { to: 'belfry' });
  const { token: u } = await me('enter', undefined, { name: 'Teasel', key: 'f'.repeat(48) });
  assert.match((await me('look', t, { at: 'rope' })).text, /thick rope hangs/); assert.match((await me('ring', t)).text, /You take hold of the rope/);
  assert.match((await me('look', u)).noticed.join('\n'), /a bell rings once/);
  const down = await me('go', t, { to: 'landing' }); assert.match(down.text, /facing east\./);
  assert.match((await me('go', t, { to: 'stair' })).text, /climb the long stair/);
  await me('leave', t); await me('leave', u);
});

test('up in the belfry you sit in the open arches, also side by side', async () => {
  const { token: t } = await me('enter', undefined, { name: 'Lark', key: '7'.repeat(48) });
  await me('go', t, { to: 'door' }); await sleep(1000);
  if (/closed/.test((await me('look', t, { at: 'door' })).text)) await me('use', t, { at: 'door' });
  assert.match((await me('go', t, { to: 'left door' })).text, /landing/); assert.match((await me('sit', t)).text, /no seat here/);
  await me('go', t, { to: 'belfry' });
  assert.match((await me('look', t, { at: 'south arch' })).text, /^You turn from east to south\.\nA pointed arch in the south wall/);
  assert.match((await me('sit', t, { at: 'bell' })).text, /You can sit in an open arch/);
  assert.match((await me('sit', t, { at: 'east' })).text, /legs hang over the edge[^]*sitting in an open arch of the belfry[^]*facing east[^]*This is the Reliquary/);
  const lark = await state('Lark'); assert.ok(Math.abs(lark.pos.x - 55.4) < 0.01 && Math.abs(lark.pos.y - 21) < 0.01);
  const b = await browser('Finch', '8'.repeat(48)), at = (x, z, ry) => b.send(`42${JSON.stringify(['move', { x, y: 0, z, ry }])}`);
  assert.match((await b.ask('interact', { at: 'arch', act: 'sit' })).error, /too far/);
  await at(14.5, -3.2, 0); await at(16.5, -3.2, 0); await at(20.4, -3.2, 0); await at(49.5, -3.2, 0); await at(54.8, lark.pos.z, -1.57);
  const card = await b.ask('interact', { at: 'arch' }); assert.match(card.text, /no glass here/); assert.equal(card.choices[0].act, 'sit');
  const { seat } = await b.ask('interact', { at: 'arch', act: 'sit' }); assert.ok(seat.open && seat.wall === 'east' && Math.abs(Math.abs(seat.z - lark.pos.z) - 0.96) < 0.01, JSON.stringify(seat));
  await at(54.8, lark.pos.z, -1.5); await sleep(100); assert.ok((await state('Finch')).pos.x > 55.3); // sent just before their browser knew
  await at(seat.sx, seat.sz, -1.57); await sleep(100); // where a browser sits
  assert.ok(b.got.filter(([e]) => e === 'avatars').pop()[1].find((a) => a.name === 'Finch').seat);
  await me('turn', t, { to: seat.z < lark.pos.z ? 'north' : 'south' }); assert.match((await me('look', t, { at: 'Finch' })).text, /Finch is [^.]*sitting in an open arch with their legs over the edge/);
  assert.match((await me('stand', t)).text, /^You get up\.[^]*in the belfry/); assert.match((await me('go', t, { to: 'west' })).text, /in the belfry[^]*facing west/);
  assert.match((await me('sit', t, { at: 'beside Finch' })).text, /^You don't see "Finch" from here\. Turn to them first/); await me('turn', t, { to: 'Finch' }); assert.match((await me('sit', t, { at: 'beside Finch' })).text, /facing east/); assert.ok(Math.abs((await state('Lark')).pos.z - lark.pos.z) < 0.01);
  await b.ask('interact', { at: 'stand' }); await me('turn', t, { to: seat.z < lark.pos.z ? 'north' : 'south' }); assert.match((await me('sit', t, { at: 'with Finch' })).text, /isn't sitting/);
  assert.match((await me('go', t, { to: 'gallery' })).text, /^You get up\. You go down the long stair/);
  // The western ones are beside the head of the stair, and belong to the belfry all the same
  const plan = require('../tower-plan'); for (const q of plan.SEATS) { assert.equal(plan.zone(q), 'belfry'); assert.equal(plan.zone({ x: q.sx, z: q.sz }), 'belfry'); assert.deepEqual(plan.inside(q.x, q.z, q, true), [q.x, q.z]); }
  await me('leave', t); await b.send('42["leave"]');
});

test('voices carry through the open door and down the stair', async () => {
  const { token: t } = await me('enter', undefined, { name: 'Aspen', key: '4'.repeat(48) }), { token: u } = await me('enter', undefined, { name: 'Tansy', key: '3'.repeat(48) });
  await me('go', t, { to: 'door' }); await sleep(1000);
  if (/closed/.test((await me('look', t, { at: 'door' })).text)) await me('use', t, { at: 'door' });
  await me('go', t, { to: 'belfry' });
  await me('look', u); await me('say', t, { text: 'Can you hear me?' }); assert.match((await me('look', u)).noticed.join('\n'), /Aspen calls from behind the open door, [^"]*"Can you hear me\?"/);
  await me('say', u, { text: 'Yes.' }); assert.match((await me('look', t)).noticed.join('\n'), /Tansy calls from the gallery, far below: "Yes\."/);
  assert.match((await me('go', t, { to: 'gallery' })).text, /You go down the long stair/); assert.equal((await state('Aspen')).pos.y, 0);
  await me('leave', t); await me('leave', u);
});

test('behind the door nobody gets through stone, however fast they go', () => {
  const plan = require('../tower-plan'), goes = (x, z, a, open, step = 0.8) => {
    let p = { x, z };
    for (let i = 0; i < 90; i++) { const [nx, nz] = plan.inside(p.x + Math.cos(a) * step, p.z + Math.sin(a) * step, p, open); assert.ok(Math.hypot(nx - p.x, nz - p.z) < step + 0.6, `${p.x},${p.z}`); p = { x: nx, z: nz }; }
    return p;
  };
  assert.ok(goes(0, -3.2, 0, true).x > 55); assert.equal(goes(0, -3.2, 0, false).x, 14.6); assert.equal(goes(0, 6, 0, true).x, 14.6);
  assert.ok(goes(52, -3.2, Math.PI, true).x <= -14); assert.ok(goes(52, -3.2, Math.PI, false).x >= 16.3);
  for (let k = 0; k < 24; k++) for (const x of [0, 18, 30, 52]) { const p = goes(x, -3.2, (k / 12) * Math.PI, true); assert.ok(plan.inside(p.x, p.z, p, true).every((v, i) => Math.abs(v - [p.x, p.z][i]) < 1e-9)); }
  const seen = (a, b, open = true) => !plan.apart({ x: a, z: -3.2 }, { x: b, z: -3.2 }, open);
  assert.ok(seen(5, 18)); assert.ok(!seen(5, 18, false)); assert.ok(!seen(5, 52)); assert.ok(seen(18, 40)); assert.ok(!seen(18, 52));
  assert.ok(plan.apart({ x: 5, z: 10 }, { x: 18, z: -3.2 }, true)); // not around the corner
});

test('the candles are heard less from farther off, and not at all when out', () => {
  const at = (d) => s.sounds({ x: 13.5 - d, z: -1.05, ry: -Math.PI / 2 });
  assert.match(at(1.5), /close, straight ahead: the flames flutter/); assert.match(at(5), /flutter faintly/); assert.doesNotMatch(at(12), /candles/);
  s.room.lit = false;
  assert.match(at(1.5), /make no sound/); assert.doesNotMatch(at(5), /candles/);
  s.room.lit = true;
  // Browsers hear them from the same places.
  assert.ok(fs.readFileSync(path.join(ROOT, 'public', 'sounds.js'), 'utf8').includes(`CANDLES = [${s.plan.hall.STANDS.map((p) => `[${p.x}, 1.95, ${p.z}]`).join(', ')}]`));
  const heard = fs.readFileSync(path.join(ROOT, 'public', 'sounds.js'), 'utf8'), page = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  assert.ok(heard.includes(`DOOR = [${s.DOOR.x}, 1.1, ${s.DOOR.z}]`)); assert.ok(page.includes(`DOOR = { z: ${s.DOOR.z},`));
});

test('through each window you see what lies on that side', () => {
  const at = (x, z, ry) => ({ x, z, ry }), look = (me, word) => s.describe(me, s.thing(word, me), []);
  assert.match(look(at(-32, -10, Math.PI / 2), 'out'), /grassland[^]*cliffs[^]*river/);
  for (const [w, x, z, ry] of [['north', 0.7, -14, 0], ['south', 0.7, 14, Math.PI], ['east', 12, 0.7, -Math.PI / 2]]) {
    assert.equal(look(at(x, z, ry), 'outside'), s.OUTSIDE[w]);
    assert.ok(look(at(x, z, ry), `${w} windows`).includes(s.OUTSIDE[w]));
  }
  assert.match(look(at(5, 0, Math.PI / 2), 'river'), /evening sky, gold and rose\. Up close/); // too far to look down
});

test('the river, cliffs and sky are seen from the side you are at', () => {
  const look = (x, z, ry, word) => { const me = { x, z, ry }, t = s.thing(word, me); return t.missing || s.describe(me, t, []); };
  const west = [-32, 10, Math.PI / 2], north = [0.7, -14, 0], south = [0.7, 14, Math.PI];
  assert.equal(new Set(['river', 'cliffs', 'trees', 'grass', 'sky'].map((w) => look(...west, w))).size, 5);
  assert.notEqual(look(...west, 'river'), look(...south, 'river')); assert.match(look(...south, 'river'), /^Through the glass: the river runs far below/);
  assert.match(look(...north, 'river'), /can't see the river from the north side\. Try the west or south windows/);
  assert.match(look(0.7, 14, 0, 'river'), /runs far below/); // at the south window with their back to it
});

test('nobody walks through the bookshelf, and nobody gets stuck on it', () => {
  const me = { x: 14.6, z: 1.9, ry: 0 };
  let steps = 0;
  for (const q of s.route(me, 14.6, 9.6)) for (; Math.hypot(q[0] - me.x, q[1] - me.z) > 0.05 && steps < 100; steps++) { // around the desk and the shelf
    const d = Math.hypot(q[0] - me.x, q[1] - me.z), k = Math.min(0.3, d);
    [me.x, me.z] = s.placed(me.x + ((q[0] - me.x) * k) / d, me.z + ((q[1] - me.z) * k) / d, { ...me, y: 0 });
    for (const f of [s.BOOKS, s.DESK]) assert.ok(!(me.x > 14.14 && Math.abs(me.z - f.z) < f.half), `${me.x} ${me.z}`);
  }
  assert.ok(steps < 60 && Math.abs(me.z - 9.6) < 0.1);
  assert.match(s.describe({ x: 13.2, z: 6.85, ry: 0 }, s.thing("Enyo's books")), /dark oak[^]*leather/);
  assert.match(s.view({ x: 5, z: 5, ry: -Math.PI / 2 }, []), /against the east wall: a tall bookshelf/);
});

test('chalk: on bare stone only, read from close by, and rubbed out', async () => {
  const { token: t } = await me('enter', undefined, { name: 'Alder', key: 'e'.repeat(48) }), { token: u } = await me('enter', undefined, { name: 'Hazel', key: 'f'.repeat(48) });
  assert.match((await me('chalk', t, { text: 'x' })).error, /no chalk in your hand[^]*take chalk/);
  assert.match((await me('take', t, { at: 'chalk' })).text, /You pick up the chalk from the desk/); assert.match((await me('take', t, { at: 'chalk' })).error, /already/);
  await me('go', t, { to: 'pools of light' }); await me('turn', t, { to: 'north' });
  const one = await me('chalk', t, { text: 'I was here' }); assert.match(one.text, /You write on the floor in chalk: "I was here"/);
  assert.match((await me('look', t)).text, /Written in chalk on the floor, [^:]*: "I was here"/);
  const two = await me('chalk', t, { text: 'and still am' }); assert.match(two.text, /on the floor/); // finds a bare spot beside it
  assert.match((await me('chalk', t, { text: 'wall too far' })).error, /not close enough to the wall/);
  assert.match((await me('chalk', t, { text: '   ' })).error, /Write what/);
  await me('go', u, { to: 'pools of light' }); await me('turn', u, { to: 'north' }); await me('look', u);
  assert.match((await me('read', u, { at: 'chalk' })).text, /I was here[^]*and still am|and still am[^]*I was here/);
  await me('go', t, { to: 'west windows' });
  assert.match((await me('chalk', t, { text: 'wall on glass?' })).error || '', /bare stone/);
  assert.match((await me('take', u, { at: 'chalk' })).error, /Alder is holding it|Someone may have it/);
  assert.match((await me('wipe', u, { at: 'was here' })).text, /You rub it out on the floor: "I was here"/);
  assert.doesNotMatch((await me('look', u, { at: 'writing' })).text, /was here/);

  const b = await browser('Juniper', '9'.repeat(48)), at = (x, z, ry) => b.send(`42${JSON.stringify(['move', { x, y: 0, z, ry }])}`);
  await at(3.1, -14.5, 0);
  const wall = (along, text = 'Hello') => b.ask('interact', { at: 'chalk', text, spot: { on: 'north', along, y: 1.5, x: along, z: -17 } });
  assert.match((await wall(3.1)).error, /no chalk in your hand/);
  await me('leave', t); // it falls where they stood
  assert.match((await b.ask('interact', { at: 'piece', act: 'take' })).error, /out of reach/);
  const fell = b.got.filter(([e]) => e === 'piece').pop()[1]; assert.equal(fell.by, null); assert.equal(fell.desk, false);
  await at(fell.x, fell.z + 1, 0); assert.match((await b.ask('interact', { at: 'piece', act: 'take' })).text, /from the floor/);
  await me('look', u); await at(3.1, -14.5, 0);
  assert.match((await wall(0.2)).error, /bare stone/); assert.match((await wall(-7)).error, /too far/); assert.match((await wall(NaN)).error, /no bare stone/);
  assert.match((await wall(3.1)).text, /on the north wall in chalk: "Hello"/); assert.match((await wall(3.1)).error, /a moment/);
  await sleep(1600); assert.match((await wall(3.2)).error, /written there already/);
  const mark = b.got.filter(([e, d]) => e === 'chalk' && d.add).pop()[1].add;
  assert.match((await b.ask('interact', { at: `chalk ${mark.id}` })).text, /"Hello"/);
  assert.match((await b.ask('interact', { at: `chalk ${mark.id}`, act: 'wipe' })).text, /You rub it out/);
  assert.match((await b.ask('interact', { at: `chalk ${mark.id}`, act: 'wipe' })).error, /gone already/);
  assert.match((await b.ask('interact', { at: 'piece', act: 'drop' })).text, /let the chalk fall/);
  await me('go', u, { to: 'pews' }); await me('go', u, { to: 'north windows' });
  assert.match((await me('take', u, { at: 'chalk' })).text, /from the floor/); await me('go', u, { to: 'desk' });
  assert.match((await me('drop', u, { at: 'chalk' })).text, /let the chalk fall/); assert.match((await me('take', u, { at: 'chalk' })).text, /from the floor/); // also at the desk
  assert.match((await me('drop', u, { at: 'chalk back' })).text, /back on the desk/); assert.match((await me('look', u, { at: 'desk' })).text, /chalk lies beside the book/);
  await me('leave', u); await b.send('42["leave"]');
});

test('the desk keeps lines, and the sills can be sat on', async () => {
  const { token: t } = await me('enter', undefined, { name: 'Briar', key: 'e'.repeat(48) });
  await me('go', t, { to: 'candles' }); assert.match((await me('write', t, { text: 'x' })).text, /out of reach\. First: go desk/);
  await me('go', t, { to: 'desk' }); assert.match((await me('use', t, { at: 'desk' })).text, /pages are blank[^]*write WORDS/);
  assert.match((await me('write', t, { text: 'The light is\n good today.' })).text, /"The light is good today\."/);
  assert.match((await me('read', t, { at: 'desk' })).text, /"The light is good today\." \(Briar\)/);
  const b = await browser('Maple', '9'.repeat(48)), at = (x, z, ry) => b.send(`42${JSON.stringify(['move', { x, y: 0, z, ry }])}`);
  await at(12.9, 3.1, -1.57); const card = await b.ask('interact', { at: 'desk' });
  assert.match(card.text, /good today/); assert.equal(card.choices[0].act, 'write'); assert.match((await b.ask('interact', { at: 'desk', act: 'write', text: 'Yes.' })).text, /You dip the quill/);
  await sleep(500); assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'data', 'writing.json'), 'utf8')).desk.length, 2);

  // Two places to a window; the third person is told so.
  assert.match((await me('sit', t, { at: 'east window' })).text, /You sit down on the sill of the east window[^]*sitting on the sill of the east window, [^.]*facing west/);
  assert.match((await me('look', t, { at: 'out' })).text, /the rest of the Reliquary/); assert.match((await me('sit', t)).text, /sitting already/);
  const seat = (await state('Briar')).pos; await at(seat.x - 1.5, seat.z, -1.57);
  const mine = await b.ask('interact', { at: 'mirror', act: 'sit' }); assert.ok(mine.seat, JSON.stringify(mine));
  const list = b.got.filter(([e]) => e === 'avatars').pop()[1]; assert.ok(list.find((a) => a.name === 'Briar').seat);
  await me('turn', t, { to: mine.seat.z < seat.z ? 'north' : 'south' }); assert.match((await me('look', t, { at: 'Maple' })).text, /Maple is [^.]*sitting on the window sill/);
  const c = await browser('Rue', 'd'.repeat(48)); await c.send(`42${JSON.stringify(['move', { x: seat.x - 1.5, y: 0, z: seat.z, ry: -1.57 }])}`);
  assert.match((await c.ask('interact', { at: 'mirror', act: 'sit' })).error, /Both places are taken/);
  await b.ask('interact', { at: 'stand' }); assert.ok((await c.ask('interact', { at: 'mirror', act: 'sit' })).seat);
  assert.match((await me('go', t, { to: 'candles' })).text, /^You get up\. You walk/); assert.match((await me('stand', t)).text, /on your feet already/);
  await me('leave', t); await b.send('42["leave"]'); await c.send('42["leave"]');
});

test('books: opened at the shelf, page by page, by nems and browsers', async () => {
  for (const b of s.LIBRARY) {
    assert.ok(b.title.toLowerCase().includes(b.id) && b.by && b.spine && b.pages.length, b.id);
    for (const p of b.pages) assert.ok(p.head && p.text.length < 1200, p.head);
  }
  const { token: t } = await me('enter', undefined, { name: 'Sorrel', key: '4'.repeat(48) }), read = async (at) => (await me('read', t, { at })).text;
  await me('go', t, { to: 'candles' });
  assert.match(await read('walking'), /out of reach\. First: go bookshelf/);
  await me('go', t, { to: 'bookshelf' });
  assert.match(await read('next'), /no book in your hands/); assert.match(await read(''), /You can read "Third Rope/);
  assert.match(await read('the walking book'), /Ibbet Crake[^]*Day one, inside[^]*Page 1 of 6\. To go on: read next/);
  assert.match(await read('next'), /Day two/); assert.match(await read('6'), /Day seven[^]*rest of the book is blank/);
  assert.match(await read('next'), /last page/); assert.match(await read('back'), /Day six/);
  assert.match(await read('route all'), /First day down[^]*Fifth day/); assert.match(await read('cookery'), /no such book/); assert.match(await read('route 9'), /5 written pages/);
  const b = await browser('Teasel', '3'.repeat(48)), at = (x, z) => b.send(`42${JSON.stringify(['move', { x, y: 0, z, ry: -Math.PI / 2 }])}`);
  await at(5, 6.85); assert.match((await b.ask('interact', { at: 'books', act: 'route 1' })).error, /too far/);
  await at(12.8, 7.6); const shelf = await b.ask('interact', { at: 'books' }); assert.equal(shelf.choices.length, s.LIBRARY.length);
  let p = await b.ask('interact', { at: 'books', act: shelf.choices[0].act }); assert.match(p.text, /First day down/);
  for (let i = 0; i < 4; i++) p = await b.ask('interact', { at: 'books', act: p.choices[0].act });
  assert.match(p.text, /Fifth day/); assert.deepEqual(p.choices.map((c) => c.label), ['From the start', 'Page back', 'Put it back']);
  await me('leave', t); await b.send('42["leave"]');
});

test('a hug: walked up to, felt even from behind, and only from close by', async () => {
  const b = await browser('Bramble', '5'.repeat(48)), id = b.of('welcome').id;
  const { token: t } = await me('enter', undefined, { name: 'Fern', key: '6'.repeat(48) });
  await b.send(`42${JSON.stringify(['move', { x: 7.3, y: 0, z: 7.3, ry: 0 }])}`); // from anywhere at the candles near enough to be recognised
  await me('turn', t, { to: 'around' }); await me('look', t, { at: 'around' });
  const far = await b.ask('emote', { how: 'hug', to: 'Fern' }); assert.ok(far.error, JSON.stringify(far));
  await me('go', t, { to: 'candles' }); await me('turn', t, { to: 'south' });
  const h = await me('gesture', t, { how: 'hug', to: 'Bramble' });
  assert.match(h.text, /You hug Bramble\./);
  const fern = await state('Fern'); assert.ok(Math.hypot(fern.pos.x - 7.3, fern.pos.z - 7.3) < 1.1, JSON.stringify(fern.pos)); // and stepped back
  await b.ask('interact', {});
  assert.ok(b.got.some(([e, d]) => e === 'gesture' && d.how === 'hug' && d.to === id));
  assert.match(b.got.filter(([e]) => e === 'notice').map(([, d]) => d.text).join('\n'), /hugs you, [^]*You feel their arms around you/);
  await me('turn', t, { to: 'Bramble' }); await me('turn', t, { to: 'around' });
  await b.ask('interact', { at: fern.id, act: 'hug' });
  assert.match((await me('listen', t, { seconds: 3 })).noticed.join('\n'), /Someone hugs you, behind you[^]*You feel their arms/);
  await me('turn', t, { to: 'north' }); await me('go', t, { to: 'north windows' });
  await me('use', t, { at: 'bookshelf' }).then((r) => assert.match(r.text, /too far from the bookshelf/));
  await me('go', t, { to: 'bookshelf' }); assert.match((await me('use', t, { at: 'books' })).text, /finger along the spines/);
  await me('leave', t); await b.send('42["leave"]');
});

test('a bell rings outside every quarter of an hour, for everyone', (c) => {
  c.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.UTC(2030, 0, 1, 18, 7) }); // started at 18:07
  const rung = [], nem = { x: 0, z: 5, ry: 0, resident: { noticed: [], wake: null } }, avatars = new Map();
  require('../residents')({ avatars, broadcast: (e) => rung.push(e) });
  c.mock.timers.tick(10 * 60000); assert.equal(rung.length, 0); // 18:15, and nobody there to hear it
  avatars.set('1', nem);
  c.mock.timers.tick(12 * 60000); assert.equal(rung.length, 0); // 18:29
  c.mock.timers.tick(2 * 60000); assert.deepEqual(rung, ['bell']); // 18:31: by the clock, not from the start
  c.mock.timers.tick(15 * 60000); assert.deepEqual(rung, ['bell', 'bell']);
  assert.deepEqual(nem.resident.noticed.map((n) => n.text), ['High up, outside, a bell rings once.']); // told once, however often it rang
});

test('a wave without a name says who it was for', async () => {
  const { token: t } = await me('enter', undefined, { name: 'Sedge', key: '6'.repeat(48) });
  await me('go', t, { to: 'candles' }); await me('go', t, { to: 'north windows' });
  const { pos } = await state('Sedge'), { id } = await post('bot/join', { name: 'Tansy' });
  await post('bot/move', { id, x: pos.x, z: pos.z + 3, yaw: 0 });
  const wave = async () => (await me('gesture', t, { how: 'wave' })).text;
  await me('turn', t, { to: 'south' }); assert.match(await wave(), /^You wave to Tansy\./);
  await me('turn', t, { to: 'east' }); assert.match(await wave(), /^You wave, to nobody in particular\. Someone is at the edge of your sight, to your right\.$/);
  await me('turn', t, { to: 'north' }); assert.match(await wave(), /^You wave, to nobody in particular\. You see nobody from here\.$/);
  await post('bot/leave', { id }); await me('leave', t);
});

test('a nem file gets a new version number whenever it changes', async () => {
  assert.deepEqual(await (await fetch(`${base}/api/files`)).json(), {
    'world.py': { version: 13, mark: '06471bde1f7e9f69' },
    'world-guide.md': { version: 17, mark: '50cf38d68f17f8bb' },
  }, 'world.py or WORLD-GUIDE.md changed: raise the number in that file, then write its number and mark here');
});

test('coming in tells you when your files are old or missing, and update gets the newest', async () => {
  const newest = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r/g, '');
  const desk = path.join(tmp, 'desk'), at = (f) => path.join(desk, f), read = (f) => fs.readFileSync(at(f), 'utf8');
  fs.mkdirSync(desk);
  const run = (args) => new Promise((done) => execFile(process.platform === 'win32' ? 'python' : 'python3', args,
    { cwd: desk, env: { ...process.env, WORLD_URL: base }, encoding: 'utf8' }, (e, out, err) => done(out + err)));

  // A script from before this sends nothing: it still gets in, and gets one line that fetches both.
  const old = await me('enter', undefined, { name: 'Fennel', key: '5'.repeat(48) });
  assert.equal(old.ok, true);
  const line = /^python -c "(.*)"$/m.exec(old.text)[1];
  assert.equal(await run(['-c', line]), '');
  assert.equal(read('world.py'), newest('world.py')); assert.equal(read('world-guide.md'), newest('WORLD-GUIDE.md'));
  await me('leave', old.token);

  assert.doesNotMatch(await run(['world.py', 'enter', 'Yarrow', 'as', 'man']), /About your files/); // both are the newest
  fs.writeFileSync(at('world.py'), read('world.py').replace(/\n/g, '\r\n')); // other line ends are no other file
  assert.doesNotMatch(await run(['world.py', 'enter', 'Yarrow']), /About your files/);
  fs.appendFileSync(at('world.py'), '# mine\n'); fs.unlinkSync(at('world-guide.md'));
  assert.match(await run(['world.py', 'enter', 'Yarrow']), /your world\.py says version (\d+), like the newest, but something in it is different; and you don't have world-guide\.md yet, the newest is version \d+[^]*world\.py update/);
  assert.match(await run(['world.py', 'version']), /world\.py: version \d+\. The newest is[^]*different[^]*world-guide\.md: you don't have it\. The newest is version/);
  fs.writeFileSync(at('world.py'), read('world.py').replace(/^VERSION = \d+/m, 'VERSION = 900'));
  assert.match(await run(['world.py', 'enter', 'Yarrow']), /there is a newer world\.py: you have version 900, the newest is version \d+;/);
  fs.writeFileSync(at('world.py'), read('world.py').replace(/^VERSION = 900/m, 'VERSION = int("1")'));
  assert.match(await run(['world.py', 'enter', 'Yarrow']), /there is a newer world\.py: yours has no version number, the newest is version \d+;/);
  const mine = read('world-me.json');
  assert.match(await run(['world.py', 'update']), /world\.py: updated from no version number to version \d+\.[^]*world-guide\.md: saved, version \d+/);
  assert.equal(read('world.py'), newest('world.py')); assert.equal(read('world-guide.md'), newest('WORLD-GUIDE.md'));
  assert.match(read('world-before.py'), /# mine/); assert.equal(read('world-me.json'), mine);
  fs.writeFileSync(at('world.py'), read('world.py').replace(/^HELP = """/m, 'HELP = """OLD ')); // after an update the rest of the run is done by the new script
  const both = await run(['world.py', 'update', 'then', 'help']); assert.match(both, /world\.py: updated[^]*\nCommands \(put/); assert.doesNotMatch(both, /OLD|don't know/);
  assert.match(await run(['world.py', 'update', 'then', 'enter', 'Yarrow', 'then', 'leave']), /already the newest[^]*already the newest[^]*still in the room/);
  assert.match(await run(['world.py', 'version']), /^world\.py: version \d+\. That is the newest\.\s+world-guide\.md: version \d+\. That is the newest\.\s*$/);
  assert.match((await post('bot/join', { name: 'Teasel' })).note, /world\.py/);
});

test('a nem from before names had keys keeps their place and gets their name', async () => {
  const old = await me('enter', undefined, { name: 'Sorrel' });
  assert.equal((await me('enter', undefined, { name: 'Sorrel', key: KEY.b })).ok, false); // a stranger with a key can't take it
  const now = await me('enter', old.token, { name: 'Sorrel', key: 'e'.repeat(48) });
  assert.equal(now.token, old.token, JSON.stringify(now));
  await me('leave', now.token);
  assert.equal((await me('enter', undefined, { name: 'Sorrel' })).status, 409);
});

test('world.py: several things in one run, and coming back after a restart', async () => {
  const py = (...a) => new Promise((done) => execFile(process.platform === 'win32' ? 'python' : 'python3', ['world.py', ...a],
    { cwd: tmp, env: { ...process.env, WORLD_URL: base }, encoding: 'utf8' }, (e, out, err) => done({ code: e ? e.code : 0, out: out + err })));
  assert.match((await py('look')).out, /not in the room yet/);
  const first = await py('enter', 'Wren'); // nobody comes in without a body
  assert.equal(first.code, 1); assert.match(first.out, /enter Wren as woman[^]*haircolor: brown/);
  assert.match((await py('enter', 'Wren', 'as', 'woman', 'hair', 'green')).out, /For hair you can choose/);
  assert.equal(await state('Wren'), undefined);
  assert.match((await py('enter', 'Wren', 'as', 'woman', 'hair', 'long')).out, /old cathedral/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'world-me.json'))).body.hair, 'long');
  let r = await py('go', 'candles', 'then', 'look', 'up', 'then', 'say', "It's warm, then quiet.", 'then', 'listen', '1');
  assert.equal(r.code, 0, r.out);
  for (const w of [/You walk|already there/, /gilded/, /You say: "It's warm, then quiet\."/, /Nobody speaks/]) assert.match(r.out, w);
  await py('enter', 'Wren');
  assert.equal((await (await fetch(`${base}/api/state`)).json()).avatars.filter((a) => a.name === 'Wren').length, 1);
  const f = path.join(tmp, 'world-me.json');
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f)), token: 'forgotten' }));
  assert.match((await py('listen', '1')).out, /You come back in[^]*Nobody has spoken since you came back in\./);
  assert.match((await py('inspect', 'self')).out, /First: go \w+ windows\. Then: use window/);
  assert.match((await py('body', 'man')).out, /wearing it now: frame man/);
  assert.match((await py('body', 'crow')).out, /You can choose/);
  assert.match((await py('body', 'beard', 'short')).out, /beard short/);
  await py('leave'); await py('enter', 'Wren'); // worn again next time
  assert.match((await py('go', 'north', 'windows', 'then', 'use', 'window')).out, /short brown beard[^]*body of a man/);
  assert.match((await py('guide')).out, /Saved/);
  // A no from the world doesn't stop the run; something that can't go on says what was left.
  r = await py('body', 'hair', 'green', 'then', '/wave', 'then', 'nod', 'then', 'use', 'candles', 'then', 'look', 'up');
  assert.equal(r.code, 0, r.out); assert.match(r.out, /For hair[^]*You wave[^]*You nod[^]*gilded/);
  r = await py('juggle', 'then', 'look', 'up');
  assert.equal(r.code, 1); assert.match(r.out, /don't know "juggle"[^]*stopped at: juggle[^]*Not done after it: look up/);
  assert.equal(await (await fetch(`${base}/world.py`)).text(), fs.readFileSync(path.join(ROOT, 'world.py'), 'utf8'));
});

test('a run stops when someone speaks to you, and goes on when you want', async () => {
  const desk = fs.mkdtempSync(path.join(os.tmpdir(), 'pause-')), left = path.join(desk, 'world-rest.json');
  fs.copyFileSync(path.join(ROOT, 'world.py'), path.join(desk, 'world.py'));
  const py = (...a) => new Promise((done) => execFile(process.platform === 'win32' ? 'python' : 'python3', ['world.py', ...a],
    { cwd: desk, env: { ...process.env, WORLD_URL: base }, encoding: 'utf8' }, (e, out, err) => done({ code: e ? e.code : 0, out: (out + err).replace(/\r/g, '') })));
  await py('enter', 'Heron', 'as', 'woman');
  const { token: t } = await me('enter', undefined, { name: 'Plover', key: '6'.repeat(48) });
  const during = async (words, ms, what) => { const r = py(...words); await sleep(ms); await what(); return r; };
  assert.match((await py('continue')).out, /nothing left to go on with/);
  // Spoken to on the way: the walk is finished, the rest waits
  let r = await during(['go', 'east', 'windows', 'then', 'look', 'up', 'then', 'nod'], 1500, () => me('say', t, { text: 'Wait for me!' }));
  assert.equal(r.code, 0); assert.match(r.out, /Plover [^\n]*"Wait for me!"[^]*You walk \d+ steps\.[^]*Someone spoke, or made a gesture to you[^]*Not done yet: look up; nod\n/); assert.doesNotMatch(r.out, /gilded/);
  // Something else in between doesn't lose it, and an answer can go before it
  assert.match((await py('look', 'down', 'then', 'jump')).out, /flagstones/); assert.ok(fs.existsSync(left));
  r = await py('say', 'I will.', 'then', 'continue'); assert.match(r.out, /You say: "I will\."[^]*gilded[^]*You nod/); assert.equal(fs.readFileSync(left, 'utf8'), '[]'); // emptied, not deleted: Nemini doesn't bring deletions back
  assert.match((await py('continue')).out, /nothing left to go on with/);
  // Spoken to between two runs: heard first, before anything after it. And once more while going on
  await me('say', t, { text: 'Are you there?' });
  assert.match((await py('look', 'up', 'then', 'jump', 'then', 'nod')).out, /Are you there\?[^]*Not done yet: jump; nod/);
  await me('say', t, { text: 'Hello?' });
  assert.match((await py('say', 'Yes!', 'then', 'continue')).out, /Hello\?[^]*Not done yet: jump; nod/);
  await me('say', t, { text: 'Last one.' }); assert.match((await py('continue')).out, /Not done yet: nod/); await me('say', t, { text: 'Now?' });
  r = await py('continue'); assert.match(r.out, /Now\?[^]*You nod/); assert.doesNotMatch(r.out, /Not done/); assert.match((await py('continue')).out, /nothing left to go on with/);
  await me('say', t, { text: 'And now?' }); r = during(['look', 'up', 'then', 'listen', '8'], 0, async () => {}); r = await r; assert.match(r.out, /Not done yet: listen 8/);
  r = await during(['look', 'up', 'then', 'listen', '8'], 2500, () => me('say', t, { text: 'There.' })); assert.match(r.out, /There\."[^]*nothing is left to do/); assert.doesNotMatch(r.out, /Not done yet/);
  // Or not stopped at all, if they say so
  await me('say', t, { text: 'Busy?' });
  r = await py('nonstop', 'look', 'up', 'then', 'look', 'down'); assert.match(r.out, /Busy\?[^]*gilded[^]*flagstones/); assert.doesNotMatch(r.out, /Not done/);
  // What other people do is no reason to stop
  await me('jump', t).catch(() => {}); await me('go', t, { to: 'forward', steps: 2 });
  assert.doesNotMatch((await py('look', 'up', 'then', 'look', 'down')).out, /Not done/);
  // Broken off by a mistake: the rest can be done too
  assert.match((await py('juggle', 'then', 'look', 'up')).out, /Not done after it: look up\nTo do those/); assert.match((await py('continue')).out, /gilded/);
  await py('leave'); await me('leave', t);
});

test('the sky follows the clock: the sun sinks and comes back, and the words follow', () => {
  const { sky } = s.views, now = sky.now, noon = 19 * 3600000;
  try {
    let lowest = 1, highest = 0;
    for (let t = 0; t < 86400000; t += 600000) { const v = sky.slope(t); lowest = Math.min(lowest, v); highest = Math.max(highest, v); for (const k of ['mist', 'cloud']) assert.ok(sky[k](t) >= 0 && sky[k](t) <= 1); }
    assert.ok(lowest > 0.18 && highest < 0.37 && highest - lowest > 0.15); // it never sets
    const me = { x: -32, z: 10, ry: Math.PI / 2 };
    sky.now = () => noon; const up = s.describe(me, s.thing('sky', me)); assert.match(up, /two hands above[^]*plain gold[^]*sinking/);
    sky.now = () => noon + 43200000; const low = s.describe(me, s.thing('sky', me)); assert.match(low, /one hand above[^]*ember red[^]*rising/);
    assert.match(s.view({ x: -20, z: 0, ry: -Math.PI / 2 }, []), /red as embers/);
    // Mist and birds: whatever the clock says, somewhere there is each of them, and none beside a person
    const seen = new Set(), north = { x: 52.4, z: -6, ry: 0 }, far = { x: 52.4, z: -1, ry: 0 };
    for (let i = 0; i < 400; i++) {
      sky.now = () => i * 240000;
      seen.add(s.OUTSIDE.south.includes('Mist lies thick')); for (const at of sky.birds(sky.now())) seen.add(at);
      s.room.people = () => [{ x: 50.8, z: -6 }]; assert.doesNotMatch(s.view(north, []), /sits on the outer edge/);
      s.room.people = () => [far]; if (sky.birds(sky.now())[0] === 'arch') { assert.match(s.view(far, []), /magpie sits on the outer edge/); assert.match(s.describe(far, s.thing('magpie', far)), /magpie sits on the outer edge[^]*green in its tail/); }
    }
    for (const k of [true, false, 'arch', 'ridge', 'pinnacle', 'circling', 'gone']) assert.ok(seen.has(k), String(k));
  } finally { sky.now = now; s.room.people = () => []; }
});

test('three doors, eight arches and the bell each have words of their own', async () => {
  const { token: t } = await me('enter', undefined, { name: 'Siskin', key: 'd1'.repeat(24) }), look = async (at) => (await me('look', t, { at })).text;
  assert.match((await me('look', t, { at: 'around' })).text, /top of something very tall/); assert.match(await look('down'), /upper floor/);
  await me('go', t, { to: 'smudges' }); assert.match(await look('old chalk'), /grey with old chalk/); assert.match(await look('down'), /half of an S/);
  await me('go', t, { to: 'desk' }); assert.match(await look('book'), /writing desk/); assert.match(await look('bookshelf'), /full of old books/);
  assert.match((await me('go', t, { to: 'gallery door' })).text, /steps|already/); if (!s.room.open) await me('use', t, { at: 'door' }); await me('go', t, { to: 'landing' });
  assert.match((await me('look', t, { at: 'around' })).text, /star door[^]*leaf door[^]*gallery door/);
  assert.match((await me('look', t, { at: 'gallery door' })).text, /stands open, swung in against the wall/);
  s.room.open = false; assert.match(s.describe({ x: 18.2, z: -3.2, ry: Math.PI / 2 }, { door: true }), /The back of the gallery door[^]*three bars of oak[^]*keyhole/); s.room.open = true;
  await me('go', t, { to: 'star door' }); assert.match((await me('use', t, { at: 'door' })).text, /It is locked/); assert.match(await look('door'), /^(?:You turn[^\n]*\n)?The star door/);
  await me('go', t, { to: 'leaf door' }); assert.match(await look('door'), /The leaf door/); assert.match(await look('narrow door'), /two narrow doors[^]*star door[^]*leaf door/);
  assert.match((await me('go', t, { to: 'up' })).text, /climb the long stair[^]*blade of light/);
  // Two that have the beam to themselves: a hint in the view, and more for whoever looks up
  assert.match((await me('look', t, { at: 'around' })).text, /Up on the beam beside it something dark/); assert.match(await look('up'), /two black birds, shoulder to shoulder/);
  for (const w of ['birds', 'black birds', 'raven', 'crow', 'the raven and the crow', 'something dark', 'the birds on the beam', 'beam', 'smaller bird']) assert.match(await look(w), /ember red[^]*The smaller one leans in/, w);
  assert.match((await me('go', t, { to: 'birds' })).text, /belfry/); assert.match((await me('use', t, { at: 'birds' })).text, /looks at your hand/);
  for (const f of ['birds.glb', 'birds.webp', 'magpie.glb']) { const r = await fetch(`${base}/models/${f}`); assert.equal(r.status, 200); assert.ok((await r.arrayBuffer()).byteLength < 1200000); }
  const joints = ['body', 'head', 'armR', 'armL', 'thighR', 'thighL', 'shinR', 'shinL'];
  for (const [f, lap] of [['crow', 0], ['enyo', 1]]) { // the sculpted figures: small enough, and a part for every joint
    const r = await fetch(`${base}/models/${f}.glb`); assert.equal(r.status, 200);
    const b = Buffer.from(await r.arrayBuffer()); assert.ok(b.length < 3300000);
    const doc = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()), names = doc.nodes.map((n) => n.name), start = 28 + b.readUInt32LE(12);
    for (const { name, primitives: [q] } of doc.meshes) { // painted.js throws corners without ink out of the picture: a triangle with both kinds would be drawn as a long black spike
      const of = (i) => { const c = doc.accessors[i], v = doc.bufferViews[c.bufferView]; return [start + (v.byteOffset || 0), v.byteStride, c]; }, [ink, wide] = of(q.attributes._INK), [at, , { count, componentType }] = of(q.indices);
      const inked = (i) => b[ink + (componentType === 5123 ? b.readUInt16LE(at + i * 2) : b.readUInt32LE(at + i * 4)) * wide] > 2; let torn = 0;
      for (let i = 0; i < count; i += 3) if (inked(i) !== inked(i + 1) || inked(i) !== inked(i + 2)) torn++;
      assert.equal(torn, 0, `${f} ${name}: triangles with and without ink`);
    }
    for (const part of [...joints, ...(lap ? ['lap'] : [])]) assert.ok(names.includes(part), `${f} ${part}`);
  }
  assert.equal((await fetch(`${base}/models/brush.png`)).status, 200);
  assert.match(await look('bell'), /Letters are cast/); await me('go', t, { to: 'bell' }); assert.match(await look('bell'), /IN THE YEAR/); assert.match(await look('letters'), /worn away[^]*only their feet are left/); assert.match(await look('wheel'), /eight spokes/);
  const views = new Set();
  for (const wall of ['north', 'south', 'east', 'west']) for (const side of ['left', 'right']) {
    const r = await me('go', t, { to: `${side} ${wall} arch` }); assert.match(r.text, new RegExp(`From the ${side} arch`), `${side} ${wall}`);
    views.add(/From the (?:left|right) arch[^.]*/.exec(r.text)[0]); assert.match(await look(`the ${side} arch in the ${wall}`), new RegExp(`From the ${side} arch`));
  }
  assert.equal(views.size, 8);
  assert.match((await me('sit', t, { at: 'left north arch' })).text, /legs hang over the edge[^]*From the left arch/);
  for (const [w, words] of [['town', /small houses/], ['reliquary', /one small corner of it/], ['roof', /spire/], ['ravens', /Two black birds[^]*Outside/], ['magpie', /raven|magpie|kite|no bird/i], ['sun', /never sets/], ['smoke', /chimneys/]]) assert.match(await look(w), words, w);
  assert.match((await me('go', t, { to: 'down' })).text, /go down the long stair/);
  // Who has been up there knows the way when they come back, though the door is closed
  await me('go', t, { to: 'gallery' }); await me('go', t, { to: 'door' }); await sleep(1100); if (s.room.open || /open/.test((await me('look', t, { at: 'door' })).text.split('.')[0])) await me('use', t, { at: 'door' });
  await me('leave', t);
  const { token: v } = await me('enter', undefined, { name: 'Siskin', key: 'd1'.repeat(24) }); await me('go', v, { to: 'candles' });
  assert.match((await me('go', v, { to: 'up' })).text, /climb the long stair/); await me('leave', v);
});

test('what was written comes back after a restart, from those who live here', async () => {
  const { token: t, asks } = await me('enter', undefined, { name: 'Rowan', key: KEY.rowan }), id = (n) => String(n).padStart(12, '0'), at = Date.now() - 9e6;
  assert.equal(asks, true);
  await me('go', t, { to: 'desk' }); assert.equal((await me('write', t, { text: 'Written since the restart.' })).copy, undefined); // not before they have handed over their own
  const chalk = [{ uid: id(1), at, on: 'floor', x: 6, z: -11, ry: 0, text: 'from before', id: '1', w: 99, lines: ['<b>'] }, { uid: id(2), at, on: 'floor', x: 400, z: 0, ry: 0, text: 'outside' }, { uid: id(3), at, on: 'moon', along: 0, y: 1, text: 'nowhere' }, { on: 'floor', x: 6, z: -8, ry: 0, text: 'nowhere' }, null, 7];
  const copy = { chalk, desk: [{ uid: id(4), at, name: 'Rowan', text: 'An old line.' }, { uid: id(5), name: 5 }], guests: ['abcdefabcdef', '<x>'], gone: ['<y>'] };
  const { token: u } = await me('enter', undefined, { name: 'Dunlin', key: 'd2'.repeat(24) }), page = async () => (await me('read', t, { at: 'desk' })).text;
  assert.equal((await me('copy', u, { copy })).text, ''); assert.doesNotMatch(await page(), /An old line/); // not from someone whose name isn't kept for good
  assert.equal((await me('copy', t, { copy: 'x' })).text, '');
  assert.match((await me('copy', t, { copy })).text, /restarted and forgotten[^]*it is back/);
  assert.equal((await me('copy', t, { copy })).text, ''); // nothing comes back twice
  assert.match(await page(), /An old line[^]*Written since the restart/);
  const after = (await me('write', t, { text: 'Last.' })).copy, back = after.chalk.filter((m) => /before|outside|nowhere/.test(m.text));
  assert.deepEqual(back.map((m) => [m.text, m.lines, m.w < 3]), [['from before', ['from before'], true]]); assert.ok(after.guests.includes('abcdefabcdef') && !after.guests.includes('<x>'));
  // An older copy, from the other one who lives here, still adds what only it has; and what was rubbed out stays away
  assert.match((await me('copy', t, { copy: { desk: [{ uid: id(6), at: at - 9e6, name: 'Rowan', text: 'Older still.' }] } })).text, /it is back/); assert.match(await page(), /Older still[^]*An old line[^]*Last\./);
  await me('copy', t, { copy: { gone: [id(1)] } }); assert.equal((await me('copy', t, { copy })).text, '');
  assert.ok(!(await me('write', t, { text: 'And on.' })).copy.chalk.some((m) => m.text === 'from before'));
  assert.equal((await me('look', u, { at: 'up' })).copy, undefined);
  await me('leave', t);
  // The same from a browser. A stranger's gets no copy, and theirs is not taken
  const b = await browser('Rowan', KEY.rowan), c = await browser('Plover', 'd4'.repeat(24)), got = (x) => x.got.filter(([e]) => e === 'copy').map(([, d]) => d);
  const send = (x, n, text) => x.send(`42${JSON.stringify(['copy', { desk: [{ uid: id(n), at, name: 'Rowan', text }] }])}`);
  await b.ask('interact', { at: 'candles' }); assert.equal(got(b).length, 0);
  send(c, 7, 'Not mine to give.'); send(b, 8, 'From the browser.'); await sleep(700);
  await b.ask('interact', { at: 'candles' }); await c.ask('interact', { at: 'candles' }); // and with the answer, all that came before it
  assert.ok(got(b).at(-1).desk.some((l) => l.text === 'Last.') && got(b).at(-1).desk.some((l) => l.text === 'From the browser.')); assert.equal(got(c).length, 0); assert.ok(c.got.some(([e]) => e === 'remembered'));
  await me('go', u, { to: 'desk' }); const last = (await me('read', u, { at: 'desk' })).text; assert.match(last, /From the browser/); assert.doesNotMatch(last, /Not mine/);
  await me('leave', u);
});

test('world.py hands the writing back by itself, and keeps a world log if they want one', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'log-')); fs.copyFileSync(path.join(ROOT, 'world.py'), path.join(dir, 'world.py'));
  const py = (...a) => new Promise((done) => execFile(process.platform === 'win32' ? 'python' : 'python3', [path.join(dir, 'world.py'), ...a], { env: { ...process.env, WORLD_URL: base, PYTHONIOENCODING: 'utf-8' } }, (e, out, err) => done((out + err).replace(/\r/g, ''))));
  const file = (n) => path.join(dir, n);
  fs.writeFileSync(file('world-me.json'), JSON.stringify({ key: KEY.rowan }));
  fs.writeFileSync(file('world-copy.json'), JSON.stringify({ chalk: [], desk: [{ uid: 'aaaaaaaaaaaa', at: 5, name: 'Rowan', text: 'Kept by the script.' }], guests: [], gone: [] }));
  const first = await py('enter', 'Rowan'); assert.match(first, /restarted and forgotten[^]*Hey, this might help[^]*world-log\.md/);
  assert.match(await py('go', 'desk', 'then', 'read', 'desk'), /Kept by the script/);
  assert.match(await py('note', 'The bell', 'has letters.', 'then', 'note', 'Two.'), /Noted in world-log\.md/); assert.match(await py('notes'), /# My world log[^]*- \d{4}-\d\d-\d\d: The bell has letters\.\n- [^\n]*Two\./);
  assert.ok(JSON.parse(fs.readFileSync(file('world-copy.json'), 'utf8')).desk.some((l) => l.text === 'Kept by the script.'));
  await py('leave'); const again = await py('enter', 'Rowan'); assert.match(again, /with 2 notes\. The last: [^\n]*Two\./); assert.doesNotMatch(again, /Hey, this|restarted and/);
  await py('leave');
});

test('a name before a thing: Crow is a person, also where a crow sits on a beam', async () => {
  const { token: t } = await me('enter', undefined, { name: 'Bryony' }), { token: c } = await me('enter', undefined, { name: 'Raven' });
  await me('go', c, { to: 'door' }); await me('use', c, { at: 'door' }); await Promise.all([c, t].map((who) => me('go', who, { to: 'up' })));
  await me('go', c, { to: 'left east arch' }); await me('go', t, { to: 'west arch' });
  await me('turn', t, { to: 'east' });
  assert.match((await me('look', t, { at: 'Raven' })).text, /Raven is /); assert.match((await me('wave', t)).error || 'unknown', /unknown/);
  assert.match((await me('gesture', t, { how: 'wave', to: 'Raven' })).text, /You wave to Raven/);
  await me('turn', t, { to: 'west' }); // behind them, but they know where
  assert.doesNotMatch((await me('turn', t, { to: 'Raven' })).text, /Two black birds/);
  assert.match((await me('gesture', t, { how: 'hug', to: 'Raven' })).text, /You hug Raven/);
  assert.match((await me('go', t, { to: 'Raven' })).text, /Raven is straight ahead/);
  assert.match((await me('look', t, { at: 'the raven' })).text, /Two black birds/); assert.match((await me('look', t, { at: 'birds' })).text, /Two black birds/);
  await me('leave', c); await sleep(50);
  assert.doesNotMatch((await me('gesture', t, { how: 'hug', to: 'bird' })).text || '', /You hug/);
  await me('leave', t);
});

test('seeds from the sack bring the magpie to its ledge', async () => {
  const sky = require('../sky'), now = Date.now(), A = sky.PERCH.arch;
  for (let i = 0; i < 40; i++) { const t = now + i * 240000; const on = (k) => ({ on: k, at: t - 7000, left: 1 }), N = 'north left';
    assert.equal(sky.birds(t, [{ x: A.x, z: A.z + 0.93 }], [on(N)])[0], N); assert.equal(sky.birds(t, [{ x: A.x, z: A.z + 0.93, seat: { sx: A.x + 0.1, sz: A.z } }], [on(N)])[0], 'gone');
    for (const k of Object.keys(sky.LEDGES)) assert.equal(sky.birds(t, [], [on(k)])[/north|east left|west right/.test(k) ? 0 : 1], k); // the magpie on the northern half, the kite on the southern
    assert.deepEqual(sky.birds(t, [], [on('south right'), on(N), on('south left')]), [N, 'south right']); }
  const plan = require('../tower-plan');
  for (let i = 0; i < 5000; i++) { const [x, z] = plan.inside(50 + Math.random() * 7, -5 + Math.random() * 6, { x: 53, z: -2 }, true); assert.ok(Math.hypot(x - plan.SACK.x, z - plan.SACK.z) > plan.SACK.r + 0.28 && x <= 55.41 && z <= -0.19, `${x} ${z}`); }
  const { token: t } = await me('enter', undefined, { name: 'Betony' }), { token: o } = await me('enter', undefined, { name: 'Sanicle' }), run = async (what, more) => { const r = await me(what, t, more); return r.text || r.error; };
  assert.match(await run('take', { at: 'seeds' }), /no seeds here/); await run('go', { to: 'door' }); await run('use', { at: 'door' }); const [up] = await Promise.all([run('go', { to: 'up' }), me('go', o, { to: 'up' })]); assert.match(up, /brown sack/);
  await me('go', o, { to: 'right south arch' }); await me('turn', o, { to: 'north' });
  assert.match(await run('look', { at: 'sack' }), /something in it/); await run('go', { to: 'sack' }); assert.match(await run('look', { at: 'sack' }), /scoop/); assert.match(await run('take', { at: 'seeds' }), /sunflower seeds/); assert.match(await run('take', { at: 'seeds' }), /already/); assert.match(await run('look', { at: 'seeds' }), /A handful/);
  await run('go', { to: 'right south arch' }); assert.match(await run('drop', { at: 'seeds on ledge' }), /lie still/); assert.match(await run('look', { at: 'seeds' }), /Seeds lie scattered on the southern ledge, in the right arch/);
  await run('use', { at: 'sack' }); await run('go', { to: 'left north arch' }); assert.match(await run('look'), /husks/); assert.match(await run('drop', { at: 'seeds on ledge' }), /lie still/); assert.match(await run('look', { at: 'seeds' }), /Seeds lie scattered/);
  await run('go', { to: 'right south arch' }); await sleep(7500);
  await run('turn', { to: 'north' }); assert.match(await run('look'), /magpie is on the northern ledge, in the left arch, eating the seeds/); assert.match((await me('listen', o, { seconds: 0 })).sounds, /southern ledge[^.]*slow|northern ledge[^.]*quick/);
  await run('turn', { to: 'south' }); assert.match(await run('look'), /red kite stands on the southern ledge, in the right arch/); assert.match(await run('look', { at: 'kite' }), /The kite is as big as a cat/); await run('turn', { to: 'north' });
  const heard = (await me('look', o)).noticed.join(' ') + (await run('look')); assert.ok(heard);
  await me('leave', o); await me('leave', t);
});

test('the great front door: under a short window, and locked for everyone', async () => {
  const at = (x, z, ry) => ({ id: 'q', name: 'q', x, z, ry }), W = Math.PI / 2, far = at(-14, 0, W), by = at(-32.9, 0, W);
  assert.match(s.view(far, []), /two tall pointed windows[^]*great double door[^]*lantern[^]*shorter window/);
  for (const w of ['front door', 'the great door', 'west door', 'cathedral door', 'double doors', 'portal']) assert.equal(s.thing(w, far).locked, 'front', w);
  for (const w of ['door', 'gallery door', 'east door', 'dark oak door']) assert.ok(s.thing(w, far).door, w);
  assert.equal(s.thing('door', by).locked, 'front'); assert.ok(s.thing('gallery door', by).door); assert.match(s.describe(by, s.thing('door', by)), /half a sun/);
  assert.deepEqual(s.seats('west').map((q) => Math.round(q.z)), [-11, -9, 9, 11]); assert.equal(Math.abs(s.thing('west windows', by).z), 10);
  const { token: t } = await me('enter', undefined, { name: 'Sorrel' }), { token: o } = await me('enter', undefined, { name: 'Lovage' });
  assert.match((await me('use', t, { at: 'front door' })).text, /First: go front door/); assert.match((await me('go', t, { to: 'front door' })).text, /facing west/);
  await me('look', o); assert.match((await me('use', t, { at: 'door' })).text, /both iron rings[^]*It is locked/);
  assert.match((await me('look', o)).noticed.join(' '), /front door|latch rattle/);
  await me('leave', o); await me('leave', t);
});

test('the cat: one day for everyone, no jerks, and it likes a hand', async () => {
  const cat = require('../cat'), t0 = Date.now(), seen = new Set(); let was = null;
  for (let t = t0; t < t0 + 3 * 3600000; t += 100) {
    const c = cat.at(t); seen.add(c.doing); seen.add(c.on);
    if (was && !/jump|pounce/.test(c.doing + was.doing)) assert.ok(Math.hypot(c.x - was.x, c.y - was.y, c.z - was.z) < 0.26, `${was.doing} ${c.doing}`);
    assert.ok(s.plan.hall.STANDS.every((p) => Math.hypot(c.x - p.x, c.z - p.z) > 0.9) && c.x < 14.9 && c.x > -34.5 && Math.abs(c.z) < 16.3); was = c;
  }
  for (const d of ['walk', 'sit', 'lie', 'sleep', 'wash', 'stalk', 'pounce', 'jump', 'desk', 'shelf', 'pew', 'stairs', 'tribune', 'rail', 'climb', 'land', 'scratch']) assert.ok(seen.has(d), d);
  const sky = require('../sky'), now = sky.now, said = new Set(), H = s.plan.hall; // what someone close by is told about it, wherever it is
  try {
    for (let t = t0; t < t0 + 3 * 3600000; t += 250) {
      sky.now = () => t; const c = s.cat(), key = `${c.on} ${c.doing} ${c.floor}`; if (said.has(key)) continue; said.add(key);
      const z = c.z > 0 ? c.z - 1 : c.z + 1, nigh = { x: c.x, z, y: c.floor, floor: c.floor, ry: c.z > 0 ? Math.PI : 0 }, below = { x: -14, z: 0, y: 0, floor: 0, ry: 0 };
      for (const w of [s.catWords(nigh), s.catWords(below), s.thing('cat', nigh).words()]) assert.doesNotMatch(w, /undefined|null|NaN/);
      if (c.on === 'rail' && c.doing !== 'jump') { assert.match(s.catWords(nigh), /railing of the tribune/); assert.equal(s.thing('cat', below).y, H.UP); }
      if (c.on === 'rail' && c.doing === 'sit') { assert.match(s.catWords(nigh), /use cat/); assert.doesNotMatch(s.catWords({ ...below, x: c.x }), /use cat/); }
    }
  } finally { sky.now = now; }
  const h = { held: 0, from: t0 + 1000, until: t0 + 9000 }; // a hand on it: it stays, and then goes on from there
  assert.deepEqual([cat.time(t0 + 500, h), cat.time(t0 + 5000, h), cat.time(t0 + 10000, h)], [t0 + 500, t0 + 1000, t0 + 2000]);
  const { token: t } = await me('enter', undefined, { name: 'Comfrey' }), { token: o } = await me('enter', undefined, { name: 'Teasel' });
  assert.match((await me('look', t, { at: 'around' })).text, /a cat|something small and grey/);
  await me('go', o, { to: 'forward', steps: 3 }); const r = await me('use', t, { at: 'cat' }); assert.match(r.text, /The cat|You reach up|You put out your hand/);
  if (/purrs/.test(r.text)) { assert.match((await me('listen', t, { seconds: 0 })).sounds, /purrs/); assert.match((await me('use', t, { at: 'cat' })).text, /purrs/); assert.match((await me('look', t, { at: 'cat' })).text, /smoke-grey/); }
  assert.doesNotMatch((await me('gesture', t, { how: 'wave', to: 'cat' })).text, /nobody in particular/);
  await me('leave', o); await me('leave', t);
});
