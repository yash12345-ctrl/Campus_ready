'use strict';
const jwt = require('jsonwebtoken');
const prisma = require('../db/prisma');
const { cached, bust } = require('../db/cache');
const { SESSION_SECRET } = require('../config/env');
const { auditLog } = require('../utils/auditLogger');
const { clientIp } = require('../utils/network');

const MAX_REVOCATION_ENTRIES = 50000;
const revokedBefore = new Map();
const revokedSessions = new Set();

function revokeUserTokens(userId, timestampMs = Date.now()) {
  if (!userId) return;
  if (revokedBefore.size >= MAX_REVOCATION_ENTRIES) {
    const oldest = revokedBefore.keys().next().value;
    if (oldest !== undefined) revokedBefore.delete(oldest);
  }
  revokedBefore.set(String(userId), Number(timestampMs));
  bust('au:' + userId);
}

function revokeSession(sessionId) {
  if (!sessionId) return;
  if (revokedSessions.size >= MAX_REVOCATION_ENTRIES) {
    const oldest = revokedSessions.values().next().value;
    if (oldest !== undefined) revokedSessions.delete(oldest);
  }
  revokedSessions.add(String(sessionId));
  bust('sess:' + sessionId);
}

function invalidateUserAuthCache(userId) {
  if (!userId) return;
  bust('au:' + userId);
}

async function verifyActiveSession(token) {
  if (!token || typeof token !== 'string') {
    const err = new Error('Login required');
    err.status = 401;
    err.code = 'UNAUTHORIZED';
    throw err;
  }

  let payload;
  try {
    payload = jwt.verify(token, SESSION_SECRET, { algorithms: ['HS256'] });
  } catch (err) {
    const expired = err && err.name === 'TokenExpiredError';
    const e = new Error(
      expired
        ? 'Your session has expired. Please sign in again.'
        : 'Invalid session. Please sign in again.'
    );
    e.status = 401;
    e.code = expired ? 'SESSION_EXPIRED' : 'UNAUTHORIZED';
    throw e;
  }

  const revokedAt = revokedBefore.get(String(payload.id));
  if (revokedAt && ((payload.iat || 0) * 1000) < Math.floor(revokedAt / 1000) * 1000) {
    const e = new Error('Your session has been revoked. Please sign in again.');
    e.status = 401;
    e.code = 'SESSION_REVOKED';
    throw e;
  }

  if (payload.sid) {
    if (revokedSessions.has(String(payload.sid))) {
      const e = new Error('This session was ended by your faculty or administrator.');
      e.status = 401;
      e.code = 'SESSION_REVOKED';
      throw e;
    }
    const sess = await cached('sess:' + payload.sid, 5000, async () => {
      return prisma.userSession.findUnique({
        where: { id: String(payload.sid) },
        select: { id: true, revoked_at: true }
      });
    });
    if (sess && sess.revoked_at) {
      revokedSessions.add(String(payload.sid));
      const e = new Error('This session was ended by your faculty or administrator.');
      e.status = 401;
      e.code = 'SESSION_REVOKED';
      throw e;
    }
  }

  const live = await cached('au:' + payload.id, 10000, async () => {
    return prisma.user.findUnique({
      where: { id: payload.id },
      select: { id: true, role: true, active: true, class_id: true }
    });
  });

  if (!live || live.active === false) {
    const e = new Error(
      live && live.active === false
        ? 'This account is disabled. Contact your faculty.'
        : 'Session account not found. Please sign in again.'
    );
    e.status = 401;
    e.code = live && live.active === false ? 'ACCOUNT_DISABLED' : 'UNAUTHORIZED';
    throw e;
  }

  return {
    ...payload,
    role: live.role,
    cls: live.class_id ?? null
  };
}

async function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '').trim();
  if (!token) {
    return res.status(401).json({ error: 'Login required', code: 'UNAUTHORIZED' });
  }

  try {
    req.user = await verifyActiveSession(token);
    next();
  } catch (err) {
    const status = err?.status || 401;
    if (status === 401 && err?.code !== 'SESSION_EXPIRED') {
      auditLog('auth_rejected', { path: req.path, code: err?.code || 'UNAUTHORIZED', ip: clientIp(req) }, 'warn');
    }
    return res.status(status).json({
      error: status >= 500 ? 'Authentication service unavailable' : err.message,
      code: err?.code || 'UNAUTHORIZED'
    });
  }
}

auth.verifyActiveSession = verifyActiveSession;
auth.revokeUserTokens = revokeUserTokens;
auth.revokeSession = revokeSession;
auth.invalidateUserAuthCache = invalidateUserAuthCache;

module.exports = auth;
