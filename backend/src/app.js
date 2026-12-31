'use strict';
const express = require('express');
const cors = require('cors');
const prisma = require('./db/prisma');
const { ALLOWED_ORIGINS, IS_PROD } = require('./config/env');
const { auditLog } = require('./utils/auditLogger');
const { clientIp } = require('./utils/network');
const compiler = require('./modules/compiler/compiler.service');
const auth = require('./middlewares/auth.middleware');
const compress = require('./middlewares/compress.middleware');
const authController = require('./modules/auth/auth.controller');

// Routes
const authRoutes = require('./modules/auth/auth.routes');
const studentRoutes = require('./modules/student/student.routes');
const compilerRoutes = require('./modules/compiler/compiler.routes');
const socialRoutes = require('./modules/social/social.routes');
const examRoutes = require('./modules/exams/exam.routes');
const monitorRoutes = require('./modules/monitor/monitor.routes');
const facultyRoutes = require('./modules/faculty/faculty.routes');
const adminRoutes = require('./modules/admin/admin.routes');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const DEV_LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

function isOriginAllowed(origin, req) {
  if (!origin) return true; // Same-origin or non-browser requests without Origin header
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  if (!IS_PROD && DEV_LOCAL_ORIGIN_RE.test(origin)) return true;
  const host = req?.headers?.host;
  if (host) {
    try {
      const parsed = new URL(origin);
      if (parsed.host === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

app.use(
  cors((req, cb) => {
    const origin = req.headers.origin;
    if (isOriginAllowed(origin, req)) {
      return cb(null, { origin: Boolean(origin), credentials: true });
    }
    auditLog('cors_rejected', { origin, path: req.path, ip: clientIp(req) }, 'warn');
    return cb(null, { origin: false });
  })
);
app.use(compress);
app.use(express.json({ limit: '6mb' }));

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' https://cdn.jsdelivr.net https://www.youtube.com https://s.ytimg.com 'unsafe-inline' blob:",
  "style-src 'self' https://fonts.googleapis.com https://cdn.jsdelivr.net 'unsafe-inline'",
  "font-src 'self' https://fonts.gstatic.com https://cdn.jsdelivr.net data:",
  "img-src 'self' data: blob: https://i.ytimg.com https://img.youtube.com",
  "media-src 'self' https: blob:",
  "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com",
  "connect-src 'self' ws: wss: https://cdn.jsdelivr.net",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

app.use((req, res, next) => {
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
    'X-Permitted-Cross-Domain-Policies': 'none',
    'Permissions-Policy': 'geolocation=(), payment=(), usb=(), camera=(self), microphone=(self)',
    'Content-Security-Policy': CSP_HEADER
  };
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  }
  res.set(headers);
  if (req.path.startsWith('/api/')) {
    res.set('Cache-Control', 'no-store');
    res.on('finish', () => {
      if (res.statusCode === 403 || res.statusCode === 429) {
        auditLog(
          res.statusCode === 429 ? 'rate_limit_triggered' : 'access_denied',
          {
            status: res.statusCode,
            method: req.method,
            path: req.originalUrl || req.path,
            userId: req.user?.id || null,
            role: req.user?.role || null,
            ip: clientIp(req)
          },
          'warn'
        );
      }
    });
  }
  next();
});

// Mount modular feature routes
app.use('/api/auth', authRoutes);
app.get('/api/me', auth, authController.getMe);
app.use('/api', studentRoutes);
app.use('/api', compilerRoutes);
app.use('/api', socialRoutes);
app.use('/api', examRoutes);
app.use('/api/faculty', facultyRoutes);
app.use('/api', monitorRoutes);
app.use('/api', adminRoutes);

// Health check endpoint
app.get('/api/health', async (req, res) => {
  try {
    let dbStatus = 'ok';
    if (req.query.db) {
      await prisma.$queryRaw`SELECT 1`;
    }
    const qCount = await prisma.question.count({ where: { active: true } });
    res.json({
      ok: true,
      compilers: compiler.order(),
      items: qCount,
      db: dbStatus,
      time: new Date().toISOString()
    });
  } catch (err) {
    console.error('[Health check error]', err);
    res.status(500).json({ ok: false, error: 'Service unavailable' });
  }
});


// Serve compiled React build with immutable caching for hashed assets
const path = require('path');
const distPath = path.resolve(__dirname, '../../frontend/dist');
app.use(
  '/assets',
  express.static(path.join(distPath, 'assets'), {
    maxAge: '1y',
    immutable: true
  })
);
app.use(
  express.static(distPath, {
    setHeaders(res, filePath) {
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    }
  })
);

// SPA catch-all fallback
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(distPath, 'index.html'));
});

// Centralized error handler — never leak raw internal errors on 5xx responses
app.use((err, req, res, next) => {
  const status = err?.status && err.status >= 400 && err.status < 600 ? err.status : 500;
  console.error('[Unhandled Error]', err);
  if (status >= 500) {
    return res.status(status).json({ error: 'Internal server error' });
  }
  return res.status(status).json({ error: err.message || 'Request error' });
});

module.exports = app;

