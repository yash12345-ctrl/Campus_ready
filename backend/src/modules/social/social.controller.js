'use strict';
const prisma = require('../../db/prisma');
const socialService = require('./social.service');
const { limited } = require('../../middlewares/rateLimiter');

const lastPulse = new Map();

async function pulse(req, res) {
  try {
    const now = Date.now();
    if (now - (lastPulse.get(req.user.id) || 0) > 50000) {
      lastPulse.set(req.user.id, now);
      await prisma.progress.upsert({
        where: { user_id: req.user.id },
        update: { last_seen: new Date() },
        create: { user_id: req.user.id, last_seen: new Date() }
      });
    }

    const rows = await socialService.getClassBoard(req.user.cls);
    const me = rows.find((r) => r.user_id === req.user.id);
    res.json({
      top: rows.slice(0, 5).map(socialService.publicRow),
      me: me ? socialService.publicRow(me) : null,
      online: rows.filter((r) => r.online).length
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getLeaderboard(req, res) {
  try {
    const rows = await socialService.getClassBoard(req.user.cls);
    const me = rows.find((r) => r.user_id === req.user.id);
    res.json({
      top: rows.slice(0, 50).map(socialService.publicRow),
      me: me ? socialService.publicRow(me) : null,
      online: rows.filter((r) => r.online).length,
      updated: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function recordEvent(req, res) {
  try {
    const { type, activity_id = '' } = req.body || {};
    const allowed = ['paste', 'copy-blocked', 'fullscreen-exit', 'tab-hidden', 'tab-visible', 'window-blur', 'window-focus', 'lesson-open', 'mock-start', 'mock-finish'];
    if (!allowed.includes(type)) return res.status(400).json({ error: 'Invalid event' });
    if (limited('ev:' + req.user.id, 120, 3600000)) return res.json({ ok: true });

    await prisma.event.create({
      data: {
        user_id: req.user.id,
        type,
        activity_id: String(activity_id).slice(0, 80),
        metadata: {}
      }
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = {
  pulse,
  getLeaderboard,
  recordEvent
};
