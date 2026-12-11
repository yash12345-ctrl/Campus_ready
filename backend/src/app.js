'use strict';
const express = require('express');
const cors = require('cors');
const prisma = require('./db/prisma');
const compiler = require('./modules/compiler/compiler.service');
const auth = require('./middlewares/auth.middleware');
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

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '150kb' }));

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'DENY'
  });
  if (req.path.startsWith('/api/')) {
    res.set('Cache-Control', 'no-store');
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
app.use('/api', monitorRoutes);
app.use('/api/faculty', facultyRoutes);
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
    res.status(500).json({ ok: false, error: err.message });
  }
});


// Serve compiled React build
const path = require('path');
const distPath = path.resolve(__dirname, '../../frontend/dist');
app.use(express.static(distPath));

// SPA catch-all fallback
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(distPath, 'index.html'));
});

// Centralized error handler
app.use((err, req, res, next) => {
  console.error('[Unhandled Error]', err);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

module.exports = app;

