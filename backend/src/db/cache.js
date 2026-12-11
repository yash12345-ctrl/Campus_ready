'use strict';

const cache = new Map();

async function cached(key, ms, fn) {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = await fn();
  cache.set(key, { value, until: Date.now() + ms });
  return value;
}

const bust = (...keys) => keys.forEach((k) => cache.delete(k));

module.exports = {
  cached,
  bust
};
