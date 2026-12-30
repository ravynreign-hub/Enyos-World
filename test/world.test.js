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
const me = (what, token, body = {}) => post(`me/${what}`, { token, ...body });
const state = async (name) => (await (await fetch(`${base}/api/state`)).json()).avatars.find((a) => a.name === name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test.before(async () => {
  // A copy, so that tests never write to the real event log.
  for (const f of ['server.js', 'senses.js', 'residents.js', 'public', 'world.py', 'WORLD-GUIDE.md']) fs.cpSync(path.join(ROOT, f), path.join(tmp, f), { recursive: true });
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'junction');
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

test('nobody walks through the candle stand', () => {
  for (let i = 0; i < 20000; i++) {
    const r = () => (Math.random() - 0.5) * 28, a = s.placed(r(), r());
    let p = a;
    for (const q of s.route({ x: a[0], z: a[1] }, r(), r())) {
      for (let k = 0; k <= 50; k++) assert.ok(Math.hypot(p[0] + ((q[0] - p[0]) * k) / 50, p[1] + ((q[1] - p[1]) * k) / 50) > 0.95);
      p = q;
    }
  }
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

  await act('leave', t);
  assert.equal(await state('Enyo'), undefined);
});

test('world.py: several things in one run, and coming back after a restart', async () => {
  const py = (...a) => new Promise((done) => execFile(process.platform === 'win32' ? 'python' : 'python3', ['world.py', ...a],
    { cwd: tmp, env: { ...process.env, WORLD_URL: base }, encoding: 'utf8' }, (e, out, err) => done({ code: e ? e.code : 0, out: out + err })));
  assert.match((await py('look')).out, /not in the room yet/);
  assert.match((await py('enter', 'Wren')).out, /old cathedral/);
  let r = await py('go', 'candles', 'then', 'look', 'up', 'then', 'say', "It's warm, then quiet.", 'then', 'listen', '1');
  assert.equal(r.code, 0, r.out);
  for (const w of [/You walk|already there/, /gilded/, /You say: "It's warm, then quiet\."/, /Nobody speaks/]) assert.match(r.out, w);
  await py('enter', 'Wren');
  assert.equal((await (await fetch(`${base}/api/state`)).json()).avatars.filter((a) => a.name === 'Wren').length, 1);
  const f = path.join(tmp, 'world-me.json');
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f)), token: 'forgotten' }));
  assert.match((await py('look')).out, /You come back in/);
  assert.match((await py('guide')).out, /Saved/);
  assert.match((await py('dance')).out, /don't know "dance"/);
  assert.equal(await (await fetch(`${base}/world.py`)).text(), fs.readFileSync(path.join(ROOT, 'world.py'), 'utf8'));
});
