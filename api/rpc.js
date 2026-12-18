const crypto = require('crypto');
const store = require('../lib/store');

class HttpError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const sha = (s, salt) => crypto.createHash('sha256').update(salt + ':' + s).digest('hex');
const same = (a, b) => {
  const A = Buffer.from(String(a)), B = Buffer.from(String(b));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
};
const rid = (n) => crypto.randomBytes(n).toString('hex');
const newCode = () => Array.from(crypto.randomBytes(5), (x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanMulti = (s, max) => String(s ?? '').replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean).join('\n').slice(0, max);

const MAX_FAILS = 8, LOCK_MS = 10 * 60 * 1000;

function publicRoom(room, host) {
  return {
    code: room.code,
    name: room.name,
    phase: room.phase,
    people: room.people.map((p) => ({
      id: p.id, name: p.name, joined: p.joined,
      ...(host ? { picked: room.slotOf[p.id] !== undefined } : {}),
    })),
    cards: room.people.length,
    taken: Object.keys(room.cards).map(Number),
  };
}

async function fail(room, holder) {
  holder.fails = (holder.fails || 0) + 1;
  if (holder.fails >= MAX_FAILS) { holder.lockUntil = Date.now() + LOCK_MS; holder.fails = 0; }
  await store.set(room.code, room);
  throw new HttpError(401, 'Wrong PIN or passcode');
}
function checkLocked(holder) {
  if (holder.lockUntil && Date.now() < holder.lockUntil) throw new HttpError(429, 'Too many wrong attempts. Try again in a few minutes.');
}
async function authHost(room, pass) {
  checkLocked(room.hostAuth);
  if (!pass || !same(sha(pass, room.salt), room.hostAuth.hash)) await fail(room, room.hostAuth);
}
async function authPerson(room, id, pin) {
  const p = room.people.find((x) => x.id === id);
  if (!p) throw new HttpError(404, 'Person not found');
  if (!p.joined) throw new HttpError(400, 'Not joined yet');
  checkLocked(p);
  if (!pin || !same(sha(pin, room.salt), p.pinHash)) await fail(room, p);
  return p;
}

function validDetails(b) {
  const phone = clean(b.phone, 20);
  const address = cleanMulti(b.address, 300);
  const mapUrl = clean(b.mapUrl, 500);
  if (!/^[+\d][\d\s\-()]{6,18}$/.test(phone)) throw new HttpError(400, 'Enter a valid phone number');
  if (address.length < 8) throw new HttpError(400, 'Enter your full address');
  let u;
  try { u = new URL(mapUrl); } catch { throw new HttpError(400, 'Location link must be a valid URL'); }
  if (!/^https?:$/.test(u.protocol)) throw new HttpError(400, 'Location link must start with http(s)://');
  const apps = [...new Set(String(b.apps ?? '').split(/[,\n/&]+/).map((a) => clean(a, 30)).filter(Boolean))];
  if (apps.length < 2 || apps.length > 3) throw new HttpError(400, 'Name 2 or 3 delivery apps available at your location');
  return { phone, address, mapUrl: u.toString(), apps };
}
const validPin = (pin) => {
  pin = String(pin ?? '');
  if (!/^[A-Za-z0-9]{4,12}$/.test(pin)) throw new HttpError(400, 'PIN must be 4 to 12 letters or digits');
  return pin;
};

const actions = {
  async createRoom(b) {
    const name = clean(b.name, 40);
    const pass = String(b.hostPass ?? '');
    if (!name) throw new HttpError(400, 'Give your Secret Santa a name');
    if (pass.length < 4) throw new HttpError(400, 'Host passcode must be at least 4 characters');
    let code;
    for (let i = 0; i < 10; i++) {
      code = newCode();
      if (!(await store.get(code))) break;
    }
    const salt = rid(8);
    const room = {
      code, name, salt, phase: 'joining', created: Date.now(),
      hostAuth: { hash: sha(pass, salt) },
      people: [], assign: {}, cards: {}, slotOf: {},
    };
    await store.set(code, room);
    return { code };
  },

  async getRoom(b, room) {
    const host = !!b.hostPass;
    if (host) await authHost(room, b.hostPass);
    return publicRoom(room, host);
  },

  async addPeople(b, room) {
    await authHost(room, b.hostPass);
    if (room.phase !== 'joining') throw new HttpError(400, 'Already shuffled');
    const names = (Array.isArray(b.names) ? b.names : []).map((n) => clean(n, 30)).filter(Boolean);
    if (!names.length) throw new HttpError(400, 'Add at least one name');
    for (const n of names) {
      if (room.people.some((p) => p.name.toLowerCase() === n.toLowerCase())) continue;
      if (room.people.length >= 60) break;
      room.people.push({ id: rid(4), name: n, joined: false });
    }
    await store.set(room.code, room);
    return publicRoom(room, true);
  },

  async removePerson(b, room) {
    await authHost(room, b.hostPass);
    if (room.phase !== 'joining') throw new HttpError(400, 'Already shuffled');
    room.people = room.people.filter((p) => p.id !== b.id);
    await store.set(room.code, room);
    return publicRoom(room, true);
  },

  async join(b, room) {
    const p = room.people.find((x) => x.id === b.id);
    if (!p) throw new HttpError(404, 'Pick your name from the list');
    const pin = validPin(b.pin);
    const d = validDetails(b);
    if (p.joined) {
      // editing own details before the shuffle
      if (room.phase !== 'joining') throw new HttpError(400, 'Shuffle already done');
      await authPerson(room, p.id, pin);
    } else {
      p.pinHash = sha(pin, room.salt);
      p.joined = true;
    }
    Object.assign(p, d);
    await store.set(room.code, room);
    return { me: { id: p.id, name: p.name, ...d, slot: null }, room: publicRoom(room, false) };
  },

  async login(b, room) {
    const p = await authPerson(room, b.id, String(b.pin ?? ''));
    return {
      me: { id: p.id, name: p.name, phone: p.phone, address: p.address, mapUrl: p.mapUrl, apps: p.apps || [], slot: room.slotOf[p.id] ?? null },
      room: publicRoom(room, false),
    };
  },

  async draw(b, room) {
    await authHost(room, b.hostPass);
    if (room.phase !== 'joining') throw new HttpError(400, 'Already shuffled');
    if (room.people.length < 3) throw new HttpError(400, 'Need at least 3 people');
    const waiting = room.people.filter((p) => !p.joined).map((p) => p.name);
    if (waiting.length) throw new HttpError(400, 'Still waiting for: ' + waiting.join(', '));
    // one random cycle: nobody gets themselves, no mutual swaps (for 3+ people)
    const order = shuffle(room.people.map((p) => p.id));
    room.assign = {};
    order.forEach((id, i) => { room.assign[id] = order[(i + 1) % order.length]; });
    room.phase = 'drawn';
    await store.set(room.code, room);
    return publicRoom(room, true);
  },

  async reveal(b, room) {
    const me = await authPerson(room, b.id, String(b.pin ?? ''));
    if (room.phase !== 'drawn') throw new HttpError(400, 'The host has not shuffled yet');
    let slot = room.slotOf[me.id];
    if (slot === undefined) {
      slot = Number.parseInt(b.slot, 10);
      if (!Number.isInteger(slot) || slot < 0 || slot >= room.people.length) throw new HttpError(400, 'Pick a card');
      if (room.cards[slot] !== undefined) throw new HttpError(409, 'Someone just took that card. Pick another.');
      room.cards[slot] = me.id;
      room.slotOf[me.id] = slot;
      await store.set(room.code, room);
    }
    const r = room.people.find((p) => p.id === room.assign[me.id]);
    return {
      slot,
      giftee: { name: r.name, phone: r.phone, address: r.address, mapUrl: r.mapUrl, apps: r.apps || [] },
      room: publicRoom(room, false),
    };
  },
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'POST only');
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const fn = actions[b.action];
    if (!fn) throw new HttpError(400, 'Unknown action');
    if (b.action === 'createRoom') return res.status(200).json(await fn(b));
    const code = clean(b.code, 10).toUpperCase();
    const run = async () => {
      const room = await store.get(code);
      if (!room) throw new HttpError(404, 'Room not found. Check the code.');
      return fn(b, room);
    };
    const needsLock = !(b.action === 'getRoom' && !b.hostPass);
    const out = needsLock ? await store.withLock(code, run) : await run();
    res.status(200).json(out);
  } catch (e) {
    res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong' });
    if (!e.status) console.error(e);
  }
};
const crypto = require('crypto');
const store = require('../lib/store');

class HttpError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const sha = (s, salt) => crypto.createHash('sha256').update(salt + ':' + s).digest('hex');
const same = (a, b) => {
  const A = Buffer.from(String(a)), B = Buffer.from(String(b));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
};
const rid = (n) => crypto.randomBytes(n).toString('hex');
const newCode = () => Array.from(crypto.randomBytes(5), (x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanMulti = (s, max) => String(s ?? '').replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean).join('\n').slice(0, max);

const MAX_FAILS = 8, LOCK_MS = 10 * 60 * 1000;

function publicRoom(room, host) {
  return {
    code: room.code,
    name: room.name,
    phase: room.phase,
    people: room.people.map((p) => ({
      id: p.id, name: p.name, joined: p.joined,
      ...(host ? { picked: room.slotOf[p.id] !== undefined } : {}),
    })),
    cards: room.people.length,
    taken: Object.keys(room.cards).map(Number),
  };
}

async function fail(room, holder) {
  holder.fails = (holder.fails || 0) + 1;
  if (holder.fails >= MAX_FAILS) { holder.lockUntil = Date.now() + LOCK_MS; holder.fails = 0; }
  await store.set(room.code, room);
  throw new HttpError(401, 'Wrong PIN or passcode');
}
function checkLocked(holder) {
  if (holder.lockUntil && Date.now() < holder.lockUntil) throw new HttpError(429, 'Too many wrong attempts. Try again in a few minutes.');
}
async function authHost(room, pass) {
  checkLocked(room.hostAuth);
  if (!pass || !same(sha(pass, room.salt), room.hostAuth.hash)) await fail(room, room.hostAuth);
}
async function authPerson(room, id, pin) {
  const p = room.people.find((x) => x.id === id);
  if (!p) throw new HttpError(404, 'Person not found');
  if (!p.joined) throw new HttpError(400, 'Not joined yet');
  checkLocked(p);
  if (!pin || !same(sha(pin, room.salt), p.pinHash)) await fail(room, p);
  return p;
}

function validDetails(b) {
  const phone = clean(b.phone, 20);
  const address = cleanMulti(b.address, 300);
  const mapUrl = clean(b.mapUrl, 500);
  if (!/^[+\d][\d\s\-()]{6,18}$/.test(phone)) throw new HttpError(400, 'Enter a valid phone number');
  if (address.length < 8) throw new HttpError(400, 'Enter your full address');
  let u;
  try { u = new URL(mapUrl); } catch { throw new HttpError(400, 'Location link must be a valid URL'); }
  if (!/^https?:$/.test(u.protocol)) throw new HttpError(400, 'Location link must start with http(s)://');
  return { phone, address, mapUrl: u.toString() };
}
const validPin = (pin) => {
  pin = String(pin ?? '');
  if (!/^[A-Za-z0-9]{4,12}$/.test(pin)) throw new HttpError(400, 'PIN must be 4 to 12 letters or digits');
  return pin;
};

const actions = {
  async createRoom(b) {
    const name = clean(b.name, 40);
    const pass = String(b.hostPass ?? '');
    if (!name) throw new HttpError(400, 'Give your Secret Santa a name');
    if (pass.length < 4) throw new HttpError(400, 'Host passcode must be at least 4 characters');
    let code;
    for (let i = 0; i < 10; i++) {
      code = newCode();
      if (!(await store.get(code))) break;
    }
    const salt = rid(8);
    const room = {
      code, name, salt, phase: 'joining', created: Date.now(),
      hostAuth: { hash: sha(pass, salt) },
      people: [], assign: {}, cards: {}, slotOf: {},
    };
    await store.set(code, room);
    return { code };
  },

  async getRoom(b, room) {
    const host = !!b.hostPass;
    if (host) await authHost(room, b.hostPass);
    return publicRoom(room, host);
  },

  async addPeople(b, room) {
    await authHost(room, b.hostPass);
    if (room.phase !== 'joining') throw new HttpError(400, 'Already shuffled');
    const names = (Array.isArray(b.names) ? b.names : []).map((n) => clean(n, 30)).filter(Boolean);
    if (!names.length) throw new HttpError(400, 'Add at least one name');
    for (const n of names) {
      if (room.people.some((p) => p.name.toLowerCase() === n.toLowerCase())) continue;
      if (room.people.length >= 60) break;
      room.people.push({ id: rid(4), name: n, joined: false });
    }
    await store.set(room.code, room);
    return publicRoom(room, true);
  },

  async removePerson(b, room) {
    await authHost(room, b.hostPass);
    if (room.phase !== 'joining') throw new HttpError(400, 'Already shuffled');
    room.people = room.people.filter((p) => p.id !== b.id);
    await store.set(room.code, room);
    return publicRoom(room, true);
  },

  async join(b, room) {
    const p = room.people.find((x) => x.id === b.id);
    if (!p) throw new HttpError(404, 'Pick your name from the list');
    const pin = validPin(b.pin);
    const d = validDetails(b);
    if (p.joined) {
      // editing own details before the shuffle
      if (room.phase !== 'joining') throw new HttpError(400, 'Shuffle already done');
      await authPerson(room, p.id, pin);
    } else {
      p.pinHash = sha(pin, room.salt);
      p.joined = true;
    }
    Object.assign(p, d);
    await store.set(room.code, room);
    return { me: { id: p.id, name: p.name, ...d, slot: null }, room: publicRoom(room, false) };
  },

  async login(b, room) {
    const p = await authPerson(room, b.id, String(b.pin ?? ''));
    return {
      me: { id: p.id, name: p.name, phone: p.phone, address: p.address, mapUrl: p.mapUrl, slot: room.slotOf[p.id] ?? null },
      room: publicRoom(room, false),
    };
  },

  async draw(b, room) {
    await authHost(room, b.hostPass);
    if (room.phase !== 'joining') throw new HttpError(400, 'Already shuffled');
    if (room.people.length < 3) throw new HttpError(400, 'Need at least 3 people');
    const waiting = room.people.filter((p) => !p.joined).map((p) => p.name);
    if (waiting.length) throw new HttpError(400, 'Still waiting for: ' + waiting.join(', '));
    // one random cycle: nobody gets themselves, no mutual swaps (for 3+ people)
    const order = shuffle(room.people.map((p) => p.id));
    room.assign = {};
    order.forEach((id, i) => { room.assign[id] = order[(i + 1) % order.length]; });
    room.phase = 'drawn';
    await store.set(room.code, room);
    return publicRoom(room, true);
  },

  async reveal(b, room) {
    const me = await authPerson(room, b.id, String(b.pin ?? ''));
    if (room.phase !== 'drawn') throw new HttpError(400, 'The host has not shuffled yet');
    let slot = room.slotOf[me.id];
    if (slot === undefined) {
      slot = Number.parseInt(b.slot, 10);
      if (!Number.isInteger(slot) || slot < 0 || slot >= room.people.length) throw new HttpError(400, 'Pick a card');
      if (room.cards[slot] !== undefined) throw new HttpError(409, 'Someone just took that card. Pick another.');
      room.cards[slot] = me.id;
      room.slotOf[me.id] = slot;
      await store.set(room.code, room);
    }
    const r = room.people.find((p) => p.id === room.assign[me.id]);
    return {
      slot,
      giftee: { name: r.name, phone: r.phone, address: r.address, mapUrl: r.mapUrl },
      room: publicRoom(room, false),
    };
  },
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'POST only');
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const fn = actions[b.action];
    if (!fn) throw new HttpError(400, 'Unknown action');
    if (b.action === 'createRoom') return res.status(200).json(await fn(b));
    const code = clean(b.code, 10).toUpperCase();
    const run = async () => {
      const room = await store.get(code);
      if (!room) throw new HttpError(404, 'Room not found. Check the code.');
      return fn(b, room);
    };
    const needsLock = !(b.action === 'getRoom' && !b.hostPass);
    const out = needsLock ? await store.withLock(code, run) : await run();
    res.status(200).json(out);
  } catch (e) {
    res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong' });
    if (!e.status) console.error(e);
  }
};
