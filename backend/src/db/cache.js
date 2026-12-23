'use strict';

const cache = new Map();
const inFlight = new Map();

async function cached(key, ms, fn) {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.until > now) return hit.value;

  // Coalesce concurrent requests for the same cold/expired key (prevents cache stampedes)
  const pending = inFlight.get(key);
  if (pending) return pending;

  const promise = Promise.resolve()
    .then(fn)
    .then((value) => {
      cache.set(key, { value, until: Date.now() + ms });
      return value;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, promise);
  return promise;
}

const bust = (...keys) => {
  for (const k of keys) {
    cache.delete(k);
    inFlight.delete(k);
  }
};

const bustPrefix = (...prefixes) => {
  for (const p of prefixes) {
    for (const k of cache.keys()) {
      if (k.startsWith(p)) cache.delete(k);
    }
    for (const k of inFlight.keys()) {
      if (k.startsWith(p)) inFlight.delete(k);
    }
  }
};

module.exports = {
  cached,
  bust,
  bustPrefix
};
