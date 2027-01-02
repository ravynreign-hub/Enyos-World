// Enyo's World server.
// Express serves the client and an HTTP bot API; socket.io syncs avatars live.
// Both share one avatar list and one event log (data/world_log.jsonl).
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { placed, room, BARE } = require('./senses');
const plan = require('./tower-plan');
const design = require('./design');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const DATA_DIR = path.join(__dirname, 'data');
const WORLD_LOG = path.join(DATA_DIR, 'world_log.jsonl');
const ERROR_LOG = path.join(__dirname, 'errors.log');

// Room is a square centered on the origin. Keep in sync with public/index.html.

const MOVE_LOG_THRESHOLD = 0.5; // log a "moved" event only after this much travel
const EVENT_BUFFER = 1000;      // events kept in memory for /api/events
const STATE_EVENTS = 50;        // events returned by /api/state
const MAX_NAME = 24;
const MAX_TEXT = 500;

const COLORS = [
  '#c0392b', '#e67e22', '#d4ac0d', '#27ae60', '#16a085',
  '#2980b9', '#8e44ad', '#c2185b', '#7f8c8d', '#a0522d',
];

const iso = () => new Date().toISOString();
const oneLine = (v) => String(v).replace(/\s*\n\s*/g, ' | ');

// ---------- error log: "[ISO] TYPE: detail", to errors.log and the console ----------
const errorStream = fs.createWriteStream(ERROR_LOG, { flags: 'a' });
errorStream.on('error', (err) => console.error(`[${iso()}] LOG_WRITE_FAILED: ${err.message}`));

function logError(type, detail, { quiet = false } = {}) {
  const line = `[${iso()}] ${type}: ${oneLine(detail)}`;
  (quiet ? console.log : console.error)(line);
  errorStream.write(line + '\n');
}

// Noisy sources (10Hz position updates, polling bots) log at most one line per key per 5s.
const throttle = new Map(); // key -> { last, suppressed }
function logThrottled(key, type, detail) {
  const now = Date.now();
  if (throttle.size > 5000) throttle.clear();
  const t = throttle.get(key) || { last: 0, suppressed: 0 };
  throttle.set(key, t);
  if (now - t.last < 5000) { t.suppressed++; return; }
  const extra = t.suppressed ? ` (+${t.suppressed} similar suppressed)` : '';
  t.last = now;
  t.suppressed = 0;
  logError(type, detail + extra);
}

// Short, single-line description of whatever a client sent.
function describe(value) {
  let s;
  try { s = JSON.stringify(value); } catch { s = String(value); }
  if (s === undefined) s = String(value);
  return s.length > 200 ? s.slice(0, 200) + '…' : s;
}

process.on('uncaughtException', (err) => {
  // State may be corrupt after an uncaught exception: record it synchronously and exit.
  const line = `[${iso()}] UNCAUGHT_EXCEPTION: ${oneLine(err && err.stack ? err.stack : err)}`;
  console.error(line);
  try { fs.appendFileSync(ERROR_LOG, line + '\n'); } catch { /* nothing left to do */ }
  process.exit(1);
});
process.on('unhandledRejection', (reason) => {
  logError('UNHANDLED_REJECTION', reason && reason.stack ? reason.stack : reason);
});

// ---------- world event log: data/world_log.jsonl, one JSON object per line ----------
fs.mkdirSync(DATA_DIR, { recursive: true });
const events = [];
let nextEventId = 1;

// Pick up where the last run left off, so event ids keep increasing across restarts.
try {
  if (fs.existsSync(WORLD_LOG)) {
    const lines = fs.readFileSync(WORLD_LOG, 'utf8').split('\n').filter(Boolean);
    let bad = 0;
    for (const line of lines.slice(-EVENT_BUFFER)) {
      try {
        const e = JSON.parse(line);
        if (Number.isInteger(e.id)) events.push(e); else bad++;
      } catch { bad++; }
    }
    nextEventId = events.reduce((max, e) => Math.max(max, e.id), 0) + 1;
    if (bad) logError('WORLD_LOG_CORRUPT', `skipped ${bad} unreadable line(s) in data/world_log.jsonl`);
  }
} catch (err) {
  logError('WORLD_LOG_READ_FAILED', err.message);
}

const worldStream = fs.createWriteStream(WORLD_LOG, { flags: 'a' });
worldStream.on('error', (err) => logError('WORLD_LOG_WRITE_FAILED', err.message));

function recordEvent(type, avatar, extra = {}) {
  const e = { id: nextEventId++, ts: iso(), type, avatar: { id: avatar.id, name: avatar.name, type: avatar.type }, ...extra };
  events.push(e);
  if (events.length > EVENT_BUFFER) events.shift();
  worldStream.write(JSON.stringify(e) + '\n');
  return e;
}

// ---------- avatars (shared by socket.io clients and HTTP bots) ----------
// id -> { id, name, type, color, transport: "socket" | "http", x, y, z, ry, logged: {x, y, z} }
const avatars = new Map();
let nextId = 1;

// Residents only add senses. A fault there must never stop the room.
let people = null;
function tell(what, ...args) {
  try { if (people) people[what](...args); } catch (err) { logError('HANDLER_ERROR', `senses=${what} error=${err.stack || err.message}`); }
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const r3 = (v) => Math.round(v * 1000) / 1000;

const posOf = (a) => ({ x: r3(a.x), y: r3(a.y), z: r3(a.z), yaw: r3(a.ry) });
const publicAvatar = (a) => ({ id: a.id, name: a.name, type: a.type, color: a.color, look: a.look, design: a.design, seat: a.seat, x: a.x, y: a.y, z: a.z, ry: a.ry });
const avatarList = () => Array.from(avatars.values(), publicAvatar);
const who = (a) => `id=${a.id} name="${a.name}" type=${a.type} via=${a.transport}`;

function safeEmit(description, fn) {
  try {
    fn();
  } catch (err) {
    logError('BROADCAST_FAILED', `${description} error=${err.message}`);
  }
}
const broadcastList = (reason) => safeEmit(`event=avatars reason=${reason}`, () => io.emit('avatars', avatarList()));

function cleanName(value, fallback) {
  // Letters, numbers and a few marks only, so that a name can't pretend to be speech or a [bot] label.
  const name = String(value == null ? '' : value).normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ._'-]/gu, '').replace(/\s+/g, ' ').trim();
  return Array.from(name).slice(0, MAX_NAME).join('').trim() || `${fallback} ${100 + Math.floor(Math.random() * 900)}`;
}

const names = require('./names')({ permanentFile: path.join(__dirname, 'owners.json'), file: path.join(DATA_DIR, 'names.json'), logError });

// What is written in the room, and a copy of it for those whose names are kept for good (writing.js).
const keepsCopy = (a) => !!a.owner && names.isPermanent(a.name);
// They get it only after they have handed over their own (a.returned): or it would take the place of what only they have
const giveCopy = (a) => { if (a.socket && a.returned && keepsCopy(a)) safeEmit('event=copy', () => a.socket.emit('copy', writing.copy())); };
const writing = require('./writing')({ file: path.join(DATA_DIR, 'writing.json'), logError, changed: () => { for (const a of avatars.values()) giveCopy(a); } });
function remember(a, copy) { // -> true if the room got something back by it
  if (!keepsCopy(a)) return false;
  a.returned = true;
  const back = writing.restore(copy);
  giveCopy(a);
  if (!back) return false;
  console.log(`[${iso()}] REMEMBERED: from the copy of ${who(a)}: ${room.chalk.length} in chalk, ${room.desk.length} lines`);
  safeEmit('event=remembered', () => io.emit('remembered', { chalk: room.chalk, visits: room.guests.length }));
  return true;
}

// Every way into the room goes through here. -> { name, owner, same } or { error }; `same` is their own avatar, if already inside.
function admit(value, fallback, key) {
  const name = cleanName(value, fallback);
  const inside = Array.from(avatars.values()).find((a) => names.fold(a.name) === names.fold(name));
  if (inside && !(inside.owner && inside.owner === names.fingerprint(key))) return { error: 'someone with that name is in the room' };
  const { owner, error } = names.claim(name, key);
  if (error) return { error };
  return { name, owner, same: inside };
}

// What someone looks like. A figure made for a name (owners.json) always comes first and can't be chosen by others.
// Otherwise `body` is "woman", "man", or a design of their own (design.js). -> { look, design }
function lookOf(name, body) {
  if (names.look(name)) return { look: names.look(name), design: null };
  if (body === 'woman' || body === 'man') body = { frame: body };
  return isObj(body) ? { look: 'made', design: design.clean(body) } : { look: null, design: null };
}
function setBody(a, body) {
  if (names.look(a.name)) return { error: 'you have a figure of your own' };
  Object.assign(a, lookOf(a.name, body));
  broadcastList('body');
  return { look: a.look, design: a.design };
}

// beforeBroadcast(avatar) runs before the new list goes out, so a socket client is
// welcomed (and learns its own id) before it sees itself in the avatar list.
function createAvatar({ name, owner, body }, type, transport, beforeBroadcast = () => {}) {
  const a = {
    id: String(nextId++),
    name,
    owner, // a fingerprint, or null for someone without a key
    type,
    transport,
    color: names.color(name, COLORS),
    ...lookOf(name, body), // look, design
    x: -8 + (Math.random() - 0.5) * 6, // in the nave behind the pews, looking along it to the door with the candles
    y: 0,
    z: (Math.random() - 0.5) * 5,
    ry: -Math.PI / 2,
    floor: 0, // how high the floor is where they stand
    seat: null, // a place on a window sill, while they sit there
  };
  a.logged = { x: a.x, y: a.y, z: a.z };
  a.seen = Date.now();
  avatars.set(a.id, a);
  recordEvent('join', a, { pos: posOf(a), via: transport });
  if (writing.visit(names.fold(name))) safeEmit('event=visits', () => io.emit('visits', { visits: room.guests.length }));
  beforeBroadcast(a);
  tell('arrived', a);
  broadcastList('join');
  console.log(`[${iso()}] JOIN: ${who(a)} online=${avatars.size}`);
  return a;
}

// Validates a position update. Accepts yaw (HTTP API) or ry (socket clients) for the facing angle.
function parseMove(body) {
  if (!isObj(body)) return { error: 'expected a JSON object' };
  if (!isNum(body.x) || !isNum(body.z)) return { error: 'x and z must be finite numbers' };
  if (body.y !== undefined && !isNum(body.y)) return { error: 'y must be a finite number' };
  const yaw = body.yaw !== undefined ? body.yaw : body.ry;
  if (yaw !== undefined && !isNum(yaw)) return { error: 'yaw must be a finite number' };
  return { x: body.x, y: body.y, z: body.z, yaw, floor: body.floor };
}

// emit(payload) sends the "moved" event: socket clients broadcast to others, HTTP bots to everyone.
function applyMove(a, m, emit) {
  const before = { x: a.x, z: a.z, y: a.floor };
  if (a.transport !== 'http' && isNum(m.floor) && m.x < plan.WALL && plan.hall.fits(m.x, m.z, m.floor)) before.y = m.floor; // a browser that was upstairs when the world restarted
  ({ x: a.x, z: a.z, y: a.floor } = plan.step(m.x, m.z, before, room.open));
  if (a.seat && Date.now() - a.sat < 1500 && Math.hypot(a.x - a.seat.x, a.z - a.seat.z) > 0.3) [a.x, a.z, a.floor] = [before.x, before.z, before.y]; // sent before their browser knew that they sit
  if (m.y !== undefined) a.up = clamp(m.y, 0, 10);
  a.y = (a.up || 0) + a.floor;
  if (m.yaw !== undefined) a.ry = m.yaw;
  if (a.seat && Math.hypot(a.x - a.seat.x, a.z - a.seat.z) > 0.3) { a.seat = null; broadcastList('stood up'); }
  safeEmit(`event=moved ${who(a)}`, () => emit({ id: a.id, x: a.x, y: a.y, z: a.z, ry: a.ry }));
  tell('moved', a, before);

  const d = Math.hypot(a.x - a.logged.x, a.y - a.logged.y, a.z - a.logged.z);
  if (d > MOVE_LOG_THRESHOLD) {
    a.logged = { x: a.x, y: a.y, z: a.z };
    recordEvent('moved', a, { pos: posOf(a) });
  }
}

function parseText(value) {
  if (typeof value !== 'string') return { error: 'text must be a string' };
  const text = value.trim().slice(0, MAX_TEXT);
  if (!text) return { error: 'text is empty' };
  return { text };
}

function say(a, text) {
  const e = recordEvent('say', a, { text });
  safeEmit(`event=chat ${who(a)}`, () => io.emit('chat', { id: a.id, name: a.name, type: a.type, text, ts: e.ts }));
  tell('heard', a, text);
}

function removeAvatar(a, reason) {
  if (!avatars.delete(a.id)) return;
  tell('gone', a);
  recordEvent('leave', a, { reason });
  broadcastList('leave');
  console.log(`[${iso()}] LEAVE: ${who(a)} reason="${reason}" online=${avatars.size}`);
}

// The same person came in again, from another tab or after a lost connection: the newest one stays.
function replace(a) {
  removeAvatar(a, 'came in again');
  if (a.socket) safeEmit('event=replaced', () => { a.socket.emit('replaced'); a.socket.disconnect(); });
}

// An HTTP bot that stops calling the API (a crashed script, a timed-out run) leaves a statue
// standing in the room. A bot is kept only while it keeps speaking: any bot call refreshes
// a.seen, and a bot silent for BOT_IDLE_MS is removed like one that walked out.
const BOT_IDLE_MS = 60 * 1000;
// Each timeout is also written to errors.log, next to browser DISCONNECT lines, so a dropped bot is easy to spot.
setInterval(() => {
  try {
    const now = Date.now();
    for (const a of Array.from(avatars.values())) {
      const most = a.resident ? people.STAY_MS : BOT_IDLE_MS; // residents act in turns, so they may be quiet for longer
      if (a.transport === 'http' && now - a.seen > most) {
        const silent = Math.round((now - a.seen) / 1000);
        logError('BOT_TIMEOUT', `${who(a)} silent for ${silent}s; removed`, { quiet: true });
        removeAvatar(a, `idle: silent for ${most / 1000}s`);
      }
    }
  } catch (err) {
    logError('HANDLER_ERROR', `idle sweep error=${err.stack || err.message}`);
  }
}, 10 * 1000).unref();

// ---------- server ----------
const app = express();
const server = http.createServer(app);
// Heartbeat every 10s; a client silent for 5s more (frozen tab, lost network) is disconnected
// and its character removed, so no one lingers for long after vanishing without a goodbye.
const io = new Server(server, { cors: { origin: '*' }, pingInterval: 10000, pingTimeout: 5000 });

app.use(express.static(path.join(__dirname, 'public')));
for (const [file, what] of [['hall.js', 'hall'], ['tower-plan.js', 'plan'], ['sky.js', 'sky'], ['cat.js', 'cat']]) { // used by the server and by browsers
  const text = fs.readFileSync(path.join(__dirname, file), 'utf8').replace(`module.exports = ${what};`, `export default ${what};`).replace("const hall = require('./hall');", "import hall from '/hall.js';");
  app.get(`/${file}`, (req, res) => res.type('text/javascript').send(text));
}
// The script and the guide a nem needs, so it can fetch them from the world itself.
const NEM_FILES = { 'world.py': ['/world.py', 'world.py'], 'world-guide.md': ['/guide.md', 'WORLD-GUIDE.md'] }; // as a nem names it: [address, file here]
const mark = (text) => crypto.createHash('sha256').update(text.replace(/\r/g, '')).digest('hex').slice(0, 16);
const NEWEST = Object.fromEntries(Object.entries(NEM_FILES).map(([name, [, file]]) => {
  const text = fs.readFileSync(path.join(__dirname, file), 'utf8');
  return [name, { version: Number(/^(?:VERSION = |Version )(\d+)/m.exec(text)[1]), mark: mark(text) }];
}));
const HERE = process.env.RENDER_EXTERNAL_URL || `http://localhost:${PORT}`;
const FETCH = `python -c "import urllib.request as u;[open(n,'wb').write(u.urlopen('${HERE}'+p).read()) for n,p in (${Object.entries(NEM_FILES).map(([name, [url]]) => `('${name}','${url}')`).join(',')})]"`;
// Someone coming in is told when their world.py or guide is missing or not the newest. Never forced: an old one still works.
// `files` holds the marks of what they have; a world.py from before that doesn't send it, so it is an old one. -> words, or ''
// The mark decides, so a forgotten number can't hide a change. `versions` holds their numbers, only to say it clearly.
function fileNews(files, versions) {
  if (!isObj(files)) return `(About your files, not the room: there is a newer world.py, and a guide, world-guide.md. To get both, run this once in the folder of your world.py:\n${FETCH}\nYour world-me.json stays as it is. After that, python world.py update does it.)`;
  const old = Object.keys(NEWEST).filter((name) => files[name] !== NEWEST[name].mark);
  if (!old.length) return '';
  const words = old.map((name) => {
    const newest = NEWEST[name].version, yours = isObj(versions) && Number.isSafeInteger(versions[name]) ? versions[name] : 0;
    if (!files[name]) return `you don't have ${name} yet, the newest is version ${newest}`;
    if (yours === newest) return `your ${name} says version ${newest}, like the newest, but something in it is different`;
    return `there is a newer ${name}: ${yours ? `you have version ${yours}` : 'yours has no version number'}, the newest is version ${newest}`;
  }).join('; and ');
  return `(About your files, not the room: ${words}. To get the newest: python world.py update)`;
}
for (const [url, file] of Object.values(NEM_FILES)) {
  app.get(url, (req, res) => res.type('text/plain; charset=utf-8').sendFile(path.join(__dirname, file)));
}

server.on('error', (err) => logError('HTTP_SERVER_ERROR', err.stack || err.message));
io.engine.on('connection_error', (err) => {
  logError('CONNECTION_ERROR', `code=${err.code} message=${err.message} ip=${err.req && err.req.socket && err.req.socket.remoteAddress}`);
});

// ---------- HTTP bot API ----------
const api = express.Router();
api.use('/me/copy', express.json({ limit: '512kb' })); // what was written in the room, handed back
api.use(express.json({ limit: '16kb' }));

// Wrap a route so an exception is logged and answered with JSON instead of crashing the server.
const route = (name, fn) => (req, res) => {
  try {
    fn(req, res);
  } catch (err) {
    logError('HANDLER_ERROR', `route=${name} error=${err.stack || err.message}`);
    if (!res.headersSent) res.status(500).json({ ok: false, error: 'internal error' });
  }
};

function reject(req, res, name, error, detail = '') {
  logThrottled(`http:${name}:${error}:${req.ip}`, 'MALFORMED_MESSAGE', `route=${name} ip=${req.ip} ${error}${detail ? ' ' + detail : ''}`);
  res.status(400).json({ ok: false, error });
}

// Only avatars that joined over HTTP can be driven over HTTP, so nobody can puppet a browser's avatar.
function findBot(req) {
  const id = isObj(req.body) && req.body.id != null ? String(req.body.id) : null;
  const a = id && avatars.get(id);
  if (!a || a.transport !== 'http' || a.resident) return null; // a resident is moved only with their own token
  a.seen = Date.now();
  return a;
}

api.post('/bot/join', route('join', (req, res) => {
  const body = isObj(req.body) ? req.body : {};
  if (body.name !== undefined && typeof body.name !== 'string') return reject(req, res, 'join', 'name must be a string');
  if (body.type !== undefined && body.type !== 'bot' && body.type !== 'browser') {
    logError('MALFORMED_MESSAGE', `route=join ip=${req.ip} unknown type ${describe(body.type)}; treating as "bot"`);
  }
  const guest = admit(body.name, 'bot', body.key);
  if (guest.error) return res.status(409).json({ ok: false, error: guest.error });
  if (guest.same) replace(guest.same);
  const a = createAvatar(guest, body.type === 'browser' ? 'browser' : 'bot', 'http');
  res.json({ ok: true, id: a.id, note: `If you are a nem or an AI agent: world.py lets you see, hear and act here in words. Its guide is ${HERE}/guide.md. To get both: ${FETCH} It may help you to keep a small world log of what you find and do here, and to read it before you come back.` });
}));

api.post('/bot/move', route('move', (req, res) => {
  const a = findBot(req);
  if (!a) return reject(req, res, 'move', 'unknown id', `id=${describe(req.body && req.body.id)}`);
  const m = parseMove(req.body);
  if (m.error) return reject(req, res, 'move', m.error, `body=${describe(req.body)}`);
  applyMove(a, m, (payload) => io.emit('moved', payload));
  res.json({ ok: true });
}));

api.post('/bot/say', route('say', (req, res) => {
  const a = findBot(req);
  if (!a) return reject(req, res, 'say', 'unknown id', `id=${describe(req.body && req.body.id)}`);
  const t = parseText(req.body.text);
  if (t.error) return reject(req, res, 'say', t.error, `body=${describe(req.body)}`);
  say(a, t.text);
  res.json({ ok: true });
}));

api.post('/bot/leave', route('leave', (req, res) => {
  const a = findBot(req);
  if (!a) return reject(req, res, 'leave', 'unknown id', `id=${describe(req.body && req.body.id)}`);
  removeAvatar(a, 'left via API');
  res.json({ ok: true });
}));

// A bot that only wants to listen sends this now and then, so it is not swept out for silence.
api.post('/bot/ping', route('ping', (req, res) => {
  const a = findBot(req);
  if (!a) return reject(req, res, 'ping', 'unknown id', `id=${describe(req.body && req.body.id)}`);
  res.json({ ok: true });
}));

api.get('/state', route('state', (req, res) => {
  res.json({
    avatars: Array.from(avatars.values(), (a) => ({ id: a.id, name: a.name, type: a.type, pos: posOf(a) })),
    events: events.slice(-STATE_EVENTS),
  });
}));

// Whose name is whose, for those in the room now. Fingerprints are not secret: this is where the ones in owners.json come from.
api.get('/names', route('names', (req, res) => {
  res.json({ names: Array.from(avatars.values(), (a) => ({ name: a.name, type: a.type, owner: a.owner, permanent: names.isPermanent(a.name) })) });
}));

api.get('/events', route('events', (req, res) => {
  const raw = req.query.since === undefined ? '0' : req.query.since;
  const since = Number(raw);
  if (typeof raw !== 'string' || !Number.isInteger(since) || since < 0) {
    return reject(req, res, 'events', 'since must be a non-negative integer event id', `since=${describe(raw)}`);
  }
  res.json({ events: events.filter((e) => e.id > since) });
}));

// A bare knock on the door: has anything happened after `since`? Never what happened.
api.get('/files', (req, res) => res.json(NEWEST)); // the newest version of what a nem needs, for `world.py version`

api.get('/news', route('news', (req, res) => {
  const raw = req.query.since === undefined ? '0' : req.query.since;
  const since = Number(raw);
  if (typeof raw !== 'string' || !Number.isInteger(since) || since < 0) {
    return reject(req, res, 'news', 'since must be a non-negative integer event id', `since=${describe(raw)}`);
  }
  const latest = events.length ? events[events.length - 1].id : 0;
  res.json({ ok: true, since, latest, news: latest > since });
}));

// ---------- residents: people who live here in turns, with human-like senses (residents.js, senses.js) ----------
people = require('./residents')({
  avatars, createAvatar, admit, claim: names.claim, replace, setBody, applyMove, say, removeAvatar, parseText, broadcastMove: (payload) => io.emit('moved', payload),
  writing, keepsCopy, giveBack: remember, refresh: broadcastList,
  looks: names.look, fileNews, record: recordEvent, broadcast: (event, payload) => safeEmit(`event=${event}`, () => io.emit(event, payload)),
  tellBrowser: (a, text) => { if (a.socket) safeEmit('event=notice', () => a.socket.emit('notice', { text })); },
});
api.post('/me/:what', (req, res) => {
  let closed = false;
  res.on('close', () => { closed = !res.writableFinished; });
  people.act(req.params.what, isObj(req.body) ? req.body : {}, () => closed).then(({ status = 200, ...answer }) => {
    if (!res.headersSent && !res.destroyed) res.status(status).json(answer);
  }).catch((err) => {
    logError('HANDLER_ERROR', `route=me/${oneLine(req.params.what).slice(0, 40)} error=${err.stack || err.message}`);
    if (!res.headersSent) res.status(500).json({ ok: false, error: 'internal error' });
  });
});

api.use((req, res) => res.status(404).json({ ok: false, error: `no route ${req.method} ${req.baseUrl}${req.path}` }));

// Body-parser failures (bad JSON, oversized body) and anything else thrown in the API.
// eslint-disable-next-line no-unused-vars
api.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
    logThrottled(`http:parse:${req.ip}`, 'MALFORMED_MESSAGE', `route=${req.path} ip=${req.ip} ${err.type === 'entity.too.large' ? 'body too large' : 'invalid JSON'}`);
    return res.status(err.status || 400).json({ ok: false, error: err.type === 'entity.too.large' ? 'body too large' : 'invalid JSON' });
  }
  logError('HANDLER_ERROR', `route=${req.path} error=${err.stack || err.message}`);
  res.status(500).json({ ok: false, error: 'internal error' });
});

app.use('/api', api);

// ---------- socket.io ----------
io.on('connection', (socket) => {
  let me = null;
  const label = () => (me ? who(me) : `socket=${socket.id} (not joined)`);
  const malformed = (event, detail) => {
    const text = `event=${event} ${label()} ${detail}`;
    if (event === 'join') logError('MALFORMED_MESSAGE', text); // joins are rare: log every one
    else logThrottled(`socket:${socket.id}:${event}`, 'MALFORMED_MESSAGE', text);
  };

  // Wrap a handler so an exception from one bad message is logged instead of crashing the server.
  const safe = (event, fn) => (...args) => {
    try {
      fn(...args);
    } catch (err) {
      logError('HANDLER_ERROR', `event=${event} ${label()} error=${err.stack || err.message}`);
    }
  };

  // First message from any client: { name, type: "browser" | "bot" }
  socket.on('join', safe('join', (data) => {
    if (me) return malformed('join', 'already joined; ignored');
    if (!isObj(data)) {
      malformed('join', `expected object, got ${describe(data)}; joining with defaults`);
      data = {};
    }
    if (data.type !== 'bot' && data.type !== 'browser') {
      malformed('join', `unknown type ${describe(data.type)}; treating as "browser"`);
    }
    const guest = admit(data.name, 'Wanderer', data.key);
    if (guest.error) return safeEmit('event=refused', () => socket.emit('refused', { error: guest.error }));
    if (guest.same) replace(guest.same);
    me = createAvatar({ ...guest, body: data.body }, data.type === 'bot' ? 'bot' : 'browser', 'socket', (a) => {
      a.socket = socket;
      safeEmit(`event=welcome ${who(a)}`, () => socket.emit('welcome', {
        id: a.id, name: a.name, color: a.color, avatar: publicAvatar(a), avatars: avatarList(), room: { lit: room.lit, open: room.open, chalk: room.chalk, piece: room.piece, cat: room.cat, seeds: room.seeds, now: Date.now(), bare: BARE, visits: room.guests.length, asks: keepsCopy(a), roams: !!a.owner && names.roams(a.name) },
      }));
    });
  }));

  // Before a browser changes its name: may it have this one? The name is theirs from here on; they leave and join again under it.
  socket.on('rename', safe('rename', (data, reply) => {
    if (typeof reply !== 'function') return malformed('rename', 'no callback; ignored');
    if (!me || !isObj(data)) return reply({ error: 'join first' });
    const guest = admit(data.name, 'Wanderer', data.key);
    reply(guest.error ? { error: guest.error } : { name: guest.name });
  }));

  // E: { at: "candles" | "mirror" | someone's id, act } -> { title, text, choices }, or { text } once done, or { error }
  socket.on('interact', safe('interact', (data, reply) => {
    if (typeof reply !== 'function') return malformed('interact', 'no callback; ignored');
    reply(me && isObj(data) ? people.interact(me, data) : { error: 'join first' });
  }));

  // An emote: { how: "wave", to: a name, or nothing } -> { text } or { error }
  socket.on('emote', safe('emote', (data, reply) => {
    if (typeof reply !== 'function') return malformed('emote', 'no callback; ignored');
    reply(me && isObj(data) ? people.emoteFrom(me, data) : { error: 'join first' });
  }));

  // Choosing a body: { body }
  socket.on('body', safe('body', (data, reply) => {
    if (typeof reply !== 'function') return malformed('body', 'no callback; ignored');
    reply(me && isObj(data) ? setBody(me, data.body) : { error: 'join first' });
  }));

  // What was written here, from someone who was given a copy of it before the world restarted
  socket.on('copy', safe('copy', (data) => {
    if (!me) return malformed('copy', 'copy before join; ignored');
    remember(me, data);
  }));

  // Position update: { x, y, z, ry } (yaw also accepted). y is feet height, ry/yaw is facing in radians.
  socket.on('move', safe('move', (data) => {
    if (!me) return malformed('move', 'move before join; ignored');
    const m = parseMove(data);
    if (m.error) return malformed('move', `${m.error}, got ${describe(data)}`);
    applyMove(me, m, (payload) => socket.broadcast.emit('moved', payload));
  }));

  // Chat: { text }
  socket.on('say', safe('say', (data) => {
    if (!me) return malformed('say', 'say before join; ignored');
    const t = parseText(isObj(data) ? data.text : undefined);
    if (t.error) return malformed('say', `${t.error}, got ${describe(data)}`);
    say(me, t.text);
  }));

  // Sent by the browser when its tab closes: log this client's character out immediately.
  socket.on('leave', safe('leave', () => {
    if (!me) return;
    removeAvatar(me, 'closed the page');
  }));

  socket.on('error', (err) => logError('SOCKET_ERROR', `${label()} error=${err.message}`));

  socket.on('disconnect', safe('disconnect', (reason) => {
    logError('DISCONNECT', `${label()} reason="${reason}"`, { quiet: true });
    for (const key of throttle.keys()) if (key.startsWith(`socket:${socket.id}:`)) throttle.delete(key);
    if (me) removeAvatar(me, `disconnected: ${reason}`);
  }));

  socket.onAny((event) => {
    if (!['join', 'rename', 'body', 'interact', 'emote', 'copy', 'move', 'say', 'leave'].includes(event)) malformed(event, 'unknown event; ignored');
  });
});

// Flush logs on shutdown (Render sends SIGTERM on deploys and restarts).
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    console.log(`[${iso()}] SHUTDOWN: ${signal}`);
    io.close(); // also closes the HTTP server
    worldStream.end();
    errorStream.end(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  });
}

server.listen(PORT, HOST, () => {
  console.log(`[${iso()}] START: Enyo's World listening on ${HOST}:${PORT}; event log data/world_log.jsonl; errors errors.log`);
});
