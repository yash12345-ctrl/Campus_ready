'use strict';
const jwt = require('jsonwebtoken');
const { SESSION_SECRET } = require('../config/env');

function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '').trim();
  if (!token) {
    return res.status(401).json({ error: 'Login required', code: 'UNAUTHORIZED' });
  }

  try {
    req.user = jwt.verify(token, SESSION_SECRET, { algorithms: ['HS256'] });
    next();
  } catch (err) {
    const expired = err && err.name === 'TokenExpiredError';
    return res.status(401).json({
      error: expired
        ? 'Your session has expired. Please sign in again.'
        : 'Invalid session. Please sign in again.',
      code: expired ? 'SESSION_EXPIRED' : 'UNAUTHORIZED'
    });
  }
}

module.exports = auth;
