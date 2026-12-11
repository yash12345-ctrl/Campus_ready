'use strict';
const { DAILY_COMPILE_LIMIT } = require('../config/env');
const { today } = require('../utils/validators');

const hits = new Map();

function limited(key, max, windowMs) {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    return false;
  }
  h.n++;
  return h.n > max;
}

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of hits) {
    if (v.reset < now) hits.delete(k);
  }
}, 60000).unref();

function compileAllowed(req, res) {
  if (limited('gap:' + req.user.id, 1, 3000)) {
    res.status(429).json({ error: 'Please wait a few seconds between runs.' });
    return false;
  }
  if (limited('day:' + req.user.id + ':' + today(), DAILY_COMPILE_LIMIT, 86400000)) {
    res.status(429).json({ error: `Daily compile limit (${DAILY_COMPILE_LIMIT}) reached. Come back tomorrow!` });
    return false;
  }
  return true;
}

module.exports = {
  limited,
  hits,
  compileAllowed
};
