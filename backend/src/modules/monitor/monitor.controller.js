'use strict';
const monitorService = require('./monitor.service');

async function getMonitor(req, res) {
  try {
    const data = await monitorService.getLiveMonitorData(req.params.id, req.query.since);
    if (!data) return res.status(404).json({ error: 'Exam not found' });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getAttempt(req, res) {
  try {
    const att = await monitorService.getAttemptDetails(req.params.aid);
    if (!att) return res.status(404).json({ error: 'Attempt not found' });
    res.json(att);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function handleAction(req, res) {
  try {
    const { action, ...params } = req.body || {};
    const updated = await monitorService.takeAction(req.params.aid, action, params);
    if (!updated) return res.status(404).json({ error: 'Attempt not found' });
    res.json({ ok: true, updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = {
  getMonitor,
  getAttempt,
  handleAction
};
