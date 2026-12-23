'use strict';
const { parentPort } = require('worker_threads');
const bcrypt = require('bcryptjs');

parentPort.on('message', ({ id, op, password, hash, rounds }) => {
  try {
    if (op === 'compare') {
      const ok = bcrypt.compareSync(String(password), String(hash));
      parentPort.postMessage({ id, ok: true, result: ok });
    } else if (op === 'hash') {
      const out = bcrypt.hashSync(String(password), Number(rounds) || 10);
      parentPort.postMessage({ id, ok: true, result: out });
    } else {
      parentPort.postMessage({ id, ok: false, error: 'Unknown op' });
    }
  } catch (err) {
    parentPort.postMessage({ id, ok: false, error: err.message });
  }
});
