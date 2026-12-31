'use strict';
const http = require('http');
const app = require('./app');
const { PORT } = require('./config/env');
const compiler = require('./modules/compiler/compiler.service');
const { attachTerminalWs } = require('./modules/compiler/terminal.ws');

const server = http.createServer(app);
attachTerminalWs(server);

const prisma = require('./db/prisma');
const studentService = require('./modules/student/student.service');
const socialService = require('./modules/social/social.service');

server.listen(PORT, '0.0.0.0', () => {
  console.log(`CampusReady Backend running on port ${PORT}`);
  console.log(`Compilers configured: ${compiler.order().join(' -> ') || 'none'}`);

  // Warm DB connection & core in-memory caches in the background so the first request is fast
  Promise.resolve()
    .then(() => prisma.$connect())
    .then(() => Promise.all([studentService.warmCaches(), socialService.getFullBoard()]))
    .then(() => console.log('Cache warm-up completed'))
    .catch((err) => console.warn('Startup cache warm-up skipped:', err.message));
});

let shuttingDown = false;
function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.warn(`[server] Received ${signal}; shutting down gracefully...`);
  server.close(() => {
    Promise.resolve(prisma.$disconnect?.())
      .catch(() => {})
      .finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
  gracefulShutdown('uncaughtException');
});
