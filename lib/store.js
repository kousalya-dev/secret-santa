// Redis (Upstash) in production; in-memory fallback for local dev/tests only.
const mem = new Map();
const locks = new Set();
const photos = new Map();
let redis = null;

const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
if (url && token) {
  const { Redis } = require('@upstash/redis');
  redis = new Redis({ url, token });
}

const TTL = 60 * 60 * 24 * 60; // 60 days
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ensure() {
  if (!redis && process.env.VERCEL) {
    const e = new Error('Database not connected. Add an Upstash Redis store to this Vercel project.');
    e.status = 503;
    throw e;
  }
}

async function get(code) {
  ensure();
  if (redis) return (await redis.get('room:' + code)) || null;
  const v = mem.get(code);
  return v ? JSON.parse(v) : null;
}

async function set(code, room) {
  ensure();
  if (redis) return redis.set('room:' + code, room, { ex: TTL });
  mem.set(code, JSON.stringify(room));
}

async function setPhoto(code, id, data) {
  ensure();
  const k = 'photo:' + code + ':' + id;
  if (redis) return redis.set(k, data, { ex: TTL });
  photos.set(k, data);
}

async function getPhoto(code, id) {
  ensure();
  const k = 'photo:' + code + ':' + id;
  if (redis) return (await redis.get(k)) || null;
  return photos.get(k) || null;
}

async function withLock(code, fn) {
  ensure();
  const key = 'lock:' + code;
  let got = false;
  for (let i = 0; i < 40 && !got; i++) {
    if (redis) got = (await redis.set(key, '1', { nx: true, ex: 8 })) === 'OK';
    else if (!locks.has(key)) { locks.add(key); got = true; }
    if (!got) await sleep(75);
  }
  if (!got) { const e = new Error('Busy, try again'); e.status = 503; throw e; }
  try { return await fn(); }
  finally { if (redis) await redis.del(key); else locks.delete(key); }
}

module.exports = { get, set, withLock, setPhoto, getPhoto };
